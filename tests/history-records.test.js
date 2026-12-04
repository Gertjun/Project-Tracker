import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyDomain,canonicalString} from '../js/data/schema.js';
import {appendCommand} from '../js/domain/commands.js';
import {attemptFields,acceptanceStatus,baselineFields,readBaseline,baselineSnapshot} from '../js/domain/historical-records.js';
import {validateCandidate,mergeCandidate} from '../js/data/candidate.js';
const id=n=>'60000000-0000-4000-8000-'+n.toString(16).padStart(12,'0');
const actor=id(100),other=id(101),p=id(200),w=id(201),c=id(202),e=id(203),w2=id(204);
const create=(entityType,entityId,values)=>({entityType,entityId,action:'create',values});
const patch=(entityType,entityId,values)=>({entityType,entityId,action:'patch',values});
const project=create('project',p,{title:'Fixture',description:'',status:'active',priority:3,archived:false,calendar:{timeZone:'Europe/Amsterdam',mode:'weekdays',holidays:['2026-12-25']}});
const work=create('workItem',w,{projectId:p,parentId:null,kind:'task',title:'Work',status:'todo',archived:false,required:true,acceptanceRequired:true,weight:1,progressMode:'manual',progress:0,orderKey:0,plannedStart:'2026-12-07',plannedFinish:'2026-12-09',duration:3});
const criterion=create('criterion',c,{targetId:w,text:'Criterion',required:true,archived:false});
const evidence=create('reference',e,{projectId:p,targetId:w,title:'Evidence',url:'https://example.invalid/synthetic',kind:'document',archived:false});
const add=(d,n,effects,actorId=actor)=>appendCommand(d,{eventId:id(n),actorId,recordedAt:1000+n,effects}).data;
const base=add(emptyDomain(),1,[project,work,criterion,evidence,create('workItem',w2,{...work.values,title:'Second'} )]);
const attempt=(d,n,recordId,options={},type='acceptanceAttempt')=>create(type,recordId,attemptFields(d.events,{eventId:id(n),targetId:w,recordedAt:1000+n,result:'accepted',evidenceIds:[e],...options},type));
const accepted=add(base,2,[attempt(base,2,id(300))]);
const code=(fn,c)=>assert.throws(fn,e=>e.code===c);
test('explicit acceptance binds exact historical criteria/evidence, test success is independent',()=>{
 assert.deepEqual(acceptanceStatus(base.events,w),{status:'notAccepted'});
 const tested=add(base,3,[attempt(base,3,id(301),{result:'passed'},'testRecord')]);
 assert.deepEqual(acceptanceStatus(tested.events,w),{status:'notAccepted'});
 assert.deepEqual(acceptanceStatus(accepted.events,w),{status:'accepted',attemptId:id(300),scopeRevision:id(2)});
 assert.equal(validateCandidate(accepted),true);
 const plan=add(accepted,4,[patch('workItem',w,{weight:3,plannedStart:'2026-12-06',progress:1,status:'done'})]);
 assert.equal(acceptanceStatus(plan.events,w).status,'accepted');
 const revised=add(plan,5,[patch('criterion',c,{text:'Revised'})]);
 const restored=add(revised,6,[patch('criterion',c,{text:'Criterion'})]);
 assert.equal(acceptanceStatus(restored.events,w).reason,'SCOPE_CHANGED');
 assert.equal(acceptanceStatus(accepted.events,w).status,'accepted');
});
test('evidence revision change and explicit reopen never rewrite old acceptance',()=>{
 const altered=add(accepted,3,[patch('reference',e,{title:'Changed evidence'})]);
 assert.equal(acceptanceStatus(altered.events,w).reason,'EVIDENCE_CHANGED');
 const reopened=add(accepted,4,[attempt(accepted,4,id(301),{result:'reopened',supersedes:id(300),reason:'New review required'})]);
 assert.equal(acceptanceStatus(reopened.events,w).status,'notAccepted');
 const again=add(reopened,5,[attempt(reopened,5,id(302),{supersedes:id(301)})]);
 assert.equal(acceptanceStatus(again.events,w).attemptId,id(302));
 assert.equal(accepted.events[1].effects[0].values.result,'accepted');
 code(()=>add(accepted,6,[patch('acceptanceAttempt',id(300),{result:'rejected'})]),'IMMUTABLE_ENTITY');
});
test('forged revision, frontier, omitted criteria and mixed command rejected',()=>{
 for(const change of [f=>f.scopeRevision=id(99),f=>f.observedFrontier=[],f=>{f.criterionIds=[];f.criterionRevisionRefs=[];},f=>f.evidenceRevisionRefs[0].eventIds=[id(99)]]){
  const bad=structuredClone(accepted);change(bad.events[1].effects[0].values);
  assert.equal(validateCandidate(bad),false);
 }
 const before=canonicalString(base);
 code(()=>add(base,2,[attempt(base,2,id(300)),patch('workItem',w,{title:'Changed'})]),'MIXED_RECORD_COMMAND');
 assert.equal(canonicalString(base),before);
});
test('group command records explicit leaf attempts atomically; later children never inherit',()=>{
 const first=attempt(base,2,id(300)),second=attempt(base,2,id(301),{targetId:w2,evidenceIds:[],reason:'Explicit review'});
 const group=add(base,2,[first,second]);
 assert.equal(acceptanceStatus(group.events,w).status,'accepted');assert.equal(acceptanceStatus(group.events,w2).status,'accepted');
 const bad=structuredClone(second);bad.values.scopeRevision=id(999);
 code(()=>add(base,2,[first,bad]),'INVALID_RECORD_REVISIONS');
 const next=add(group,3,[patch('workItem',w,{progressMode:'derived',progress:null}),create('workItem',id(205),{...work.values,parentId:w,kind:'subtask'})]);
 assert.equal(acceptanceStatus(next.events,w).status,'unknown');
 assert.equal(acceptanceStatus(next.events,id(205)).status,'notAccepted');
});
test('concurrent formal decisions remain unknown, no clock winner',()=>{
 const left=accepted,right=add(base,3,[attempt(base,3,id(301),{result:'rejected'})],other);
 const merged=mergeCandidate(left,right);
 assert.deepEqual(acceptanceStatus(merged.events,w),{status:'unknown',reason:'CONCURRENT_ATTEMPTS'});
 assert.deepEqual(mergeCandidate(right,left),merged);
});
test('baseline freezes plan, scope, weights, calendar and cross-project edges; rebaseline is new record',()=>{
 const q=id(210),external=id(211);
 const withEdge=add(base,2,[create('project',q,{...project.values,title:'Other'}),create('workItem',external,{...work.values,projectId:q}),create('dependency',id(212),{predecessorId:external,successorId:w,type:'FS',lagDays:1,active:true,archived:false})]);
 const baseline=(d,n,bid,supersedes=null)=>create('baseline',bid,baselineFields(d.events,{projectId:p,title:'Baseline '+n,reason:'Explicit planning freeze',recordedAt:1000+n,supersedes}));
 const first=add(withEdge,3,[baseline(withEdge,3,id(400))]);
 const snapshot=readBaseline(first.events,id(400));
 assert.equal(snapshot.items.length,2);assert.equal(snapshot.dependencies.length,1);assert.equal(snapshot.items[0].weight,1);
 assert.deepEqual(snapshot.calendar.holidays,['2026-12-25']);
 const edited=add(first,4,[patch('project',p,{calendar:{timeZone:'Europe/Amsterdam',mode:'calendarDays',holidays:[]}}),patch('workItem',w,{weight:5,plannedFinish:'2026-12-11'}),patch('dependency',id(212),{lagDays:3})]);
 const second=add(edited,5,[baseline(edited,5,id(401),id(400))]);
 assert.deepEqual(readBaseline(second.events,id(400)),snapshot);
 const updated=readBaseline(second.events,id(401));assert.equal(updated.items[0].weight,5);assert.equal(updated.dependencies[0].lagDays,3);assert.equal(updated.calendar.mode,'calendarDays');
 assert.equal(validateCandidate(second),true);
 code(()=>add(second,6,[patch('baseline',id(400),{title:'Rewrite'})]),'IMMUTABLE_ENTITY');
 const corrupt=structuredClone(second);corrupt.events.at(-1).effects[0].values.observedFrontier=[id(1)];assert.equal(validateCandidate(corrupt),false);
});

test('cancelled ancestor removes descendant from current scope without changing old baseline or acceptance',()=>{
 const parent=id(220),child=id(221);
 const d=add(base,2,[create('workItem',parent,{...work.values,kind:'phase',progressMode:'derived',progress:null}),create('workItem',child,{...work.values,parentId:parent,kind:'task'})]);
 const leaf=add(d,3,[attempt(d,3,id(320),{targetId:child,evidenceIds:[],reason:'Explicit child review'})]);
 const before=add(leaf,4,[create('baseline',id(420),baselineFields(leaf.events,{projectId:p,title:'Before',reason:'Freeze',recordedAt:1004}))]);
 assert.equal(acceptanceStatus(before.events,child).status,'accepted');
 const old=readBaseline(before.events,id(420));
 const cancelled=add(before,5,[patch('workItem',parent,{status:'cancelled'})]);
 assert.equal(acceptanceStatus(cancelled.events,child).status,'notApplicable');
 assert.ok(!baselineSnapshot(cancelled.events,p).items.some(r=>r.id===child||r.id===parent));
 assert.deepEqual(readBaseline(cancelled.events,id(420)),old);
 code(()=>attempt(cancelled,6,id(321),{targetId:child,evidenceIds:[],reason:'No',supersedes:id(320)}),'INVALID_ACCEPTANCE_SCOPE');
 const restored=add(cancelled,7,[patch('workItem',parent,{status:'todo'})]);
 assert.equal(acceptanceStatus(restored.events,child).reason,'SCOPE_CHANGED');
});
