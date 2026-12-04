import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,applyEffects} from '../js/domain/state.js';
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
