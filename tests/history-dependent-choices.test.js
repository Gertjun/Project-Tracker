// WP2.3: choices about records that only exist, or only have their meaning,
// because of work that another choice leaves open. Every valid vault keeps at
// least one possible choice, and no work disappears without a question.
// Synthetic data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyDomain} from '../js/data/schema.js';
import {mergeWorkspace,inspectWorkspace,validateWorkspace} from '../js/data/workspace.js';
import {appendCommand,appendSelection} from '../js/domain/commands.js';
import {attemptFields} from '../js/domain/historical-records.js';
import {createCheckpoint} from '../js/history/checkpoints.js';
const id=(n,p='a')=>p+'0000000-0000-4000-8000-'+n.toString(16).padStart(12,'0');
const A=id(1,'b'),B=id(2,'b'),C=id(3,'b'),D=id(4,'b'),E=id(5,'b');let next=0;
const project={entityType:'project',entityId:id(0,'c'),action:'create',values:{title:'Project',description:'',status:'active',priority:3,archived:false}};
const task=(n,values={})=>({entityType:'workItem',entityId:id(n,'d'),action:'create',values:{projectId:id(0,'c'),parentId:null,kind:'task',title:'Work',status:'todo',archived:false,required:true,acceptanceRequired:true,weight:1,progressMode:'manual',progress:0,orderKey:0,...values}});
const subtask=(n,parent)=>[patch(parent,{progressMode:'derived',progress:null}),task(n,{parentId:id(parent,'d'),kind:'subtask'})];
const patch=(n,values)=>({entityType:'workItem',entityId:id(n,'d'),action:'patch',values}),archive=n=>({entityType:'workItem',entityId:id(n,'d'),action:'archive'});
const link=(n,from,to)=>({entityType:'dependency',entityId:id(n,'e'),action:'create',values:{predecessorId:id(from,'d'),successorId:id(to,'d'),type:'FS',lagDays:0,active:true,archived:false}});
const input=(actorId,extra)=>({eventId:id(++next),actorId,recordedAt:1000,...extra});
const add=(d,actorId,...effects)=>appendCommand(d,input(actorId,{effects})).data;
const choose=(d,actorId,...ids)=>appendSelection(d,input(actorId,{reason:'Synthetic choice',selectedEventIds:[...ids].sort()})).data;
const refused=(d,code,...ids)=>assert.throws(()=>choose(d,A,...ids),e=>code?e.code===code:typeof e.code==='string'&&e.name==='HistoryError');
const last=d=>d.events.at(-1).eventId,view=d=>inspectWorkspace(d),conflicts=d=>view(d).conflicts.map(c=>c.type);
const fields=(d,n)=>{const v=view(d);assert.equal(v.status,'known');return v.state.get(id(n,'d'))?.fields;};
const named=d=>view(d).conflicts.flatMap(c=>c.eventIds).sort();
const merge=(...all)=>all.reduce((x,y)=>{const m=mergeWorkspace(x,y);assert.deepEqual(mergeWorkspace(y,x),m);return m;});
const base=add(emptyDomain(),A,project,task(1),task(2),task(3),task(4));
// A known state can be used: observe it, register on it, and continue on it.
function usable(d,n){
 const eventId=id(++next),values=attemptFields(d.events,{eventId,targetId:id(n,'d'),recordedAt:1000,result:'passed',reason:'Synthetic'},'testRecord');
 const tested=appendCommand(d,{eventId,actorId:E,recordedAt:1000,effects:[{entityType:'testRecord',entityId:id(next,'2'),action:'create',values}]}).data;
 tested.checkpoints=[createCheckpoint(tested.events,{id:id(1,'9'),actorId:E,observedAt:1})];assert.equal(validateWorkspace(tested),true);
}
// A changes task 1 and creates task 10; C changed task 1 as well. A and B, who
// both saw task 10, change that one differently.
function dependent(start,second){
 const a1=add(start,A,patch(1,{title:'1 A'})),made=add(a1,A,task(10)),c=add(start,C,patch(1,{title:'1 C'}));
 const a=add(made,A,patch(10,{title:'10 A'})),b=add(made,B,second);
 return {data:merge(a,b,c),a1:last(a1),c1:last(c),a10:last(a),b10:last(b)};
}
function fourWays(start){
 for(const [second,read,expected] of [[patch(10,{title:'10 B'}),f=>f.title,['10 A','10 B']],[archive(10),f=>[f.title,f.archived],[['10 A',false],['Work',true]]]]){
  const v=dependent(start,second);assert.deepEqual(named(v.data),[v.a1,v.c1,v.a10,v.b10].sort());
  for(const [first,title] of [[v.a1,'1 A'],[v.c1,'1 C']])for(const [i,pick] of [v.a10,v.b10].entries()){
   const done=choose(v.data,D,first,pick),decision=done.events.find(e=>e.eventId===id(next));
   assert.equal(fields(done,1).title,title);assert.deepEqual(read(fields(done,10)),expected[i]);
   assert.deepEqual(decision.resolves,named(v.data));assert.deepEqual(decision.selectedEventIds,[first,pick].sort());assert.equal(decision.effects.length,2);
   if(!fields(done,10).archived)usable(done,10);
   usable(done,1);
   // The recorded content is still checked in full.
   const forged=structuredClone(done);forged.events.find(e=>e.eventId===decision.eventId).effects.pop();assert.equal(validateWorkspace(forged),false);
   const other=structuredClone(done);other.events.find(e=>e.eventId===decision.eventId).selectedEventIds=[first,pick===v.a10?v.b10:v.a10].sort();assert.equal(validateWorkspace(other),false);
  }
  // Both conflicts need an answer: either version of task 10 can hold.
  for(const one of [v.a1,v.c1,v.a10,v.b10])refused(v.data,null,one);
 }
}
test('a conflict about a task made after another conflicting change can be settled in every combination',()=>fourWays(base));
test('the same after an earlier choice',()=>{
 const x=add(base,A,patch(2,{title:'2 A'})),y=add(base,C,patch(2,{title:'2 C'}));
 const start=choose(merge(x,y),A,last(y));fourWays(start);assert.equal(fields(start,2).title,'2 C');
});
test('a subtask that does not fit the other choice comes back as a question, with the change to it',()=>{
 const start=add(base,A,...subtask(5,1)),a1=add(start,A,patch(1,{title:'1 A'})),made=add(a1,A,task(10,{parentId:id(1,'d'),kind:'subtask'})),c=add(start,C,archive(5),archive(1));
 const a=add(made,A,patch(10,{title:'10 A'})),b=add(made,B,patch(10,{title:'10 B'})),all=merge(a,b,c);assert.deepEqual(named(all),[last(a1),last(a),last(b),last(c)].sort());
 const kept=choose(all,D,last(a1),last(b));assert.equal(fields(kept,1).title,'1 A');assert.equal(fields(kept,10).title,'10 B');usable(kept,10);
 const asked=choose(all,D,last(c),last(b)),decision=id(next);
 assert.deepEqual(conflicts(asked),['late-change']);assert.deepEqual(named(asked),[decision,last(made),last(b)].sort());
 const without=choose(asked,D,decision);assert.equal(fields(without,1).archived,true);assert.equal(fields(without,10),undefined);usable(without,2);
});
test('a task made in the conflicting change itself: the conflict about it is postponed, not decided',()=>{
 const made=add(base,A,patch(1,{title:'1 A'}),task(10)),c=add(base,C,patch(1,{title:'1 C'}));
 const a=add(made,A,patch(10,{title:'10 A'})),b=add(made,B,patch(10,{title:'10 B'})),all=merge(a,b,c);
 const kept=choose(all,D,last(made),last(b));assert.equal(fields(kept,1).title,'1 A');assert.equal(fields(kept,10).title,'10 B');
 // Without A's change there is no task 10, so nothing can be chosen about it.
 const asked=choose(all,D,last(c)),decision=asked.events.find(e=>e.eventId===id(next));
 assert.deepEqual(decision.resolves,[last(made),last(c)].sort());
 assert.deepEqual(conflicts(asked),['late-change']);assert.deepEqual(named(asked),[decision.eventId,last(a),last(b)].sort());
 const done=choose(asked,D,decision.eventId);assert.equal(fields(done,1).title,'1 C');assert.equal(fields(done,10),undefined);usable(done,1);
 // With A's change chosen the other conflict still needs an answer.
 refused(all,'INCOMPLETE_SELECTION',last(made));
 // An edit is never chosen without the earlier one in the same conflict.
 const later=add(add(base,A,patch(3,{title:'3 A'})),A,patch(3,{title:'3 A2'}));refused(merge(later,add(base,B,patch(3,{title:'3 B'}))),'INCOMPLETE_SELECTION',last(later));
});
test('a task that already existed and was changed in the unchosen command is asked about and can still be applied',()=>{
 const first=add(base,A,patch(1,{title:'1 A'}),patch(2,{title:'2 A'})),c=add(base,C,patch(1,{title:'1 C'}));
 const a=add(first,A,patch(2,{status:'doing'})),b=add(first,B,patch(2,{status:'done'})),all=merge(a,b,c);
 const asked=choose(all,D,last(c));assert.deepEqual(conflicts(asked),['late-change']);
 const done=choose(asked,D,last(b));assert.equal(fields(done,1).title,'1 C');assert.equal(fields(done,2).title,'Work');assert.equal(fields(done,2).status,'done');usable(done,2);
});
test('archiving next to a dependency that only the author of the other choice had seen',()=>{
 const linked=add(base,C,link(1,1,3)),archived=add(base,A,archive(1)),b=add(base,B,patch(1,{title:'1 B'}));
 const d=add(linked,D,patch(2,{title:'2 D'})),e=add(base,E,patch(2,{title:'2 E'})),all=merge(archived,b,d,e);
 for(const [pick,title] of [[last(d),'2 D'],[last(e),'2 E']]){
  const asked=choose(all,A,last(archived),pick),decision=id(next);
  assert.deepEqual(conflicts(asked),['late-change']);assert.deepEqual(named(asked),[decision,last(linked)].sort());
  const done=choose(asked,A,decision);assert.equal(fields(done,1).archived,true);assert.equal(fields(done,2).title,title);assert.equal(view(done).state.has(id(1,'e')),false);usable(done,2);
 }
 const kept=choose(all,A,last(b),last(d));assert.equal(fields(kept,1).title,'1 B');assert.equal(view(kept).state.has(id(1,'e')),true);
});
test('work that one rival kept and another left out survives when a third decision becomes the basis',()=>{
 for(const [extra,has] of [[[patch(2,{description:'Note'})],d=>fields(d,2).description==='Note'],[subtask(20,2),d=>fields(d,20)!==undefined]]){
  const a=add(base,A,patch(1,{title:'1 A'})),b1=add(base,B,patch(1,{title:'1 B'})),byA=choose(merge(a,b1),A,last(a));
  const b2=add(b1,B,patch(2,{title:'2 B'})),b=add(b2,B,...extra),c=add(base,C,patch(2,{title:'2 C'})),both=merge(b,c);
  const byB=choose(both,B,last(b2));assert.equal(has(byB),true);
  let byC=choose(both,C,last(c));assert.deepEqual(conflicts(byC),['late-change']);byC=choose(byC,C,last(byC));assert.equal(has(byC),false);
  const merged=merge(byA,byB,byC);assert.deepEqual(conflicts(merged),['concurrent-resolution']);
  const open=choose(merged,A,last(byA));assert.deepEqual(conflicts(open),['concurrent-field']);assert.deepEqual(named(open),[last(b2),last(c)].sort());
  const done=choose(open,A,last(b2));assert.equal(fields(done,1).title,'1 A');assert.equal(fields(done,2).title,'2 B');assert.equal(has(done),true);usable(done,extra.length>1?20:2);
  // The other title was never combined with that work, so it is asked about.
  const asked=choose(open,A,last(c)),decision=id(next);assert.deepEqual(conflicts(asked),['late-change']);assert.deepEqual(named(asked),[decision,last(b)].sort());
  const left=choose(asked,A,decision);assert.equal(fields(left,2).title,'2 C');assert.equal(has(left),false);
  const taken=choose(asked,A,last(b));assert.equal(fields(taken,2).title,'2 C');assert.equal(has(taken),true);
 }
});
