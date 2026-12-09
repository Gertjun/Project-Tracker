import test from 'node:test';
import assert from 'node:assert/strict';
import {initialData as foundation,validatePayload as oldValidator} from '../js/data/foundation.js';
import {emptyDomain,canonicalString} from '../js/data/schema.js';
import {appendCommand} from '../js/domain/commands.js';
import {appendCheckpoint,assertCheckpoints,observationAt} from '../js/history/checkpoints.js';
import {assertDraft,validateCandidate,migrateCandidate,mergeCandidate,unionCandidate,reconcileCandidate,candidateMutationTimestamp,summarizeCandidateRestore} from '../js/data/candidate.js';
const id=n=>'30000000-0000-4000-8000-'+n.toString(16).padStart(12,'0');
const actorA=id(100),actorB=id(101),project=id(200);
const create={entityType:'project',entityId:project,action:'create',values:{title:'Original',description:'',status:'active',priority:3,archived:false}};
const edit=values=>({entityType:'project',entityId:project,action:'patch',values});
const add=(d,n,actorId,effects)=>appendCommand(d,{eventId:id(n),actorId,recordedAt:1000+n,effects}).data;
const observe=(d,n,actorId,observedAt)=>appendCheckpoint(d,{id:id(n),actorId,observedAt}).data;
const base=add(emptyDomain(),1,actorA,[create]);
test('strict foundation migration keeps Core metadata, no invented history; old version rejects schema 2',()=>{
 const old={...foundation(),__pwaSync:{version:1,devices:{},deletions:{}}},next=migrateCandidate(old);
 assert.equal(next.schema,2);assert.equal(next.stage,'domain');assert.equal(next.events.length,0);
 assert.equal(next.checkpoints.length,0);assert.deepEqual(next.__pwaSync,old.__pwaSync);
 assert.notEqual(next.__pwaSync,old.__pwaSync);assert.equal(oldValidator(next),false);assert.equal(validateCandidate(next),true);
 assert.equal(validateCandidate({schema:1,items:[]}),false);assert.equal(validateCandidate({...next,schema:3}),false);
 assert.equal(candidateMutationTimestamp(next),null);assert.deepEqual(migrateCandidate(next),next);
});
test('checkpoint identity and historical observations survive commands and all union paths',()=>{
 const observed=observe(base,300,actorA,1100),left=add(observed,2,actorA,[edit({title:'Left'})]);
 const right=observe(add(base,3,actorB,[edit({description:'Right'})]),301,actorB,1200);
 const merged=mergeCandidate(left,right);
 assert.equal(merged.events.length,3);assert.equal(merged.checkpoints.length,2);
 for(const operation of ['restore','download','force'])assert.deepEqual(reconcileCandidate(left,right,{operation}),merged);
 assert.deepEqual(mergeCandidate(right,left),merged);assert.deepEqual(mergeCandidate(merged,merged),merged);
 assert.deepEqual(mergeCandidate(mergeCandidate(left,right),observed),mergeCandidate(left,mergeCandidate(right,observed)));
 const x=observationAt(merged.events,merged.checkpoints,1100);
 assert.equal(x.snapshot[0].fields.title,'Original');assert.equal(x.eventsOutsideObservation,2);assert.equal(x.globalComplete,false);
 assert.equal(candidateMutationTimestamp(merged),1003);
});
test('checkpoint collision, forged snapshot, unknown frontier and foreign deletion ledger fail closed',()=>{
 const a=observe(base,300,actorA,1100);
 assert.throws(()=>observe(a,300,actorA,1200),e=>e.code==='CHECKPOINT_ID_COLLISION');
 const b=observe(base,300,actorB,1101);
 assert.throws(()=>mergeCandidate(a,b),e=>e.code==='CHECKPOINT_ID_COLLISION');
 const bad=structuredClone(a);bad.checkpoints[0].snapshot[0].fields.title='Fake';
 assert.equal(validateCandidate(bad),false);
 const dup=structuredClone(a);dup.checkpoints.push(dup.checkpoints[0]);assert.equal(validateCandidate(dup),false);
 const missing=structuredClone(a);missing.checkpoints[0].frontier=[id(999)];assert.equal(validateCandidate(missing),false);
 assert.equal(validateCandidate({...a,__pwaSync:{version:1,devices:{},deletions:{'events:x':1}}}),false);
 assert.throws(()=>add(a,300,actorA,[edit({title:'Collision'})]),e=>e.code==='EVENT_ID_COLLISION');
});
test('different observations at same instant are ambiguous; never interpolate',()=>{
 const a=observe(base,300,actorA,1100),b=observe(add(base,2,actorB,[edit({title:'Changed'})]),301,actorB,1100);
 const merged=mergeCandidate(a,b);
 assert.deepEqual(observationAt(merged.events,merged.checkpoints,1100),{status:'unknown',reason:'AMBIGUOUS_OBSERVATION'});
 assert.deepEqual(observationAt(merged.events,merged.checkpoints,1101),{status:'unknown',reason:'NO_OBSERVATION'});
});
test('conflicted union is an uninstalled draft retaining all immutable commands',()=>{
 const a=add(base,2,actorA,[edit({title:'A'})]),b=add(base,3,actorB,[edit({title:'B'})]);
 const before=canonicalString(a),draft=unionCandidate(a,b);
 assert.equal(draft.projection.status,'conflict');assert.equal(draft.data.events.length,3);
 assert.equal(validateCandidate(draft.data),false);
 assert.throws(()=>mergeCandidate(a,b),e=>e.code==='UNRESOLVED_CONFLICT');assert.equal(canonicalString(a),before);
});
test('safe summary counts exact conflict-free union without exposing content',()=>{
 const a=add(base,2,actorA,[edit({title:'Private fixture A'})]),b=add(base,3,actorB,[edit({description:'Private fixture B'})]);
 const merged=mergeCandidate(a,b),rows=summarizeCandidateRestore(a,b,merged);
 assert.equal(rows.find(r=>r.label==='Aanvullende events uit back-up').value,1);
 assert.equal(rows.find(r=>r.label==='Dubbele events').value,1);
 assert.equal(rows.find(r=>r.label==='Verloren bestaande events').value,0);
 assert.ok(!JSON.stringify(rows).includes('Private fixture'));
 assert.throws(()=>summarizeCandidateRestore(a,b,a),e=>e.code==='HISTORY_LOSS');
});

test('valid conflicting drafts form associative commutative idempotent unions without installation',()=>{
 const a=observe(add(base,2,actorA,[edit({title:'A'})]),300,actorA,1100);
 const b=observe(add(base,3,actorB,[edit({title:'B'})]),301,actorB,1200);
 const c=add(base,4,id(102),[edit({title:'C'})]);
 const ab=unionCandidate(a,b),bc=unionCandidate(b,c);
 const left=unionCandidate(ab.data,c),right=unionCandidate(a,bc.data);
 assert.deepEqual(left,right);
 assert.deepEqual(unionCandidate(c,ab.data),left);
 assert.deepEqual(unionCandidate(left.data,left.data),left);
 assert.equal(left.data.events.length,4);assert.equal(left.data.checkpoints.length,2);
 assert.deepEqual(left.projection.conflicts[0].eventIds,[id(2),id(3),id(4)]);
 assert.equal(assertDraft(left.data).status,'conflict');
 assert.equal(validateCandidate(left.data),false);
 assert.throws(()=>mergeCandidate(left.data,c),e=>e.code==='UNRESOLVED_CONFLICT');
 for(const operation of ['restore','download','force'])assert.throws(()=>reconcileCandidate(a,left.data,{operation}),e=>e.code==='UNRESOLVED_CONFLICT');
 assert.equal(observationAt(left.data.events,left.data.checkpoints,1100).snapshot[0].fields.title,'A');
});
test('invalid branch after a genuine conflict is not accepted as a valid detached draft',()=>{
 const a=add(base,2,actorA,[edit({title:'A'})]),b=add(base,3,actorB,[edit({title:'B'})]);
 const d=unionCandidate(a,b).data,good=add(base,4,id(102),[edit({description:'C'})]);
 const bad=structuredClone(d);
 const forged=structuredClone(good.events.at(-1));forged.effects[0].values={plannedStart:'2026-12-31',plannedFinish:'2026-12-01'};
 bad.events.push(forged);
 assert.throws(()=>assertDraft(bad),e=>e.code==='INVALID_DATES');
 assert.throws(()=>unionCandidate(bad,a),e=>e.code==='INVALID_DATES');
 const corrupt=structuredClone(d);corrupt.events[0].recordedAt++;
 assert.throws(()=>unionCandidate(corrupt,a),e=>e.code==='EVENT_ID_COLLISION');
 assert.equal(d.events.length,3);
});

test('WP2.1 full candidate admission rejects incompatible and malformed envelopes',()=>{
 const old=foundation(),domain=emptyDomain();
 for(const bad of [
  {...old,appId:'foreign'},{...old,events:[]},{...domain,appId:'foreign'},{...domain,schema:3},
  {...domain,projectionVersion:2},{...domain,events:[null]},{...domain,checkpoints:[null]},
  {...domain,events:Array(1)},{...domain,checkpoints:Array(1)},
  {...domain,__pwaSync:{version:2,devices:{},deletions:{}}},
  {...domain,__pwaSync:{version:1,devices:{},deletions:{'events:x':1}}},
  {...domain,__pwaSync:{version:1,devices:{constructor:{createdAt:0,acknowledged:{}}},deletions:{}}},
  {...domain,unknown:{}}
 ]){
  assert.equal(validateCandidate(bad),false);
  assert.throws(()=>migrateCandidate(bad));
 }
 const supported={...domain,__pwaSync:{version:1,devices:{'synthetic-device':{createdAt:0,lastSeenAt:1,acknowledged:{}}},deletions:{}}};
 assert.equal(validateCandidate(supported),true);assert.deepEqual(migrateCandidate(supported),supported);
});
