import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,applyEffects,createReplay,assertState} from '../js/domain/state.js';
import {emptyDomain} from '../js/data/schema.js';
import {appendCommand} from '../js/domain/commands.js';
import {validateCandidate,assertDraft,unionCandidate} from '../js/data/candidate.js';
const id=n=>'10000000-0000-4000-8000-'+n.toString(16).padStart(12,'0');
const p=id(1),a=id(2),b=id(3),c=id(4),d=id(5),q=id(6);
const create=(entityType,entityId,values)=>({entityType,entityId,action:'create',values});
const patch=(entityType,entityId,values)=>({entityType,entityId,action:'patch',values});
const archive=(entityType,entityId)=>({entityType,entityId,action:'archive'});
const project=(i=p)=>create('project',i,{title:'Synthetic project',description:'',status:'active',priority:3,archived:false});
const item=(i,projectId=p,parentId=null,kind='task')=>create('workItem',i,{projectId,parentId,kind,title:'Synthetic item',status:'todo',archived:false,required:true,acceptanceRequired:false,weight:1,progressMode:'manual',progress:0,orderKey:0});
const dep=(i,predecessorId,successorId)=>create('dependency',i,{predecessorId,successorId,type:'FS',lagDays:0,active:true,archived:false});
const code=(fn,c)=>assert.throws(fn,e=>e.code===c);
test('atomic create with forward references and derived parent; no mutation on failure',()=>{
 const s=applyEffects(emptyState(),[item(a,p,null,'phase'),project()]);
 code(()=>applyEffects(s,[item(b,p,a)]),'DOUBLE_COUNT');assert.equal(s.size,2);
 const next=applyEffects(s,[item(b,p,a),patch('workItem',a,{progressMode:'derived',progress:null})]);
 assert.equal(next.size,3);assert.equal(s.get(a).fields.progressMode,'manual');
 next.get(p).fields.title='Detached';assert.equal(s.get(p).fields.title,'Synthetic project');
});
test('cross-project DAG and duplicate/cyclic edges rejected atomically',()=>{
 const s=applyEffects(emptyState(),[project(),project(q),item(a),item(b,q),dep(c,a,b)]);
 code(()=>applyEffects(s,[dep(d,b,a)]),'DEPENDENCY_CYCLE');
 code(()=>applyEffects(s,[dep(d,a,b)]),'DUPLICATE_EDGE');
 assert.equal(s.size,5);
 code(()=>applyEffects(s,[patch('workItem',a,{parentId:b})]),'CROSS_PROJECT_REFERENCE');
});
test('archive is logical and must handle active references in same command',()=>{
 const s=applyEffects(emptyState(),[project(),item(a),item(b),dep(c,a,b)]);
 code(()=>applyEffects(s,[archive('workItem',a)]),'ARCHIVED_REFERENCE');
 const next=applyEffects(s,[archive('workItem',a),archive('dependency',c)]);
 assert.equal(next.size,s.size);assert.equal(next.get(a).fields.archived,true);assert.equal(s.get(a).fields.archived,false);
 code(()=>applyEffects(next,[patch('workItem',a,{title:'No'})]),'ARCHIVED_ENTITY');
 const restored=applyEffects(next,[{entityType:'workItem',entityId:a,action:'restore'}]);
 assert.equal(restored.get(a).fields.archived,false);
});
test('unknown references, invalid dates and duplicate UUIDs fail closed',()=>{
 const s=applyEffects(emptyState(),[project()]);
 code(()=>applyEffects(s,[item(a,q)]),'INVALID_REFERENCE');
 code(()=>applyEffects(s,[project()]),'ENTITY_ID_COLLISION');
 code(()=>applyEffects(s,[patch('project',p,{plannedStart:'2026-12-05',plannedFinish:'2026-12-01'})]),'INVALID_DATES');
});

test('private text-only replay matches full validation including relations, atomic failures and detached input',()=>{
 let full=applyEffects(emptyState(),[project(),project(q),item(a),item(b,q),dep(c,a,b)]);
 const replay=createReplay(full);
 const steps=[
  [patch('project',p,{title:'New project',description:'Notes'}),patch('workItem',a,{title:'New item'})],
  [patch('workItem',b,{description:'New description'})],
  [patch('workItem',a,{priority:4})],
  [patch('project',q,{title:'New sibling project'})]
 ];
 for(const effects of steps){full=applyEffects(full,effects);replay.apply(effects);assert.deepEqual(replay.snapshot(),full);assertState(replay.snapshot());}
 for(const [effects,expected] of [
  [[patch('project',p,{title:'Valid'}),patch('workItem',a,{title:''})],'INVALID_EFFECT'],
  [[patch('project',p,{title:'Valid'}),dep(d,b,a)],'DEPENDENCY_CYCLE'],
  [[patch('workItem',a,{parentId:b})],'CROSS_PROJECT_REFERENCE'],
  [[patch('workItem',a,{title:'One'}),patch('workItem',a,{description:'Two'})],'DUPLICATE_EFFECT']
 ]){
  const before=replay.snapshot();
  let referenceError;try{applyEffects(full,effects)}catch(error){referenceError=error.code}
  assert.ok(referenceError);if(expected!=='INVALID_EFFECT')assert.equal(referenceError,expected);
  assert.throws(()=>replay.apply(effects),e=>e.code===referenceError);assert.deepEqual(replay.snapshot(),before);
 }
 const detached=createReplay(full);full.get(a).fields.title='Caller mutation';
 assert.notEqual(detached.snapshot().get(a).fields.title,full.get(a).fields.title);
 const corrupt=detached.snapshot();corrupt.get(a).fields.projectId=id(999);
 code(()=>createReplay(corrupt),'INVALID_REFERENCE');
});
test('text-only path cannot resurrect archived entity or bypass full validation of structural patch',()=>{
 const s=applyEffects(emptyState(),[project(),item(a)]);
 const replay=createReplay(s);replay.apply([archive('workItem',a)]);
 code(()=>replay.apply([patch('workItem',a,{title:'No'})]),'ARCHIVED_ENTITY');
 const r=replay.snapshot();assert.equal(r.get(a).fields.archived,true);
 const invalid=applyEffects(emptyState(),[project(),item(a)]);
 invalid.get(a).fields.progressMode='derived';invalid.get(a).fields.progress=null;
 code(()=>createReplay(invalid),'EMPTY_DERIVED');
});

test('WP2.1/2.2 corrections refer to an earlier immutable registration, never a sibling effect',()=>{
 const time=(i,correctionOf=null)=>create('timeEntry',i,{projectId:p,date:'2026-12-01',minutes:30,correctionOf});
 const cost=(i,correctionOf=null,currency='EUR')=>create('costEntry',i,{projectId:p,date:'2026-12-01',minorUnits:100,currency,correctionOf});
 const s=applyEffects(emptyState(),[project()]),replay=createReplay(s);
 for(const effects of [
  [time(a),time(b,a)],
  [time(b,a),time(a)],
  [time(a,b),time(b,a)],
  [cost(a),cost(b,a)],
  [cost(a,b),cost(b,a)],
  [time(a,a)],
  [patch('project',p,{title:'Must not apply'}),time(b,a)]
 ]){
  code(()=>applyEffects(s,effects),'INVALID_CORRECTION');
  code(()=>replay.apply(effects),'INVALID_CORRECTION');
  assert.deepEqual(replay.snapshot(),s);
 }
 const first=applyEffects(s,[time(a),cost(c)]);
 const next=applyEffects(first,[time(b,a),cost(d,c)]);
 assert.deepEqual(next.get(a),first.get(a));assert.deepEqual(next.get(c),first.get(c));
 assert.equal(next.get(b).fields.correctionOf,a);assert.equal(next.get(d).fields.correctionOf,c);
 code(()=>applyEffects(first,[time(b,c)]),'INVALID_CORRECTION');
 code(()=>applyEffects(first,[cost(d,c,'USD')]),'CURRENCY_MISMATCH');
 assert.equal(first.size,3);assert.equal(s.size,1);
});

test('WP2.1/2.2 wire admission rejects correction of an unobserved concurrent registration',()=>{
 const actorA=id(100),actorB=id(101),e1=id(201),e2=id(202),e3=id(203);
 const time=(i,correctionOf=null)=>create('timeEntry',i,{projectId:p,date:'2026-12-01',minutes:30,correctionOf});
 const add=(d,eventId,actorId,effects)=>appendCommand(d,{eventId,actorId,recordedAt:1000,effects}).data;
 const base=add(emptyDomain(),e1,actorA,[project()]);
 const first=add(base,e2,actorA,[time(a)]);
 const good=add(first,e3,actorB,[time(b,a)]);
 assert.equal(validateCandidate(good),true);
 assert.equal(good.events.length,3);
 const forged=structuredClone(good);
 forged.events[2].parentEventIds=[e1]; // actor B did not observe original a
 assert.equal(validateCandidate(forged),false);
 assert.throws(()=>assertDraft(forged),e=>e.code==='INVALID_CORRECTION');
 const sameCommand=structuredClone(first);sameCommand.events[1].effects.push(time(b,a));
 assert.equal(validateCandidate(sameCommand),false);
 code(()=>add(base,e2,actorA,[time(a),time(b,a)]),'INVALID_CORRECTION');
 assert.equal(first.events[1].effects.length,1);
});

test('WP2.1 decision replacement links are acyclic including archived records',()=>{
 const decision=(i,supersedes=null,projectId=p)=>create('decision',i,{projectId,title:'Synthetic decision',number:i,status:'proposed',archived:false,supersedes});
 const base=applyEffects(emptyState(),[project(),project(q),decision(a),decision(b),decision(c,null,q)]);
 const replay=createReplay(base);
 const assertRejected=(s,r,effects,error)=>{
  code(()=>applyEffects(s,effects),error);
  code(()=>r.apply(effects),error);
  assert.deepEqual(r.snapshot(),s);
 };
 assertRejected(base,replay,[patch('decision',a,{supersedes:c})],'CROSS_PROJECT_REFERENCE');
 assertRejected(base,replay,[patch('decision',a,{supersedes:a})],'INVALID_SUPERSEDES');
 assertRejected(base,replay,[patch('decision',a,{supersedes:b}),patch('decision',b,{supersedes:a})],'DECISION_SUPERSEDES_CYCLE');
 assertRejected(base,replay,[decision(d,id(999))],'INVALID_REFERENCE');
 const next=applyEffects(base,[patch('decision',a,{supersedes:b})]);
 replay.apply([patch('decision',a,{supersedes:b})]);
 assert.deepEqual(replay.snapshot(),next);
 assertRejected(next,replay,[patch('project',p,{title:'Must not change'}),patch('decision',b,{supersedes:a})],'DECISION_SUPERSEDES_CYCLE');
 const archived=applyEffects(next,[archive('decision',a)]);
 const archiveReplay=createReplay(archived);
 assertRejected(archived,archiveReplay,[patch('decision',b,{supersedes:a})],'DECISION_SUPERSEDES_CYCLE');
 const empty=applyEffects(emptyState(),[project()]);
 assertRejected(empty,createReplay(empty),[decision(a,b),decision(b,a)],'DECISION_SUPERSEDES_CYCLE');
 assert.equal(base.get(a).fields.supersedes,null);
});

test('WP2.1 concurrent decision replacement cycle remains a conflict, not a lost command',()=>{
 const decision=i=>create('decision',i,{projectId:p,title:'Synthetic decision',number:i,status:'proposed',archived:false,supersedes:null});
 const actorA=id(100),actorB=id(101),e1=id(201),e2=id(202),e3=id(203);
 const add=(data,eventId,actorId,effects)=>appendCommand(data,{eventId,actorId,recordedAt:1000,effects}).data;
 const base=add(emptyDomain(),e1,actorA,[project(),decision(a),decision(b)]);
 const left=add(base,e2,actorA,[patch('decision',a,{supersedes:b})]);
 const right=add(base,e3,actorB,[patch('decision',b,{supersedes:a})]);
 assert.equal(validateCandidate(left),true);assert.equal(validateCandidate(right),true);
 const merged=unionCandidate(left,right),reverse=unionCandidate(right,left);
 assert.equal(merged.projection.status,'conflict');
 assert.deepEqual(merged.data,reverse.data);
 assert.equal(merged.data.events.length,3);
 assert.deepEqual(merged.data.events.map(e=>e.eventId).sort(),[e1,e2,e3].sort());
 assert.equal(validateCandidate(merged.data),false);
 const forged=structuredClone(left);forged.events[1].effects.push(patch('decision',b,{supersedes:a}));
 assert.equal(validateCandidate(forged),false);
 code(()=>assertDraft(forged),'DECISION_SUPERSEDES_CYCLE');
});

test('WP2.1 typed registers and cross-project references remain atomic',()=>{
 const category=id(20),person=id(21),risk=id(22),decision=id(23),action=id(24),change=id(25),finding=id(26),criterion=id(27),otherDecision=id(28),otherAction=id(29);
 const common={projectId:p,title:'Synthetic register',archived:false,targetId:a};
 const records=[
  create('category',category,{name:'Synthetic category',archived:false,color:'#123456'}),
  create('personLabel',person,{name:'Synthetic label',archived:false}),
  create('risk',risk,{...common,status:'open',likelihood:1,impact:5,ownerId:person,residualLikelihood:1,residualImpact:2}),
  create('decision',decision,{...common,number:'D1',status:'proposed'}),
  create('action',action,{...common,status:'open',ownerId:person,relatedId:risk,dueDate:'2026-12-09'}),
  create('change',change,{...common,status:'proposed',decisionId:decision}),
  create('finding',finding,{...common,severity:'high',status:'open',ownerId:person,actionId:action}),
  create('criterion',criterion,{targetId:a,text:'Synthetic criterion',required:true,archived:false}),
  create('decision',otherDecision,{projectId:q,title:'Other',number:'D1',status:'accepted',archived:false}),
  create('action',otherAction,{projectId:q,title:'Other',status:'open',archived:false})
 ];
 const base=applyEffects(emptyState(),[project(),project(q),item(a),item(b,q),...records]);
 const next=applyEffects(base,[patch('project',p,{categoryId:category,ownerId:person})]);
 const replay=createReplay(next);
 assert.equal(next.size,14);assertState(next);
 for(const [effects,error] of [
  [[patch('project',p,{ownerId:category})],'INVALID_REFERENCE'],
  [[archive('personLabel',person)],'ARCHIVED_REFERENCE'],
  [[patch('risk',risk,{targetId:b})],'CROSS_PROJECT_REFERENCE'],
  [[patch('risk',risk,{likelihood:6})],'INVALID_PATCH'],
  [[patch('decision',otherDecision,{number:'D2'}),patch('change',change,{decisionId:otherDecision})],'CROSS_PROJECT_REFERENCE'],
  [[patch('action',action,{relatedId:otherAction})],'CROSS_PROJECT_REFERENCE'],
  [[patch('finding',finding,{actionId:otherAction})],'CROSS_PROJECT_REFERENCE'],
  [[patch('criterion',criterion,{targetId:person})],'INVALID_REFERENCE'],
  [[create('decision',id(30),{...common,number:'D1',status:'proposed'})],'DUPLICATE_DECISION_NUMBER'],
  [[patch('workItem',a,{progress:1.01})],'INVALID_PATCH'],
  [[patch('workItem',a,{status:'blocked'})],'INVALID_STATUS']
 ]){
  code(()=>applyEffects(next,effects),error);
  code(()=>replay.apply(effects),error);
  assert.deepEqual(replay.snapshot(),next);
 }
 const archived=applyEffects(next,[archive('finding',finding)]);
 assert.equal(archived.get(finding).fields.archived,true);assert.equal(next.get(finding).fields.archived,false);
});

test('WP2.1 reference URL and target admission reject unsafe or foreign values',()=>{
 const base=applyEffects(emptyState(),[project(),project(q),item(a),item(b,q)]);
 const values={projectId:p,targetId:a,title:'Synthetic reference',kind:'document',archived:false,url:'https://example.invalid/synthetic'};
 const next=applyEffects(base,[create('reference',c,values)]);assert.equal(next.get(c).fields.url,values.url);
 for(const url of ['javascript:alert(1)','data:text/plain,synthetic','file:///synthetic','https://user:pass@example.invalid/','not-a-url','https://example.invalid/'+ 'x'.repeat(2048)])
  code(()=>applyEffects(base,[create('reference',c,{...values,url})]),'INVALID_ENTITY');
 code(()=>applyEffects(base,[create('reference',c,{...values,targetId:b})]),'CROSS_PROJECT_REFERENCE');
 assert.equal(base.size,4);
});
