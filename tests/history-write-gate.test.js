// WP2.2, write gate: one request adds one complete registration or nothing.
// Synthetic data only; the random parts are seeded and reproducible.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createVault} from '../js/core/vault-factory.js';
import {emptyDomain} from '../js/data/schema.js';
import {initialData as foundation} from '../js/data/foundation.js';
import {mergeWorkspace,inspectWorkspace,validateWorkspace,reconcileWorkspace} from '../js/data/workspace.js';
import {prepareWorkspaceMutation,prepareDomainMutation,commitDomainMutation,commitWorkspaceMutation,assertWorkspaceAppendOnly} from '../js/domain/mutation-boundary.js';
function random(seed){return()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
// Random leading digits, so that identity order differs from creation order.
function identities(next){let n=0;return()=>Math.floor(next()*2**32).toString(16).padStart(8,'0')+'-0000-4000-8000-'+(++n).toString(16).padStart(12,'0');}
const project=(id,title='Project')=>({entityType:'project',entityId:id,action:'create',values:{title,description:'',status:'active',priority:3,archived:false}});
const task=(id,projectId,values={})=>({entityType:'workItem',entityId:id,action:'create',values:{projectId,parentId:null,kind:'task',title:'Work',status:'todo',archived:false,required:true,acceptanceRequired:true,weight:1,progressMode:'manual',progress:0,orderKey:0,...values}});
const link=(id,predecessorId,successorId)=>({entityType:'dependency',entityId:id,action:'create',values:{predecessorId,successorId,type:'FS',lagDays:0,active:true,archived:false}});
const patch=(entityType,entityId,values)=>({entityType,entityId,action:'patch',values});
const code=(run,expected)=>assert.throws(run,e=>e.code===expected);
const domain=({__pwaSync,...rest})=>rest;
const sync=()=>({version:1,devices:{},deletions:{}});
function memory(){const m=new Map();return {get length(){return m.size;},key:i=>[...m.keys()][i]??null,getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),snapshot:()=>JSON.stringify([...m])};}
// Two devices with one conflict about the title of the same task.
function conflicted(){
 const id=identities(random(7)),A=id(),B=id(),p=id(),q=id(),t=id();
 const request=(actorId,kind,extra)=>({kind,input:{eventId:id(),actorId,recordedAt:1000,...extra}});
 const base=prepareWorkspaceMutation({...emptyDomain(),__pwaSync:sync()},request(A,'command',{effects:[project(p),project(q),task(t,p)]})).data;
 const left=request(A,'command',{effects:[patch('workItem',t,{title:'A'})]}),right=request(B,'command',{effects:[patch('workItem',t,{title:'B'})]});
 const merged={...mergeWorkspace(prepareWorkspaceMutation(base,left).data,prepareWorkspaceMutation(base,right).data),__pwaSync:sync()};
 return {id,A,B,p,q,t,request,base,left,right,merged};
}

test('every kind of request leaves the lists exactly as a merge does, so a sync without news changes nothing',()=>{
 const {id,A,q,request,left,merged}=conflicted();
 const loose=prepareWorkspaceMutation(merged,request(A,'independent',{effects:[patch('project',q,{description:'Loose'})]})).data;
 const chosen=prepareWorkspaceMutation(loose,request(A,'selection',{reason:'Choice',selectedEventIds:[left.input.eventId]})).data;
 let data=chosen;const all=[loose,chosen];
 for(let i=0;i<12;i++){
  data=prepareWorkspaceMutation(data,i%3?request(A,'command',{reason:'Reason',effects:[project(id())]}):{kind:'checkpoint',input:{id:id(),actorId:A,observedAt:2000+i}}).data;
  all.push(data);
 }
 assert.equal(data.checkpoints.length,4);
 for(const d of all){assert.deepEqual(d.__pwaSync,sync());assert.equal(JSON.stringify(domain(d)),JSON.stringify(mergeWorkspace(d,d)));}
 // The order really mattered in this fixture.
 assert.notDeepEqual(data.events.map(e=>e.eventId),[...data.events].sort((a,b)=>a.recordedAt-b.recordedAt||a.actorSeq-b.actorSeq).map(e=>e.eventId));
});

test('the same request again adds nothing, also later and during a conflict; the same identity with other content is refused',()=>{
 const {id,A,B,q,request,base,left,merged}=conflicted();
 const loose=request(A,'independent',{effects:[patch('project',q,{description:'Loose'})]}),withLoose=prepareWorkspaceMutation(merged,loose).data;
 const choice=request(A,'selection',{reason:'Choice',selectedEventIds:[left.input.eventId]}),settled=prepareWorkspaceMutation(withLoose,choice).data;
 const point={kind:'checkpoint',input:{id:id(),actorId:A,observedAt:2000}},observed=prepareWorkspaceMutation(settled,point).data;
 const last=prepareWorkspaceMutation(observed,request(A,'command',{reason:'Reason',effectiveDate:'2026-12-28',effects:[project(id())]})).data;
 for(const [data,asked] of [[merged,left],[withLoose,loose],[withLoose,left],[last,left],[last,loose],[last,choice],[last,point]]){
  const before=JSON.stringify(data),again=prepareWorkspaceMutation(data,asked);
  assert.equal(again.status,'repeated');assert.equal(JSON.stringify(again.data),before);assert.notEqual(again.data,data);
  assert.equal((again.event??again.checkpoint)[asked.kind==='checkpoint'?'id':'eventId'],asked.input.id??asked.input.eventId);
 }
 const change=(asked,input)=>({...asked,input:{...asked.input,...input}});
 const original=structuredClone(merged);
 code(()=>prepareDomainMutation(merged,left),'UNRESOLVED_CONFLICT');
 code(()=>prepareWorkspaceMutation(merged,change(left,{recordedAt:left.input.recordedAt+1})),'UNRESOLVED_CONFLICT');
 assert.deepEqual(merged,original);
 for(const other of [change(left,{recordedAt:1001}),change(left,{actorId:B}),change(left,{reason:'Added'}),change(left,{effects:[project(id())]}),change(left,{effects:[...left.input.effects,project(id())]})])
  code(()=>prepareWorkspaceMutation(last,other),'EVENT_ID_COLLISION');
 code(()=>prepareWorkspaceMutation(last,change(point,{observedAt:2001})),'CHECKPOINT_ID_COLLISION');
 // Stored as one kind, offered as another; or already in use as a checkpoint.
 code(()=>prepareWorkspaceMutation(last,{kind:'command',input:loose.input}),'EVENT_ID_COLLISION');
 code(()=>prepareWorkspaceMutation(last,change(left,{eventId:point.input.id})),'EVENT_ID_COLLISION');
 assert.equal(prepareDomainMutation(base,request(A,'command',{effects:[project(id())]})).status,'prepared');
});

test('an unknown, missing or misplaced field is refused instead of silently dropped',()=>{
 const {id,A,q,left,request,base,merged}=conflicted(),effects=[project(id())];
 for(const extra of [{efectiveDate:'2026-12-28'},{actorSeq:1},{parentEventIds:[]},{type:'command'},{independent:true}])
  code(()=>prepareWorkspaceMutation(base,request(A,'command',{effects,...extra})),'INVALID_MUTATION_REQUEST');
 code(()=>prepareWorkspaceMutation(base,request(A,'command',{})),'INVALID_MUTATION_REQUEST');
 code(()=>prepareWorkspaceMutation(merged,request(A,'independent',{effectiveDate:'2026-12-28',effects:[patch('project',q,{description:'x'})]})),'INVALID_MUTATION_REQUEST');
 code(()=>prepareWorkspaceMutation(merged,request(A,'selection',{reason:'Choice',selectedEventIds:[left.input.eventId],effects})),'INVALID_MUTATION_REQUEST');
 code(()=>prepareWorkspaceMutation(base,{kind:'checkpoint',input:{id:id(),actorId:A,observedAt:1,snapshot:[]}}),'INVALID_MUTATION_REQUEST');
 for(const wrong of [null,{},{kind:'command'},{kind:'command',input:null},{kind:'delete',input:{}},{kind:'toString',input:{}},{kind:'command',input:{},extra:1}])
  code(()=>prepareWorkspaceMutation(base,wrong),'INVALID_MUTATION_REQUEST');
});

test('replacing valid data by other valid data is refused when history is lost or rewritten, also during a conflict',()=>{
 const {A,id,request,base,merged}=conflicted();
 const known=prepareWorkspaceMutation(base,{kind:'checkpoint',input:{id:id(),actorId:A,observedAt:2000}}).data;
 for(const before of [known,merged]){
  const tip=before.events.find(e=>!before.events.some(x=>x.parentEventIds.includes(e.eventId)));
  const rewritten=structuredClone(before);rewritten.events.find(e=>e.actorSeq===1&&e.effects.length===3).effects[1].values.title='Rewritten';
  const shorter={...before,events:before.events.filter(e=>e!==tip),checkpoints:[]},empty={...emptyDomain(),__pwaSync:sync()};
  for(const after of [shorter,rewritten,empty]){
   if(after===rewritten)after.checkpoints=[];
   assert.equal(validateWorkspace(after),true,'valid on its own');code(()=>assertWorkspaceAppendOnly(before,after),'HISTORY_LOSS');
  }
  // The empty foundation is a valid payload too, but never a next state.
  assert.equal(validateWorkspace(foundation()),true);
  for(const after of [foundation(),null,undefined])code(()=>assertWorkspaceAppendOnly(before,after),'INVALID_MUTATION_SCHEMA');
  code(()=>assertWorkspaceAppendOnly(before,{...before,__pwaSync:{version:1,devices:{},deletions:{},extra:1}}),'INVALID_PAYLOAD');
  code(()=>assertWorkspaceAppendOnly(before,domain(before)),'CORE_METADATA_MUTATION');
  assert.doesNotThrow(()=>assertWorkspaceAppendOnly(before,before));
 }
 assert.doesNotThrow(()=>assertWorkspaceAppendOnly(base,prepareWorkspaceMutation(base,request(A,'command',{effects:[project(id())]})).data));
});

test('one invalid effect anywhere refuses the whole command; an encrypted vault stays byte for byte the same, also on a repeat',async()=>{
 const next=random(42),id=identities(next),pick=list=>list[Math.floor(next()*list.length)],storage=memory();
 const vault=createVault({storage,storagePrefix:'write-gate',kdfIterations:100000,validatePayload:validateWorkspace,reconcilePayload:reconcileWorkspace,restoreMode:'merge'});
 try{
  await vault.create('Synthetic write gate password',emptyDomain());
  const p=id(),q=id(),one=id(),two=id(),actorId=vault.getDeviceId();
  const request=effects=>({kind:'command',input:{eventId:id(),actorId,recordedAt:1000,effects}});
  const first=request([project(p),project(q),task(one,p),task(two,p),link(id(),one,two)]);await commitWorkspaceMutation(vault,first);
  const observe=()=>JSON.stringify([storage.snapshot(),vault.getData(),vault.getRevision(),vault.getSyncMeta(),vault.getStorageStatus()]);
  const invalid={
   UNKNOWN_ENTITY:()=>patch('project',id(),{title:'x'}),INVALID_PATCH:()=>pick([patch('project',p,{title:''}),patch('project',p,{unknown:1}),patch('workItem',one,{projectId:q}),patch('project',q,{archived:true}),patch('workItem',one,{weight:NaN})]),
   INVALID_REFERENCE:()=>task(id(),id()),CROSS_PROJECT_REFERENCE:()=>task(id(),q,{parentId:one,kind:'subtask'}),DEPENDENCY_CYCLE:()=>link(id(),two,one),DUPLICATE_EDGE:()=>link(id(),one,two),
   ARCHIVED_REFERENCE:()=>({entityType:'project',entityId:p,action:'archive'}),ENTITY_ID_COLLISION:()=>project(p),NOT_ARCHIVED:()=>({entityType:'project',entityId:q,action:'restore'}),
   DOUBLE_COUNT:()=>task(id(),p,{parentId:one,kind:'subtask'}),INVALID_DATES:()=>patch('project',p,{plannedStart:'2026-02-02',plannedFinish:'2026-01-01'}),INVALID_EFFECT:()=>({entityType:'project',entityId:q,action:'delete'})
  };
  const before=observe();
  for(const [expected,effect] of Object.entries(invalid))for(let i=0;i<5;i++){
   const effects=Array.from({length:Math.floor(next()*5)},()=>pick([()=>project(id()),()=>task(id(),p),()=>task(id(),q)])());
   effects.splice(Math.floor(next()*(effects.length+1)),0,effect());
   await assert.rejects(commitWorkspaceMutation(vault,request(effects)),e=>e.code===expected);assert.equal(observe(),before);
  }
  for(const commit of [commitWorkspaceMutation,commitDomainMutation]){assert.equal((await commit(vault,first)).status,'repeated');assert.equal(observe(),before);}
  assert.equal((await commitWorkspaceMutation(vault,request([project(id())]))).status,'prepared');assert.equal(vault.getData().events.length,2);
 }finally{await vault.dispose();}
});

test('a command is never half applied: merges, open conflicts and choices keep all of its effects or none',t=>{
 // Each command also creates two marks. Both are visible, or neither is.
 const mark=id=>({entityType:'category',entityId:id,action:'create',values:{name:'Mark',archived:false}});
 const count={commands:0,merges:0,choices:0,visible:0,hidden:0};
 for(let seed=1;seed<=120;seed++){
  const next=random(seed),id=identities(next),pick=list=>list[Math.floor(next()*list.length)];
  const actors=[id(),id(),id()].slice(0,2+seed%2),p=id(),items=[id(),id(),id()],marks=new Map();
  const request=(actorId,kind,extra)=>({kind,input:{eventId:id(),actorId,recordedAt:1000,...extra}});
  const base=prepareWorkspaceMutation(emptyDomain(),request(actors[0],'command',{effects:[project(p),...items.map(x=>task(x,p))]})).data;
  const device=new Map(actors.map(a=>[a,base]));
  const look=data=>{
   const view=inspectWorkspace(data),state=view.status==='known'?view.state:view.safeState;
   for(const {eventId} of data.events)if(marks.has(eventId)){const [a,b]=marks.get(eventId).map(x=>state.has(x));assert.equal(a,b,'half a command');count[a?'visible':'hidden']++;}
   return view;
  };
  const merge=(x,y)=>{const m=mergeWorkspace(x,y);assert.deepEqual(mergeWorkspace(y,x),m);assert.doesNotThrow(()=>assertWorkspaceAppendOnly(x,m));count.merges++;return m;};
  for(let step=0;step<12;step++){
   const actor=pick(actors),data=device.get(actor),view=look(data);
   if(view.status==='known'&&next()<.65){
    const pair=[id(),id()],touched=items.filter(()=>next()<.5);
    const effects=[mark(pair[0]),...(touched.length?touched:[items[0]]).map(x=>patch('workItem',x,pick([{title:'Title '+step},{status:pick(['doing','done'])},{title:'Other '+step,weight:step}]))),mark(pair[1])];
    const asked=request(actor,'command',{effects});device.set(actor,prepareWorkspaceMutation(data,asked).data);marks.set(asked.input.eventId,pair);count.commands++;
   }else if(view.status==='conflict'&&next()<.7){
    for(let attempt=0;attempt<12;attempt++){
     const selectedEventIds=[...new Set(view.conflicts.flatMap(c=>next()<.75?[pick(c.eventIds)]:c.eventIds.filter(()=>next()<.5)))].sort();
     let chosen;try{chosen=prepareWorkspaceMutation(data,request(actor,'selection',{reason:'Choice',selectedEventIds}));}catch(e){assert.ok(e.code,e);continue;}
     // A choice that carries only part of the chosen effects is no valid history.
     if(chosen.event.effects.length>1){const forged=structuredClone(chosen.data);forged.events.find(e=>e.eventId===chosen.event.eventId).effects.pop();assert.equal(validateWorkspace(forged),false);}
     device.set(actor,chosen.data);count.choices++;break;
    }
   }else{const other=pick(actors.filter(a=>a!==actor));device.set(actor,merge(data,device.get(other)));}
  }
  look([...device.values()].reduce(merge));
 }
 t.diagnostic(JSON.stringify(count));
 for(const [name,least] of Object.entries({commands:300,merges:300,choices:60,visible:1000,hidden:200}))assert.ok(count[name]>=least,name+' '+count[name]);
});
