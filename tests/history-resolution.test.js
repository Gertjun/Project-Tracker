import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyDomain,canonicalString} from '../js/data/schema.js';
import {appendCommand,appendResolution} from '../js/domain/commands.js';
import {projectHistory} from '../js/history/resolution.js';
import {appendCheckpoint,observationAt} from '../js/history/checkpoints.js';
import {unionCandidate,validateCandidate,mergeCandidate} from '../js/data/candidate.js';
const id=n=>'40000000-0000-4000-8000-'+n.toString(16).padStart(12,'0');
const actorA=id(100),actorB=id(101),actorC=id(102),p=id(200);
const create={entityType:'project',entityId:p,action:'create',values:{title:'Original',description:'',status:'active',priority:3,archived:false}};
const edit=values=>({entityType:'project',entityId:p,action:'patch',values});
const add=(d,n,actorId,effects)=>appendCommand(d,{eventId:id(n),actorId,recordedAt:1000+n,effects}).data;
const base=add(emptyDomain(),1,actorA,[create]);
const left=appendCheckpoint(add(base,2,actorA,[edit({title:'Left',description:'Independent'})]),{id:id(300),actorId:actorA,observedAt:1100}).data;
const right=add(base,3,actorB,[edit({title:'Right'})]);
const draft=unionCandidate(left,right).data;
const resolve=(d=draft,options={})=>appendResolution(d,{eventId:id(4),actorId:actorC,recordedAt:1200,reason:'Synthetic explicit selection',resolves:[id(2),id(3)],effects:[edit({title:'Selected',description:'Independent'})],...options});
test('explicit resolution preserves original commands and checkpoint, with no timestamp winner',()=>{
 const before=canonicalString(draft),out=resolve();
 assert.equal(out.data.events.length,4);assert.equal(canonicalString(draft),before);
 assert.equal(out.state.get(p).fields.title,'Selected');assert.equal(out.state.get(p).fields.description,'Independent');
 assert.equal(validateCandidate(out.data),true);
 assert.equal(projectHistory([...out.data.events].reverse()).state.get(p).fields.title,'Selected');
 assert.equal(observationAt(out.data.events,out.data.checkpoints,1100).snapshot[0].fields.title,'Left');
 assert.deepEqual(mergeCandidate(out.data,left),mergeCandidate(left,out.data));
 const next=add(out.data,5,actorC,[edit({priority:4})]);
 assert.equal(projectHistory(next.events).state.get(p).fields.priority,4);
 assert.equal(next.events.at(-1).parentEventIds[0],id(4));
});
test('resolution rejects omitted fields, unrelated field edits, invalid target and absent conflict',()=>{
 for(const effects of [[edit({title:'Selected'})],[edit({title:'Selected',description:'Changed'})],[edit({title:'Selected',description:'Independent',priority:5})]])assert.throws(()=>resolve(draft,{effects}));
 assert.throws(()=>resolve(draft,{resolves:[id(1),id(2)]}));
 assert.throws(()=>resolve(draft,{reason:''}));
 assert.throws(()=>resolve(left));
});
test('late concurrent commands and concurrent resolutions fail closed rather than choose a winner',()=>{
 const out=resolve().data;
 const late=add(right,6,actorB,[edit({title:'Late'})]);
 assert.throws(()=>unionCandidate(out,late),e=>e.code==='UNSUPPORTED_RESOLUTION_CONTINUATION');
 const other=resolve(draft,{eventId:id(7),actorId:id(103),effects:[edit({title:'Other',description:'Independent'})]}).data;
 assert.throws(()=>unionCandidate(out,other),e=>e.code==='UNSUPPORTED_RESOLUTION_CHAIN');
 assert.equal(out.events.length,4);
});
test('forged branch is not legitimized by a resolution',()=>{
 const out=resolve().data,bad=structuredClone(out);
 bad.events.find(e=>e.eventId===id(2)).effects[0].values.plannedStart='2026-12-31';
 bad.events.find(e=>e.eventId===id(2)).effects[0].values.plannedFinish='2026-01-01';
 assert.equal(validateCandidate(bad),false);
});
