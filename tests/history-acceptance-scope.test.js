import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyDomain} from '../js/data/schema.js';
import {appendCommand} from '../js/domain/commands.js';
import {captureLeafScope,compareLeafScope,compareLeafRevision} from '../js/domain/acceptance-scope.js';
const id=n=>'50000000-0000-4000-8000-'+n.toString(16).padStart(12,'0');
const actor=id(100),p=id(200),w=id(201),c=id(202);
const create=(entityType,entityId,values)=>({entityType,entityId,action:'create',values});
const patch=(entityType,entityId,values)=>({entityType,entityId,action:'patch',values});
const project=create('project',p,{title:'Fixture',description:'',status:'active',priority:3,archived:false});
const work=create('workItem',w,{projectId:p,parentId:null,kind:'task',title:'Work',status:'todo',archived:false,required:true,acceptanceRequired:true,weight:1,progressMode:'manual',progress:0,orderKey:0});
const criterion=create('criterion',c,{targetId:w,text:'Criterion',required:true,archived:false});
const add=(d,n,effects)=>appendCommand(d,{eventId:id(n),actorId:actor,recordedAt:1000+n,effects}).data;
const base=add(emptyDomain(),1,[project,work,criterion]);
test('scope snapshot excludes scheduling, weight and execution progress',()=>{
 const scope=captureLeafScope(base.events,w);
 const next=add(base,2,[patch('workItem',w,{weight:3,plannedStart:'2026-12-05',progress:1,status:'done'})]);
 assert.deepEqual(compareLeafScope(next.events,scope),{status:'unchanged'});
 assert.deepEqual(captureLeafScope(next.events,w,scope.frontier),scope);
});
test('criterion or content changes invalidate scope comparison, original snapshot retained',()=>{
 const scope=captureLeafScope(base.events,w);
 const next=add(base,2,[patch('criterion',c,{text:'Revised criterion'})]);
 assert.deepEqual(compareLeafScope(next.events,scope),{status:'changed',reason:'CONTENT_OR_CRITERIA'});
 const changed=add(base,3,[patch('workItem',w,{title:'Changed work'})]);
 assert.equal(compareLeafScope(changed.events,scope).status,'changed');
 const forged=structuredClone(scope);forged.scope.criteria[0].text='Forgery';
 assert.throws(()=>compareLeafScope(next.events,forged),e=>e.code==='INVALID_SCOPE_SNAPSHOT');
 assert.equal(scope.scope.criteria[0].text,'Criterion');
});
test('new child never inherits previous leaf scope, cancellation makes scope inactive',()=>{
 const scope=captureLeafScope(base.events,w);
 const child=create('workItem',id(203),{...work.values,parentId:w,kind:'subtask',title:'New child'});
 const expanded=add(base,2,[patch('workItem',w,{progressMode:'derived',progress:null}),child]);
 assert.deepEqual(compareLeafScope(expanded.events,scope),{status:'changed',reason:'SCOPE_EXPANDED'});
 assert.throws(()=>captureLeafScope(expanded.events,w),e=>e.code==='NON_LEAF_SCOPE');
 const cancelled=add(base,3,[patch('workItem',w,{status:'cancelled'})]);
 assert.deepEqual(compareLeafScope(cancelled.events,scope),{status:'changed',reason:'INACTIVE'});
});

test('reverted content or criterion change never revives original revision',()=>{
 const scope=captureLeafScope(base.events,w);
 const changed=add(base,2,[patch('criterion',c,{text:'Revised'})]);
 const restored=add(changed,3,[patch('criterion',c,{text:'Criterion'})]);
 assert.deepEqual(compareLeafScope(restored.events,scope),{status:'unchanged'});
 assert.deepEqual(compareLeafRevision(restored.events,scope),{status:'changed',reason:'INTERVENING_SCOPE_REVISION',eventIds:[id(2),id(3)]});
 const x=add(base,4,[patch('workItem',w,{title:'Other'})]);
 const y=add(x,5,[patch('workItem',w,{title:'Work'})]);
 assert.equal(compareLeafRevision(y.events,scope).status,'changed');
});
test('planning and progress changes and identical field writes do not alter scope revision',()=>{
 const scope=captureLeafScope(base.events,w);
 const next=add(base,2,[patch('workItem',w,{weight:3,plannedStart:'2026-12-05',progress:1,status:'done'})]);
 const same=add(next,3,[patch('criterion',c,{text:'Criterion'})]);
 assert.deepEqual(compareLeafRevision(same.events,scope),{status:'unchanged'});
});
test('cancellation and later reopening require new scope review',()=>{
 const scope=captureLeafScope(base.events,w);
 const cancelled=add(base,2,[patch('workItem',w,{status:'cancelled'})]);
 const reopened=add(cancelled,3,[patch('workItem',w,{status:'todo'})]);
 assert.equal(compareLeafScope(reopened.events,scope).status,'unchanged');
 assert.equal(compareLeafRevision(reopened.events,scope).status,'changed');
});
