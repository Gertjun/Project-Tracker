// WP2.3: a conflict elsewhere, or much later work, never makes an acceptance
// unknown. Changes to the accepted scope itself still end it, also when a later
// decision reverses them. Synthetic data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {emptyDomain} from '../js/data/schema.js';
import {mergeWorkspace,inspectWorkspace,validateWorkspace} from '../js/data/workspace.js';
import {appendCommand,appendSelection,appendIndependentCommand} from '../js/domain/commands.js';
import {attemptFields,acceptanceStatus} from '../js/domain/historical-records.js';
const id=(n,p='a')=>p+'0000000-0000-4000-8000-'+n.toString(16).padStart(12,'0');
const A=id(1,'b'),B=id(2,'b'),C=id(3,'b'),D=id(4,'b'),P=id(0,'c'),P2=id(1,'c'),K=id(1,'f');let next=0;
const project=entityId=>({entityType:'project',entityId,action:'create',values:{title:'Project',description:'',status:'active',priority:3,archived:false}});
const task=n=>({entityType:'workItem',entityId:id(n,'d'),action:'create',values:{projectId:P,parentId:null,kind:'task',title:'Work',status:'todo',archived:false,required:true,acceptanceRequired:true,weight:1,progressMode:'manual',progress:0,orderKey:0}});
const criterion={entityType:'criterion',entityId:K,action:'create',values:{targetId:id(1,'d'),text:'Criterion',required:true,archived:false}};
const patch=(n,values)=>({entityType:'workItem',entityId:id(n,'d'),action:'patch',values}),criterionText=text=>({entityType:'criterion',entityId:K,action:'patch',values:{text}});
const input=(actorId,extra)=>({eventId:id(++next),actorId,recordedAt:1000,...extra});
const add=(d,actorId,...effects)=>appendCommand(d,input(actorId,{effects})).data;
const choose=(d,actorId,...ids)=>appendSelection(d,input(actorId,{reason:'Synthetic choice',selectedEventIds:[...ids].sort()})).data;
const last=d=>d.events.at(-1).eventId,merge=(...all)=>all.reduce(mergeWorkspace),types=d=>(inspectWorkspace(d).conflicts||[]).map(c=>c.type);
const accept=(d,actorId,n=1,more={})=>{
 const eventId=id(++next),values=attemptFields(d.events,{eventId,targetId:id(n,'d'),recordedAt:1000,result:'accepted',reason:'Synthetic',...more});
 return appendCommand(d,{eventId,actorId,recordedAt:1000,effects:[{entityType:'acceptanceAttempt',entityId:id(next,'9'),action:'create',values}]}).data;
};
const status=(d,n=1)=>{assert.equal(validateWorkspace(d),true);const {status,reason}=acceptanceStatus(d.events,id(n,'d'));return reason?status+':'+reason:status;};
const base=add(emptyDomain(),A,project(P),project(P2),task(1),task(2),task(3),criterion);
test('an acceptance survives a settled conflict about another item, and all work after it',()=>{
 const accepted=accept(base,A),a=add(accepted,A,patch(2,{title:'2 A'})),b=add(accepted,B,patch(2,{title:'2 B'})),both=merge(a,b);
 // While a conflict is open there is no certain state to judge.
 assert.equal(status(both),'unknown:CONFLICT');
 const noted=appendIndependentCommand(both,input(C,{effects:[{entityType:'project',entityId:P2,action:'patch',values:{description:'Note'}}]})).data;
 for(const [from,pick] of [[both,a],[both,b],[noted,a]]){
  const done=choose(from,A,last(pick));assert.equal(status(done),'accepted');
  const on=add(done,B,patch(3,{title:'3 B'}));assert.equal(status(on),'accepted');
  assert.equal(status(add(on,A,criterionText('Other'))),'notAccepted:SCOPE_CHANGED');
 }
 // Two rival choices, their review, and a device that missed all of it.
 const review=merge(choose(both,A,last(a)),choose(both,B,last(b)));assert.deepEqual(types(review),['concurrent-resolution']);
 const reviewed=choose(review,C,inspectWorkspace(review).conflicts[0].eventIds[0]);assert.equal(status(reviewed),'accepted');
 assert.equal(status(merge(reviewed,add(base,D,patch(3,{description:'Late'})))),'accepted');
 assert.equal(status(merge(reviewed,add(base,D,criterionText('Late')))),'notAccepted:SCOPE_CHANGED');
});
test('a conflict about the accepted item: other fields keep the acceptance, its content ends it',()=>{
 const accepted=accept(base,A),weight=(d,x,w)=>add(d,x,patch(1,{weight:w}));
 const a=weight(accepted,A,2),b=weight(accepted,B,3);assert.equal(status(choose(merge(a,b),A,last(b))),'accepted');
 // Somebody changed the accepted content. Not choosing that change does not
 // undo that it was there, the same as changing it back.
 const x=add(accepted,A,criterionText('A')),y=add(accepted,B,criterionText('B'));
 for(const pick of [x,y])assert.equal(status(choose(merge(x,y),A,last(pick))),'notAccepted:SCOPE_CHANGED');
 const done=choose(merge(x,y),A,last(x)),old=accepted.events.at(-1).effects[0].entityId;
 assert.equal(status(accept(done,A,1,{supersedes:old})),'accepted');
});
test('a decision that dropped the accepted content ends the acceptance, also after a review restores it',()=>{
 const titled=add(base,A,patch(1,{title:'Accepted title'})),accepted=accept(titled,A);
 // B never saw that title. Its own edit keeps the title it already had.
 const b=add(base,B,patch(1,{title:'Work',weight:5})),both=merge(accepted,b);
 const kept=choose(both,A,last(titled));assert.equal(status(kept),'accepted');
 const dropped=choose(both,B,last(b));assert.equal(status(dropped),'notAccepted:SCOPE_CHANGED');
 const restored=choose(merge(kept,dropped),C,last(kept));
 assert.equal(inspectWorkspace(restored).state.get(id(1,'d')).fields.title,'Accepted title');
 assert.equal(status(restored),'notAccepted:SCOPE_CHANGED');
});
test('reference volume: an early acceptance stays certain after 10000 later events and a settled conflict',t=>{
 const grown=accept(base,A),events=[...grown.events];let parent=last(grown),seq=events.length;
 for(let i=0;i<9990;i++){const e=input(A,{actorSeq:++seq,parentEventIds:[parent],eventVersion:1,type:'command',effects:[patch(2+i%2,{title:'T'+i})]});events.push(e);parent=e.eventId;}
 const long={...grown,events},a=add(long,A,patch(2,{title:'2 A'})),b=add(long,B,patch(2,{title:'2 B'})),done=choose(merge(a,b),A,last(a));
 const start=performance.now(),{status:result}=acceptanceStatus(done.events,id(1,'d'));assert.equal(result,'accepted');
 t.diagnostic('PERF_ACCEPTANCE '+JSON.stringify({events:done.events.length,ms:Math.round(performance.now()-start)}));
 const changed=add(done,A,criterionText('Changed'));assert.equal(acceptanceStatus(changed.events,id(1,'d')).reason,'SCOPE_CHANGED');
});
// NO-GO on 4b92eb4: an acceptance that visibly ended came back by itself.
const lateTitle=()=>{
 const titled=add(base,A,patch(1,{title:'Accepted title'})),accepted=accept(titled,A);
 const a=add(accepted,A,patch(2,{title:'2 A'})),b=add(accepted,B,patch(2,{title:'2 B'})),first=choose(merge(a,b),A,last(a));
 // This device missed the title, the acceptance and the decision.
 const late=add(base,C,patch(1,{title:'Work',weight:5})),both=merge(first,late);
 assert.deepEqual(types(both),['late-change']);
 return {titled,first,late,both};
};
const title=d=>inspectWorkspace(d).state.get(id(1,'d')).fields.title;
test('a late change that was chosen ends the acceptance, also after a review restores the content',()=>{
 const {first,late,both}=lateTitle(),taken=choose(both,A,last(late)),kept=choose(both,B,last(first));
 assert.equal(status(taken),'notAccepted:SCOPE_CHANGED');assert.equal(status(kept),'accepted');
 const restored=choose(merge(taken,kept),D,last(kept));
 assert.equal(title(restored),'Accepted title');assert.equal(status(restored),'notAccepted:SCOPE_CHANGED');
 const old=restored.events.find(e=>e.effects[0].entityType==='acceptanceAttempt').effects[0].entityId;
 assert.equal(status(accept(restored,D,1,{supersedes:old})),'accepted');
});
test('a second late change that puts the content back does not bring the acceptance back',()=>{
 const {titled,late,both}=lateTitle(),taken=choose(both,A,last(late));
 assert.equal(status(taken),'notAccepted:SCOPE_CHANGED');
 // Nothing changed for the device that wrote this: it already had that title.
 const back=add(titled,D,patch(1,{title:'Accepted title',weight:7})),again=merge(taken,back);
 assert.deepEqual(types(again),['late-change']);
 const restored=choose(again,B,last(back));
 assert.equal(title(restored),'Accepted title');assert.equal(status(restored),'notAccepted:SCOPE_CHANGED');
});
test('a decision that cancels the phase above ends the acceptance, also after a review reverses it',()=>{
 const phase={entityType:'workItem',entityId:id(9,'d'),action:'create',values:{...task(9).values,kind:'phase',status:'cancelled'}};
 const start=add(base,A,phase);
 // One device moves the item below a cancelled phase; another, unaware of
 // that, reopens the phase. Only together they make the item active.
 const moved=add(start,A,patch(9,{progressMode:'derived',progress:null}),patch(1,{parentId:id(9,'d')})),reopened=add(start,B,patch(9,{status:'todo'})),accepted=accept(merge(moved,reopened),A);
 assert.equal(status(accepted),'accepted');
 const closed=add(start,C,patch(9,{status:'cancelled',title:'Closed phase'})),both=merge(accepted,closed);
 const cancelled=choose(both,A,last(closed)),kept=choose(both,B,last(reopened));
 assert.equal(status(cancelled),'notApplicable');assert.equal(status(kept),'accepted');
 const restored=choose(merge(cancelled,kept),D,last(kept));
 assert.equal(inspectWorkspace(restored).state.get(id(9,'d')).fields.status,'todo');
 assert.equal(status(restored),'notAccepted:SCOPE_CHANGED');
});
test('decisions about late work that leave the accepted content alone keep the acceptance',()=>{
 const accepted=accept(add(base,A,patch(1,{title:'Accepted title'})),A);
 const a=add(accepted,A,patch(1,{weight:2})),b=add(accepted,B,patch(1,{weight:3})),first=choose(merge(a,b),A,last(a));
 const late=add(base,C,patch(1,{weight:4})),both=merge(first,late);assert.deepEqual(types(both),['late-change']);
 const taken=choose(both,A,last(late)),kept=choose(both,B,last(first));
 for(const d of [taken,kept])assert.equal(status(d),'accepted');
 for(const pick of [taken,kept]){
  const reviewed=choose(merge(taken,kept),D,last(pick));assert.equal(status(reviewed),'accepted');assert.equal(title(reviewed),'Accepted title');
 }
 // The same for late work on another item, next to the accepted one.
 const other=add(base,C,patch(2,{title:'2 C'})),x=add(accepted,A,patch(2,{title:'2 A'})),y=add(accepted,B,patch(2,{title:'2 B'}));
 const open=merge(choose(merge(x,y),A,last(x)),other);assert.deepEqual(types(open),['late-change']);
 assert.equal(status(choose(open,B,last(other))),'accepted');
});
// NO-GO on bd297aa: the decision that settled the last question was skipped.
test('a decision about other work does not hide that the accepted title was replaced',()=>{
 const titled=add(base,A,patch(1,{title:'Accepted title'}));
 const a=add(titled,A,patch(2,{title:'2 A'})),b=add(titled,B,patch(2,{title:'2 B'})),first=choose(merge(a,b),A,last(a));
 const accepted=accept(add(add(first,A,criterionText('New')),A,patch(3,{title:'3 A'})),A);
 const late=add(base,C,patch(1,{title:'Work',weight:5}));
 // B misses the criterion and the acceptance, and chooses the late title.
 const other=add(first,B,patch(3,{title:'3 B'})),taken=choose(merge(other,late),B,last(late));
 const kept=choose(merge(accepted,late),D,last(first)),both=merge(accepted,taken);
 const settled=choose(both,A,inspectWorkspace(both).conflicts[0].eventIds.find(e=>both.events.find(x=>x.eventId===e).actorId===A));
 const titleOf=d=>inspectWorkspace(d).state.get(id(1,'d')).fields.title;
 assert.equal(titleOf(settled),'Work');assert.equal(status(settled),'notAccepted:SCOPE_CHANGED');
 let restored=choose(merge(settled,kept),D,last(kept));
 const again=inspectWorkspace(restored).conflicts||[];
 if(again.length)restored=choose(restored,D,again[0].eventIds.find(e=>restored.events.find(x=>x.eventId===e).actorId===A));
 assert.equal(titleOf(restored),'Accepted title');assert.equal(status(restored),'notAccepted:SCOPE_CHANGED');
});
// The same for a phase that a decision cancelled before it met the acceptance.
test('a decision about other work also answers for a cancelled phase',()=>{
 const phase={entityType:'workItem',entityId:id(9,'d'),action:'create',values:{...task(9).values,kind:'phase',progressMode:'derived',progress:null}};
 const below={...task(8),values:{...task(8).values,parentId:id(9,'d')}},start=add(base,A,phase,below);
 const accepted=accept(add(add(start,A,patch(2,{title:'2 A'})),A,patch(1,{parentId:id(9,'d')})),A);
 // C never saw the item below this phase, nor the work on item 2.
 const c=add(add(start,C,patch(2,{title:'2 C'})),C,patch(9,{status:'cancelled',title:'Closed'})),d=add(start,D,patch(9,{title:'Open'}));
 const closed=choose(merge(c,d),C,last(c)),kept=choose(merge(c,d),D,last(d)),both=merge(accepted,closed);
 assert.equal(status(both),'unknown:CONFLICT');
 const settled=choose(both,B,last(closed));assert.equal(status(settled),'notApplicable');
 const review=merge(settled,kept),restored=choose(review,A,last(kept));
 let known=restored;for(let n=0;n<4&&types(known).length;n++)known=choose(known,A,inspectWorkspace(known).conflicts[0].eventIds.find(e=>known.events.find(x=>x.eventId===e).type==='resolution'));
 assert.equal(inspectWorkspace(known).state.get(id(9,'d')).fields.status,'todo');
 assert.equal(status(known),'notAccepted:SCOPE_CHANGED');
});
// A device that missed the title saves the old one unchanged. Decision of
// 27 December 2026: when that is not chosen, the acceptance stays.
test('an old title that was saved again unchanged and not chosen keeps the acceptance, chosen it ends it',()=>{
 const accepted=accept(add(base,A,patch(1,{title:'Accepted title'})),A),again=add(base,B,patch(1,{title:'Work',weight:5})),both=merge(accepted,again);
 const own=accepted.events.find(e=>e.effects[0].values.title==='Accepted title'&&e.effects[0].action==='patch').eventId;
 const kept=choose(both,C,own);assert.equal(status(kept),'accepted');assert.equal(title(kept),'Accepted title');
 assert.equal(status(add(kept,A,patch(2,{title:'More work'}))),'accepted');
 assert.equal(status(choose(both,D,last(again))),'notAccepted:SCOPE_CHANGED');
});
// NO-GO on 94fa23f: an edit of an item that was not active, or still had a
// child, on the past of that edit was not counted as a change of its scope.
const phaseOf=(n,status)=>({entityType:'workItem',entityId:id(n,'d'),action:'create',values:{...task(n).values,kind:'phase',status,progressMode:'derived',progress:null}});
const item=(n,values)=>({...task(n),values:{...task(n).values,...values}}),K8=id(8,'f');
const ownCriterion={entityType:'criterion',entityId:K8,action:'create',values:{targetId:id(8,'d'),text:'Criterion',required:true,archived:false}};
const projectStatus=value=>({entityType:'project',entityId:P,action:'patch',values:{status:value}}),group={progressMode:'derived',progress:null},leaf={progressMode:'manual',progress:0};
// `make` leaves item 8 unfit for acceptance, `open` makes it fit again.
const unfit={
 'a cancelled phase':[[phaseOf(9,'cancelled'),item(8,{parentId:id(9,'d')})],[patch(9,{status:'doing'})]],
 'a cancelled item':[[item(8,{status:'cancelled'})],[patch(8,{status:'todo'})]],
 'a cancelled project':[[item(8,{}),projectStatus('cancelled')],[projectStatus('active')]],
 'an item with a child':[[item(8,group),item(7,{kind:'subtask',parentId:id(8,'d')})],[patch(7,{parentId:null}),patch(8,leaf)]]
};
const unfitCase=([make,open],...edits)=>{
 const start=add(base,A,...make,ownCriterion),accepted=accept(add(start,A,...open),A,8);assert.equal(status(accepted,8),'accepted');
 // B edits offline. A only changes the weight, which conflicts with B.
 return {accepted,shown:merge(accepted,add(start,B,...edits)),mine:add(accepted,A,patch(8,{weight:3}))};
};
for(const [name,setup] of Object.entries(unfit))test(`an edit made under ${name} ends the acceptance, also when it is not chosen`,()=>{
 for(const edits of [[patch(8,{title:'Changed',weight:5})],[{entityType:'criterion',entityId:K8,action:'patch',values:{text:'Changed'}},patch(8,{weight:5})]]){
  const {shown,mine}=unfitCase(setup,...edits);assert.equal(status(shown,8),'notAccepted:SCOPE_CHANGED');
  const done=choose(merge(shown,mine),D,last(mine)),own=inspectWorkspace(done).state;
  assert.equal(own.get(id(8,'d')).fields.title,'Work');assert.equal(own.get(K8).fields.text,'Criterion');
  assert.equal(status(done,8),'notAccepted:SCOPE_CHANGED');
 }
 // Work on other fields keeps the acceptance.
 const {shown,mine}=unfitCase(setup,patch(8,{weight:5}));assert.equal(status(choose(merge(shown,mine),D,last(mine)),8),'accepted');
});
test('cancelling the item under a cancelled phase, or adding a child next to another, ends the acceptance too',()=>{
 const cancelled=unfitCase(unfit['a cancelled phase'],patch(8,{status:'cancelled',weight:5}));assert.equal(status(cancelled.shown,8),'notApplicable');
 assert.equal(status(choose(merge(cancelled.shown,cancelled.mine),D,last(cancelled.mine)),8),'notAccepted:SCOPE_CHANGED');
 const grown=unfitCase(unfit['an item with a child'],item(6,{kind:'subtask',parentId:id(8,'d')}),patch(8,{weight:5}));
 const both=merge(grown.shown,grown.mine),done=choose(both,D,last(grown.mine));
 assert.equal(inspectWorkspace(done).state.has(id(6,'d')),false);assert.equal(status(done,8),'notAccepted:SCOPE_CHANGED');
});
test('the same edit as was accepted, made while the item was cancelled, keeps the acceptance; one that was undone ends it',()=>{
 const start=add(base,A,item(8,{status:'cancelled'}),ownCriterion),accepted=accept(add(add(start,A,patch(8,{title:'Accepted title'})),A,patch(8,{status:'todo'})),A,8);
 const same=add(start,B,patch(8,{title:'Accepted title'}));assert.equal(status(merge(accepted,same),8),'accepted');
 // The rule that a reversal restores nothing holds here as well.
 const text=value=>({entityType:'criterion',entityId:K8,action:'patch',values:{text:value}}),undone=add(add(start,B,text('Other')),B,text('Criterion'));assert.equal(status(merge(accepted,undone),8),'notAccepted:SCOPE_CHANGED');
});
// NO-GO on 62101dd: a criterion was compared as a whole, and an obstacle by the
// record alone, so not by what the edit changed itself.
const criterionEdit=(action,values)=>({entityType:'criterion',entityId:K8,action,...(values?{values}:{})});
test('under a cancelled item only the criterion fields an edit wrote count',()=>{
 const start=add(base,A,item(8,{status:'cancelled'}),ownCriterion);
 const after=(mine,theirs)=>status(merge(accept(add(start,A,patch(8,{status:'todo'}),criterionEdit('patch',mine)),A,8),add(start,B,criterionEdit('patch',theirs))),8);
 const both={text:'New',required:false};
 for(const same of [{text:'New'},{required:false},both])assert.equal(after(both,same),'accepted');
 // Another value than was accepted ends it, whichever field it is.
 assert.equal(after({required:false},{text:'Other'}),'notAccepted:SCOPE_CHANGED');
 assert.equal(after({text:'New'},{required:false}),'notAccepted:SCOPE_CHANGED');
});
test('under a cancelled item a criterion that was added or archived ends the acceptance, also when it is not chosen',()=>{
 const start=add(base,A,item(8,{status:'cancelled'}),ownCriterion),accepted=accept(add(start,A,patch(8,{status:'todo'})),A,8),mine=add(accepted,A,patch(8,{weight:3}));
 for(const edit of [{...ownCriterion,entityId:id(9,'f')},criterionEdit('archive')]){
  const theirs=add(start,B,edit,patch(8,{weight:5}));assert.equal(status(merge(accepted,theirs),8),'notAccepted:SCOPE_CHANGED');
  assert.equal(status(choose(merge(mine,theirs),D,last(mine)),8),'notAccepted:SCOPE_CHANGED');
 }
});
test('archiving an item that was cancelled is one more obstacle, also when it is not chosen',()=>{
 const start=add(base,A,item(8,{status:'cancelled'})),opened=add(start,A,patch(8,{status:'todo'}));
 const both=merge(accept(opened,A,8),add(start,B,{entityType:'workItem',entityId:id(8,'d'),action:'archive'}));
 assert.equal(status(both,8),'unknown:CONFLICT');assert.equal(status(choose(both,D,last(opened)),8),'notAccepted:SCOPE_CHANGED');
});
test('a project cancelled by a device that does not know the item: reversed, the acceptance may return',()=>{
 const accepted=accept(add(base,A,task(8)),A,8),off=add(base,B,projectStatus('cancelled')),on=add(off,B,projectStatus('active'));
 assert.equal(status(merge(accepted,off),8),'notApplicable');assert.equal(status(merge(accepted,on),8),'accepted');
 // A device that does know the item ends it.
 const aware=add(add(accepted,B,projectStatus('cancelled')),B,projectStatus('active'));assert.equal(status(aware,8),'notAccepted:SCOPE_CHANGED');
});
// Decided by Geert on 28 December 2026, after the review of ef2a7c7.
test('an edit of a criterion or child that was moved away before the acceptance ends it, whether or not the project was active',()=>{
 for(const active of [true,false])for(const child of [true,false]){
  const start=add(base,A,item(8,child?group:{}),...(active?[]:[projectStatus('cancelled')]),child?item(7,{kind:'subtask',parentId:id(8,'d'),status:'cancelled'}):ownCriterion);
  const away=child?[patch(7,{parentId:null}),patch(8,leaf)]:[criterionEdit('patch',{targetId:id(2,'d')})];
  const accepted=accept(add(start,A,...(active?[]:[projectStatus('active')]),...away),A,8);assert.equal(status(accepted,8),'accepted');
  const both=merge(accepted,add(start,B,child?patch(7,{status:'todo'}):criterionEdit('patch',{text:'New'}))),{state}=inspectWorkspace(both);
  assert.deepEqual(types(both),[]);assert.equal(status(both,8),'notAccepted:SCOPE_CHANGED');
  // The edit itself is kept, at the place the record was moved to.
  const kept=state.get(child?id(7,'d'):K8).fields;
  assert.deepEqual(child?[kept.parentId,kept.status]:[kept.targetId,kept.text],child?[null,'todo']:[id(2,'d'),'New']);
 }
});
test('any item above that was cancelled by a device that does not know the item below: reversed, the acceptance may return',()=>{
 for(const kind of ['phase','package']){
  const start=add(base,A,{entityType:'workItem',entityId:id(9,'d'),action:'create',values:{...task(9).values,kind,...group}},item(8,{}),item(7,{parentId:id(9,'d')}));
  const accepted=accept(add(start,A,patch(8,{parentId:id(9,'d')})),A,8),off=add(start,B,patch(9,{status:'cancelled'})),on=add(off,B,patch(9,{status:'todo'}));
  assert.equal(status(accepted,8),'accepted');assert.equal(status(merge(accepted,off),8),'notApplicable');assert.equal(status(merge(accepted,on),8),'accepted');
 }
});
