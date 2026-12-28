import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyDomain} from '../js/data/schema.js';
import {openWorkspaceCommands} from '../js/domain/workspace-context.js';
import {prepareWorkspaceMutation} from '../js/domain/mutation-boundary.js';
import {createIndexedVaultAppContext} from '../js/core/indexeddb-app-context.js';

// Actual Core queue and settings namespace, synthetic session with counted commits.
function fixture(){
  let settings={other:true},data=emptyDomain(),pending=false,commits=0,cancels=0;
  const session={
    getStorageStatus:()=>({pending}),getData:()=>structuredClone(data),
    getDeviceSettings:()=>structuredClone(settings),
    updateDeviceSettings:fn=>settings=fn(settings),
    beginDataUpdate:()=>({data:structuredClone(data)}),
    commitDataUpdate:(_,next)=>{commits++;data=next;},
    cancelDataUpdate:()=>{cancels++;}
  };
  const host=createIndexedVaultAppContext({session,canAccess:()=>true});
  host.activate();
  return {host,session,get settings(){return settings;},get data(){return data;},
    counts:()=>[commits,cancels],pending:value=>{pending=value;}};
}
const checkpoint=actorId=>({kind:'checkpoint',input:{actorId,id:crypto.randomUUID(),observedAt:1000}});

test('one persistent app actor, no raw update, no silent replacement or foreign actor',async()=>{
  const f=fixture(),open=()=>openWorkspaceCommands(f.host.ctx);
  const [a,b]=await Promise.all([open(),open()]);
  assert.deepEqual(Object.keys(a),['actorId','submit']);
  assert.equal(a.actorId,b.actorId);
  assert.equal(f.settings.other,true);
  assert.equal((await f.host.ctx.getAppDeviceSettings()).workspaceActorId,a.actorId);
  await assert.rejects(a.submit(checkpoint(crypto.randomUUID())),{code:'INVALID_MUTATION_ACTOR'});
  await f.host.ctx.updateAppDeviceSettings(()=>({workspaceActorId:'broken'}));
  await assert.rejects(open(),{code:'INVALID_MUTATION_ACTOR'});
  assert.deepEqual(f.counts(),[0,0]);
});

test('queued identical commands commit once, detach input and cancel both handles',async()=>{
  const f=fixture(),api=await openWorkspaceCommands(f.host.ctx),q=checkpoint(api.actorId);
  const first=api.submit(q),second=api.submit(q);
  q.input.observedAt=2000;
  assert.deepEqual(await Promise.all([first,second]),[{status:'committed'},{status:'repeated'}]);
  assert.equal(f.data.checkpoints[0].observedAt,1000);
  await assert.rejects(api.submit(q),{code:'CHECKPOINT_ID_COLLISION'});
  assert.deepEqual(f.counts(),[1,2]);
});

test('uncertain writes require storage recovery before manual replay, never auto-retry',async()=>{
  const f=fixture(),api=await openWorkspaceCommands(f.host.ctx),q=checkpoint(api.actorId);
  const commit=f.session.commitDataUpdate;
  f.session.commitDataUpdate=(...args)=>{
    commit(...args);f.pending(true);throw Object.assign(new Error(),{name:'StaleDataUpdateError'});
  };
  for(let n=0;n<2;n++)await assert.rejects(api.submit(q),e=>
    e.code==='STORAGE_UNCERTAIN'&&/eerst de opslag opnieuw.*dezelfde opdracht/.test(e.message));
  f.pending(false);
  assert.deepEqual(await api.submit(q),{status:'repeated'});
  assert.deepEqual(f.counts(),[1,1]);
  f.host.retire();
  await assert.rejects(api.submit(q),{code:'STORAGE_UNCERTAIN'});
});

test('invalid JSON never matches a stored null or absent field',()=>{
  const id=()=>crypto.randomUUID(),p=id();
  const q={kind:'command',input:{actorId:id(),eventId:id(),recordedAt:1000,effects:[
    {entityType:'project',entityId:p,action:'create',values:{title:'P',description:'',status:'active',priority:3,archived:false}},
    {entityType:'workItem',entityId:id(),action:'create',values:{projectId:p,parentId:null,kind:'task',title:'T',status:'todo',archived:false,required:true,acceptanceRequired:true,weight:1,progressMode:'manual',progress:0,orderKey:0}}
  ]}};
  const {data}=prepareWorkspaceMutation(emptyDomain(),q);
  for(const value of [NaN,undefined,Infinity]){
    const copy=structuredClone(q);
    copy.input.effects[1].values.parentId=value;
    assert.throws(()=>prepareWorkspaceMutation(data,copy),{code:'INVALID_MUTATION_REQUEST'});
  }
  q.input.reason=undefined;
  assert.throws(()=>prepareWorkspaceMutation(data,q),{code:'INVALID_MUTATION_REQUEST'});
});

// Hold a real context queue operation at the synthetic session boundary.
function delaySession(f,method,fail=false){
  let start,release,busy=false;
  const started=new Promise(resolve=>{start=resolve;});
  const gate=new Promise(resolve=>{release=resolve;});
  const original=f.session[method],status=f.session.getStorageStatus,read=f.session.getData;
  f.session.getStorageStatus=()=>({...status(),busy});
  f.session.getData=()=>{
    assert.equal(busy,false,'no read during exclusive operation');
    return read();
  };
  f.session[method]=async(...args)=>{
    busy=true;
    try{
      start();
      await gate;
      const result=original(...args);
      if(fail)throw new Error('synthetic storage failure');
      f.pending(false);
      return result;
    }finally{busy=false;}
  };
  return {started,release};
}
const waitAdvice=e=>e.code==='WORKSPACE_BUSY'&&/Wacht/.test(e.message)&&!e.message.includes('opslag');

test('staggered open waits for maker initialization without creating another ID',async()=>{
  const f=fixture(),open=()=>openWorkspaceCommands(f.host.ctx);
  const gate=delaySession(f,'updateDeviceSettings');
  const first=open();
  await gate.started;
  await assert.rejects(open(),waitAdvice);
  gate.release();
  assert.equal((await first).actorId,(await open()).actorId);
  assert.deepEqual(f.counts(),[0,0]);
});

for(const fail of [false,true])test('staggered submissions during '+(fail?'failed':'successful')+' commit',async()=>{
  const f=fixture(),open=()=>openWorkspaceCommands(f.host.ctx),api=await open();
  const a=checkpoint(api.actorId),b=checkpoint(api.actorId);
  const gate=delaySession(f,'commitDataUpdate',fail);
  const first=api.submit(a);
  await gate.started;
  for(const pending of [false,true]){
    f.pending(pending);
    await assert.rejects(open(),waitAdvice);
    for(const request of [a,b])await assert.rejects(api.submit(request),waitAdvice);
    assert.deepEqual(f.counts(),[0,0]);
  }
  gate.release();
  if(fail){
    await assert.rejects(first,{code:'STORAGE_UNCERTAIN'});
    for(const request of [a,b])await assert.rejects(api.submit(request),{code:'STORAGE_UNCERTAIN'});
    f.pending(false); // shell recovered the stored candidate
    f.session.commitDataUpdate=()=>assert.fail('unexpected retry');
  }else assert.equal((await first).status,'committed');
  assert.equal((await open()).actorId,api.actorId);
  assert.equal((await api.submit(a)).status,'repeated');
  assert.equal(f.data.checkpoints.length,1);
  assert.deepEqual(f.counts(),[1,1]);
  if(!fail)assert.equal((await api.submit(b)).status,'committed');
});
