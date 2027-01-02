import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyDomain,canonicalString} from '../js/data/schema.js';
import {appendCommand,appendIndependentCommand,appendSelection} from '../js/domain/commands.js';
import {unionCandidate,assertDraft,validateCandidate} from '../js/data/candidate.js';
import {projectHistory} from '../js/history/resolution.js';
import {unionEvents} from '../js/history/causality.js';
const id=n=>'90000000-0000-4000-8000-'+n.toString(16).padStart(12,'0');
const A=id(100),B=id(101),C=id(102),D=id(103),p=id(200),q=id(201),r=id(202);
const project=i=>({entityType:'project',entityId:i,action:'create',values:{title:'Fixture',description:'',status:'active',priority:3,archived:false}});
const patch=(i,values)=>({entityType:'project',entityId:i,action:'patch',values});
const add=(d,n,actorId,effects)=>appendCommand(d,{eventId:id(n),actorId,recordedAt:1000+n,effects}).data;
const base=add(emptyDomain(),1,A,[project(p),project(q),project(r)]);
const left=add(base,2,A,[patch(p,{title:'Left'})]),right=add(base,3,B,[patch(p,{title:'Right'})]);
const draft=unionCandidate(left,right).data;
const independent=(d,n,actorId,effects)=>appendIndependentCommand(d,{eventId:id(n),actorId,recordedAt:2000+n,effects});
const select=d=>appendSelection(d,{eventId:id(20),actorId:D,recordedAt:3000,reason:'Explicit selection',selectedEventIds:[id(2)]});
const code=(fn,c)=>assert.throws(fn,e=>e.code===c);
test('verified independent writes retain full causal frontier and remain readable after replay',()=>{
 const before=canonicalString(draft),first=independent(draft,4,C,[patch(q,{title:'New Q',priority:4})]);
 assert.deepEqual(first.event.parentEventIds,[id(2),id(3)]);
 assert.equal(first.event.independent,true);
 assert.equal(first.projection.safeState.get(q).fields.title,'New Q');
 assert.equal(first.projection.safeState.has(p),false);
 const second=independent(first.data,5,C,[patch(r,{description:'New R'})]);
 assert.equal(second.event.actorSeq,2);assert.deepEqual(second.event.parentEventIds,[id(4)]);
 assert.equal(assertDraft(second.data).safeState.get(r).fields.description,'New R');
 assert.equal(validateCandidate(second.data),false);
 assert.equal(canonicalString(draft),before);
 const resolved=select(second.data);
 assert.equal(resolved.state.get(p).fields.title,'Left');
 assert.equal(resolved.state.get(q).fields.title,'New Q');
 assert.equal(resolved.state.get(r).fields.description,'New R');
 assert.equal(resolved.data.events.length,6);
 assert.equal(validateCandidate(resolved.data),true);
 assert.deepEqual(projectHistory([...resolved.data.events].reverse()).state,resolved.state);
});
test('affected project, structural field, create, mixed mutation and forged marker rejected',()=>{
 for(const effects of [[patch(p,{title:'No'})],[patch(q,{status:'completed'})],[project(id(220))],[patch(q,{description:'Yes'}),patch(p,{title:'No'})]])
  code(()=>independent(draft,4,C,effects),'UNSAFE_CONFLICT_WRITE');
 code(()=>independent(base,4,C,[patch(q,{title:'No conflict'})]),'INVALID_INDEPENDENT_CONTEXT');
 const good=independent(draft,4,C,[patch(q,{title:'Yes'})]).data;
 const bad=structuredClone(good);bad.events.at(-1).effects[0].entityId=p;
 code(()=>assertDraft(bad),'UNSAFE_CONFLICT_WRITE');
 const unmarked=structuredClone(good);delete unmarked.events.at(-1).independent;
 code(()=>assertDraft(unmarked),'UNSUPPORTED_CONFLICT_DESCENDANT');
});
test('later concurrent conflict can invalidate formerly safe projection, never erase its event',()=>{
 const safe=independent(draft,4,C,[patch(q,{title:'Safe at observation'})]).data;
 const late=add(base,6,D,[patch(q,{title:'Late'})]);
 const merged=unionCandidate(safe,late);
 assert.equal(merged.projection.safeState.has(q),false);
 assert.equal(merged.projection.safeState.has(r),true);
 assert.ok(merged.projection.blockedEventIds.includes(id(4)));
 assert.equal(merged.data.events.length,5);
 assert.equal(validateCandidate(merged.data),false);
 assert.deepEqual(unionCandidate(late,safe),merged);
});

test('late relationship propagates uncertainty through independent intermediate events',()=>{
 const category=id(230);
 const root=add(base,7,D,[{entityType:'category',entityId:category,action:'create',values:{name:'Synthetic category',archived:false}},patch(p,{categoryId:category}),patch(r,{categoryId:category})]);
 const safeQ=independent(draft,4,C,[patch(q,{title:'Safe Q'})]).data;
 const safeR=independent(safeQ,5,C,[patch(r,{title:'Safe R'})]).data;
 const merged=unionCandidate(safeR,root);
 assert.equal(merged.projection.safeState.has(q),true);
 assert.equal(merged.projection.safeState.has(r),false);
 assert.ok(merged.projection.blockedEventIds.includes(id(5)));
 assert.ok(!merged.projection.blockedEventIds.includes(id(4)));
 assert.equal(merged.data.events.length,6);
});
test('forged independent marker after resolved history is rejected',()=>{
 const resolved=select(draft).data;
 const continued=add(resolved,21,D,[patch(q,{title:'Ordinary continuation'})]);
 const bad=structuredClone(continued);bad.events.at(-1).independent=true;
 code(()=>assertDraft(bad),'INVALID_INDEPENDENT_CONTEXT');
 assert.equal(validateCandidate(bad),false);
});
