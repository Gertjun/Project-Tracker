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
test('competing first resolutions require review; proven unrelated late patch is preserved',()=>{
 const rival=choose(unionCandidate(left,right).data,11,D,[id(3)]);
 const checkpoint=appendCheckpoint(first,{id:id(301),actorId:C,observedAt:6000}).data;
 const draft=unionCandidate(checkpoint,rival);
 assert.equal(draft.projection.status,'conflict');assert.equal(draft.projection.conflict.type,'concurrent-resolution');
 assert.deepEqual(draft.projection.conflict.eventIds,[id(4),id(11)]);
 assert.equal(draft.projection.state,null);assert.equal(draft.projection.safeState.size,0);
 assert.equal(validateCandidate(draft.data),false);
 assert.deepEqual(unionCandidate(rival,checkpoint),draft);
 assert.throws(()=>mergeCandidate(checkpoint,rival),e=>e.code==='UNRESOLVED_CONFLICT');
 assert.throws(()=>choose(draft.data,13,E,[id(4),id(11)]),e=>e.code==='INVALID_RESOLUTION_REVIEW');
 const reviewed=choose(draft.data,13,E,[id(11)]);
 assert.equal(reviewed.events.length,6);assert.equal(validateCandidate(reviewed),true);
 assert.equal(projectHistory(reviewed.events).state.get(p).fields.title,'Right');
 assert.deepEqual(reviewed.events.at(-1).resolves,[id(4),id(11)]);
 assert.equal(observationAt(reviewed.events,reviewed.checkpoints,6000).snapshot.find(r=>r.id===p).fields.title,'Left');
 assert.deepEqual(mergeCandidate(reviewed,checkpoint),mergeCandidate(checkpoint,reviewed));
 const continued=add(reviewed,14,A,[patch(q,{title:'After review'})]);
 assert.equal(projectHistory(continued.events).state.get(q).fields.title,'After review');
 const bad=structuredClone(reviewed);bad.events.at(-1).effects[0].values.title='Forged';
 assert.equal(validateCandidate(bad),false);
 const late=add(right,12,B,[patch(q,{title:'Late'})]);
 const mergedLate=mergeCandidate(first,late);
 assert.equal(projectHistory(mergedLate.events).state.get(q).fields.title,'Late');
 assert.equal(projectHistory(mergedLate.events).state.get(p).fields.title,'Left');
 assert.deepEqual(mergeCandidate(late,first),mergedLate);
 assert.equal(mergedLate.events.length,5);
 const descendant=add(first,15,C,[patch(q,{title:'Descendant'})]);
 assert.throws(()=>unionCandidate(descendant,rival),e=>e.code==='UNSUPPORTED_RESOLUTION_CONTINUATION');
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

test('different observed frontiers fail closed; concurrent reviews require a further review',()=>{
 const common=unionCandidate(left,right).data;
 const rival=choose(common,11,D,[id(3)]);
 const third=add(base,12,E,[patch(q,{description:'Other observation'})]);
 const different=choose(unionCandidate(common,third).data,13,E,[id(3)]);
 assert.throws(()=>unionCandidate(first,different),e=>e.code==='UNSUPPORTED_RESOLUTION_CHAIN');
 const draft=unionCandidate(first,rival).data;
 const one=choose(draft,14,id(105),[id(4)]),two=choose(draft,15,id(106),[id(11)]);
 const nested=unionCandidate(one,two);
 assert.equal(nested.projection.conflict.type,'concurrent-resolution');
 assert.deepEqual(nested.projection.frontier,[id(14),id(15)]);
 assert.equal(validateCandidate(nested.data),false);
 const final=choose(nested.data,16,id(107),[id(15)]);
 assert.equal(projectHistory(final.events).state.get(p).fields.title,'Right');
 assert.equal(final.events.length,8);
 assert.equal(validateCandidate(final),true);
 assert.deepEqual(mergeCandidate(final,one),mergeCandidate(one,final));
 const corrupt=structuredClone(nested.data);corrupt.events.find(e=>e.eventId===id(15)).effects[0].values.title='Forged';
 assert.throws(()=>unionCandidate(corrupt,one),e=>e.code==='INVALID_RESOLUTION_REVIEW');
});
test('even matching concurrent decisions stay visible; malformed branch cannot be hidden',()=>{
 const same=choose(unionCandidate(left,right).data,11,D,[id(2)]);
 const draft=unionCandidate(first,same);
 assert.equal(draft.projection.conflict.type,'concurrent-resolution');
 assert.equal(draft.data.events.length,5);
 const corrupt=structuredClone(same);corrupt.events.at(-1).effects[0].values.title='Forged';
 assert.equal(validateCandidate(corrupt),false);
 const forged=structuredClone(draft.data);
 forged.events.find(e=>e.eventId===id(11)).effects[0].values.title='Forged';
 assert.throws(()=>unionCandidate(forged,first),e=>e.code==='INVALID_SELECTION_PLAN');
});

test('rival resolutions in a later epoch preserve earlier decisions and each observation',()=>{
 const a=add(first,5,A,[patch(q,{title:'Later left'})]),b=add(first,6,B,[patch(q,{title:'Later right'})]);
 const common=unionCandidate(a,b).data;
 const one=choose(common,7,D,[id(5)]),two=choose(common,8,E,[id(6)]);
 const cp=appendCheckpoint(one,{id:id(302),actorId:D,observedAt:7000}).data;
 const draft=unionCandidate(cp,two);
 assert.equal(draft.projection.conflict.type,'concurrent-resolution');
 assert.deepEqual(draft.projection.frontier,[id(7),id(8)]);
 assert.equal(draft.projection.safeState.size,0);
 assert.deepEqual(unionCandidate(two,cp),draft);
 const reviewed=choose(draft.data,9,id(105),[id(8)]);
 const out=projectHistory(reviewed.events);
 assert.equal(out.state.get(p).fields.title,'Left');
 assert.equal(out.state.get(q).fields.title,'Later right');
 assert.equal(out.resolved.length,3);assert.equal(reviewed.events.length,9);
 assert.equal(observationAt(reviewed.events,reviewed.checkpoints,7000).snapshot.find(r=>r.id===q).fields.title,'Later left');
 assert.equal(validateCandidate(reviewed),true);
 assert.deepEqual(projectHistory([...reviewed.events].reverse()),out);
 const continued=add(reviewed,10,A,[patch(p,{description:'New ordinary edit'})]);
 assert.equal(projectHistory(continued.events).state.get(p).fields.description,'New ordinary edit');
 const forged=structuredClone(draft.data);forged.events.find(e=>e.eventId===id(8)).effects[0].values.title='Forged';
 assert.throws(()=>unionCandidate(forged,one),e=>e.code==='INVALID_SELECTION_PLAN');
 const descendant=add(one,11,D,[patch(p,{description:'Unreviewed descendant'})]);
 assert.throws(()=>unionCandidate(descendant,two),e=>e.code==='UNSUPPORTED_RESOLUTION_CONTINUATION');
});
test('reviewing a subset of rival decisions is not a review of the complete frontier',()=>{
 const common=unionCandidate(left,right).data;
 const rival=choose(common,11,D,[id(3)]),third=choose(common,12,E,[id(2)]);
 const draft=unionCandidate(unionCandidate(first,rival).data,third);
 assert.deepEqual(draft.projection.frontier,[id(4),id(11),id(12)]);
 const review=choose(draft.data,13,id(105),[id(11)]);
 const forged=structuredClone(review);
 const last=forged.events.at(-1);last.parentEventIds=[id(4),id(11)];last.resolves=[id(4),id(11)];
 assert.equal(validateCandidate(forged),false);
 assert.equal(projectHistory(review.events).state.get(p).fields.title,'Right');
 assert.equal(review.events.length,7);
});

test('unrelated late patch keeps original causal parents and checkpoint, then accepts new observed command',()=>{
 const late=add(right,12,B,[patch(q,{title:'Offline unrelated project'})]);
 const cp=appendCheckpoint(late,{id:id(303),actorId:B,observedAt:8000}).data;
 const merged=mergeCandidate(first,cp),out=projectHistory(merged.events);
 assert.deepEqual(out.frontier,[id(4),id(12)]);
 assert.equal(out.state.get(q).fields.title,'Offline unrelated project');
 assert.equal(merged.events.find(e=>e.eventId===id(12)).parentEventIds[0],id(3));
 const continued=add(merged,13,D,[patch(q,{description:'Observed both branches'})]);
 assert.deepEqual(continued.events.at(-1).parentEventIds,[id(4),id(12)]);
 assert.equal(projectHistory(continued.events).state.get(q).fields.description,'Observed both branches');
 assert.equal(observationAt(continued.events,continued.checkpoints,8000).snapshot.find(x=>x.id===p).fields.title,'Right');
 assert.deepEqual(mergeCandidate(continued,cp),mergeCandidate(cp,continued));
 assert.equal(validateCandidate(continued),true);
});
test('late patch and post-resolution concurrent patch on same project are not silently combined',()=>{
 const late=add(right,12,B,[patch(q,{title:'Offline choice'})]);
 const local=add(first,13,D,[patch(q,{title:'Current choice'})]);
 const draft=unionCandidate(late,local);
 assert.equal(draft.projection.status,'conflict');
 assert.deepEqual(draft.projection.conflicts[0].eventIds,[id(12),id(13)]);
 assert.equal(draft.projection.safeState.has(q),false);
 const resolved=choose(draft.data,14,E,[id(12)]);
 assert.equal(projectHistory(resolved.events).state.get(q).fields.title,'Offline choice');
 assert.equal(resolved.events.length,7);
});
test('late overlap, structural changes, multiple dependent patches, and forged branches fail closed',()=>{
 for(const late of [
   add(right,12,B,[patch(p,{title:'Touches resolved project'})]),
   add(right,12,B,[patch(q,{priority:5})]),
   add(add(right,12,B,[patch(q,{title:'First late'})]),13,B,[patch(q,{description:'Second late'})])
 ])assert.throws(()=>unionCandidate(first,late),e=>e.code==='UNSUPPORTED_RESOLUTION_CONTINUATION');
 const valid=add(right,12,B,[patch(q,{title:'Late'})]),bad=structuredClone(valid);
 bad.events.at(-1).effects[0].values.title='';
 assert.equal(validateCandidate(bad),false);
 assert.throws(()=>unionCandidate(first,bad));
});
