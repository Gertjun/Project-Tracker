import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyDomain} from '../js/data/schema.js';
import {appendCommand} from '../js/domain/commands.js';
import {unionEvents} from '../js/history/causality.js';
import {inspectConflicts} from '../js/history/conflicts.js';
const id=n=>'70000000-0000-4000-8000-'+n.toString(16).padStart(12,'0');
const actorA=id(100),actorB=id(101),actorC=id(102),p=id(200),q=id(201),r=id(202),w=id(210),x=id(211);
const create=(entityType,entityId,values)=>({entityType,entityId,action:'create',values});
const edit=(entityId,values)=>({entityType:'project',entityId,action:'patch',values});
const project=(i)=>create('project',i,{title:'Fixture '+i,description:'',status:'active',priority:3,archived:false});
const work=(i,projectId)=>create('workItem',i,{projectId,parentId:null,kind:'task',title:'Work',status:'todo',archived:false,required:true,acceptanceRequired:false,weight:1,progressMode:'manual',progress:0,orderKey:0});
const dep=(n,a,b)=>create('dependency',id(n),{predecessorId:a,successorId:b,type:'FS',lagDays:0,active:true,archived:false});
const add=(d,n,actorId,effects)=>appendCommand(d,{eventId:id(n),actorId,recordedAt:1000-n,effects}).data;
const base=add(emptyDomain(),1,actorA,[project(p),project(q),project(r),work(w,p),work(x,p)]);
const unite=(...ds)=>ds.map(d=>d.events).reduce(unionEvents,[]);
test('multiple independent conflicts are deterministic; unrelated project remains readable',()=>{
 const a=add(base,2,actorA,[edit(p,{title:'A'})]),b=add(base,3,actorB,[edit(p,{title:'B'})]);
 const c=add(base,4,actorC,[edit(q,{title:'C'})]),d=add(base,5,id(103),[edit(q,{title:'D'})]);
 const events=unite(a,b,c,d),out=inspectConflicts(events);
 assert.equal(out.status,'conflict');assert.equal(out.state,null);
 assert.deepEqual(out.conflicts.map(c=>c.eventIds),[[id(2),id(3)],[id(4),id(5)]]);
 assert.deepEqual([...out.safeState.keys()],[r]);
 assert.deepEqual(out.unknownEntityIds,[p,q,w,x].sort());
 assert.deepEqual(inspectConflicts([...events].reverse()),out);
 assert.equal(events.length,5);
});
test('atomic conflict groups include all touched entities and descendants',()=>{
 const a=add(base,2,actorA,[edit(p,{title:'A'}),edit(q,{description:'Atomic change'})]);
 const b=add(base,3,actorB,[edit(p,{title:'B'})]);
 const later=add(a,4,actorA,[edit(r,{description:'Causal descendant'})]);
 const out=inspectConflicts(unite(later,b));
 assert.deepEqual(out.blockedEventIds,[id(2),id(3),id(4)]);
 assert.deepEqual(out.conflicts[0].entityIds,[p,q]);
 assert.deepEqual([...out.safeState.keys()],[]);
});
test('structural dependency conflict withholds both commands and affected project only',()=>{
 const a=add(base,2,actorA,[dep(300,w,x)]),b=add(base,3,actorB,[dep(301,x,w)]);
 const out=inspectConflicts(unite(a,b));
 assert.equal(out.conflicts[0].type,'structural');
 assert.deepEqual(out.conflicts[0].reasons,['DEPENDENCY_CYCLE']);
 assert.deepEqual([...out.safeState.keys()].sort(),[q,r].sort());
 assert.deepEqual(out.blockedEventIds,[id(2),id(3)]);
});
test('historical cross-project relationships conservatively extend uncertainty',()=>{
 const linked=add(base,2,actorA,[dep(300,w,id(212)),work(id(212),q)]);
 const a=add(linked,3,actorA,[edit(p,{title:'A'})]),b=add(linked,4,actorB,[edit(p,{title:'B'})]);
 const out=inspectConflicts(unite(a,b));
 assert.deepEqual([...out.safeState.keys()],[r]);
 assert.ok(out.unknownEntityIds.includes(q));
});
test('malformed branch after earlier conflict is rejected, not hidden by conflict status',()=>{
 const a=add(base,2,actorA,[edit(p,{title:'A'})]),b=add(base,3,actorB,[edit(p,{title:'B'})]);
 const c=add(base,4,actorC,[edit(r,{title:'C'})]),bad=structuredClone(c);
 bad.events.at(-1).effects[0].values={plannedStart:'2026-12-31',plannedFinish:'2026-12-01'};
 assert.throws(()=>inspectConflicts(unite(a,b,bad)),e=>e.code==='INVALID_DATES');
 assert.throws(()=>inspectConflicts(unite(a,b),{workLimit:1}),e=>e.code==='REPLAY_LIMIT');
});
test('compatible independent concurrent fields remain known',()=>{
 const a=add(base,2,actorA,[edit(p,{title:'A'})]),b=add(base,3,actorB,[edit(p,{description:'B'})]);
 const out=inspectConflicts(unite(a,b));
 assert.equal(out.status,'known');assert.equal(out.state.get(p).fields.title,'A');assert.equal(out.state.get(p).fields.description,'B');
 assert.deepEqual(out.conflicts,[]);
});
