// Diagnostic workload, not a platform benchmark or a release threshold.
import test from 'node:test';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {projectHistory} from '../js/history/resolution.js';
import {indexEvents,unionEvents} from '../js/history/causality.js';
import {projectUncontested} from '../js/history/projection.js';
import {emptyDomain,equal} from '../js/data/schema.js';
import {inspectConflicts} from '../js/history/conflicts.js';
import {createReplay,emptyState,applyEffects} from '../js/domain/state.js';
import {createCheckpoint,assertCheckpoint,assertCheckpoints,projectAndAssertCheckpoints} from '../js/history/checkpoints.js';
import {validateCandidate} from '../js/data/candidate.js';
const id=n=>'d0000000-0000-4000-8000-'+n.toString(16).padStart(12,'0');
function fixture(count,projects){
 const actorId=id(100000),events=[];
 for(let n=1;n<=count;n++){
  const entityId=id(200000+((n-1)%projects));
  const effect=n<=projects?{entityType:'project',entityId,action:'create',values:{title:'Synthetic '+n,description:'',status:'active',priority:3,archived:false}}:
    {entityType:'project',entityId,action:'patch',values:{description:'Synthetic revision '+n}};
  events.push({eventId:id(n),actorId,actorSeq:n,parentEventIds:n===1?[]:[id(n-1)],eventVersion:1,recordedAt:1000+n,type:'command',effects:[effect]});
 }
 return {...emptyDomain(),events};
}
test('diagnostic replay measurements for 100, 1000 and 10000 linear events, no timing threshold',t=>{
 for(const count of [100,1000,10000]){
  const data=fixture(count,10),a=performance.now(),index=indexEvents(data.events),b=performance.now(),out=projectHistory(data.events),c=performance.now();
  assert.equal(index.order.length,count);assert.equal(out.status,'known');assert.equal(out.state.size,10);
  assert.equal(validateCandidate(data),true);const d=performance.now();
  t.diagnostic('PERF '+JSON.stringify({events:count,projects:10,bytes:Buffer.byteLength(JSON.stringify(data)),indexMs:Math.round(b-a),replayMs:Math.round(c-b),validationMs:Math.round(d-c)}));
 }
});
test('formerly blocked 2100 same-entity writes and 10000 writes remain intact; work limit still enforced',t=>{
 for(const count of [2100,10000]){
  const data=fixture(count,1),start=performance.now(),p=projectHistory(data.events);
  assert.equal(p.status,'known');assert.equal(p.state.size,1);
  assert.equal([...p.state.values()][0].fields.description,'Synthetic revision '+count);
  assert.equal(data.events.length,count);assert.equal(validateCandidate(data),true);
  t.diagnostic('PERF_HOT '+JSON.stringify({events:count,ms:Math.round(performance.now()-start)}));
  assert.throws(()=>projectUncontested(data.events,{workLimit:count-1}),e=>e.code==='REPLAY_LIMIT');
 }
});

test('private replay snapshots detached; failed atomic transition preserves previous state',()=>{
 const fixtureData=fixture(3,1),replay=createReplay(),first=fixtureData.events[0].effects;
 replay.apply(first);const before=replay.snapshot(),other=replay.snapshot();
 before.values().next().value.fields.title='Tampered snapshot';
 assert.equal(other.values().next().value.fields.title,'Synthetic 1');
 assert.equal(replay.snapshot().values().next().value.fields.title,'Synthetic 1');
 assert.throws(()=>replay.apply([{...first[0],entityId:id(300001)},{...first[0],action:'patch',values:{title:''}}]));
 assert.deepEqual(replay.snapshot(),other);
 for(const e of fixtureData.events.slice(1))replay.apply(e.effects);
 assert.deepEqual(replay.snapshot(),fixtureData.events.reduce((state,e)=>applyEffects(state,e.effects),emptyState()));
});
test('long common history with two genuine concurrent tips remains validated within existing conflict budget',t=>{
 const d=fixture(10000,10),last=d.events.at(-1),entityId=id(200000);
 const branch=(n,actorId,title)=>({...last,eventId:id(n),actorId,actorSeq:1,parentEventIds:[last.eventId],effects:[{entityType:'project',entityId,action:'patch',values:{title}}]});
 const a=branch(11000,id(100001),'A'),b=branch(11001,id(100002),'B'),events=[...d.events,a,b],start=performance.now();
 const result=inspectConflicts(events);
 assert.equal(result.status,'conflict');assert.deepEqual(result.conflicts[0].eventIds,[a.eventId,b.eventId]);
 assert.equal(result.safeState.size,9);assert.equal(events.length,10002);
 t.diagnostic('PERF_BRANCH '+JSON.stringify({events:events.length,ms:Math.round(performance.now()-start)}));
 const forged=structuredClone(events);forged.at(-1).effects[0].values={plannedStart:'2026-12-31',plannedFinish:'2026-12-01'};
 assert.throws(()=>inspectConflicts(forged),e=>e.code==='INVALID_DATES');
});
function referenceEvents(){
 const actorId=id(100000),events=[];
 for(let n=1;n<=10000;n++){
  let effect;
  if(n<=10)effect={entityType:'project',entityId:id(200000+n),action:'create',values:{title:'Project '+n,description:'',status:'active',priority:3,archived:false}};
  else if(n<=1010)effect={entityType:'workItem',entityId:id(300000+n-11),action:'create',values:{projectId:id(200001+((n-11)%10)),parentId:null,kind:'task',title:'Work '+n,status:'todo',archived:false,required:true,acceptanceRequired:false,weight:1,progressMode:'manual',progress:0,orderKey:n}};
  else effect={entityType:'workItem',entityId:id(300000+((n-1011)%1000)),action:'patch',values:{title:'Revision '+n}};
  events.push({eventId:id(n),actorId,actorSeq:n,parentEventIds:n===1?[]:[id(n-1)],eventVersion:1,recordedAt:1000+n,type:'command',effects:[effect]});
 }
 return events;
}
test('reference-size fixture: 10 projects, 1000 work items, 10000 events and checkpoint',t=>{
 const events=referenceEvents(),actorId=id(100000);
 const start=performance.now(),p=projectHistory(events),replayed=performance.now();
 assert.equal(p.status,'known');assert.equal(p.state.size,1010);
 assert.equal(p.state.get(id(300989)).fields.title,'Revision 10000');
 const cp=createCheckpoint(events,{id:id(400000),actorId,observedAt:12000});
 assertCheckpoint(events,cp);
 const end=performance.now();
 t.diagnostic('PERF_REFERENCE '+JSON.stringify({events:events.length,projects:10,items:1000,checkpoints:1,bytes:Buffer.byteLength(JSON.stringify({...emptyDomain(),events,checkpoints:[cp]})),replayMs:Math.round(replayed-start),checkpointCreateVerifyMs:Math.round(end-replayed)}));
});

test('branched reference-size history preserves conflicts, safe subset and original checkpoint',t=>{
 const events=referenceEvents(),last=events.at(-1),actorId=id(100000);
 const branch=(n,actor,seq,parent,entityId,values)=>({eventId:id(n),actorId:actor,actorSeq:seq,parentEventIds:[parent],eventVersion:1,recordedAt:1000+n,type:'command',effects:[{entityType:'workItem',entityId,action:'patch',values}]});
 const target=id(300989),other=id(300988),a=id(100001),b=id(100002);
 const left=branch(11000,a,1,last.eventId,target,{title:'Left branch'});
 const right=branch(11001,b,1,last.eventId,target,{title:'Right branch'});
 const dependent=branch(11002,a,2,left.eventId,target,{description:'Dependent left note'});
 const independent=branch(11003,b,2,right.eventId,other,{title:'Other item'});
 const cp=createCheckpoint(events,{id:id(400001),actorId,observedAt:12000});
 const joined=[...events,left,right,dependent,independent];
 const start=performance.now(),out=inspectConflicts(joined),after=performance.now();
 assert.equal(out.status,'conflict');
 assert.ok(out.conflicts.some(c=>c.eventIds.includes(left.eventId)&&c.eventIds.includes(right.eventId)));
 assert.equal(out.safeState.has(target),false);
 assert.ok(out.blockedEventIds.includes(dependent.eventId));
 // The last edit observes the blocked right branch, so it too must not
 // be silently applied merely because it targets another work item.
 assert.ok(out.blockedEventIds.includes(independent.eventId));
 assertCheckpoint(joined,cp);
 const end=performance.now();
 const reversed=inspectConflicts([...joined].reverse());
 assert.deepEqual(reversed.conflicts,out.conflicts);
 assert.deepEqual(reversed.blockedEventIds,out.blockedEventIds);
 assert.deepEqual(reversed.safeState,out.safeState);
 t.diagnostic('PERF_REFERENCE_BRANCH '+JSON.stringify({events:joined.length,projects:10,items:1000,conflicts:out.conflicts.length,blocked:out.blockedEventIds.length,safeEntities:out.safeState.size,inspectMs:Math.round(after-start),checkpointVerifyMs:Math.round(end-after)}));
});
test('stress diagnostic 100000 linear events on ten projects, no interactive time threshold',t=>{
 const d=fixture(100000,10),start=performance.now(),idx=indexEvents(d.events),indexed=performance.now();
 const out=projectHistory(d.events),end=performance.now();
 assert.equal(idx.order.length,100000);assert.equal(out.status,'known');assert.equal(out.state.size,10);
 assert.equal(out.state.get(id(200009)).fields.description,'Synthetic revision 100000');
 t.diagnostic('PERF_STRESS_LINEAR '+JSON.stringify({events:d.events.length,projects:10,indexMs:Math.round(indexed-start),replayMs:Math.round(end-indexed),bytes:Buffer.byteLength(JSON.stringify(d)),heapUsedBytes:process.memoryUsage().heapUsed}));
});

test('stress diagnostic 100000 events, 10000 work items and a verified checkpoint',t=>{
 const actorId=id(500000),events=[],items=10000,projects=10,count=100000;
 for(let n=1;n<=count;n++){
  let effects;
  if(n<=projects)effects=[{entityType:'project',entityId:id(200000+n),action:'create',values:{title:'Stress project '+n,description:'',status:'active',priority:3,archived:false}}];
  else if(n<=110)effects=Array.from({length:100},(_,k)=>{
   const j=(n-11)*100+k;
   return {entityType:'workItem',entityId:id(300000+j),action:'create',values:{projectId:id(200001+j%projects),parentId:null,kind:'task',title:'Stress item '+j,status:'todo',archived:false,required:true,acceptanceRequired:false,weight:1,progressMode:'manual',progress:0,orderKey:j+1}};
  });
  else effects=[{entityType:'workItem',entityId:id(300000+(n-111)%items),action:'patch',values:{title:'Stress revision '+n}}];
  events.push({eventId:id(n),actorId,actorSeq:n,parentEventIds:n===1?[]:[id(n-1)],eventVersion:1,recordedAt:1000+n,type:'command',effects});
 }
 const start=performance.now(),p=projectHistory(events),replayed=performance.now();
 assert.equal(p.status,'known');assert.equal(p.state.size,projects+items);
 assert.equal(p.state.get(id(300000+(count-111)%items)).fields.title,'Stress revision '+count);
 assert.equal(p.state.get(id(300000)).fields.title,'Stress revision 90111');
 const cp=createCheckpoint(events,{id:id(600000),actorId,observedAt:200000});
 assert.equal(cp.snapshot.length,projects+items);
 const data={...emptyDomain(),events,checkpoints:[cp]};
 assert.equal(validateCandidate(data),true);
 const end=performance.now();
 assert.equal(validateCandidate({...data,events:[...events,events.at(-1)]}),false);
 t.diagnostic('PERF_STRESS_DOMAIN '+JSON.stringify({events:count,projects,items,checkpoints:1,creationBatch:100,bytes:Buffer.byteLength(JSON.stringify(data)),replayMs:Math.round(replayed-start),checkpointAndValidationMs:Math.round(end-replayed),heapUsedBytes:process.memoryUsage().heapUsed}));
});

test('private text-only staging is atomic and equivalent to full validation across multiple records',()=>{
 const {events}=fixture(2,2),replay=createReplay();
 for(const event of events)replay.apply(event.effects);
 const before=replay.snapshot();
 const patch=(n,values)=>({entityType:'project',entityId:id(200000+n),action:'patch',values});
 const good=[patch(0,{title:'Changed A'}),patch(1,{description:'Changed B'})];
 for(const invalid of [[good[0],patch(1,{title:''})],[good[0],patch(2,{title:'Missing'})],[good[0],patch(0,{title:'Duplicate'})]]){
  assert.throws(()=>replay.apply(invalid));assert.deepEqual(replay.snapshot(),before);
 }
 replay.apply(good);const expected=applyEffects(before,good);
 good[0].values.title='Caller changed';
 assert.deepEqual(replay.snapshot(),expected);
 const mixed=[patch(0,{title:'Mixed'}),patch(1,{plannedStart:'2026-12-31',plannedFinish:'2026-12-01'})];
 assert.throws(()=>replay.apply(mixed));assert.deepEqual(replay.snapshot(),expected);
 const snapshot=replay.snapshot();snapshot.get(id(200000)).fields.title='Detached';
 assert.deepEqual(replay.snapshot(),expected);
});

test('bounded checkpoint row comparison agrees with canonical JSON equality and rejects sparse or forged snapshots',()=>{
 const {events}=fixture(12,3);
 const cp=createCheckpoint(events,{id:id(700000),actorId:id(100000),observedAt:12345});
 const reordered=value=>Array.isArray(value)?value.map(reordered):value&&typeof value==='object'?
  Object.fromEntries(Object.entries(value).reverse().map(([k,v])=>[k,reordered(v)])):value;
 const missing=structuredClone(cp);missing.snapshot.pop();
 const extra=structuredClone(cp);extra.snapshot.push(structuredClone(extra.snapshot.at(-1)));
 const swapped=structuredClone(cp);[swapped.snapshot[0],swapped.snapshot[2]]=[swapped.snapshot[2],swapped.snapshot[0]];
 const first=structuredClone(cp);first.snapshot[0].fields.title='Forged first';
 const last=structuredClone(cp);last.snapshot.at(-1).fields.description='Forged last';
 const added=structuredClone(cp);added.snapshot.at(-1).fields.unexpected=true;
 const hole=structuredClone(cp);delete hole.snapshot[1];
 for(const candidate of [cp,reordered(cp),missing,extra,swapped,first,last,added,hole]){
  const reference=equal(cp,candidate);
  if(reference)assert.doesNotThrow(()=>assertCheckpoint(events,candidate));
  else assert.throws(()=>assertCheckpoint(events,candidate),e=>e.code==='CHECKPOINT_MISMATCH');
 }
 assert.equal(equal(cp,reordered(cp)),true);
 assert.equal(equal(cp,last),false);
 assert.equal(cp.snapshot.length,3);
 assert.doesNotThrow(()=>assertCheckpoint(events,cp));
});

test('full frontier replay reuse preserves independent verification of every observation',()=>{
 const data=fixture(12,3),events=data.events,actorId=id(100000);
 const historical=createCheckpoint(events.slice(0,6),{id:id(710000),actorId,observedAt:1007});
 const current=createCheckpoint(events,{id:id(710001),actorId,observedAt:1020});
 const other={...structuredClone(current),id:id(710002),observedAt:1021};
 const oldState=structuredClone(current);oldState.snapshot=structuredClone(historical.snapshot);
 const forged=structuredClone(other);forged.snapshot.at(-1).fields.description='Forged';
 const historicalForgery={...structuredClone(historical),snapshot:structuredClone(current.snapshot)};
 const nonmax={...structuredClone(current),frontier:[events[0].eventId,events.at(-1).eventId].sort()};
 const unknown={...structuredClone(current),frontier:[id(999999)]};
 const reference=(events,checkpoints)=>{const p=projectHistory(events);assertCheckpoints(events,checkpoints);return p;};
 const compare=(events,checkpoints)=>{
  let old,code;try{old=reference(events,checkpoints);}catch(e){code=e.code;assert.ok(code);}
  if(code)assert.throws(()=>projectAndAssertCheckpoints(events,checkpoints),e=>e.code===code);
  else assert.deepEqual(projectAndAssertCheckpoints(events,checkpoints),old);
 };
 for(const cps of [[historical,current,other],[other,historical,current],[current,forged],[oldState],[historicalForgery],[nonmax],[unknown],[current,current]])compare(events,cps);
 assert.equal(validateCandidate({...data,checkpoints:[historical,current,other]}),true);
 assert.equal(validateCandidate({...data,checkpoints:[historical,current,forged]}),false);
 compare([...events].reverse(),[historical,current]);
 const branch=(n,actor,title)=>({...events.at(-1),eventId:id(n),actorId:id(actor),actorSeq:1,parentEventIds:[events.at(-1).eventId],effects:[{entityType:'project',entityId:id(200000),action:'patch',values:{title}}]});
 const a=branch(10001,100001,'Left'),b=branch(10002,100002,'Right'),conflicted=[...events,a,b];
 compare(conflicted,[historical,current]);
 const unresolved={...structuredClone(current),frontier:[a.eventId,b.eventId]};
 compare(conflicted,[unresolved]);
 const exposed=projectAndAssertCheckpoints(events,[current]);exposed.state.values().next().value.fields.title='Caller mutated';
 compare(events,[current]);
});
