import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,applyEffects,createReplay,assertState} from '../js/domain/state.js';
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
