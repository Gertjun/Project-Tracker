import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyDomain} from '../js/data/schema.js';
import {appendCommand} from '../js/domain/commands.js';
import {projectUncontested} from '../js/history/projection.js';
import {unionEvents} from '../js/history/causality.js';
import {createCheckpoint,assertCheckpoint,assertCheckpoints,observationAt} from '../js/history/checkpoints.js';
const id=n=>'20000000-0000-4000-8000-'+n.toString(16).padStart(12,'0');
const p=id(200),a=id(201),b=id(202),actorA=id(100),actorB=id(101);
const create=(entityType,entityId,values)=>({entityType,entityId,action:'create',values});
const patch=(entityType,entityId,values)=>({entityType,entityId,action:'patch',values});
const project=create('project',p,{title:'Original',description:'',status:'active',priority:3,archived:false});
const item=i=>create('workItem',i,{projectId:p,parentId:null,kind:'task',title:'Item',status:'todo',archived:false,required:true,acceptanceRequired:false,weight:1,progressMode:'manual',progress:0,orderKey:0});
const dep=(n,x,y)=>create('dependency',id(n),{predecessorId:x,successorId:y,type:'FS',lagDays:0,active:true,archived:false});
const add=(data,n,actorId,effects)=>appendCommand(data,{eventId:id(n),actorId,recordedAt:1000-n,effects}).data;
const base=add(emptyDomain(),1,actorA,[project,item(a),item(b)]);
test('commands derive actor sequence and frontier; failed command leaves source untouched',()=>{
 const next=add(base,2,actorA,[patch('project',p,{title:'Changed'})]);
 assert.equal(next.events[1].actorSeq,2);assert.deepEqual(next.events[1].parentEventIds,[id(1)]);
 assert.equal(projectUncontested(next.events).state.get(p).fields.title,'Changed');
 assert.equal(projectUncontested(base.events).state.get(p).fields.title,'Original');
 assert.throws(()=>add(base,3,actorA,[dep(300,a,id(999))]),e=>e.code==='INVALID_REFERENCE');
 assert.equal(base.events.length,1);
});
test('independent concurrent fields combine; unequal same field has no winner',()=>{
 const left=add(base,2,actorA,[patch('project',p,{title:'Left'})]);
 const right=add(base,3,actorB,[patch('project',p,{description:'Right'})]);
 const merged=unionEvents(left.events,right.events),out=projectUncontested(merged);
 assert.equal(out.status,'known');assert.equal(out.state.get(p).fields.title,'Left');assert.equal(out.state.get(p).fields.description,'Right');
 const other=add(base,4,actorB,[patch('project',p,{title:'Other'})]);
 const conflict=projectUncontested(unionEvents(left.events,other.events));
 assert.equal(conflict.status,'conflict');assert.equal(conflict.state,null);assert.equal(conflict.conflict.type,'concurrent-field');
 assert.deepEqual(conflict,projectUncontested(unionEvents(other.events,left.events)));
});
test('individually valid concurrent edges form structural conflict, not UUID winner',()=>{
 const left=add(base,2,actorA,[dep(301,a,b)]),right=add(base,3,actorB,[dep(302,b,a)]);
 const x=projectUncontested(unionEvents(left.events,right.events));
 assert.equal(x.status,'conflict');assert.equal(x.state,null);assert.equal(x.conflict.reason,'DEPENDENCY_CYCLE');
 assert.deepEqual(x.conflict.eventIds,[id(2),id(3)]);
});
test('checkpoint verifies replay; no interpolation and late arrivals preserve observed frontier only',()=>{
 const cp=createCheckpoint(base.events,{id:id(400),actorId:actorA,observedAt:1200});
 assertCheckpoint(base.events,cp);
 const changed=add(base,2,actorB,[patch('project',p,{title:'Late'})]);
 const x=observationAt(changed.events,[cp],1200);
 assert.equal(x.status,'observed');assert.equal(x.globalComplete,false);assert.equal(x.eventsOutsideObservation,1);
 assert.equal(x.snapshot.find(r=>r.id===p).fields.title,'Original');
 assert.deepEqual(observationAt(changed.events,[cp],1201),{status:'unknown',reason:'NO_OBSERVATION'});
 const tampered=structuredClone(cp);tampered.snapshot.find(r=>r.id===p).fields.title='Fake';
 assert.throws(()=>assertCheckpoint(changed.events,tampered),e=>e.code==='CHECKPOINT_MISMATCH');
});

test('causal write index retains all genuinely concurrent predecessors, even overwritten ones',()=>{
 const first=add(base,2,actorA,[patch('project',p,{title:'Left'})]);
 const later=add(first,3,actorA,[patch('project',p,{title:'Original'})]);
 const remote=add(base,4,actorB,[patch('project',p,{title:'Original'})]);
 const events=unionEvents(later.events,remote.events);
 const out=projectUncontested(events);
 assert.equal(out.status,'conflict');assert.deepEqual(out.conflict.eventIds,[id(2),id(4)]);
 assert.deepEqual(projectUncontested([...events].reverse()),out);
});
test('actor-index search skips observed prefix, not concurrent actor suffix',()=>{
 const first=add(base,2,actorA,[patch('project',p,{title:'Observed'})]);
 const second=add(first,3,actorA,[patch('project',p,{title:'Unobserved'})]);
 const other=add(first,4,actorB,[patch('project',p,{title:'Other'})]);
 const result=projectUncontested(unionEvents(second.events,other.events));
 assert.equal(result.status,'conflict');assert.deepEqual(result.conflict.eventIds,[id(3),id(4)]);
 const compatible=add(first,5,actorB,[patch('project',p,{description:'Independent'})]);
 assert.equal(projectUncontested(unionEvents(second.events,compatible.events)).status,'known');
});

test('collection checkpoint verification reuses only the exact independently replayed frontier',()=>{
 const cp=createCheckpoint(base.events,{id:id(410),actorId:actorA,observedAt:1200});
 const next=add(base,2,actorA,[patch('project',p,{title:'Later'})]);
 const later=createCheckpoint(next.events,{id:id(412),actorId:actorA,observedAt:1202});
 const repeated={...structuredClone(cp),id:id(411),actorId:actorB,observedAt:1201};
 assertCheckpoints(next.events,[cp,repeated,later,{...structuredClone(cp),id:id(413)}]);
 const forged=structuredClone(repeated);forged.snapshot.find(r=>r.id===p).fields.title='Forged';
 assert.throws(()=>assertCheckpoints(next.events,[cp,forged]),e=>e.code==='CHECKPOINT_MISMATCH');
 assert.throws(()=>assertCheckpoints(next.events,[cp,{...repeated,observedAt:-1}]),e=>e.code==='INVALID_CHECKPOINT');
 assert.throws(()=>assertCheckpoints(next.events,[cp,{...repeated,frontier:undefined}]),e=>e.code==='INVALID_CHECKPOINT');
 assert.throws(()=>assertCheckpoints(next.events,[cp,{...repeated,frontier:later.frontier}]),e=>e.code==='CHECKPOINT_MISMATCH');
 assert.throws(()=>assertCheckpoints(next.events,[cp,{...repeated,id:cp.id}]),e=>e.code==='CHECKPOINT_ID_COLLISION');
 assert.throws(()=>assertCheckpoints(next.events,[cp,{...repeated,id:id(2)}]),e=>e.code==='CHECKPOINT_ID_COLLISION');
});

test('same-time observations share replay only when their original frontiers match',()=>{
 const first=createCheckpoint(base.events,{id:id(420),actorId:actorA,observedAt:1300});
 const second=createCheckpoint(base.events,{id:id(421),actorId:actorB,observedAt:1300});
 const later=add(base,2,actorA,[patch('project',p,{title:'Later'})]);
 const concurrent=createCheckpoint(later.events,{id:id(422),actorId:actorA,observedAt:1300});
 const observed=observationAt(later.events,[first,second],1300);
 assert.equal(observed.status,'observed');
 assert.equal(observed.eventsOutsideObservation,1);
 assert.deepEqual(observationAt(later.events,[second,first],1300),observed);
 assert.deepEqual(observationAt(later.events,[first,concurrent,second],1300),{status:'unknown',reason:'AMBIGUOUS_OBSERVATION'});
 const forged=structuredClone(second);
 forged.snapshot.find(r=>r.id===p).fields.title='Forged';
 assert.throws(()=>observationAt(later.events,[first,forged],1300),e=>e.code==='CHECKPOINT_MISMATCH');
});

test('observation rejects corrupt checkpoint collections even outside the requested time',()=>{
 const first=createCheckpoint(base.events,{id:id(430),actorId:actorA,observedAt:1400});
 const later=add(base,2,actorB,[patch('project',p,{title:'Later observation'})]);
 const second=createCheckpoint(later.events,{id:id(431),actorId:actorB,observedAt:1500});
 const original=structuredClone([first,second]);
 const result=observationAt(later.events,[first,second],1400);
 assert.equal(result.eventsOutsideObservation,1);assert.equal(result.globalComplete,false);
 assert.equal(result.snapshot.find(x=>x.id===p).fields.title,'Original');
 result.snapshot.find(x=>x.id===p).fields.title='Detached';result.frontier.push(id(2));
 assert.deepEqual([first,second],original);
 assert.deepEqual(observationAt(later.events,[first,second],1499),{status:'unknown',reason:'NO_OBSERVATION'});
 assert.throws(()=>observationAt(later.events,[first,{...second,id:first.id}],1400),e=>e.code==='CHECKPOINT_ID_COLLISION');
 assert.throws(()=>observationAt(later.events,[first,{...second,id:id(2)}],1400),e=>e.code==='CHECKPOINT_ID_COLLISION');
 const forged=structuredClone(second);forged.snapshot.find(r=>r.id===p).fields.title='Forged';
 for(const time of [1400,1499,1500])assert.throws(()=>observationAt(later.events,[first,forged],time),e=>e.code==='CHECKPOINT_MISMATCH');
 assert.throws(()=>observationAt(later.events,[first,{...second,observedAt:-1}],1400),e=>e.code==='INVALID_CHECKPOINT');
 assert.throws(()=>observationAt(later.events,[first,second],-1),e=>e.code==='INVALID_OBSERVATION_TIME');
 assert.throws(()=>observationAt(later.events,Array(10001).fill(first),1400),e=>e.code==='CHECKPOINT_LIMIT');
 assert.deepEqual([first,second],original);
});

test('WP2.4 checkpoint frontiers reject conflicts, redundant ancestors and missing events',()=>{
 const left=add(base,2,actorA,[patch('project',p,{title:'Left'})]);
 const right=add(base,3,actorB,[patch('project',p,{title:'Right'})]);
 const events=unionEvents(left.events,right.events);
 const args={id:id(440),actorId:actorA,observedAt:1600};
 assert.throws(()=>createCheckpoint(events,args),e=>e.code==='UNKNOWN_CHECKPOINT');
 assert.throws(()=>createCheckpoint(events,{...args,frontier:[id(1),id(2)]}),e=>e.code==='INVALID_FRONTIER');
 assert.throws(()=>createCheckpoint(events,{...args,frontier:[id(999)]}),e=>e.code==='UNKNOWN_FRONTIER');
 const leftCp=createCheckpoint(left.events,args);
 assertCheckpoint(events,leftCp);
 assert.equal(observationAt(events,[leftCp],1600).snapshot.find(x=>x.id===p).fields.title,'Left');
 assert.equal(observationAt(events,[leftCp],1600).eventsOutsideObservation,1);
 assert.deepEqual(observationAt(events,[leftCp],1601),{status:'unknown',reason:'NO_OBSERVATION'});
 const empty=createCheckpoint([],{...args,id:id(441),observedAt:0});
 assert.deepEqual(observationAt(events,[empty],0),{status:'observed',snapshot:[],frontier:[],globalComplete:false,eventsOutsideObservation:3});
 assert.throws(()=>observationAt(events,[{...leftCp,frontier:[id(2),id(3)]}],1600),e=>e.code==='UNKNOWN_CHECKPOINT');
});

test('valid observations never use up the replay budget; a wrong one is still refused',()=>{
 // Decision of 26 December 2026 (PT-D18): 1000 events x 2001 observations was
 // refused before (CHECKPOINT_REPLAY_LIMIT) and then locked the vault.
 const events=[base.events[0]];
 for(let n=2;n<=1000;n++)events.push({eventId:id(n),actorId:actorA,actorSeq:n,parentEventIds:[id(n-1)],eventVersion:1,recordedAt:n,type:'command',effects:[patch('project',p,{description:'Revision '+n})]});
 const cp=createCheckpoint(events,{id:id(10000),actorId:actorA,observedAt:2000});
 const checkpoints=Array.from({length:2001},(_,i)=>({...cp,id:id(10000+i),observedAt:2000+i}));
 assertCheckpoints(events,checkpoints);
 assert.equal(observationAt(events,checkpoints,4000).snapshot.find(x=>x.id===p).fields.description,'Revision 1000');
 const forged=structuredClone(cp);forged.id=id(13000);forged.snapshot[0].fields.title='Forged';
 for(const list of [[forged,...checkpoints],[...checkpoints,forged]])assert.throws(()=>assertCheckpoints(events,list),e=>e.code==='CHECKPOINT_MISMATCH');
 const redundant={...cp,id:id(13001),frontier:[id(999),id(1000)]};
 assert.throws(()=>assertCheckpoints(events,[...checkpoints,redundant]),e=>e.code==='INVALID_FRONTIER');
});
