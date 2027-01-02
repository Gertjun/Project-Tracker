// WP2.3: decisions made on different knowledge, further decisions on top of an
// unreviewed one, and independent project edits that end up inside a conflict.
// Synthetic data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {emptyDomain} from '../js/data/schema.js';
import {mergeWorkspace,inspectWorkspace,validateWorkspace} from '../js/data/workspace.js';
import {appendCommand,appendSelection,appendIndependentCommand} from '../js/domain/commands.js';
import {attemptFields} from '../js/domain/historical-records.js';
import {createCheckpoint} from '../js/history/checkpoints.js';
const id=(n,p='a')=>p+'0000000-0000-4000-8000-'+n.toString(16).padStart(12,'0');
const A=id(1,'b'),B=id(2,'b'),C=id(3,'b'),D=id(4,'b');let next=0;
const project=n=>({entityType:'project',entityId:id(n,'c'),action:'create',values:{title:'Project',description:'',status:'active',priority:3,archived:false}});
const task=(n,p=0)=>({entityType:'workItem',entityId:id(n,'d'),action:'create',values:{projectId:id(p,'c'),parentId:null,kind:'task',title:'Work',status:'todo',archived:false,required:true,acceptanceRequired:true,weight:1,progressMode:'manual',progress:0,orderKey:0}});
const patch=(n,values)=>({entityType:'workItem',entityId:id(n,'d'),action:'patch',values}),rename=(n,values)=>({entityType:'project',entityId:id(n,'c'),action:'patch',values});
const input=(actorId,extra)=>({eventId:id(++next),actorId,recordedAt:1000,...extra});
const add=(d,actorId,...effects)=>appendCommand(d,input(actorId,{effects})).data;
const loose=(d,actorId,...effects)=>appendIndependentCommand(d,input(actorId,{effects})).data;
const choose=(d,actorId,ids)=>appendSelection(d,input(actorId,{reason:'Synthetic choice',selectedEventIds:[...ids].sort()})).data;
const last=d=>d.events.at(-1).eventId,view=d=>inspectWorkspace(d);
const field=(d,n,key,p='d')=>{const v=view(d);assert.equal(v.status,'known');return v.state.get(id(n,p)).fields[key];};
const type=d=>view(d).conflicts[0]?.type;
const merge=(...all)=>all.reduce((x,y)=>{const m=mergeWorkspace(x,y);assert.deepEqual(mergeWorkspace(y,x),m);return m;});
const base=add(emptyDomain(),A,project(0),project(1),project(2),...Array.from({length:12},(_,i)=>task(i)),task(50,1));
function clash(d,n,x=A,y=B){const a=add(d,x,patch(n,{title:'X'+n})),b=add(d,y,patch(n,{title:'Y'+n}));return {data:merge(a,b),x:last(a),y:last(b)};}

test('two devices that settled different conflicts keep both choices and all later work after one review',()=>{
 const left=clash(base,1,A,C),right=clash(base,2,B,D);
 const one=add(add(choose(left.data,A,[left.x]),A,patch(1,{status:'doing'})),A,patch(3,{title:'A3'}));
 const two=add(add(choose(right.data,B,[right.y]),B,patch(2,{status:'done'})),B,patch(4,{title:'B4'}));
 const decisions=[one,two].map(d=>d.events.find(e=>e.type==='resolution').eventId),merged=merge(one,two);
 assert.equal(type(merged),'concurrent-resolution');assert.deepEqual(view(merged).conflicts[0].eventIds,[...decisions].sort());
 for(const pick of decisions){
  const done=choose(merged,A,[pick]);
  assert.equal(field(done,1,'title'),'X1');assert.equal(field(done,1,'status'),'doing');assert.equal(field(done,2,'title'),'Y2');assert.equal(field(done,2,'status'),'done');
  assert.equal(field(done,3,'title'),'A3');assert.equal(field(done,4,'title'),'B4');
  // A registration records what was observed, without the commands left out.
  const eventId=id(++next),values=attemptFields(done.events,{eventId,targetId:id(2,'d'),recordedAt:1000,result:'passed',reason:'Synthetic'},'testRecord');
  const tested=appendCommand(done,{eventId,actorId:B,recordedAt:1000,effects:[{entityType:'testRecord',entityId:id(1,'2'),action:'create',values}]}).data;
  tested.checkpoints=[createCheckpoint(tested.events,{id:id(1,'9'),actorId:B,observedAt:1})];assert.equal(validateWorkspace(tested),true);
  const wrong=structuredClone(tested);wrong.checkpoints[0].snapshot.find(r=>r.id===id(2,'d')).fields.title='X2';assert.equal(validateWorkspace(wrong),false);
 }
 // A review must name every latest decision it observed.
 const forged=structuredClone(choose(merged,A,[decisions[0]]));
 const review=forged.events.find(e=>e.type==='resolution'&&!decisions.includes(e.eventId));review.effects=structuredClone(forged.events.find(e=>e.eventId===decisions[1]).effects);
 assert.equal(validateWorkspace(forged),false);
});
test('evidence after such a review leaves out what the other device had rejected',()=>{
 const criterion=(n,text)=>({entityType:'criterion',entityId:id(n,'e'),action:'create',values:{targetId:id(5,'d'),text,required:true,archived:false}});
 const start=add(base,A,criterion(1,'One'),criterion(2,'Two')),edit=(d,actor,text,...extra)=>add(d,actor,{entityType:'criterion',entityId:id(1,'e'),action:'patch',values:{text}},...extra);
 const kept=edit(start,C,'Kept'),rejected=edit(start,D,'Rejected',{entityType:'criterion',entityId:id(2,'e'),action:'archive'});
 const c=clash(start,1,A,C),one=choose(c.data,A,[c.x]),two=choose(merge(kept,rejected),B,[last(kept)]),forked=structuredClone(two);
 // C cannot have made two different first edits, so let another device do one.
 for(const e of forked.events)if(e.eventId===last(kept))e.actorId=id(9,'b');
 const done=choose(merge(one,forked),A,[last(one)]),eventId=id(++next),values=attemptFields(done.events,{eventId,targetId:id(5,'d'),recordedAt:1000,result:'passed',reason:'Synthetic'},'testRecord');
 assert.deepEqual(values.criterionIds,[id(1,'e'),id(2,'e')]);
 assert.equal(validateWorkspace(appendCommand(done,{eventId,actorId:B,recordedAt:1000,effects:[{entityType:'testRecord',entityId:id(1,'2'),action:'create',values}]}).data),true);
});
test('the same conflict settled by two devices, one of which had received more work',()=>{
 const c=clash(base,1),one=add(choose(c.data,A,[c.x]),A,patch(1,{status:'doing'}));
 const more=merge(c.data,add(base,C,patch(5,{title:'C5'}))),same=add(choose(more,B,[c.x]),B,patch(1,{weight:4})),other=choose(more,B,[c.y]);
 const agreed=merge(one,same);assert.equal(type(agreed),'concurrent-resolution');
 for(const pick of view(agreed).conflicts[0].eventIds){const done=choose(agreed,C,[pick]);
  assert.equal(field(done,1,'title'),'X1');assert.equal(field(done,1,'status'),'doing');assert.equal(field(done,1,'weight'),4);assert.equal(field(done,5,'title'),'C5');}
 const settled=choose(merge(one,other),C,[last(other)]);assert.equal(type(settled),'late-change');
 const done=choose(settled,C,[last(settled)]);assert.equal(field(done,1,'title'),'Y1');assert.equal(field(done,1,'status'),'todo');assert.equal(field(done,5,'title'),'C5');
});
test('a further choice on top of an unreviewed double choice stays in force',()=>{
 const c=clash(base,1),one=choose(c.data,A,[c.x]),two=choose(c.data,B,[c.x]);
 const second=clash(one,2,A,C),deeper=add(choose(second.data,A,[second.y]),A,patch(2,{status:'doing'}));
 const merged=merge(deeper,add(two,B,patch(6,{title:'B6'})));assert.equal(type(merged),'concurrent-resolution');
 for(const pick of view(merged).conflicts[0].eventIds){const done=choose(merged,D,[pick]);
  assert.equal(field(done,1,'title'),'X1');assert.equal(field(done,2,'title'),'Y2');assert.equal(field(done,2,'status'),'doing');assert.equal(field(done,6,'title'),'B6');
  add(done,A,patch(2,{title:'Continues'}));}
});
test('later work that the chosen decision had kept never disappears because a rival left it out',()=>{
 const subtask=[patch(1,{progressMode:'derived',progress:null}),{...task(90),values:{...task(90).values,parentId:id(1,'d'),kind:'subtask'}}];
 for(const extra of [[patch(1,{description:'Note'})],subtask])for(const continued of [false,true]){
  const first=add(base,A,patch(1,{title:'X1'})),x=last(first),both=merge(add(first,A,...extra),add(base,B,patch(1,{title:'Y1'})));
  const y=both.events.find(e=>e.actorId===B).eventId,kept=(d,yes)=>{const s=view(d).state;assert.equal(s.has(id(90,'d'))||s.get(id(1,'d')).fields.description==='Note',yes);};
  let one=choose(both,A,[x]);const chosen=last(one);kept(one,true);
  if(continued)one=add(one,A,patch(1,{weight:7}));
  // The other device chose its own title, was asked about the rest and left it out.
  let two=choose(both,B,[y]);assert.equal(type(two),'late-change');two=choose(two,B,[last(two)]);kept(two,false);
  const merged=merge(one,two);assert.equal(type(merged),'concurrent-resolution');
  const done=choose(merged,C,[chosen]);
  assert.equal(field(done,1,'title'),'X1');assert.equal(field(done,1,'weight'),continued?7:1);kept(done,true);
  // A registration reads the same state, and work can go on.
  const eventId=id(++next),values=attemptFields(done.events,{eventId,targetId:id(extra===subtask?90:1,'d'),recordedAt:1000,result:'passed',reason:'Synthetic'},'testRecord');
  const tested=appendCommand(done,{eventId,actorId:C,recordedAt:1000,effects:[{entityType:'testRecord',entityId:id(2,'2'),action:'create',values}]}).data;
  assert.equal(validateWorkspace(tested),true);kept(add(tested,B,patch(1,{priority:2})),true);
  // Choosing the other decision still leaves it out, or asks about what A did later.
  const other=choose(merged,C,[last(two)]);if(continued)assert.equal(type(other),'late-change');else{assert.equal(field(other,1,'title'),'Y1');kept(other,false);}
 }
});
test('a question that the chosen decision had not answered comes back instead of being answered by a rival',()=>{
 // B's edit missed what A wrote to the same task, so both decisions left it open.
 const a=add(base,A,patch(1,{title:'X1'}),patch(2,{title:'A2'})),b1=add(base,B,patch(1,{title:'Y1'})),both=merge(a,add(b1,B,patch(2,{status:'done'}))),x=last(a);
 const one=choose(both,A,[x]);assert.equal(type(one),'late-change');
 let two=choose(both,C,[x]);two=choose(two,C,[last(two)]);assert.equal(field(two,2,'status'),'todo');
 const done=choose(merge(one,two),D,[last(one)]);assert.equal(type(done),'late-change');
 const late=view(done).conflicts[0].eventIds.filter(e=>done.events.find(q=>q.eventId===e).type==='command');assert.equal(late.length,1);
 assert.equal(field(choose(done,D,late),2,'status'),'done');
});
test('three devices decide on different work; contradictions come back as a question, nothing disappears silently',()=>{
 const c=clash(base,1),d=clash(base,2,C,D),both=merge(c.data,d.data);
 const x=choose(c.data,A,[c.x]),y=choose(both,B,[c.y,d.x]),z=choose(d.data,D,[d.y]),merged=merge(x,y,z);
 assert.equal(view(merged).conflicts[0].eventIds.length,3);
 let done=choose(merged,A,[last(x)]);
 // The first conflict is settled by the review. The others contradict each
 // other on the second one, so that conflict is open again.
 assert.equal(type(done),'concurrent-field');assert.deepEqual(view(done).conflicts[0].eventIds,[d.x,d.y].sort());
 done=choose(done,A,[d.y]);assert.equal(field(done,1,'title'),'X1');assert.equal(field(done,2,'title'),'Y2');
});
test('an independent project edit never blocks a choice or a merge, also when it missed the choice',()=>{
 const c=clash(base,1),edited=loose(loose(c.data,B,rename(1,{title:'Loose'})),B,rename(1,{description:'More'}));
 // The device that made it missed the choice.
 const one=add(choose(c.data,A,[c.x]),A,patch(3,{title:'A3'})),merged=merge(one,edited);
 assert.equal(field(merged,1,'title','c'),'Loose');assert.equal(field(merged,1,'description','c'),'More');assert.equal(field(merged,3,'title'),'A3');
 // Somebody else changed the same project: an explicit question, as for other late work.
 const touched=merge(add(one,A,rename(1,{priority:1})),edited);assert.equal(field(touched,1,'priority','c'),1);
 const before=choose(merge(c.data,add(base,C,rename(1,{title:'From C'}))),A,[c.x]),late=merge(before,edited);assert.equal(type(late),'late-change');
 const kept=choose(late,D,[last(before)]);assert.equal(field(kept,1,'title','c'),'From C');
 // Later the project itself becomes part of the conflict.
 const inside=merge(edited,add(base,C,rename(1,{title:'From C'}))),groups=view(inside).conflicts;assert.equal(groups.length,2);
 const chosen=choose(inside,D,[c.y].concat(groups.find(g=>!g.eventIds.includes(c.y)).eventIds.filter(x=>inside.events.find(e=>e.eventId===x).actorId===B)));
 assert.equal(field(chosen,1,'title','c'),'Loose');assert.equal(field(chosen,1,'description','c'),'More');
 // It still observes another conflict that nobody settled.
 const e=clash(base,2,C,D),open=loose(merge(c.data,e.data),B,rename(1,{title:'Still open'})),partly=merge(one,open),v=view(partly);
 assert.equal(v.conflicts.length,1);assert.equal(v.conflicts[0].type,'concurrent-field');assert.equal(v.safeState.get(id(1,'c')).fields.title,'Still open');
 const forged=structuredClone(partly);forged.events.find(x=>x.eventId===last(open)).effects[0].entityId=id(0,'c');assert.equal(validateWorkspace(forged),false);
 const finished=choose(partly,A,[e.x]);assert.equal(field(finished,1,'title','c'),'Still open');assert.equal(field(finished,2,'title'),'X2');
});
test('a chosen command that clashes with work outside the conflict can still be chosen',()=>{
 const dep=(n,from,to)=>({entityType:'dependency',entityId:id(n,'e'),action:'create',values:{predecessorId:id(from,'d'),successorId:id(to,'d'),type:'FS',lagDays:0,active:true,archived:false}});
 const archive={entityType:'workItem',entityId:id(2,'d'),action:'archive'};
 // C's link clashes with A's archive, and would close a circle with B and D.
 const a=add(base,A,archive),b=add(base,B,dep(1,1,3)),c=add(base,C,dep(2,3,2)),d=add(base,D,dep(3,2,1));
 let merged=null;for(const order of [[a,b,c],[a,b,c,d]]){
  merged=merge(...order);const roots=view(merged).conflicts.flatMap(g=>g.eventIds);let settled=0;
  for(const pick of roots){let done;try{done=choose(merged,A,[pick]);}catch(e){assert.ok(e.code);continue;}
   for(let i=0;i<4&&view(done).status!=='known';i++){const conflict=view(done).conflicts[0];done=choose(done,A,[conflict.type==='late-change'?conflict.eventIds.find(x=>done.events.find(e=>e.eventId===x).type==='resolution'):conflict.eventIds[0]]);}
   assert.equal(view(done).status,'known');settled++;}
  assert.equal(settled,roots.length);
 }
});
test('reference volume: choices on different bases with later work and independent edits',t=>{
 let d=base;for(let i=0;i<5;i++)d=add(d,A,...Array.from({length:200},(_,j)=>task(100+i*200+j)));
 const extend=(data,actorId,n,effect)=>{let tip=view(data).frontier,seq=data.events.filter(e=>e.actorId===actorId).length;const events=[...data.events];
  for(let i=0;i<n;i++){const eventId=id(++next);events.push({eventId,actorId,actorSeq:++seq,parentEventIds:tip,eventVersion:1,recordedAt:1000,type:'command',effects:[effect(i)]});tip=[eventId];}return {...data,events};};
 d=extend(d,A,9000,i=>patch(100+i%900,{title:'R'+i}));
 const c=clash(d,1,A,C),e=clash(d,2,B,D);let l=choose(c.data,A,[c.x]),r=e.data;for(let i=0;i<5;i++)r=loose(r,B,rename(1,{title:'Loose '+i}));
 l=extend(l,A,300,i=>patch(100+i,{status:'doing'}));r=extend(choose(r,B,[e.y]),B,300,i=>patch(500+i,{status:'done'}));
 let s=performance.now();const merged=mergeWorkspace(l,r),ms=Math.round(performance.now()-s);s=performance.now();
 const done=choose(merged,C,[view(merged).conflicts[0].eventIds[0]]);t.diagnostic('PERF_BASES '+JSON.stringify({events:merged.events.length,merge:ms,choice:Math.round(performance.now()-s)}));
 assert.equal(field(done,1,'title'),'X1');assert.equal(field(done,2,'title'),'Y2');assert.equal(field(done,399,'status'),'doing');assert.equal(field(done,799,'status'),'done');assert.equal(field(done,1,'title','c'),'Loose 4');
});
