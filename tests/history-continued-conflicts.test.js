// WP2.3: a conflict can be settled after a device kept working on it. Work on
// the chosen version stays; what builds on the other version is asked about.
// Synthetic data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {emptyDomain} from '../js/data/schema.js';
import {mergeWorkspace,inspectWorkspace,validateWorkspace} from '../js/data/workspace.js';
import {appendCommand,appendSelection} from '../js/domain/commands.js';
import {attemptFields} from '../js/domain/historical-records.js';
import {createCheckpoint} from '../js/history/checkpoints.js';
const id=(n,p='a')=>p+'0000000-0000-4000-8000-'+n.toString(16).padStart(12,'0');
const A=id(1,'b'),B=id(2,'b'),C=id(3,'b');let next=0;
const project={title:'Project',description:'',status:'active',priority:3,archived:false};
const task=n=>({entityType:'workItem',entityId:id(n,'d'),action:'create',values:{projectId:id(0,'c'),parentId:null,kind:'task',title:'Work',status:'todo',archived:false,required:true,acceptanceRequired:true,weight:1,progressMode:'manual',progress:0,orderKey:0}});
const patch=(n,values)=>({entityType:'workItem',entityId:id(n,'d'),action:'patch',values});
const add=(d,actorId,...effects)=>appendCommand(d,{eventId:id(++next),actorId,recordedAt:1000,effects}).data;
const choose=(d,actorId,selectedEventIds)=>appendSelection(d,{eventId:id(++next),actorId,recordedAt:1000,reason:'Synthetic choice',selectedEventIds:[...selectedEventIds].sort()}).data;
const last=d=>d.events.at(-1).eventId,field=(d,n,key)=>inspectWorkspace(d).state.get(id(n,'d')).fields[key];
const by=(d,actorId)=>{const byId=new Map(d.events.map(e=>[e.eventId,e]));return inspectWorkspace(d).conflicts.flatMap(c=>c.eventIds).filter(x=>byId.get(x).actorId===actorId);};
const merge=(x,y)=>{const m=mergeWorkspace(x,y);assert.deepEqual(mergeWorkspace(y,x),m);return m;};
const base=add(emptyDomain(),A,{entityType:'project',entityId:id(0,'c'),action:'create',values:project},...Array.from({length:12},(_,i)=>task(i)));

test('after continuing on both devices the conflict is settled and unrelated work of both stays',()=>{
 let a=add(base,A,patch(1,{title:'A'})),b=add(base,B,patch(1,{title:'B'}));const rootA=last(a),rootB=last(b);
 a=add(add(add(a,A,patch(2,{title:'A2'})),A,task(20)),A,patch(1,{status:'doing'}));b=add(b,B,patch(3,{progress:0.5}));
 const eventId=id(++next),values=attemptFields(a.events,{eventId,targetId:id(4,'d'),recordedAt:1000,result:'passed',reason:'Synthetic'},'testRecord');
 a=appendCommand(a,{eventId,actorId:A,recordedAt:1000,effects:[{entityType:'testRecord',entityId:id(1,'2'),action:'create',values}]}).data;
 const merged=merge(a,b),conflict=inspectWorkspace(merged).conflicts[0];assert.deepEqual(conflict.eventIds,[rootA,rootB].sort());
 const kept=choose(merged,C,[rootA]);let settled=kept;
 assert.equal(field(kept,1,'title'),'A');assert.equal(field(kept,1,'status'),'doing');
 for(const round of [0,1]){
  assert.equal(field(settled,2,'title'),'A2');assert.equal(field(settled,3,'progress'),0.5);
  assert.equal(inspectWorkspace(settled).state.has(id(20,'d')),true);assert.equal(inspectWorkspace(settled).state.has(id(1,'2')),true);
  settled.checkpoints=[createCheckpoint(settled.events,{id:id(1,'9'),actorId:C,observedAt:1})];assert.equal(validateWorkspace(settled),true);
  const wrong=structuredClone(settled);wrong.checkpoints[0].snapshot.find(r=>r.id===id(2,'d')).fields.title='Work';assert.equal(validateWorkspace(wrong),false);
  add(settled,A,patch(1,{title:'Continues'}));
  if(round)break;
  // The other version: A's later status was made on the version not chosen.
  const other=choose(merged,C,[rootB]),view=inspectWorkspace(other);assert.equal(view.conflicts[0].type,'late-change');assert.equal(view.conflicts[0].eventIds.length,2);
  settled=choose(other,C,[last(other)]);assert.equal(field(settled,1,'title'),'B');assert.equal(field(settled,1,'status'),'todo');
  const taken=choose(other,C,view.conflicts[0].eventIds.filter(x=>x!==last(other)));assert.equal(field(taken,1,'title'),'B');assert.equal(field(taken,1,'status'),'doing');
 }
 const forged=structuredClone(kept);forged.events.find(e=>e.eventId===last(kept)).selectedEventIds=[rootB];assert.equal(validateWorkspace(forged),false);
});
test('several edits of the same field on both devices: choose one side as a whole',()=>{
 let a=base,b=base;for(let i=0;i<4;i++){a=add(a,A,patch(1,{title:'A'+i}));b=add(b,B,patch(1,i%2?{title:'B'+i}:{title:'B'+i,weight:2}));}
 const merged=merge(a,b);assert.equal(inspectWorkspace(merged).conflicts[0].eventIds.length,8);
 assert.equal(field(choose(merged,C,by(merged,A)),1,'title'),'A3');
 const right=choose(merged,C,by(merged,B));assert.equal(field(right,1,'title'),'B3');assert.equal(field(right,1,'weight'),2);
});
test('a second decision, a rival decision and a device that stayed away work after continued work',()=>{
 let a=add(base,A,patch(1,{title:'A'})),b=add(base,B,patch(1,{title:'B'}));const rootA=last(a),rootB=last(b);a=add(a,A,patch(2,{title:'A2'}));b=add(b,B,patch(2,{title:'B2'}));
 // Work on the same second task is a new, ordinary conflict after the first.
 const merged=merge(a,b);assert.equal(inspectWorkspace(merged).conflicts.length,2);
 const one=choose(merged,A,[rootA,...by(merged,B).filter(x=>x!==rootB)]),two=choose(merged,B,by(merged,B));
 assert.equal(field(one,1,'title'),'A');assert.equal(field(one,2,'title'),'B2');
 const rivals=merge(add(one,A,patch(5,{title:'A5'})),add(two,B,patch(6,{title:'B6'}))),settled=choose(rivals,C,[last(two)]);
 assert.equal(field(settled,1,'title'),'B');assert.equal(field(settled,5,'title'),'A5');assert.equal(field(settled,6,'title'),'B6');
 const late=merge(settled,add(base,id(4,'b'),patch(7,{status:'done'})));assert.equal(field(late,7,'status'),'done');add(late,A,patch(1,{title:'Continues'}));
});
test('reference volume: long continued work, long chains and a structural clash can all be settled',t=>{
 let d=base;for(let i=0;i<5;i++)d=add(d,A,...Array.from({length:200},(_,j)=>task(100+i*200+j)));
 const extend=(data,actorId,effects)=>{let tip=inspectWorkspace(data).frontier,seq=data.events.filter(e=>e.actorId===actorId).length;const events=[...data.events];
  for(const x of effects){const eventId=id(++next);events.push({eventId,actorId,actorSeq:++seq,parentEventIds:tip,eventVersion:1,recordedAt:1000,type:'command',effects:[x]});tip=[eventId];}return {...data,events};};
 d=extend(d,A,Array.from({length:9000},(_,i)=>patch(100+i%900,{title:'R'+i})));
 const decision=n=>({entityType:'decision',entityId:id(n,'e'),action:'create',values:{projectId:id(0,'c'),number:'1',title:'Decision',status:'proposed',archived:false}});
 const cases={
  continued:[i=>patch(i?100+i:1,{status:'doing',...(i?{}:{title:'A'})}),i=>patch(i?500+i:1,{status:'done',...(i?{}:{title:'B'})})],
  chains:[i=>patch(1,{title:'A'+i}),i=>patch(1,{title:'B'+i})],
  structural:[i=>i===150?decision(1):patch(100+i,{status:'doing'}),i=>i===150?decision(2):patch(500+i,{status:'done'})]
 };
 for(const [name,[left,right]] of Object.entries(cases)){
  const many=f=>Array.from({length:300},(_,i)=>f(i)),merged=mergeWorkspace(extend(d,A,many(left)),extend(d,B,many(right)));
  const options=inspectWorkspace(merged).conflicts.flatMap(c=>c.eventIds),byId=new Map(merged.events.map(e=>[e.eventId,e]));
  // Leave out only B's side of what really clashes; keep everything else.
  const selected=options.filter(x=>{const e=byId.get(x);return e.actorId===A||name==='structural'&&e.effects[0].entityType!=='decision';});
  const s=performance.now(),settled=choose(merged,C,selected);t.diagnostic('PERF_CONTINUED '+JSON.stringify({name,options:options.length,choice:Math.round(performance.now()-s)}));
  assert.equal(inspectWorkspace(settled).status,'known');
  if(name==='chains')assert.equal(field(settled,1,'title'),'A299');else{assert.equal(field(settled,799,'status'),'done');assert.equal(field(settled,399,'status'),'doing');}
  add(settled,B,patch(1,{title:'Continues'}));
 }
});
