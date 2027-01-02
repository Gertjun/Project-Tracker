// Actual pinned Core crypto, vault and synchronization; absolutely no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createVault,PayloadValidationError} from '../js/core/vault-factory.js';
import {createSync,UpdateRequiredError} from '../js/core/sync-factory.js';
import {decryptJSON,encryptJSON} from '../js/core/crypto.js';
import {emptyDomain} from '../js/data/schema.js';
import {initialData as foundation,validatePayload as oldValidator,reconcilePayload as oldReconcile,merge as oldMerge,migrate as oldMigrate} from '../js/data/foundation.js';
import {validateCandidate,migrateCandidate,mergeCandidate,reconcileCandidate,summarizeCandidateRestore} from '../js/data/candidate.js';
import {inspectWorkspace,validateWorkspace,migrateWorkspace,mergeWorkspace,reconcileWorkspace,summarizeWorkspaceRestore} from '../js/data/workspace.js';
import {commitDomainMutation,prepareDomainMutation,commitWorkspaceMutation} from '../js/domain/mutation-boundary.js';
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
function makeWorkspace(storage,storagePrefix){return createVault({storage,storagePrefix,kdfIterations:100000,validatePayload:validateWorkspace,reconcilePayload:reconcileWorkspace,restoreMode:'merge',summarizeRestore:summarizeWorkspaceRestore});}
function mockRemote({largeFiles=false}={}){
 let remote=null,serial=0,puts=0,gets=0,blobGets=0,missingBlob=false,failNext=false,offline=false;
 return {
 get remote(){return structuredClone(remote);},get puts(){return puts;},get gets(){return gets;},get blobGets(){return blobGets;},
 missingBlob(value){missingBlob=value;},
 failOnce(){failNext=true;},offline(value){offline=value;},inject(envelope){remote={sha:'synthetic-'+(++serial),envelope:structuredClone(envelope)};},
 async fetch(url,options){
  const base='https://api.github.com/repos/fixture-only/never-a-real-repository';
  assert.equal(options.headers.Authorization,'Bearer synthetic-only');
  if(offline)throw Error('offline fixture');
  if(largeFiles&&url.startsWith(base+'/git/blobs/')){
    assert.equal(options.method,'GET');assert.equal(url,base+'/git/blobs/'+remote?.sha);blobGets++;
    return missingBlob?new Response(null,{status:404}):Response.json({sha:remote.sha,encoding:'base64',content:Buffer.from(JSON.stringify(remote.envelope)).toString('base64')});
  }
  assert.equal(url,base+'/contents/synthetic.json'+(options.method==='GET'?'?ref=main':''));
  if(options.method==='GET'){
    gets++;
    if(!remote)return new Response(null,{status:404});
    const bytes=Buffer.from(JSON.stringify(remote.envelope));
    return Response.json(largeFiles&&bytes.length>1048576?{sha:remote.sha,encoding:'none',content:'',size:bytes.length}:{sha:remote.sha,encoding:'base64',content:bytes.toString('base64')});
  }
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
async function fixture(name,run,workspace=false){
 const factory=workspace?makeWorkspace:make;
 const sa=memory(),sb=memory(),a=factory(sa,name+'-a'),b=factory(sb,name+'-b'),remote=mockRemote(),nativeFetch=globalThis.fetch;
 const syncOptions=workspace?{...opts,merge:mergeWorkspace,migrate:migrateWorkspace}:opts;
 globalThis.fetch=remote.fetch.bind(remote);
 try{
  await a.create(password,emptyDomain());await append(a,1,[create(p),create(q)]);
  const syncA=createSync({vault:a,appName:'Synthetic schema 2'}),syncB=createSync({vault:b,appName:'Synthetic schema 2'});
  await syncA.syncNow(syncOptions);
  await b.importEnvelopeWithKey(remote.remote.envelope,a.getDataKey(),{syncMeta:{sha:remote.remote.sha,dirty:false}});
  assert.notEqual(a.getDeviceId(),b.getDeviceId());
  await syncB.syncNow(syncOptions);await syncA.syncNow(syncOptions);await syncB.syncNow(syncOptions);
  await run({a,b,sa,sb,remote,syncA,syncB,syncOptions});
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

const workspaceRequest=(v,kind,n,fields)=>commitWorkspaceMutation(v,{kind,input:{eventId:id(n),actorId:v.getDeviceId(),recordedAt:1000+n,reason:'Synthetic explicit decision',...fields}});
test('isolated encrypted workspace retains conflicts, independent writes, rival resolutions and explicit review across two clients',async()=>fixture('workspace-conflict',async({a,b,sa,sb,remote,syncA,syncB,syncOptions})=>{
 await append(a,2,[patch(p,{title:'Left private title'})]);
 await commitDomainMutation(a,{kind:'checkpoint',input:{id:id(300),actorId:a.getDeviceId(),observedAt:5000}});
 await append(b,3,[patch(p,{title:'Right private title'})]);
 await syncA.syncNow(syncOptions);await syncB.syncNow(syncOptions);await syncA.syncNow(syncOptions);
 for(const v of [a,b]){
  assert.deepEqual(ids(v),[id(1),id(2),id(3)]);
  const out=projectHistory(v.getData().events);
  assert.equal(out.status,'conflict');assert.equal(out.state,null);
  assert.equal(validateWorkspace(v.getData()),true);assert.equal(validateCandidate(v.getData()),false);
 }
 const before=sa.snapshot(),rev=a.getRevision();
 await assert.rejects(append(a,4,[patch(p,{title:'Blind overwrite'})]),e=>e.code==='UNRESOLVED_CONFLICT');
 await assert.rejects(workspaceRequest(a,'independent',4,{effects:[patch(p,{title:'Forbidden'})]}),e=>e.code==='UNSAFE_CONFLICT_WRITE');
 assert.equal(sa.snapshot(),before);assert.equal(a.getRevision(),rev);
 await workspaceRequest(a,'independent',4,{effects:[patch(q,{description:'Independent private note'})]});
 await syncA.syncNow(syncOptions);await syncB.syncNow(syncOptions);
 assert.equal(inspectWorkspace(b.getData()).safeState.get(q).fields.description,'Independent private note');
 await workspaceRequest(a,'selection',5,{selectedEventIds:[id(2)]});
 await workspaceRequest(b,'selection',6,{selectedEventIds:[id(3)]});
 await syncA.syncNow(syncOptions);await syncB.syncNow(syncOptions);await syncA.syncNow(syncOptions);
 assert.equal(projectHistory(a.getData().events).conflict.type,'concurrent-resolution');
 assert.deepEqual(ids(a),[1,2,3,4,5,6].map(id));assert.deepEqual(ids(b),ids(a));
 a.lock();await a.unlockWithPassword(password);
 assert.equal(projectHistory(a.getData().events).status,'conflict');
 await workspaceRequest(a,'selection',7,{selectedEventIds:[id(6)]});
 await syncA.syncNow(syncOptions);await syncB.syncNow(syncOptions);
 assert.deepEqual(ids(b),[1,2,3,4,5,6,7].map(id));
 assert.equal(projection(b).get(p).fields.title,'Right private title');
 assert.equal(projection(b).get(q).fields.description,'Independent private note');
 assert.equal(observationAt(b.getData().events,b.getData().checkpoints,5000).snapshot.find(x=>x.id===p).fields.title,'Left private title');
 assert.equal(Object.keys(b.getData().__pwaSync.deletions).length,0);
 assert.ok(!JSON.stringify(remote.remote.envelope).includes('private title'));assert.ok(!sa.snapshot().includes('private note'));assert.ok(!sb.snapshot().includes('private title'));
},true));
test('isolated workspace cross-key restore preview discloses conflicts, cancel is read-only, force preserves remote-only event',async()=>fixture('workspace-restore',async({a,b,sa,remote,syncA,syncB,syncOptions})=>{
 const backup=makeWorkspace(memory(),'workspace-restore-backup');
 try{
  const prior=a.getData();
  const incoming=appendCommand(prior,{eventId:id(10),actorId:id(110),recordedAt:1010,effects:[patch(p,{title:'Backup private title'})]}).data;
  await backup.create(backupPassword,appendCheckpoint(incoming,{id:id(310),actorId:id(110),observedAt:4500}).data);
  await append(a,2,[patch(p,{title:'Local private title'})]);
  await append(b,3,[patch(q,{description:'Remote only note'})]);await syncB.syncNow(syncOptions);
  const bytes=sa.snapshot(),rev=a.getRevision(),puts=remote.puts,wrap=a.getEnvelope().wrappedKey;
  const preview=await a.prepareRestorePreview(backup.getEnvelope(),backupPassword);
  assert.equal(preview.sameKey,false);
  assert.equal(preview.summary.find(x=>x.label==='Conflicten waarover je een keuze maakt').value,1);
  assert.equal(preview.summary.find(x=>x.label==='Wijzigingen die verdwijnen').value,0);
  assert.ok(!JSON.stringify(preview.summary).includes('private title'));
  assert.equal(sa.snapshot(),bytes);assert.equal(a.getRevision(),rev);assert.equal(remote.puts,puts);
  a.cancelRestorePreview(preview);await assert.rejects(a.commitRestorePreview(preview));assert.equal(sa.snapshot(),bytes);
  await a.commitRestorePreview(await a.prepareRestorePreview(backup.getEnvelope(),backupPassword));
  assert.equal(projectHistory(a.getData().events).status,'conflict');
  await syncA.syncNow(syncOptions);await syncB.syncNow(syncOptions);
  assert.deepEqual(ids(a),[1,2,3,10].map(id));assert.deepEqual(ids(b),ids(a));
  assert.equal(inspectWorkspace(b.getData()).safeState.get(q).fields.description,'Remote only note');
  assert.equal(a.getData().checkpoints.length,1);assert.deepEqual(a.getEnvelope().wrappedKey,wrap);
  await workspaceRequest(a,'selection',11,{selectedEventIds:[id(10)]});
  await syncA.syncNow(syncOptions);await syncB.syncNow(syncOptions);
  assert.equal(projection(b).get(p).fields.title,'Backup private title');
  assert.equal(projection(b).get(q).fields.description,'Remote only note');
  a.lock();await assert.rejects(a.unlockWithPassword(backupPassword));await a.unlockWithPassword(password);
 }finally{await backup.dispose();}
},true));
test('workspace refuses corrupt remote history even if another valid conflict exists',async()=>fixture('workspace-corrupt',async({a,b,sa,remote,syncA,syncB,syncOptions})=>{
 const base=a.getData();
 await append(a,2,[patch(p,{title:'Left'})]);await append(b,3,[patch(p,{title:'Right'})]);
 await syncA.syncNow(syncOptions);await syncB.syncNow(syncOptions);await syncA.syncNow(syncOptions);
 const corrupt=structuredClone(a.getData());
 const invalid=appendCommand(base,{eventId:id(4),actorId:id(110),recordedAt:1004,effects:[patch(q,{title:'Valid before forgery'})]}).event;
 invalid.effects[0].values={plannedStart:'2026-12-31',plannedFinish:'2026-12-01'};corrupt.events.push(invalid);
 assert.equal(validateWorkspace(corrupt),false);
 const envelope={...a.getEnvelope(),payload:await encryptJSON(corrupt,a.getDataKey())};
 remote.inject(envelope);
 const bytes=sa.snapshot(),rev=a.getRevision(),puts=remote.puts;
 await assert.rejects(syncA.syncNow(syncOptions));
 assert.equal(sa.snapshot(),bytes);assert.equal(a.getRevision(),rev);assert.equal(remote.puts,puts);
 assert.deepEqual(ids(a),[id(1),id(2),id(3)]);
 assert.equal(projectHistory(a.getData().events).status,'conflict');
},true));

test('encrypted workspace merges offline causal chain after other device resolves; subsequent overlap remains conflict',async()=>fixture('workspace-late-chain',async({a,b,sa,sb,remote,syncA,syncB,syncOptions})=>{
 await append(a,2,[patch(p,{title:'Resolved left'})]);await append(b,3,[patch(p,{title:'Original right'})]);
 await syncB.syncNow(syncOptions);await syncA.syncNow(syncOptions);
 assert.equal(inspectWorkspace(a.getData()).status,'conflict');
 await workspaceRequest(a,'selection',4,{selectedEventIds:[id(2)]});
 await syncA.syncNow(syncOptions);
 // B has not downloaded the resolution or A's earlier conflicting command.
 assert.deepEqual(ids(b),[id(1),id(3)]);
 await append(b,5,[patch(q,{title:'Offline first title'})]);
 await commitDomainMutation(b,{kind:'checkpoint',input:{id:id(320),actorId:b.getDeviceId(),observedAt:6000}});
 await append(b,6,[patch(q,{description:'Offline second note'})]);
 await append(b,7,[patch(q,{title:'Offline third title'})]);
 const original=structuredClone(b.getData().events.find(e=>e.eventId===id(7)));
 await syncB.syncNow(syncOptions);await syncA.syncNow(syncOptions);
 assert.deepEqual(ids(a),[1,2,3,4,5,6,7].map(id));assert.deepEqual(ids(b),ids(a));
 assert.equal(projection(a).get(p).fields.title,'Resolved left');
 assert.equal(projection(b).get(q).fields.title,'Offline third title');
 assert.equal(projection(a).get(q).fields.description,'Offline second note');
 assert.deepEqual(a.getData().events.find(e=>e.eventId===id(7)),original);
 const snapshot=observationAt(a.getData().events,a.getData().checkpoints,6000).snapshot;
 assert.equal(snapshot.find(r=>r.id===p).fields.title,'Original right');
 assert.equal(snapshot.find(r=>r.id===q).fields.title,'Offline first title');
 await append(a,8,[patch(q,{title:'Current A'})]);await append(b,9,[patch(q,{title:'Current B'})]);
 await syncA.syncNow(syncOptions);await syncB.syncNow(syncOptions);await syncA.syncNow(syncOptions);
 assert.equal(inspectWorkspace(a.getData()).status,'conflict');
 assert.deepEqual(inspectWorkspace(b.getData()).conflicts[0].eventIds,[id(8),id(9)]);
 await workspaceRequest(b,'selection',10,{selectedEventIds:[id(9)]});
 await syncB.syncNow(syncOptions);await syncA.syncNow(syncOptions);
 assert.deepEqual(ids(a),[1,2,3,4,5,6,7,8,9,10].map(id));assert.deepEqual(ids(b),ids(a));
 assert.equal(projection(a).get(q).fields.title,'Current B');
 assert.equal(projection(b).get(q).fields.description,'Offline second note');
 assert.ok(!JSON.stringify(remote.remote.envelope).includes('Offline second note'));
 assert.ok(!sa.snapshot().includes('Offline second note'));assert.ok(!sb.snapshot().includes('Offline second note'));
},true));

test('actor identity survives restore, reset/import creates a new actor without reusing sequence numbers',async()=>fixture('workspace-actor-reset',async({a,b,sb,remote,syncA,syncB,syncOptions})=>{
 const oldA=a.getDeviceId(),oldB=b.getDeviceId();
 await append(a,2,[patch(p,{description:'First A change'})]);
 await append(b,3,[patch(q,{description:'First B change'})]);
 await syncA.syncNow(syncOptions);await syncB.syncNow(syncOptions);await syncA.syncNow(syncOptions);
 const before=structuredClone(b.getData().events.find(e=>e.eventId===id(3)));
 assert.equal(before.actorId,oldB);assert.equal(before.actorSeq,1);
 const backup=makeWorkspace(memory(),'actor-restore-backup');
 try{
  await backup.create(backupPassword,appendCommand(emptyDomain(),{eventId:id(10),actorId:id(110),recordedAt:1000,effects:[create(id(210))]}).data);
  await a.commitRestorePreview(await a.prepareRestorePreview(backup.getEnvelope(),backupPassword));
  assert.equal(a.getDeviceId(),oldA);
  await append(a,4,[patch(p,{description:'After restore'})]);
  assert.equal(a.getData().events.find(e=>e.eventId===id(4)).actorSeq,3);
  await syncA.syncNow(syncOptions);await syncB.syncNow(syncOptions);
 }finally{await backup.dispose();}
 await b.reset();assert.equal(b.isUnlocked(),false);
 await b.importEnvelopeWithKey(remote.remote.envelope,a.getDataKey(),{syncMeta:{sha:remote.remote.sha,dirty:false}});
 const newB=b.getDeviceId();assert.notEqual(newB,oldB);assert.notEqual(newB,oldA);
 assert.deepEqual(b.getData().events.find(e=>e.eventId===id(3)),before);
 const bytes=sb.snapshot(),rev=b.getRevision(),puts=remote.puts;
 await assert.rejects(commitWorkspaceMutation(b,{kind:'command',input:{eventId:id(5),actorId:oldB,recordedAt:1005,effects:[patch(q,{title:'Stale actor'})]}}),e=>e.code==='INVALID_MUTATION_ACTOR');
 assert.equal(sb.snapshot(),bytes);assert.equal(b.getRevision(),rev);assert.equal(remote.puts,puts);
 await append(b,5,[patch(q,{title:'New installation'})]);
 const newEvent=b.getData().events.find(e=>e.eventId===id(5));
 assert.equal(newEvent.actorId,newB);assert.equal(newEvent.actorSeq,1);
 await syncB.syncNow(syncOptions);await syncA.syncNow(syncOptions);
 assert.deepEqual(ids(a),[1,2,3,4,5,10].map(id));assert.deepEqual(ids(b),ids(a));
 assert.deepEqual(a.getData().events.find(e=>e.eventId===id(3)),before);
},true));
test('cloned actor with divergent offline commands is rejected without overwriting either encrypted history',async()=>fixture('workspace-actor-clone',async({a,b,sa,sb,remote,syncA,syncB,syncOptions})=>{
 // Deliberately reproduce a copied browser profile in synthetic storage.
 // No production profile is accessed, no automatic actor rewrite.
 const copied=a.getDeviceId();sb.setItem('workspace-actor-clone-b:device-id',copied);
 assert.equal(b.getDeviceId(),copied);
 await append(a,2,[patch(p,{description:'Original branch'})]);
 await append(b,3,[patch(q,{description:'Cloned branch'})]);
 const left=a.getData().events.find(e=>e.eventId===id(2)),right=b.getData().events.find(e=>e.eventId===id(3));
 assert.equal(left.actorId,right.actorId);assert.equal(left.actorSeq,right.actorSeq);
 await syncA.syncNow(syncOptions);
 const local=sb.snapshot(),rev=b.getRevision(),puts=remote.puts,remoteBefore=remote.remote;
 await assert.rejects(syncB.syncNow(syncOptions));
 assert.equal(sb.snapshot(),local);assert.equal(b.getRevision(),rev);assert.equal(remote.puts,puts);
 assert.deepEqual(remote.remote,remoteBefore);
 assert.deepEqual(ids(a),[id(1),id(2)]);assert.deepEqual(ids(b),[id(1),id(3)]);
 const recovered=await b.createRecoveryEnvelope();
 assert.deepEqual((await decryptJSON(recovered.payload,b.getDataKey())).events.find(e=>e.eventId===id(3)),right);
 assert.ok(!JSON.stringify(recovered).includes('Cloned branch'));
},true));

test('large encrypted domain history uses Contents metadata and blob fallback, retries SHA conflicts and fails closed on missing blob',async t=>{
 const sa=memory(),sb=memory(),a=makeWorkspace(sa,'large-remote-a'),b=makeWorkspace(sb,'large-remote-b');
 const remote=mockRemote({largeFiles:true}),nativeFetch=globalThis.fetch;
 const syncOptions={...opts,merge:mergeWorkspace,migrate:migrateWorkspace};
 globalThis.fetch=remote.fetch.bind(remote);
 try{
  // Build one deterministic valid history as a synthetic import fixture.
  // Never create a live network request or use actual browser storage.
  const actor=id(110),events=[];
  for(let n=1;n<=3600;n++){
   const effect=n===1?create(p):n===2?create(q):patch(n%2?p:q,{description:'Synthetic historical note '+n+' '+('z'.repeat(140))});
   events.push({eventId:id(n),actorId:actor,actorSeq:n,parentEventIds:n===1?[]:[id(n-1)],eventVersion:1,recordedAt:1000+n,type:'command',effects:[effect]});
  }
  const original={...emptyDomain(),events};
  assert.equal(validateWorkspace(original),true);
  await a.create(password,original);
  const syncA=createSync({vault:a,appName:'Synthetic large history'}),syncB=createSync({vault:b,appName:'Synthetic large history'});
  await syncA.syncNow(syncOptions);
  const envelopeBytes=Buffer.byteLength(JSON.stringify(remote.remote.envelope));
  assert.ok(envelopeBytes>1048576);
  await b.importEnvelopeWithKey(remote.remote.envelope,a.getDataKey(),{syncMeta:{sha:remote.remote.sha,dirty:false}});
  const before=remote.blobGets;
  await append(a,3601,[patch(p,{title:'Large remote A'})]);
  await append(b,3602,[patch(q,{title:'Large remote B'})]);
  await syncA.syncNow(syncOptions);
  remote.failOnce();await syncB.syncNow(syncOptions);await syncA.syncNow(syncOptions);
  assert.ok(remote.blobGets>before);
  assert.deepEqual(ids(a),ids(b));assert.equal(ids(a).length,3602);
  assert.equal(projection(a).get(p).fields.title,'Large remote A');
  assert.equal(projection(b).get(q).fields.title,'Large remote B');
  const persisted=await decryptJSON(remote.remote.envelope.payload,a.getDataKey());
  assert.equal(persisted.events.length,3602);
  assert.deepEqual(persisted.events.filter(e=>e.actorId===actor),original.events);
  const bytes=sb.snapshot(),rev=b.getRevision(),puts=remote.puts,remoteBefore=remote.remote;
  remote.missingBlob(true);
  await assert.rejects(syncB.syncNow(syncOptions));
  assert.equal(sb.snapshot(),bytes);assert.equal(b.getRevision(),rev);assert.equal(remote.puts,puts);assert.deepEqual(remote.remote,remoteBefore);
  remote.missingBlob(false);await syncB.syncNow(syncOptions);
  assert.deepEqual(ids(b),ids(a));
  assert.ok(!JSON.stringify(remote.remote.envelope).includes('Synthetic historical note'));
  t.diagnostic('LARGE_REMOTE '+JSON.stringify({events:persisted.events.length,envelopeBytes,blobGets:remote.blobGets}));
 }finally{globalThis.fetch=nativeFetch;await a.dispose();await b.dispose();}
});
