// WP2.1 repair: no limit locks a valid vault. Within the reference volume
// ordinary edits and merges stay possible after a decision, with many
// observations, and after a device was offline for a long time.
// Synthetic data only. No timing threshold; durations are diagnostics.
import test from 'node:test';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {emptyDomain} from '../js/data/schema.js';
import {validateWorkspace,mergeWorkspace,inspectWorkspace} from '../js/data/workspace.js';
import {appendCommand,appendSelection,appendIndependentCommand} from '../js/domain/commands.js';
import {indexEvents} from '../js/history/causality.js';
import {inspectConflicts} from '../js/history/conflicts.js';
import {assertCheckpoints,createCheckpoint} from '../js/history/checkpoints.js';
import {createReplay} from '../js/domain/state.js';
const id=(n,p='a')=>p+'0000000-0000-4000-8000-'+n.toString(16).padStart(12,'0');
const A=id(1,'b'),B=id(2,'b'),C=id(3,'b');
const project={title:'Project',description:'',status:'active',priority:3,archived:false};
const work=projectId=>({projectId,parentId:null,kind:'task',title:'Work',status:'todo',archived:false,required:true,acceptanceRequired:true,weight:1,progressMode:'manual',progress:0,orderKey:0});
const create=(entityType,entityId,values)=>({entityType,entityId,action:'create',values});
const patch=(n,values)=>({entityType:'workItem',entityId:id(n,'d'),action:'patch',values});
let next=0;
// Append without validating, so the fixture itself never defines what is valid.
function log(events=[]){
 const seq=new Map(),out=[...events];let tip=events.length?indexEvents(events).frontier:[];
 for(const e of events)seq.set(e.actorId,Math.max(seq.get(e.actorId)||0,e.actorSeq));
 return {events:out,get tip(){return tip;},get data(){return {...emptyDomain(),events:out};},
  add(actorId,effects,eventId=id(++next)){const actorSeq=(seq.get(actorId)||0)+1;out.push({eventId,actorId,actorSeq,parentEventIds:[...tip],eventVersion:1,recordedAt:1000,type:'command',effects});seq.set(actorId,actorSeq);tip=[eventId];return this;}};
}
const start=(projects,items)=>{const l=log().add(A,Array.from({length:projects},(_,i)=>create('project',id(i,'c'),project)));
 for(let i=0;i<items;i++)l.add(A,[create('workItem',id(i,'d'),work(id(i%projects,'c')))]);return l;};
const union=(a,b)=>log([...new Map([...a.events,...b.events].map(e=>[e.eventId,e])).values()]);
const both=(l,a,b)=>union(a(log(l.events)),b(log(l.events)));
const edit=(l,n=5)=>appendCommand(l.data,{eventId:id(++next),actorId:A,recordedAt:2000,effects:[patch(n,{title:'Next edit'})]});
function choose(l){
 const conflicts=inspectWorkspace(l.data).conflicts;assert.equal(conflicts.length,1);
 return log(appendSelection(l.data,{eventId:id(++next),actorId:A,recordedAt:1000,reason:'Synthetic choice',selectedEventIds:[conflicts[0].eventIds[0]]}).data.events);
}
const titleConflict=l=>both(l,a=>a.add(A,[patch(1,{title:'Choice A'})]),b=>b.add(B,[patch(1,{title:'Choice B'})]));
test('small vault: choice, merge without conflict, then hundreds of ordinary edits and offline rounds',()=>{
 let l=choose(titleConflict(start(1,20)));
 l=both(l,a=>a.add(A,[patch(2,{title:'A'})]),b=>b.add(B,[patch(3,{status:'doing'})]));
 for(let i=0;i<600;i++)l.add(A,[patch(i%20,{title:'Later '+i})]);
 assert.equal(edit(l).state.get(id(5,'d')).fields.title,'Next edit');
 for(let round=0;round<150;round++)l=both(l,a=>a.add(A,[patch(round%10,{title:'A'+round})]),b=>b.add(B,[patch(10+round%10,{progress:0.5,title:'B'+round})]));
 const view=inspectWorkspace(l.data);assert.equal(view.status,'known');assert.equal(view.state.get(id(9,'d')).fields.title,'A149');
 assert.equal(view.resolved.length,1);edit(l);
});
test('a device that missed the choice may still bring in text edits, and that does not lock the vault',()=>{
 const before=start(1,20),l=choose(titleConflict(before));
 const late=log(before.events);for(let i=0;i<40;i++)late.add(C,[patch(4+i%10,{title:'Late '+i})]);
 const joined=union(l,late);for(let i=0;i<600;i++)joined.add(A,[patch(i%20,{title:'Later '+i})]);
 assert.equal(inspectWorkspace(joined.data).status,'known');edit(joined);
 // The barrier stays: a target that the unseen history changed is refused.
 for(const effects of [[patch(1,{title:'Unaware'})],[patch(4,{status:'done'})]])assert.equal(validateWorkspace(union(l,log(before.events).add(C,effects)).data),false);
});
test('reference volume with registrations: edit and merge after an early choice, and choose again',t=>{
 const ms={};const timed=(name,fn)=>{const s=performance.now(),r=fn();ms[name]=Math.round(performance.now()-s);return r;};
 let l=choose(titleConflict(start(10,1000)));
 for(const [type,prefix,result] of [['acceptanceAttempt','1','accepted'],['testRecord','2','passed']])for(let i=0;i<1000;i++){
  const eventId=id(++next);l.add(A,[create(type,id(i,prefix),{targetId:id(i,'d'),criterionIds:[],scopeRevision:eventId,criterionRevisionRefs:[],evidenceIds:[],evidenceRevisionRefs:[],observedFrontier:[...l.tip],recordedAt:1000,result,reviewerLabel:null,candidateRef:null,supersedes:null,reason:'Synthetic'})],eventId);}
 for(let i=0;i<100;i++)l.add(A,[create('baseline',id(i,'f'),{projectId:id(i%10,'c'),title:'Plan',reason:'Synthetic',recordedAt:1000,observedFrontier:[...l.tip],supersedes:i<10?null:id(i-10,'f')})]);
 l=both(l,a=>a.add(A,[patch(2,{title:'A'})]),b=>b.add(B,[patch(3,{title:'B'})]));
 while(l.events.length<10000)l.add(A,[patch(l.events.length%1000,{title:'Revision '+l.events.length})]);
 timed('edit',()=>edit(l));
 const a=log(l.events),b=log(l.events);for(let i=0;i<250;i++){a.add(A,[patch(i,{title:'Device A '+i})]);b.add(B,[patch(500+i,{status:'done',progress:1})]);}
 const merged=timed('merge',()=>mergeWorkspace(a.data,b.data));assert.equal(inspectWorkspace(merged).status,'known');
 const forged=structuredClone(merged);forged.events.find(e=>e.effects[0].entityId===id(999,'1')).effects[0].values.supersedes=id(998,'1');
 assert.equal(validateWorkspace(forged),false);
 // A new real conflict at this volume can be merged, chosen and continued.
 // Only the last command of each device touches the same item.
 b.add(B,[patch(900,{title:'Second conflict'})]);a.add(A,[patch(900,{title:'Other value'})]);
 const contested=timed('conflict',()=>mergeWorkspace(a.data,b.data)),chosen=timed('choice',()=>choose(log(contested.events)));
 timed('editAfterChoice',()=>edit(chosen));
 t.diagnostic('PERF_DECISION '+JSON.stringify(ms));
});
test('descendants of an open conflict are still refused, also after an earlier merge',()=>{
 let l=start(1,20);l=both(l,a=>a.add(A,[patch(2,{title:'A'})]),b=>b.add(B,[patch(3,{title:'B'})]));l.add(A,[patch(4,{title:'Joined'})]);
 const contested=titleConflict(l),ids=inspectConflicts(contested.events).conflicts[0].eventIds;assert.equal(ids.length,2);
 contested.add(C,[patch(6,{title:'Ignores the conflict'})]);
 assert.throws(()=>inspectConflicts(contested.events),e=>e.code==='UNSUPPORTED_CONFLICT_DESCENDANT');
});
test('reference volume with 260 observations at 174 moments stays editable and mergeable',t=>{
 // Snapshots come from a plain linear replay, not from the code under test.
 const l=start(10,1000),replay=createReplay(),checkpoints=[];let at=0;
 while(l.events.length<10000)l.add(A,[patch(l.events.length%1000,{title:'Revision '+l.events.length})]);
 for(const e of l.events){replay.apply(e.effects);if(++at>1050&&(at%100===0||at%50===0&&at>1600))
  checkpoints.push({id:id(checkpoints.length,'9'),actorId:A,observedAt:at,frontier:[e.eventId],projectionVersion:1,snapshot:[...replay.snapshot().values()].sort((a,b)=>a.id<b.id?-1:1)});}
 for(let i=0;checkpoints.length<260;i++)checkpoints.push({...checkpoints[i],id:id(checkpoints.length,'9')});
 const data={...l.data,checkpoints},ms={};let s=performance.now();
 const edited=appendCommand(data,{eventId:id(++next),actorId:A,recordedAt:2000,effects:[patch(5,{title:'Next edit'})]}).data;ms.edit=Math.round(performance.now()-s);
 const other={...l.data,events:log(l.events).add(B,[patch(6,{title:'B'})]).events};s=performance.now();
 const merged=mergeWorkspace(edited,other);ms.merge=Math.round(performance.now()-s);assert.equal(merged.checkpoints.length,260);
 const forged=[...checkpoints];forged[120]=structuredClone(forged[120]);forged[120].snapshot[7].fields.title='Forged';
 assert.throws(()=>assertCheckpoints(l.events,forged),e=>['CHECKPOINT_MISMATCH','CHECKPOINT_REPLAY_LIMIT'].includes(e.code));
 t.diagnostic('PERF_OBSERVATIONS '+JSON.stringify(ms));
});
test('observations around a choice: valid ones hold, a redundant older ancestor is refused',()=>{
 const before=start(1,5),contested=titleConflict(before),l=choose(contested);
 const decision=l.tip[0],cp=createCheckpoint(l.events,{id:id(1,'9'),actorId:A,observedAt:1}),old=createCheckpoint(before.events,{id:id(2,'9'),actorId:A,observedAt:0});
 const branch=contested.events.find(e=>e.actorId===B),own=createCheckpoint(contested.events,{id:id(3,'9'),actorId:B,observedAt:1,frontier:[branch.eventId]});
 l.add(A,[patch(2,{title:'Later'})]);assertCheckpoints(l.events,[cp,old,own]);
 const redundant={...cp,frontier:[branch.eventId,decision].sort()};
 assert.throws(()=>assertCheckpoints(l.events,[redundant]),e=>e.code==='INVALID_FRONTIER');
 assert.throws(()=>assertCheckpoints(l.events,[{...cp,frontier:contested.tip}]),e=>e.code==='UNKNOWN_CHECKPOINT');
});
// Two devices keep merging while a third one is offline since the start: every
// round has two branches and one join, and no moment that everybody has seen.
function rounds(l,total,editsOf){
 const seq={},events=[...l.events];for(const e of events)seq[e.actorId]=Math.max(seq[e.actorId]||0,e.actorSeq);
 const add=(actorId,parents,effects)=>{const eventId=id(++next);seq[actorId]=(seq[actorId]||0)+1;events.push({eventId,actorId,actorSeq:seq[actorId],parentEventIds:[...parents].sort(),eventVersion:1,recordedAt:1000,type:'command',effects});return [eventId];};
 let tip=l.tip;for(let round=0;events.length<total;round++){let a=tip,b=tip;for(const [mine,theirs] of editsOf(round)){a=add(A,a,mine);b=add(B,b,theirs);}tip=[...a,...b];}
 return events;
}
const titles=round=>[1,2,3,4].map(i=>{const n=(round*5+i)%240;return [[patch(n,{title:'A'+round})],[patch(240+n,{title:'B'+round})]];});
const subtask=(n,parent)=>[create('workItem',id(n,'d'),{...work(id(0,'c')),parentId:id(parent,'d'),kind:'subtask'}),...(parent<500?[patch(parent,{progressMode:'derived',progress:null})]:[])];
const kinds={
 separate:[10000,round=>[[[patch(round%240,{title:'A'+round})],[patch(240+round%240,{title:'B'+round})]],...titles(round)]],
 // Not a conflict: the same task, but another field.
 sameTask:[10000,round=>[[[patch(round%240,{title:'A'+round})],[patch(round%240,{status:round%2?'doing':'done'})]],...titles(round)]],
 newItems:[3000,round=>[[[create('workItem',id(1000+round,'d'),work(id(0,'c')))],[create('workItem',id(5000+round,'d'),work(id(0,'c')))]],...titles(round)]],
 subtasks:[3000,round=>[[subtask(1000+round,250+round%240),subtask(5000+round,round%240)],...titles(round)].map((x,i)=>i?x:round<240?x:titles(round)[0])]
};
for(const [kind,[total,editsOf]] of Object.entries(kinds))for(const afterChoice of [false,true])test(`offline during hundreds of rounds, then merge at volume: ${kind}${afterChoice?' after a choice':''}`,t=>{
 let l=start(1,500);if(afterChoice)l=choose(both(l,a=>a.add(A,[patch(490,{title:'Choice A'})]),b=>b.add(B,[patch(490,{title:'Choice B'})])));
 const offline={...l.data,events:log(l.events).add(C,[patch(499,{title:'Offline'})]).events},current={...l.data,events:rounds(l,total,editsOf)};
 const s=performance.now(),merged=mergeWorkspace(current,offline);t.diagnostic('PERF_OFFLINE '+kind+' '+Math.round(performance.now()-s));
 const view=inspectWorkspace(merged);assert.equal(view.status,'known');
 assert.equal(view.state.get(id(499,'d')).fields.title,'Offline');assert.equal(view.state.get(id(1,'d')).fields.title.startsWith('A'),true);
 if(kind==='sameTask')assert.equal(['doing','done'].includes(view.state.get(id(1,'d')).fields.status),true);
});
test('an open conflict at reference volume still allows many independent project edits, also after merges',()=>{
 let l=start(10,1000);l=both(l,a=>a.add(A,[patch(2,{title:'A'})]),b=>b.add(B,[patch(3,{title:'B'})]));
 while(l.events.length<10000)l.add(A,[patch(l.events.length%900,{title:'Revision '+l.events.length})]);
 let data=both(l,a=>a.add(A,[patch(951,{title:'X'})]),b=>b.add(B,[patch(951,{title:'Y'})])).data;
 const loose=(d,actorId,project,values)=>appendIndependentCommand(d,{eventId:id(++next),actorId,recordedAt:2000,effects:[{entityType:'project',entityId:id(project,'c'),action:'patch',values}]}).data;
 for(let i=0;i<4;i++)data=loose(data,A,3,{title:'Loose '+i});
 data=mergeWorkspace(loose(data,A,3,{title:'Mine'}),loose(data,B,4,{title:'Theirs'}));
 const view=inspectWorkspace(data);assert.equal(view.status,'conflict');assert.equal(view.safeState.get(id(3,'c')).fields.title,'Mine');assert.equal(view.safeState.get(id(4,'c')).fields.title,'Theirs');
 // A write to the affected project is still refused, at any position.
 assert.throws(()=>loose(data,A,1,{title:'Unsafe'}),e=>e.code==='UNSAFE_CONFLICT_WRITE');
 const forged=structuredClone(data);forged.events.findLast(e=>e.independent&&e.actorId===A).effects[0].entityId=id(1,'c');
 assert.equal(validateWorkspace(forged),false);
 const chosen=choose(log(data.events));assert.equal(edit(chosen).state.get(id(3,'c')).fields.title,'Mine');
});
