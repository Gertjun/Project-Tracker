import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyDomain,canonicalString} from '../js/data/schema.js';
import {appendCommand,appendSelection} from '../js/domain/commands.js';
import {unionCandidate,validateCandidate,mergeCandidate} from '../js/data/candidate.js';
import {unionEvents} from '../js/history/causality.js';
import {projectHistory} from '../js/history/resolution.js';
import {appendCheckpoint,observationAt} from '../js/history/checkpoints.js';
const id=n=>'80000000-0000-4000-8000-'+n.toString(16).padStart(12,'0');
const actorA=id(100),actorB=id(101),actorC=id(102),p=id(200),q=id(201),r=id(202),w=id(210),x=id(211);
const create=(entityType,entityId,values)=>({entityType,entityId,action:'create',values});
const edit=(entityId,values)=>({entityType:'project',entityId,action:'patch',values});
const project=i=>create('project',i,{title:'Fixture '+i,description:'',status:'active',priority:3,archived:false});
const work=i=>create('workItem',i,{projectId:p,parentId:null,kind:'task',title:'Work',status:'todo',archived:false,required:true,acceptanceRequired:false,weight:1,progressMode:'manual',progress:0,orderKey:0});
const dep=(n,a,b)=>create('dependency',id(n),{predecessorId:a,successorId:b,type:'FS',lagDays:0,active:true,archived:false});
const add=(d,n,actorId,effects)=>appendCommand(d,{eventId:id(n),actorId,recordedAt:1000-n,effects}).data;
const base=add(emptyDomain(),1,actorA,[project(p),project(q),project(r),work(w),work(x)]);
const draft=(a,b)=>unionCandidate(a,b).data;
const select=(d,selectedEventIds,n=20)=>appendSelection(d,{eventId:id(n),actorId:actorC,recordedAt:1200,reason:'Explicit selection of whole commands',selectedEventIds});
const code=(fn,c)=>assert.throws(fn,e=>e.code===c);
test('dependency cycle resolved by explicit whole-command selection; both originals and checkpoint survive',()=>{
 const left=appendCheckpoint(add(base,2,actorA,[dep(300,w,x)]),{id:id(400),actorId:actorA,observedAt:1100}).data;
 const right=add(base,3,actorB,[dep(301,x,w)]),d=draft(left,right),before=canonicalString(d);
 const out=select(d,[id(3)]);
 assert.equal(out.state.has(id(300)),false);assert.equal(out.state.has(id(301)),true);
 assert.equal(out.data.events.length,4);assert.equal(canonicalString(d),before);
 assert.equal(validateCandidate(out.data),true);
 assert.deepEqual(projectHistory([...out.data.events].reverse()).state,out.state);
 assert.equal(observationAt(out.data.events,out.data.checkpoints,1100).snapshot.some(r=>r.id===id(300)),true);
 assert.deepEqual(mergeCandidate(out.data,left),mergeCandidate(left,out.data));
 code(()=>add(out.data,21,actorC,[dep(300,w,x)]),'DEPENDENCY_CYCLE');
 // Even a structurally compatible new create cannot reuse a rejected ID.
 code(()=>add(out.data,21,actorC,[dep(300,x,w)]),'DUPLICATE_EDGE');
 const free=create('dependency',id(300),{predecessorId:w,successorId:x,type:'FS',lagDays:0,active:false,archived:false});
 code(()=>add(out.data,21,actorC,[free]),'ENTITY_ID_COLLISION');
});
test('atomic command selection never splits a command or suppresses unrelated observed command',()=>{
 const a=add(base,2,actorA,[edit(p,{title:'Left'}),edit(q,{description:'Atomic'})]);
 const b=add(base,3,actorB,[edit(p,{title:'Right'})]);
 const c=add(base,4,id(104),[edit(r,{description:'Unrelated'})]);
 const d={...emptyDomain(),events:unionEvents(unionEvents(a.events,b.events),c.events)};
 const out=select(d,[id(2)]);
 assert.equal(out.state.get(p).fields.title,'Left');assert.equal(out.state.get(q).fields.description,'Atomic');
 assert.equal(out.state.get(r).fields.description,'Unrelated');
 assert.equal(out.data.events.length,5);
 const forged=structuredClone(out.data);forged.events.at(-1).effects.pop();
 assert.equal(validateCandidate(forged),false);
 const other=select(d,[id(3)],21);
 assert.equal(other.state.get(q).fields.description,'');
});
test('all independent groups must be explicitly handled; selecting incompatible commands fails',()=>{
 const a=add(base,2,actorA,[edit(p,{title:'A'})]),b=add(base,3,actorB,[edit(p,{title:'B'})]);
 const c=add(base,4,id(104),[edit(q,{title:'C'})]),d=add(base,5,id(105),[edit(q,{title:'D'})]);
 const all={...emptyDomain(),events:[a,b,c,d].map(x=>x.events).reduce(unionEvents,[])};
 code(()=>select(all,[id(2)]),'INCOMPLETE_SELECTION');
 code(()=>select(all,[id(2),id(3),id(4)]),'OVERLAPPING_SELECTION');
 const out=select(all,[id(2),id(5)]);
 assert.equal(out.state.get(p).fields.title,'A');assert.equal(out.state.get(q).fields.title,'D');
 assert.equal(out.data.events.length,6);
 assert.equal(validateCandidate(out.data),true);
});
test('late descendants, concurrent resolutions, and forged selection do not get a winner',()=>{
 const a=add(base,2,actorA,[edit(p,{title:'A'})]),b=add(base,3,actorB,[edit(p,{title:'B'})]),d=draft(a,b);
 const later=add(a,4,actorA,[edit(q,{title:'Dependent'})]);
 for(const pick of [2,3])assert.equal(projectHistory(appendSelection(draft(later,b),{eventId:id(22),actorId:id(105),recordedAt:1200,reason:'Continued work',selectedEventIds:[id(pick)]}).data.events).state.get(q).fields.title,'Dependent');
 const first=select(d,[id(2)]).data;
 const second=appendSelection(d,{eventId:id(21),actorId:id(105),recordedAt:1200,reason:'Explicit other choice',selectedEventIds:[id(3)]}).data;
 const rivals=unionCandidate(first,second);assert.equal(rivals.projection.conflict.type,'concurrent-resolution');assert.equal(rivals.projection.state,null);assert.equal(validateCandidate(rivals.data),false);
 const merged=mergeCandidate(first,later);
 assert.equal(merged.events.length,5);
 assert.equal(projectHistory(merged.events).state.get(p).fields.title,'A');
 assert.equal(projectHistory(merged.events).state.get(q).fields.title,'Dependent');
 assert.deepEqual(mergeCandidate(later,first),merged);
 const unsafe=add(a,5,actorA,[edit(p,{title:'Late dependent overwrite'})]);
 // Built on the chosen version: it stays. On the other version it needs a choice.
 assert.equal(unionCandidate(first,unsafe).projection.state.get(p).fields.title,'Late dependent overwrite');
 assert.equal(unionCandidate(second,unsafe).projection.conflict.type,'late-change');
 const tampered=structuredClone(first);tampered.events.at(-1).selectedEventIds=[id(3)];
 assert.equal(validateCandidate(tampered),false);
});
test('immutable records in a conflicting command cannot be suppressed by selection',()=>{
 const record=create('timeEntry',id(500),{projectId:p,date:'2026-12-01',minutes:10});
 const a=add(base,2,actorA,[record,edit(p,{title:'A'})]),b=add(base,3,actorB,[edit(p,{title:'B'})]);
 code(()=>select(draft(a,b),[id(3)]),'IMMUTABLE_SELECTION');
});

test('a chain of edits is chosen in order, never a later edit without the one it builds on',()=>{
 const a=add(base,2,actorA,[edit(p,{title:'Left',description:'Original branch context'})]);
 const follow=add(a,4,actorA,[edit(p,{title:'Left later'})]);
 const b=add(base,3,actorB,[edit(p,{title:'Right'})]);
 const d=draft(follow,b);
 assert.deepEqual(d.events.map(e=>e.eventId).sort(),[id(1),id(2),id(3),id(4)]);
 code(()=>select(d,[id(4)]),'INCOMPLETE_SELECTION');
 code(()=>select(d,[id(3),id(4)]),'INCOMPLETE_SELECTION');code(()=>select(d,[id(2),id(3)]),'OVERLAPPING_SELECTION');
 for(const [chosen,title,description] of [[[id(2)],'Left','Original branch context'],[[id(2),id(4)],'Left later','Original branch context'],[[id(3)],'Right','']]){
  const fields=select(d,chosen).state.get(p).fields;assert.equal(fields.title,title);assert.equal(fields.description??'',description);
 }
});
