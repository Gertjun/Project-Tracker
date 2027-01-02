// PT-D23: three fresh profile pairs. Gate each action separately on GitHub Actions.
import assert from 'node:assert/strict';
import {reference,id} from './fixtures/reference-volume.mjs';
import {instrumentApp,device,create,link,setSync,github0,settings,action,go,ready,close,
 maker,submit,command,retitle,reopen} from './fixtures/workspace-harness.mjs';

const rows=[];
const bytes=value=>Buffer.byteLength(JSON.stringify(value));


// Profile only the synchronous app callbacks in the two served test modules.
// No changes to the distribution, Core, callback arguments or return values.
instrumentApp((path,body)=>{
 if(!['js/config.js','js/app.js'].includes(path))return body;
 const config=path==='js/config.js';
 let source=body.toString();
 for(const name of config?['validatePayload','reconcilePayload']:['migrateWorkspace','mergeWorkspace']){
  const from=config?'  '+name+',':':'+name+',';
  assert.equal(source.split(from).length,2);
  source=source.replace(from,(config?'  '+name+':':':')+'profileCall('+name+'),');
 }
 return source+'\n'+profileCall.toString();
});
function profileCall(fn){
 return function(...args){
  const stats=globalThis.timings;
  if(!stats)return fn(...args);
  const start=performance.now();
  try{return fn(...args);}
  finally{
   const entry=stats[fn.name]??={calls:0,ms:0};
   entry.ms+=performance.now()-start;entry.calls++;
  }
 };
}

function mock(){
 const remote={...github0(),blobs:0,reads:0};
 remote.intercept=async({request,url,reply})=>{
  if(request.method()!=='GET')return false;
  const sha='s'+remote.serial;
  if(url.pathname.includes('/contents/')){
   remote.reads++;
   if(!remote.content)return false;
   await reply(200,{sha,encoding:'none',content:''});
   return true;
  }else if(url.pathname.endsWith('/git/blobs/'+sha)){
   remote.blobs++;
   await reply(200,{sha,encoding:'base64',content:remote.content});
   return true;
  }
  return false;
 };
 return remote;
}

async function measure(page,remote,round,stage){
 const reconnect=stage==='publish'||stage==='merge';
 if(!reconnect)await settings(page,'sync');
 const {puts,reads,blobs}=remote;
 // Reconnecting triggers real sync even with autoSync disabled. Start BEFORE
 // giving the browser network access. Other stages start at the manual click.
 const button=action(page,'settings-sync-now');
 if(!reconnect)await button.waitFor();
 await page.evaluate(()=>{
  globalThis.timings={};
  globalThis.started=performance.now();
 });
 if(reconnect)await page.context().setOffline(false);
 else await button.click();
 await page.getByRole('status').filter({hasText:/^Synchronisatie bevestigd\./}).waitFor();
 await go(page,'portfolio');await ready(page);
 const result=await page.evaluate(()=>{
  const ms=performance.now()-globalThis.started,callbacks=globalThis.timings;
  globalThis.timings=null;
  return {ms,callbacks,events:globalThis.probe.ctx.data.events.length};
 });
 const row={round,stage,...result,puts:remote.puts-puts,blobs:remote.blobs-blobs,
  encryptedBytes:Buffer.byteLength(remote.content,'base64')};
 console.log('SYNC_SAMPLE '+JSON.stringify(row));rows.push(row);
 assert.equal(remote.reads-reads,1);
 assert.equal(row.blobs,stage==='first'?0:1);
 assert.equal(row.events,stage==='first'?9998:stage==='publish'?9999:10000);
 if(['first','publish','merge'].includes(stage))assert.equal(row.puts,1);
 assert.ok(result.callbacks.validateWorkspace.calls>0);
 if(stage==='merge')assert.equal(result.callbacks.mergeWorkspace.calls,1);
}

const data=async page=>JSON.parse(await page.evaluate(()=>JSON.stringify(globalThis.probe.ctx.data)));
async function verify(page,expected){
 const actual=await data(page);
 assert.equal(actual.events.length,10000);
 assert.deepEqual(actual.events.slice().sort(byId),expected);
 const result=await page.evaluate(async()=>{
  const {inspectWorkspace}=await import('./js/data/workspace.js');
  const current=globalThis.probe.ctx.data,view=inspectWorkspace(current);
  return [view.status,view.conflicts.length,current.__pwaSync.deletions];
 });
 assert.deepEqual(result,['conflict',1,{}]);
}
const byId=(a,b)=>a.eventId.localeCompare(b.eventId);

async function trial(round){
 const start=performance.now(),remote=mock(),a=await device(remote),b=await device(remote);
 const A=a.page,B=b.page;
 try{
  for(const page of [A,B])page.setDefaultTimeout(180000);
  await create(A);await setSync(A,false);
  const events=reference().events.slice(0,9998);
  events.at(-1).effects=[{entityType:'workItem',entityId:id(9,'d'),action:'archive'}];
  await A.evaluate(async json=>{
   await globalThis.probe.ctx.update(d=>({...d,events:JSON.parse(json)}));
  },JSON.stringify(events));
  await measure(A,remote,round,'first');
  await link(B);
  assert.notEqual(await maker(A),await maker(B));
  for(const [d,title] of [[a,'Offline A'],[b,'Offline B']]){
   await d.context.setOffline(true);
   assert.deepEqual(await submit(d.page,command(retitle(id(5,'d'),title))),['committed']);
   assert.equal(await d.page.evaluate(()=>navigator.onLine),false);
  }
  const left=await data(A),right=await data(B);
  const delta=d=>d.events.filter(e=>e.actorId!==events[0].actorId);
  assert.equal(delta(left).length,1);assert.equal(delta(right).length,1);
  const expected=[...events,...delta(left),...delta(right)].sort(byId);
  assert.equal(new Set(expected.map(e=>e.eventId)).size,10000);
  const before=remote.reads;
  const exchangeStart=performance.now();
  await measure(A,remote,round,'publish');
  console.log('SYNC_PREP '+JSON.stringify({round,wallMs:performance.now()-start,
   historyBytes:bytes(expected),browser:A.context().browser().version()}));
  await measure(B,remote,round,'merge');
  assert.equal(remote.reads,before+2);
  await verify(B,expected);
  await measure(A,remote,round,'readback');
  console.log('SYNC_EXCHANGE '+JSON.stringify({round,ms:performance.now()-exchangeStart}));
  await verify(A,expected);
  if(round===1){
   await measure(B,remote,round,'unchanged-B');
   await measure(A,remote,round,'unchanged-A');
  }
  for(const d of [a,b]){
   await d.context.setOffline(true);
   await reopen(d.page);await verify(d.page,expected);assert.deepEqual(d.errors,[]);
  }
  console.log('SYNC_VERIFIED '+round);
 }finally{await a.context.close();await b.context.close();}
}
try{
 for(let round=1;round<=3;round++)await trial(round);
 for(const stage of ['first','publish','merge','readback']){
  const values=rows.filter(r=>r.stage===stage).map(r=>r.ms).sort((a,b)=>a-b);
  const [min,median,max]=values;
  console.log('SYNC_DIAGNOSTIC '+JSON.stringify({stage,min,median,max,range:max-min,
   above10000ms:values.filter(ms=>ms>10000).length}));
 }
 const required=['first','publish','merge','readback'];
 for(let round=1;round<=3;round++){
  const stages=round===1?[...required,'unchanged-B','unchanged-A']:required;
  assert.deepEqual(rows.filter(r=>r.round===round).map(r=>r.stage),stages);
 }
 assert.equal(rows.length,14);
 assert.ok(rows.every(r=>Number.isFinite(r.ms)&&r.ms>0));
 const exceeded=rows.filter(r=>r.ms>10000).map(({round,stage,ms})=>({round,stage,ms}));
 console.log('SYNC_LIMIT '+JSON.stringify({actions:rows.length,exceeded}));
 if(process.env.GITHUB_ACTIONS==='true')assert.deepEqual(exceeded,[],'PT-D23: actie langer dan 10.000 ms');
}finally{await close();}
