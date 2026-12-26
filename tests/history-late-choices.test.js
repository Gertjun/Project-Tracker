// WP2.3: a device that missed a decision, or made the same decision itself,
// can always merge. What does not hold on top of that decision becomes an
// explicit conflict that can be settled. Synthetic data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {emptyDomain} from '../js/data/schema.js';
import {mergeWorkspace,inspectWorkspace,validateWorkspace} from '../js/data/workspace.js';
import {appendCommand,appendSelection} from '../js/domain/commands.js';
import {prepareWorkspaceMutation} from '../js/domain/mutation-boundary.js';
import {attemptFields} from '../js/domain/historical-records.js';
import {createCheckpoint} from '../js/history/checkpoints.js';
const id=(n,p='a')=>p+'0000000-0000-4000-8000-'+n.toString(16).padStart(12,'0');
const A=id(1,'b'),B=id(2,'b'),C=id(3,'b');let next=0;
const project={title:'Project',description:'',status:'active',priority:3,archived:false};
const work={projectId:id(0,'c'),parentId:null,kind:'task',title:'Work',status:'todo',archived:false,required:true,acceptanceRequired:true,weight:1,progressMode:'manual',progress:0,orderKey:0};
const patch=(n,values)=>({entityType:'workItem',entityId:id(n,'d'),action:'patch',values});
const task=(n,extra={})=>({entityType:'workItem',entityId:id(n,'d'),action:'create',values:{...work,...extra}});
const add=(d,actorId,...effects)=>appendCommand(d,{eventId:id(++next),actorId,recordedAt:1000,effects}).data;
const choose=(d,actorId,selectedEventIds)=>appendSelection(d,{eventId:id(++next),actorId,recordedAt:1000,reason:'Synthetic choice',selectedEventIds}).data;
const last=d=>d.events.at(-1).eventId,field=(d,n,key)=>inspectWorkspace(d).state.get(id(n,'d')).fields[key];
const conflictOf=d=>inspectWorkspace(d).conflicts[0];
const base=add(emptyDomain(),A,{entityType:'project',entityId:id(0,'c'),action:'create',values:project},...Array.from({length:12},(_,i)=>task(i)));
// Both devices edit the same title; returns the merged vault and both commands.
function clash(d,n){const a=add(d,A,patch(n,{title:'A'+n})),b=add(d,B,patch(n,{title:'B'+n}));return {data:mergeWorkspace(a,b),a:last(a),b:last(b)};}
const merge=(x,y)=>{const m=mergeWorkspace(x,y);assert.deepEqual(mergeWorkspace(y,x),m);assert.deepEqual(mergeWorkspace(m,x),m);return m;};
const first=clash(base,1),one=choose(first.data,A,[first.a]);

test('a device that missed a choice merges ordinary work: fields, new items, subtasks, archive and test records',()=>{
 for(const effects of [[patch(7,{status:'doing'})],[patch(7,{progress:0.5,weight:3})],[task(20)],[task(21,{parentId:id(7,'d'),kind:'subtask'}),patch(7,{progressMode:'derived',progress:null})],
  [{entityType:'workItem',entityId:id(7,'d'),action:'archive'}]]){
  const late=add(base,C,...effects),merged=merge(one,late),view=inspectWorkspace(merged);
  assert.equal(view.status,'known');assert.equal(view.state.get(id(1,'d')).fields.title,'A1');
  for(const x of effects)assert.equal(view.state.has(x.entityId),true);
  add(merged,B,patch(2,{title:'Continues'}));
 }
 const eventId=id(++next),values=attemptFields(base.events,{eventId,targetId:id(7,'d'),recordedAt:1000,result:'passed',reason:'Synthetic'},'testRecord');
 const tested=appendCommand(base,{eventId,actorId:C,recordedAt:1000,effects:[{entityType:'testRecord',entityId:id(1,'2'),action:'create',values}]}).data;
 const merged=merge(one,tested);assert.equal(inspectWorkspace(merged).state.has(id(1,'2')),true);
 const forged=structuredClone(merged);forged.events.find(e=>e.eventId===eventId).effects[0].values.criterionIds=[id(9,'e')];assert.equal(validateWorkspace(forged),false);
});
test('missing the second choice after seeing the first, or missing both, does not block a merge',()=>{
 const second=clash(one,2),two=choose(second.data,B,[second.b]);
 for(const start of [one,base]){
  const late=add(add(start,C,patch(7,{title:'Late'})),C,patch(7,{status:'doing'})),merged=merge(two,late);
  assert.equal(field(merged,7,'title'),'Late');assert.equal(field(merged,7,'status'),'doing');assert.equal(field(merged,2,'title'),'B2');
  const third=clash(merged,3),three=choose(third.data,C,[third.a]);assert.equal(inspectWorkspace(three).resolved.length,3);
 }
});
test('late work on the decided item is an explicit conflict: keep the decision or take the late work',()=>{
 let late=add(base,C,patch(1,{title:'Late title'}));const title=last(late);late=add(late,C,patch(1,{status:'doing'}));const status=last(late);
 late=add(late,C,patch(8,{title:'Unrelated'}));
 const merged=merge(one,late),view=inspectWorkspace(merged),conflict=view.conflicts[0],decision=last(one);
 assert.equal(view.status,'conflict');assert.equal(conflict.type,'late-change');assert.equal(view.safeState.size,0);
 assert.deepEqual(conflict.eventIds,[decision,title,status].sort());assert.deepEqual(conflict.entityIds,[id(1,'d')]);
 // Nothing can be added before somebody chooses, and events cannot be forged in.
 assert.throws(()=>add(merged,A,patch(3,{title:'No'})),e=>e.code==='UNRESOLVED_CONFLICT');
 for(const wrong of [[],[decision,title].sort(),[id(999)]])assert.throws(()=>choose(merged,A,wrong),e=>e.code==='INVALID_SELECTION');
 const ignores=structuredClone(merged);ignores.events.push({eventId:id(++next),actorId:A,actorSeq:4,parentEventIds:[...view.frontier],eventVersion:1,recordedAt:1000,type:'command',effects:[patch(3,{title:'Ignores it'})]});
 assert.equal(validateWorkspace(ignores),false);
 const kept=choose(merged,B,[decision]);assert.equal(field(kept,1,'title'),'A1');assert.equal(field(kept,1,'status'),'todo');assert.equal(field(kept,8,'title'),'Unrelated');
 const taken=choose(merged,A,[title,status].sort());assert.equal(field(taken,1,'title'),'Late title');assert.equal(field(taken,1,'status'),'doing');assert.equal(field(taken,8,'title'),'Unrelated');
 assert.equal(taken.events.length,merged.events.length+1);
 const forged=structuredClone(taken);forged.events.find(e=>e.eventId===last(taken)).effects[0].values.title='Forged';assert.equal(validateWorkspace(forged),false);
 // Later work, test records and observations build on the chosen result.
 const eventId=id(++next),values=attemptFields(taken.events,{eventId,targetId:id(1,'d'),recordedAt:1000,result:'passed',reason:'Synthetic'},'testRecord');
 const tested=appendCommand(taken,{eventId,actorId:A,recordedAt:1000,effects:[{entityType:'testRecord',entityId:id(2,'2'),action:'create',values}]}).data;
 tested.checkpoints=[createCheckpoint(tested.events,{id:id(1,'9'),actorId:A,observedAt:1}),createCheckpoint(tested.events,{id:id(2,'9'),actorId:B,observedAt:1,frontier:[last(taken)]})];
 assert.equal(inspectWorkspace(tested).status,'known');
 const wrong=structuredClone(tested);wrong.checkpoints[1].snapshot.find(r=>r.id===id(8,'d')).fields.title='Work';assert.equal(validateWorkspace(wrong),false);
 // Two devices that settle it differently get an ordinary choice between both.
 const both=merge(kept,taken);assert.equal(conflictOf(both).type,'concurrent-resolution');
 assert.equal(field(choose(both,C,[last(taken)]),1,'title'),'Late title');
});
test('late work of two devices on one item is never merged by order: contradicting edits need one choice',()=>{
 const c=add(base,C,patch(1,{title:'From C'})),e=add(base,id(4,'b'),patch(1,{title:'From E'})),f=add(base,id(5,'b'),patch(1,{status:'doing'}));
 const merged=merge(merge(merge(one,c),e),f);assert.equal(conflictOf(merged).eventIds.length,4);
 assert.throws(()=>choose(merged,A,[last(c),last(e)].sort()),x=>x.code==='OVERLAPPING_SELECTION');
 const settled=choose(merged,A,[last(e),last(f)].sort());assert.equal(field(settled,1,'title'),'From E');assert.equal(field(settled,1,'status'),'doing');
});
test('evidence observed after a late choice uses the decided records, also when a decision rejected earlier work',()=>{
 const criterion=(n,text)=>({entityType:'criterion',entityId:id(n,'e'),action:'create',values:{targetId:id(5,'d'),text,required:true,archived:false}});
 const start=add(base,A,criterion(1,'One'),criterion(2,'Two'));
 const edit=(d,actor,text,extra=[])=>add(d,actor,{entityType:'criterion',entityId:id(1,'e'),action:'patch',values:{text}},...extra);
 const archive={entityType:'criterion',entityId:id(2,'e'),action:'archive'};
 const a=edit(start,A,'Kept'),b=edit(start,B,'Rejected',[archive]),decided=choose(mergeWorkspace(a,b),A,[last(a)]);
 const late=add(start,C,{entityType:'criterion',entityId:id(1,'e'),action:'patch',values:{required:false}}),merged=merge(decided,late);
 for(const pick of [[last(decided)],[last(late)]]){
  const settled=choose(merged,B,pick),eventId=id(++next),values=attemptFields(settled.events,{eventId,targetId:id(5,'d'),recordedAt:1000,result:'passed',reason:'Synthetic'},'testRecord');
  assert.deepEqual(values.criterionIds,[id(1,'e'),id(2,'e')]);
  const tested=appendCommand(settled,{eventId,actorId:B,recordedAt:1000,effects:[{entityType:'testRecord',entityId:id(3,'2'),action:'create',values}]}).data;
  assert.equal(validateWorkspace(tested),true);
 }
});
test('both devices settle the same conflict and continue: later work of both is kept after a review',()=>{
 const left=add(add(one,A,patch(1,{status:'doing'})),A,task(30));
 for(const same of [true,false]){
  const other=choose(first.data,B,[same?first.a:first.b]),right=add(add(other,B,patch(1,{description:'From B'})),B,patch(9,{title:'Also B'}));
  const merged=merge(left,right),view=inspectWorkspace(merged);
  assert.equal(view.conflicts[0].type,'concurrent-resolution');assert.deepEqual(view.conflicts[0].eventIds,[last(one),last(other)].sort());
  const reviewed=choose(merged,C,[last(one)]);
  assert.deepEqual(reviewed.events.find(e=>e.eventId===last(reviewed)).resolves,view.conflicts[0].eventIds);
  let settled=reviewed;
  if(same)assert.equal(inspectWorkspace(reviewed).status,'known');
  else{const c=conflictOf(reviewed);assert.equal(c.type,'late-change');settled=choose(reviewed,C,[last(reviewed)]);}
  assert.equal(field(settled,1,'title'),'A1');assert.equal(field(settled,1,'status'),'doing');assert.equal(field(settled,1,'description')??'',same?'From B':'');
  assert.equal(field(settled,9,'title'),'Also B');assert.equal(inspectWorkspace(settled).state.has(id(30,'d')),true);
  add(settled,A,patch(9,{title:'Continues'}));
  const cp=createCheckpoint(settled.events,{id:id(5,'9'),actorId:A,observedAt:1});assert.equal(validateWorkspace({...settled,checkpoints:[cp]}),true);
 }
});
test('a review stays possible when the kept work of both devices clashes with each other',()=>{
 const left=add(one,A,patch(9,{title:'A9'})),other=choose(first.data,B,[first.a]),right=add(other,B,patch(9,{title:'B9'})),merged=merge(left,right);
 const {data:reviewed}=prepareWorkspaceMutation(merged,{kind:'selection',input:{eventId:id(++next),actorId:C,recordedAt:1000,reason:'Review',selectedEventIds:[last(one)]}});
 const c=conflictOf(reviewed);assert.equal(c.type,'concurrent-field');assert.deepEqual(c.eventIds,[last(left),last(right)].sort());
 assert.equal(field(choose(reviewed,C,[last(right)]),9,'title'),'B9');
});
test('reference volume: 300 late commands merge after a missed choice, also when many of them clash',t=>{
 let d=add(base,A,...Array.from({length:200},(_,i)=>task(100+i)));for(let i=0;i<4;i++)d=add(d,A,...Array.from({length:200},(_,j)=>task(300+i*200+j)));
 const extend=(data,actorId,effects)=>{let tip=inspectWorkspace(data).frontier,seq=data.events.filter(e=>e.actorId===actorId).length;const events=[...data.events];
  for(const x of effects){const eventId=id(++next);events.push({eventId,actorId,actorSeq:++seq,parentEventIds:tip,eventVersion:1,recordedAt:1000,type:'command',effects:[x]});tip=[eventId];}return {...data,events};};
 const c=clash(d,1),decided=choose(c.data,A,[c.a]),current=extend(decided,A,Array.from({length:9700},(_,i)=>patch(100+i%400,{title:'R'+i})));
 for(const clashing of [0,280]){
  const late=extend(d,C,Array.from({length:300},(_,i)=>i<clashing?patch(1,{title:'Late '+i}):patch(600+i,{status:'doing'})));
  let s=performance.now(),merged=mergeWorkspace(current,late);t.diagnostic('PERF_LATE '+JSON.stringify({clashing,merge:Math.round(performance.now()-s)}));
  // One choice names at most 255 commands; the rest follows in the next one.
  let rounds=0;while(inspectWorkspace(merged).status==='conflict'){const ids=conflictOf(merged).eventIds;merged=choose(merged,A,ids.filter(x=>merged.events.find(e=>e.eventId===x).type==='resolution'));rounds++;}
  assert.equal(rounds,clashing?2:0);assert.equal(field(merged,1,'title'),'A1');assert.equal(field(merged,899,'status'),'doing');
 }
});
