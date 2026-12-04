import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyDomain} from '../js/data/schema.js';
import {appendCommand,appendSelection,appendIndependentCommand} from '../js/domain/commands.js';
import {unionCandidate,mergeCandidate,validateCandidate} from '../js/data/candidate.js';
import {projectHistory} from '../js/history/resolution.js';
import {appendCheckpoint,observationAt} from '../js/history/checkpoints.js';
const id=n=>'a0000000-0000-4000-8000-'+n.toString(16).padStart(12,'0');
const A=id(100),B=id(101),C=id(102),D=id(103),E=id(104),p=id(200),q=id(201);
const create=i=>({entityType:'project',entityId:i,action:'create',values:{title:'Fixture',description:'',status:'active',priority:3,archived:false}});
const patch=(i,values)=>({entityType:'project',entityId:i,action:'patch',values});
const add=(d,n,actorId,effects)=>appendCommand(d,{eventId:id(n),actorId,recordedAt:1000+n,effects}).data;
const choose=(d,n,actorId,selectedEventIds)=>appendSelection(d,{eventId:id(n),actorId,recordedAt:2000+n,reason:'Explicit selection',selectedEventIds}).data;
const base=add(emptyDomain(),1,A,[create(p),create(q)]);
const left=add(base,2,A,[patch(p,{title:'Left'})]),right=add(base,3,B,[patch(p,{title:'Right'})]);
const first=choose(unionCandidate(left,right).data,4,C,[id(2)]);
test('concurrent compatible commands after a resolved epoch combine without losing original decision',()=>{
 const a=add(first,5,A,[patch(p,{description:'New description'})]),b=add(first,6,B,[patch(q,{priority:5})]);
 const merged=mergeCandidate(a,b),out=projectHistory(merged.events);
 assert.equal(out.state.get(p).fields.title,'Left');assert.equal(out.state.get(p).fields.description,'New description');
 assert.equal(out.state.get(q).fields.priority,5);assert.equal(out.resolved.length,1);
 assert.deepEqual(mergeCandidate(b,a),merged);
});
test('second and third sequential selections observe exact resolved epochs and preserve checkpoints',()=>{
 const checkpoint=appendCheckpoint(first,{id:id(300),actorId:C,observedAt:5000}).data;
 const a=add(checkpoint,5,A,[patch(q,{title:'Second left'})]),b=add(first,6,B,[patch(q,{title:'Second right'})]);
 const draft=unionCandidate(a,b);assert.equal(draft.projection.status,'conflict');assert.equal(draft.projection.safeState.get(p).fields.title,'Left');
 assert.deepEqual(draft.projection.conflicts[0].eventIds,[id(5),id(6)]);
 const second=choose(draft.data,7,D,[id(6)]);
 assert.equal(validateCandidate(second),true);assert.equal(projectHistory(second.events).state.get(q).fields.title,'Second right');
 const x=add(second,8,A,[patch(p,{priority:1})]),y=add(second,9,B,[patch(p,{priority:2})]);
 const third=choose(unionCandidate(x,y).data,10,E,[id(8)]);
 const result=projectHistory(third.events);
 assert.equal(result.resolved.length,3);assert.equal(result.state.get(p).fields.priority,1);assert.equal(third.events.length,10);
 assert.deepEqual(projectHistory([...third.events].reverse()),result);
 assert.equal(observationAt(third.events,third.checkpoints,5000).snapshot.find(r=>r.id===q).fields.title,'Fixture');
 assert.deepEqual(mergeCandidate(third,second),mergeCandidate(second,third));
 const bad=structuredClone(third);bad.events.at(-1).resolves=[id(5),id(9)];
 assert.equal(validateCandidate(bad),false);
});
test('competing resolutions and late events outside first causal barrier are still rejected',()=>{
 const rival=choose(unionCandidate(left,right).data,11,D,[id(3)]);
 assert.throws(()=>unionCandidate(first,rival),e=>e.code==='UNSUPPORTED_RESOLUTION_CHAIN');
 const late=add(right,12,B,[patch(q,{title:'Late'})]);
 assert.throws(()=>unionCandidate(first,late),e=>e.code==='UNSUPPORTED_RESOLUTION_CONTINUATION');
});
test('new epoch never allows forged independent marker or reuse of suppressed identity',()=>{
 const a=add(base,2,A,[create(id(250)),patch(p,{title:'Left'})]),b=add(base,3,B,[patch(p,{title:'Right'})]);
 const chosen=choose(unionCandidate(a,b).data,4,C,[id(3)]);
 assert.throws(()=>add(chosen,5,A,[create(id(250))]),e=>e.code==='ENTITY_ID_COLLISION');
 const good=add(chosen,5,A,[patch(q,{title:'After'})]),bad=structuredClone(good);
 bad.events.at(-1).independent=true;assert.equal(validateCandidate(bad),false);
});

test('verified independent writes in a later resolution segment survive the next selection',()=>{
 const a=add(first,5,A,[patch(q,{title:'Second left'})]),b=add(first,6,B,[patch(q,{title:'Second right'})]);
 const draft=unionCandidate(a,b).data;
 const independent=appendIndependentCommand(draft,{eventId:id(7),actorId:D,recordedAt:1007,effects:[patch(p,{description:'Independent after first resolution'})]});
 assert.equal(independent.projection.safeState.get(p).fields.description,'Independent after first resolution');
 assert.deepEqual(independent.event.parentEventIds,[id(5),id(6)]);
 assert.equal(validateCandidate(independent.data),false);
 const second=choose(independent.data,8,E,[id(6)]);
 assert.equal(projectHistory(second.events).state.get(p).fields.description,'Independent after first resolution');
 assert.equal(projectHistory(second.events).state.get(q).fields.title,'Second right');
 assert.equal(second.events.length,8);
 assert.equal(validateCandidate(second),true);
 const bad=structuredClone(independent.data);bad.events.at(-1).effects[0].entityId=q;
 assert.equal(validateCandidate(bad),false);
 assert.throws(()=>unionCandidate(bad,a),e=>e.code==='UNSAFE_CONFLICT_WRITE');
});
test('late concurrent change to previously safe project in later epoch blocks it, retains event',()=>{
 const a=add(first,5,A,[patch(q,{title:'Left'})]),b=add(first,6,B,[patch(q,{title:'Right'})]);
 const draft=unionCandidate(a,b).data;
 const independent=appendIndependentCommand(draft,{eventId:id(7),actorId:D,recordedAt:1007,effects:[patch(p,{title:'Independent'})]}).data;
 const late=add(first,9,E,[patch(p,{title:'Late'})]),merged=unionCandidate(independent,late);
 assert.equal(merged.projection.safeState.has(p),false);assert.equal(merged.projection.safeState.has(q),false);
 assert.ok(merged.projection.blockedEventIds.includes(id(7)));assert.equal(merged.data.events.length,8);
 assert.deepEqual(unionCandidate(late,independent),merged);
});
