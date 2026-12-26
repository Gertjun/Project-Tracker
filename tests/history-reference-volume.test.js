// WP2.1 repair: a valid vault within the reference volume (10 projects, 1000
// items, 10000 events) stays editable and mergeable WITH formal registrations.
// Synthetic data only. No timing threshold; durations are diagnostics.
import test from 'node:test';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {emptyDomain,LIMITS} from '../js/data/schema.js';
import {validateWorkspace,mergeWorkspace,inspectWorkspace} from '../js/data/workspace.js';
import {appendCommand,appendSelection} from '../js/domain/commands.js';
import {assertHistoricalRecords,attemptFields,baselineFields} from '../js/domain/historical-records.js';
import {assertEntity} from '../js/domain/entities.js';
import {applyEffects,createReplay,emptyState} from '../js/domain/state.js';
import {indexEvents} from '../js/history/causality.js';
import {projectUncontested} from '../js/history/projection.js';
const id=(n,p='a')=>p+'0000000-0000-4000-8000-'+n.toString(16).padStart(12,'0');
const A=id(1,'b'),B=id(2,'b');
const code=(fn,c)=>assert.throws(fn,e=>e.code===c);
const project={title:'Project',description:'',status:'active',priority:3,archived:false};
const work=(projectId,more={})=>({projectId,parentId:null,kind:'task',title:'Work',status:'todo',archived:false,required:true,acceptanceRequired:true,weight:1,progressMode:'manual',progress:0,orderKey:0,...more});
const create=(entityType,entityId,values)=>({entityType,entityId,action:'create',values});
const patch=(entityType,entityId,values)=>({entityType,entityId,action:'patch',values});
// Append without validating, so the fixture itself never defines what is valid.
function log(events=[]){
 const seq=new Map(events.map(e=>[e.actorId,e.actorSeq])),out=[...events];let tip=events.length?indexEvents(events).frontier:[];
 return {events:out,get tip(){return tip;},get data(){return {...emptyDomain(),events:out};},
  add(eventId,actorId,effects){const actorSeq=(seq.get(actorId)||0)+1;out.push({eventId,actorId,actorSeq,parentEventIds:[...tip],eventVersion:1,recordedAt:1000,type:'command',effects});seq.set(actorId,actorSeq);tip=[eventId];}};
}
function reference(){
 const l=log();let n=0;const next=effects=>l.add(id(++n),A,effects);
 for(let i=0;i<10;i++)next([create('project',id(i,'c'),project)]);
 for(let i=0;i<1000;i++)next([create('workItem',id(i,'d'),work(id(i%10,'c')))]);
 for(let i=0;i<100;i++)next([create('baseline',id(i,'f'),{projectId:id(i%10,'c'),title:'Plan',reason:'Synthetic',recordedAt:1000,observedFrontier:[...l.tip],supersedes:i<10?null:id(i-10,'f')})]);
 for(const [type,prefix,result] of [['acceptanceAttempt','1','accepted'],['testRecord','2','passed']])for(let i=0;i<1000;i++)
  next([create(type,id(i,prefix),{targetId:id(i,'d'),criterionIds:[],scopeRevision:id(n+1),criterionRevisionRefs:[],evidenceIds:[],evidenceRevisionRefs:[],observedFrontier:[...l.tip],recordedAt:1000,result,reviewerLabel:null,candidateRef:null,supersedes:null,reason:'Synthetic'})]);
 while(n<10000)next([patch('workItem',id(n%1000,'d'),n%2?{title:'Revision '+n}:{status:'doing',progress:0.5})]);
 return l;
}
test('reference volume with 2100 registrations: valid, next edit possible, two devices merge',t=>{
 const l=reference(),ms=[];const timed=(name,fn)=>{const s=performance.now(),r=fn();ms.push([name,Math.round(performance.now()-s)]);return r;};
 assert.equal(l.events.length,10000);
 timed('records',()=>assertHistoricalRecords(l.events));
 assert.equal(timed('workspace',()=>validateWorkspace(l.data)),true);
 const edit=timed('edit',()=>appendCommand(l.data,{eventId:id(20000),actorId:A,recordedAt:2000,effects:[patch('workItem',id(5,'d'),{title:'Next edit'})]}));
 assert.equal(edit.state.get(id(5,'d')).fields.title,'Next edit');
 const a=log(l.events),b=log(l.events);
 for(let i=0;i<250;i++){a.add(id(30000+i),A,[patch('workItem',id(i,'d'),{title:'Device A '+i})]);b.add(id(40000+i),B,[patch('workItem',id(500+i,'d'),{status:'done',progress:1})]);}
 const merged=timed('merge',()=>mergeWorkspace(a.data,b.data)),view=inspectWorkspace(merged);
 assert.equal(merged.events.length,10500);assert.equal(view.status,'known');
 assert.equal(view.state.get(id(249,'d')).fields.title,'Device A 249');assert.equal(view.state.get(id(749,'d')).fields.status,'done');
 const forged=structuredClone(l.data);forged.events.find(e=>e.effects[0].entityId===id(999,'1')).effects[0].values.supersedes=id(998,'1');
 assert.equal(validateWorkspace(forged),false);
 t.diagnostic('PERF_RECORDS '+JSON.stringify(Object.fromEntries(ms)));
});
// The builders replay the complete observed history. Validation reads only the
// observed writes. Both must describe exactly the same registration.
const oracle=events=>{
 const index=indexEvents(events);let checked=0;
 for(const e of index.order)for(const x of e.effects)if(['acceptanceAttempt','testRecord','baseline'].includes(x.entityType)){
  const past=index.closure(e.parentEventIds);
  assert.deepEqual(x.entityType==='baseline'?baselineFields(past,x.values):attemptFields(past,{...x.values,eventId:e.eventId},x.entityType),x.values);checked++;
 }
 return checked;
};
const append=(data,n,actorId,effects)=>appendCommand(data,{eventId:id(n),actorId,recordedAt:1000,effects}).data;
const attempt=(data,n,actorId,entity,targetId,more={})=>append(data,n,actorId,[create('acceptanceAttempt',entity,attemptFields(data.events,{eventId:id(n),targetId,recordedAt:1000,result:'accepted',reason:'Synthetic',...more}))]);
const join=(a,b)=>({...emptyDomain(),events:[...new Map([...a.events,...b.events].map(e=>[e.eventId,e])).values()]});
test('registrations after an explicit conflict choice observe the chosen command only',()=>{
 const p=id(1,'c'),w=id(1,'d'),c=id(1,'e'),r=id(2,'e');
 let base=append(emptyDomain(),1,A,[create('project',p,project)]);
 base=append(base,2,A,[create('workItem',w,work(p)),create('criterion',c,{targetId:w,text:'Original',required:true,archived:false}),create('reference',r,{projectId:p,title:'Evidence',url:'https://example.invalid/a',kind:'document',archived:false})]);
 const choose=(data,n,actorId,selected)=>appendSelection(data,{eventId:id(n),actorId,recordedAt:1000,reason:'Synthetic choice',selectedEventIds:[selected]}).data;
 const conflict=join(append(base,3,A,[patch('criterion',c,{text:'Choice A'})]),append(base,4,B,[{entityType:'criterion',entityId:c,action:'archive'}]));
 assert.equal(inspectWorkspace(conflict).status,'conflict');
 for(const [selected,criteria] of [[id(3),[c]],[id(4),[]]]){
  let d=choose(conflict,5,A,selected);
  d=attempt(d,6,A,id(1,'1'),w,{evidenceIds:[r]});
  assert.deepEqual(d.events.at(-1).effects[0].values.criterionIds,criteria);
  d=append(d,7,B,[create('baseline',id(1,'f'),baselineFields(d.events,{projectId:p,title:'Plan',reason:'Synthetic',recordedAt:1000}))]);
  assert.equal(validateWorkspace(d),true);assert.equal(oracle(d.events),2);
  const forged=structuredClone(d),v=forged.events.find(e=>e.eventId===id(6)).effects[0].values;
  if(criteria.length){v.criterionIds=[];v.criterionRevisionRefs=[];}else{v.criterionIds=[c];v.criterionRevisionRefs=[{id:c,eventIds:[id(2),id(3),id(4)]}];}
  code(()=>assertHistoricalRecords(forged.events),'INVALID_RECORD_REVISIONS');
 }
 // Two devices choose differently; the later review rejects one of the choices.
 const rivals=join(choose(conflict,5,A,id(3)),choose(conflict,8,B,id(4)));
 for(const [selected,criteria] of [[id(5),[c]],[id(8),[]]]){
  const d=attempt(choose(rivals,9,A,selected),10,B,id(1,'1'),w);
  assert.deepEqual(d.events.at(-1).effects[0].values.criterionIds,criteria);
  assert.equal(validateWorkspace(d),true);assert.equal(oracle(d.events),1);
 }
});
test('concurrent registrations see only their own branch; joining makes both visible',()=>{
 const p=id(1,'c'),w=id(1,'d'),c=id(1,'e');
 const base=append(append(emptyDomain(),1,A,[create('project',p,project)]),2,A,[create('workItem',w,work(p))]);
 let a=append(base,3,A,[create('criterion',c,{targetId:w,text:'Only on A',required:true,archived:false})]);
 a=attempt(a,4,A,id(1,'1'),w);const b=attempt(append(base,5,B,[patch('workItem',w,{status:'doing'})]),6,B,id(2,'1'),w);
 const both=mergeWorkspace(a,b);assert.equal(inspectWorkspace(both).status,'known');assert.equal(oracle(both.events),2);
 const reviewed=attempt(both,7,A,id(3,'1'),w,{supersedesAll:[id(1,'1'),id(2,'1')]});
 assert.equal(validateWorkspace(reviewed),true);assert.equal(oracle(reviewed.events),3);
 const redundant=structuredClone(reviewed),last=redundant.events.at(-1);last.parentEventIds=[id(3),...last.parentEventIds].sort();last.effects[0].values.observedFrontier=[...last.parentEventIds];
 code(()=>assertHistoricalRecords(redundant.events),'UNKNOWN_RECORD_SCOPE');
});
test('many small offline rounds keep one validated projection per branch',()=>{
 let data=append(emptyDomain(),1,A,Array.from({length:4},(_,i)=>create('project',id(i,'c'),project))),n=10;
 for(let round=0;round<12;round++){
  let a=data,b=data;
  for(let i=0;i<3;i++){a=append(a,n++,A,[patch('project',id(0,'c'),{title:'A'+round+i})]);b=append(b,n++,B,[patch('project',id(1,'c'),{title:'B'+round+i})]);}
  b=append(b,n++,B,[create('workItem',id(round,'d'),work(id(1,'c')))]);
  data=mergeWorkspace(a,b);
 }
 const events=data.events,p=projectUncontested(events);assert.equal(p.status,'known');assert.equal(p.state.size,16);
 // Work grows with the rounds, not with (branch events x complete history).
 assert.equal(projectUncontested(events,{workLimit:events.length*8}).status,'known');
 // A branch event that is invalid in its own past is still refused.
 const bad=structuredClone(events),e=bad.find(x=>x.effects[0].entityId===id(11,'d'));e.effects[0].values.projectId=id(99,'c');
 code(()=>projectUncontested(bad),'INVALID_REFERENCE');
});
test('local patches and new registrations give the same outcome as full validation',()=>{
 const p=id(1,'c'),w=id(1,'d'),other=id(2,'c'),t=id(1,'2');
 const start=applyEffects(emptyState(),[create('project',p,project),create('project',other,project),create('workItem',w,work(p)),create('timeEntry',t,{projectId:p,date:'2026-01-01',minutes:5})]);
 const time=(n,values)=>[create('timeEntry',id(n,'2'),{projectId:p,date:'2026-01-02',minutes:5,...values})];
 const cases=[[patch('workItem',w,{status:'done',progress:1})],[patch('workItem',w,{status:'blocked'})],[patch('workItem',w,{duration:0})],[patch('workItem',w,{plannedStart:'2026-02-01',plannedFinish:'2026-01-01'})],
  [patch('project',p,{status:'cancelled',portfolioWeight:null})],[patch('project',p,{categoryId:id(9)})],[patch('workItem',w,{progressMode:'derived',progress:null})],[patch('workItem',id(9,'d'),{title:'Missing'})],
  time(2,{workItemId:w}),time(3,{projectId:other,workItemId:w}),time(4,{correctionOf:t}),time(5,{correctionOf:id(9)}),time(6,{projectId:id(9)}),[...time(7,{}),patch('workItem',w,{title:'Together'})],time(1,{})];
 let accepted=0;
 for(const effects of cases){
  const outcome=fn=>{try{return [...fn()];}catch(e){return e.code;}};
  const full=outcome(()=>applyEffects(start,effects)),local=outcome(()=>{const r=createReplay(start);r.apply(effects);return r.snapshot();});
  assert.deepEqual(local,full);if(Array.isArray(full))accepted++;
 }
 assert.equal(accepted,5);
 const replay=createReplay(start),fork=replay.fork();fork.apply([patch('project',p,{title:'Fork'})]);
 assert.equal(replay.snapshot().get(p).fields.title,'Project');assert.equal(fork.snapshot().get(p).fields.title,'Fork');
});
test('optional values can be cleared again; self reference and UTC offset are refused',()=>{
 const p=id(1,'c'),w=id(1,'d'),calendar=timeZone=>({timeZone,mode:'weekdays',holidays:[]});
 const s=applyEffects(emptyState(),[create('project',p,{...project,portfolioWeight:2,calendar:calendar('Europe/Amsterdam')}),create('workItem',w,work(p,{duration:3,scopeUnits:2,priority:2}))]);
 const cleared=applyEffects(s,[patch('project',p,{portfolioWeight:null,calendar:null}),patch('workItem',w,{duration:null,scopeUnits:null,priority:null})]);
 assert.equal(cleared.get(w).fields.duration,null);assert.equal(cleared.get(p).fields.portfolioWeight,null);
 assertEntity('workItem',work(p,{kind:'milestone',duration:null}));code(()=>assertEntity('workItem',work(p,{duration:0})),'INVALID_DURATION');
 const action=relatedId=>[create('action',id(1,'e'),{projectId:p,title:'Action',status:'open',archived:false,relatedId})];
 code(()=>applyEffects(s,action(id(1,'e'))),'INVALID_REFERENCE');applyEffects(s,action(w));
 for(const zone of ['+01:00','-05:00','GMT+1:00','',' UTC'])code(()=>assertEntity('project',{...project,calendar:calendar(zone)}),'INVALID_ENTITY');
 for(const zone of ['UTC','Etc/GMT+1','America/Argentina/Buenos_Aires'])assertEntity('project',{...project,calendar:calendar(zone)});
});
test('a stored vault does not depend on the time zones of this device; a new command does',()=>{
 const calendar={timeZone:'Synthetic/Newer_Zone',mode:'weekdays',holidays:[]},l=log();
 l.add(id(1),A,[create('project',id(1,'c'),{...project,calendar})]);
 assert.equal(validateWorkspace(l.data),true);
 code(()=>append(l.data,2,A,[create('project',id(2,'c'),{...project,calendar})]),'UNKNOWN_TIME_ZONE');
 append(l.data,2,A,[patch('project',id(1,'c'),{title:'Other field'})]);
});
test('more than 64 installations over time stay valid',()=>{
 const l=log();l.add(id(1),id(1,'b'),[create('project',id(1,'c'),project)]);
 for(let i=2;i<=65;i++)l.add(id(i),id(i,'b'),[patch('project',id(1,'c'),{title:'Installation '+i})]);
 assert.ok(LIMITS.actors>65);assert.equal(validateWorkspace(l.data),true);
});
