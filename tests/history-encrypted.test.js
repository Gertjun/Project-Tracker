// Actual pinned Core crypto, vault and synchronization; absolutely no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createVault,PayloadValidationError} from '../js/core/vault-factory.js';
import {createSync,UpdateRequiredError} from '../js/core/sync-factory.js';
import {decryptJSON,encryptJSON} from '../js/core/crypto.js';
import {emptyDomain} from '../js/data/schema.js';
import {initialData as foundation,validatePayload as oldValidator,reconcilePayload as oldReconcile,merge as oldMerge,migrate as oldMigrate} from '../js/data/foundation.js';
import {validateCandidate,migrateCandidate,mergeCandidate,reconcileCandidate,summarizeCandidateRestore} from '../js/data/candidate.js';
import {commitDomainMutation,prepareDomainMutation} from '../js/domain/mutation-boundary.js';
import {appendCommand} from '../js/domain/commands.js';
import {appendCheckpoint,observationAt} from '../js/history/checkpoints.js';
import {projectHistory} from '../js/history/resolution.js';
const password='Synthetic schema two password',backupPassword='Synthetic different backup password';
const settings={owner:'fixture-only',repo:'never-a-real-repository',branch:'main',path:'synthetic.json',token:'synthetic-only'};
const opts={settings,merge:mergeCandidate,migrate:migrateCandidate,schemaVersion:2};
const id=n=>'b0000000-0000-4000-8000-'+n.toString(16).padStart(12,'0');
const p=id(200),q=id(201);
const create=i=>({entityType:'project',entityId:i,action:'create',values:{title:'Synthetic record',description:'',status:'active',priority:3,archived:false}});
const patch=(i,values)=>({entityType:'project',entityId:i,action:'patch',values});
function memory(){
 const m=new Map();let failing=null;
 return {get length(){return m.size},key:i=>[...m.keys()][i]??null,getItem:k=>m.get(k)??null,
 setItem(k,v){if(k===failing)throw Error('synthetic quota');m.set(k,String(v));},removeItem:k=>m.delete(k),snapshot:()=>JSON.stringify([...m]),fail:k=>{failing=k;}};
}
function make(storage,storagePrefix){return createVault({storage,storagePrefix,kdfIterations:100000,validatePayload:validateCandidate,reconcilePayload:reconcileCandidate,restoreMode:'merge',summarizeRestore:summarizeCandidateRestore});}
function mockRemote(){
 let remote=null,serial=0,puts=0,gets=0,failNext=false,offline=false;
 return {
 get remote(){return structuredClone(remote);},get puts(){return puts;},get gets(){return gets;},
 failOnce(){failNext=true;},offline(value){offline=value;},inject(envelope){remote={sha:'synthetic-'+(++serial),envelope:structuredClone(envelope)};},
 async fetch(url,options){
  assert.equal(url,'https://api.github.com/repos/fixture-only/never-a-real-repository/contents/synthetic.json'+(options.method==='GET'?'?ref=main':''));
  assert.equal(options.headers.Authorization,'Bearer synthetic-only');
  if(offline)throw Error('offline fixture');
  if(options.method==='GET'){gets++;return remote?Response.json({sha:remote.sha,encoding:'base64',content:Buffer.from(JSON.stringify(remote.envelope)).toString('base64')}):new Response(null,{status:404});}
  assert.equal(options.method,'PUT');puts++;
  const body=JSON.parse(options.body);assert.equal(body.branch,'main');
  if(failNext){failNext=false;return new Response(null,{status:409});}
  if((body.sha??null)!==(remote?.sha??null))return new Response(null,{status:409});
  const envelope=JSON.parse(Buffer.from(body.content,'base64').toString('utf8'));
  remote={sha:'synthetic-'+(++serial),envelope};return Response.json({content:{sha:remote.sha}});
 }
 };
}
const append=async(v,n,effects)=>{
 return (await commitDomainMutation(v,{kind:'command',input:{eventId:id(n),actorId:v.getDeviceId(),recordedAt:1000+n,effects}})).data;
};
const projection=v=>projectHistory(v.getData().events).state;
const ids=v=>v.getData().events.map(e=>e.eventId).sort();
async function fixture(name,run){
 const sa=memory(),sb=memory(),a=make(sa,name+'-a'),b=make(sb,name+'-b'),remote=mockRemote(),nativeFetch=globalThis.fetch;
 globalThis.fetch=remote.fetch.bind(remote);
 try{
  await a.create(password,emptyDomain());await append(a,1,[create(p),create(q)]);
  const syncA=createSync({vault:a,appName:'Synthetic schema 2'}),syncB=createSync({vault:b,appName:'Synthetic schema 2'});
  await syncA.syncNow(opts);
  await b.importEnvelopeWithKey(remote.remote.envelope,a.getDataKey(),{syncMeta:{sha:remote.remote.sha,dirty:false}});
  assert.notEqual(a.getDeviceId(),b.getDeviceId());
  await syncB.syncNow(opts);await syncA.syncNow(opts);await syncB.syncNow(opts);
  await run({a,b,sa,sb,remote,syncA,syncB});
 }finally{globalThis.fetch=nativeFetch;sa.fail(null);sb.fail(null);await a.dispose();await b.dispose();}
}
test('two actual encrypted clients: offline commands, dirty merge, clean download, SHA retry and preserved archive history',async()=>fixture('domain-sync',async({a,b,sa,sb,remote,syncA,syncB})=>{
 const old=a.getEnvelope().wrappedKey;
 remote.offline(true);await append(a,2,[patch(p,{description:'Synthetic A offline'})]);
 await append(b,3,[patch(q,{priority:5})]);await assert.rejects(syncA.syncNow(opts),/Geen verbinding/);
 remote.offline(false);await syncA.syncNow(opts);
 assert.equal(await syncB.syncNow(opts),'merged');
 assert.equal(await syncA.syncNow(opts),'downloaded');
 assert.deepEqual(ids(a),[id(1),id(2),id(3)]);assert.deepEqual(ids(a),ids(b));
 assert.equal(projection(a).get(p).fields.description,'Synthetic A offline');assert.equal(projection(a).get(q).fields.priority,5);
 assert.equal(a.getData().__pwaSync.deletions&&Object.keys(a.getData().__pwaSync.deletions).length,0);
 const checkpoint=appendCheckpoint(a.getData(),{id:id(300),actorId:a.getDeviceId(),observedAt:5000}).data;
 await a.setData(checkpoint);await append(a,4,[{entityType:'project',entityId:p,action:'archive'}]);
 remote.failOnce();await syncA.syncNow(opts);await syncB.syncNow(opts);
 assert.equal(projection(b).get(p).fields.archived,true);assert.equal(ids(b).length,4);
 assert.equal(observationAt(b.getData().events,b.getData().checkpoints,5000).snapshot.find(x=>x.id===p).fields.archived,false);
 assert.equal(Object.keys(b.getData().__pwaSync.deletions).length,0);
 assert.deepEqual(a.getEnvelope().wrappedKey,old);
 assert.ok(!JSON.stringify(remote.remote.envelope).includes('Synthetic A offline'));
 assert.ok(!sa.snapshot().includes('Synthetic A offline'));assert.ok(!sb.snapshot().includes('Synthetic A offline'));
 const decrypted=await decryptJSON(remote.remote.envelope.payload,a.getDataKey());assert.equal(decrypted.events.length,4);
 a.lock();await a.unlockWithPassword(password);assert.deepEqual(ids(a),ids(b));
}));
test('actual cross-key preview and force sync preserve remote-only event, active password and checkpoint',async()=>fixture('domain-restore',async({a,b,sa,remote,syncA,syncB})=>{
 const backup=make(memory(),'domain-restore-backup');
 try{
  const backupBase=appendCommand(emptyDomain(),{eventId:id(10),actorId:id(110),recordedAt:900,effects:[create(id(210))]}).data;
  const observed=appendCheckpoint(backupBase,{id:id(310),actorId:id(110),observedAt:4500}).data;
  await backup.create(backupPassword,observed);
  await append(b,2,[patch(q,{description:'Remote only'})]);await syncB.syncNow(opts);
  const bytes=sa.snapshot(),rev=a.getRevision(),wrap=a.getEnvelope().wrappedKey,puts=remote.puts;
  const first=await a.prepareRestorePreview(backup.getEnvelope(),backupPassword);
  assert.equal(first.sameKey,false);assert.equal(first.summary.find(x=>x.label==='Aanvullende events uit back-up').value,1);
  assert.equal(sa.snapshot(),bytes);assert.equal(remote.puts,puts);assert.equal(a.getRevision(),rev);
  assert.equal(a.cancelRestorePreview(first),true);await assert.rejects(a.commitRestorePreview(first));assert.equal(sa.snapshot(),bytes);
  const next=await a.prepareRestorePreview(backup.getEnvelope(),backupPassword);await a.commitRestorePreview(next);
  assert.deepEqual(ids(a),[id(1),id(10)]);
  assert.equal(await syncA.syncNow(opts),'restored');await syncB.syncNow(opts);
  assert.deepEqual(ids(a),[id(1),id(2),id(10)]);assert.deepEqual(ids(b),ids(a));
  assert.equal(projection(a).get(q).fields.description,'Remote only');
  assert.deepEqual(a.getEnvelope().wrappedKey,wrap);assert.equal(a.getData().checkpoints.length,1);
  a.lock();await assert.rejects(a.unlockWithPassword(backupPassword));await a.unlockWithPassword(password);
  assert.equal(projection(a).has(id(210)),true);
 }finally{await backup.dispose();}
}));
test('unresolved sync and restore conflict do not install or upload; old client rejects schema 2',async()=>fixture('domain-conflict',async({a,b,sb,remote,syncA,syncB})=>{
 await append(a,2,[patch(p,{title:'A'})]);await append(b,3,[patch(p,{title:'B'})]);
 await syncA.syncNow(opts);
 const before=sb.snapshot(),rev=b.getRevision(),puts=remote.puts;
 await assert.rejects(syncB.syncNow(opts));assert.equal(sb.snapshot(),before);assert.equal(b.getRevision(),rev);assert.equal(remote.puts,puts);
 await assert.rejects(b.prepareRestorePreview(a.getEnvelope(),password),PayloadValidationError);
 assert.equal(sb.snapshot(),before);assert.equal(remote.puts,puts);assert.deepEqual(ids(b),[id(1),id(3)]);
 const oldStore=memory(),old=createVault({storage:oldStore,storagePrefix:'domain-old',kdfIterations:100000,validatePayload:oldValidator,reconcilePayload:oldReconcile,restoreMode:'merge'});
 try{
  // Legacy client can open only its own valid schema-1 payload encrypted by the shared data key.
  const oldEnvelope={...a.getEnvelope(),payload:await encryptJSON(foundation(),a.getDataKey())};
  await old.importEnvelopeWithKey(oldEnvelope,a.getDataKey(),{syncMeta:{sha:'legacy',dirty:false}});
  const oldBefore=oldStore.snapshot(),oldRev=old.getRevision();
  await assert.rejects(createSync({vault:old,appName:'Synthetic legacy'}).syncNow({settings,merge:oldMerge,migrate:oldMigrate,schemaVersion:1}),error=>error instanceof PayloadValidationError||error instanceof UpdateRequiredError);
  assert.equal(oldStore.snapshot(),oldBefore);assert.equal(old.getRevision(),oldRev);assert.equal(remote.puts,puts);
 }finally{await old.dispose();}
}));
test('foundation upgrade and interrupted domain persistence are retryable, no new event invented',async()=>{
 const storage=memory(),v=make(storage,'domain-migration');
 try{
  await v.create(password,foundation());await v.setData(migrateCandidate(v.getData()));
  assert.equal(v.getData().schema,2);assert.equal(v.getData().events.length,0);
  const next=appendCommand(v.getData(),{eventId:id(1),actorId:v.getDeviceId(),recordedAt:1001,effects:[create(p)]}).data;
  storage.fail(v.KEYS.vault);await assert.rejects(v.setData(next));
  assert.equal(v.getStorageStatus().pending,true);assert.deepEqual(ids(v),[id(1)]);
  storage.fail(null);await v.retryFlush();assert.equal(v.getStorageStatus().pending,false);
  v.lock();await v.unlockWithPassword(password);assert.deepEqual(ids(v),[id(1)]);
  const corrupt=structuredClone(v.getData());corrupt.events[0].actorSeq=2;
  const before=storage.snapshot(),rev=v.getRevision();await assert.rejects(v.setData(corrupt),PayloadValidationError);
  assert.equal(storage.snapshot(),before);assert.equal(v.getRevision(),rev);
 }finally{storage.fail(null);await v.dispose();}
});

test('PT-D14 stale guarded update after encrypted sync rejects without writes and preserves remote-only event',async()=>fixture('domain-stale-write',async({a,b,sa,remote,syncA,syncB})=>{
 const handle=a.beginDataUpdate();
 const request={kind:'command',input:{eventId:id(3),actorId:a.getDeviceId(),recordedAt:1003,effects:[patch(p,{description:'Prepared local change'})]}};
 const stale=prepareDomainMutation(handle.data,request).data;
 await append(b,2,[patch(q,{description:'Received while mutator awaits'})]);await syncB.syncNow(opts);await syncA.syncNow(opts);
 assert.deepEqual(ids(a),[id(1),id(2)]);
 assert.equal(validateCandidate(stale),true);
 const before=sa.snapshot(),rev=a.getRevision(),puts=remote.puts;
 await assert.rejects(a.commitDataUpdate(handle,stale),e=>e.name==='StaleDataUpdateError');
 assert.equal(sa.snapshot(),before);assert.equal(a.getRevision(),rev);assert.equal(remote.puts,puts);
 assert.deepEqual(ids(a),[id(1),id(2)]);
 assert.equal(projection(a).get(q).fields.description,'Received while mutator awaits');
 await assert.rejects(a.commitDataUpdate(handle,stale),e=>e.name==='StaleDataUpdateError');
 await commitDomainMutation(a,request);
 await syncA.syncNow(opts);await syncB.syncNow(opts);
 assert.deepEqual(ids(a),[id(1),id(2),id(3)]);assert.deepEqual(ids(b),ids(a));
 const remoteData=await decryptJSON(remote.remote.envelope.payload,a.getDataKey());
 assert.deepEqual(remoteData.events.map(e=>e.eventId).sort(),[id(1),id(2),id(3)]);
 assert.equal(projection(b).get(p).fields.description,'Prepared local change');
}));
test('guarded domain adapter rejects foreign actor and malformed request without writes',async()=>fixture('domain-actor',async({a,sa,remote})=>{
 const before=sa.snapshot(),rev=a.getRevision(),puts=remote.puts;
 const request={kind:'command',input:{eventId:id(2),actorId:id(999),recordedAt:1002,effects:[patch(p,{title:'Foreign actor'})]}};
 await assert.rejects(commitDomainMutation(a,request),e=>e.code==='INVALID_MUTATION_ACTOR');
 await assert.rejects(commitDomainMutation(a,{kind:'replace',input:{actorId:a.getDeviceId()}}),e=>e.code==='INVALID_MUTATION_REQUEST');
 assert.equal(sa.snapshot(),before);assert.equal(a.getRevision(),rev);assert.equal(remote.puts,puts);assert.deepEqual(ids(a),[id(1)]);
}));
