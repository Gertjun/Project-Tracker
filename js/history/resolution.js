// First deliberately bounded explicit resolution contract. The original
// events are retained; only their effects in the current projection are replaced.
import {equal,requireThat} from '../data/schema.js';
import {indexEvents} from './causality.js';
import {projectUncontested} from './projection.js';
import {applyEffects} from '../domain/state.js';
import {projectSelection,selectionPlan,selectionFromInspection} from './selection.js';
import {inspectConflicts,inspectEpoch} from './conflicts.js';
const ids=items=>items.map(x=>x.eventId).sort();
export function projectHistory(events){
  const index=indexEvents(events), resolutions=index.order.filter(e=>e.type==='resolution');
  if(!resolutions.length){
    if(!events.some(e=>e.independent===true))return projectUncontested(events);
    const out=inspectConflicts(events);
    return out.status==='conflict'?{...out,conflict:{...out.conflicts[0],reason:out.conflicts[0].reasons[0]}}:out;
  }
  const first=resolutions[0];
  const competing=resolutions.filter(r=>r===first||!index.happensBefore(first.eventId,r.eventId));
  let result,anchor,remaining;
  if(competing.length>1){
    const competition=inspectInitialCompetition(index,competing);
    const candidates=new Set(competing.map(r=>r.eventId));
    remaining=resolutions.filter(r=>!candidates.has(r.eventId));
    if(!remaining.length){
      requireThat(index.order.length===competition.covered.size,'UNSUPPORTED_RESOLUTION_CONTINUATION','Afstammelingen van concurrerende resoluties vereisen aanvullende behandeling.');
      return competition.projection;
    }
    const review=remaining.shift();
    requireThat(equal(review.parentEventIds,competition.projection.frontier)&&equal(review.resolves,competition.projection.frontier)&&
      review.selectedEventIds?.length===1&&candidates.has(review.selectedEventIds[0]),
      'INVALID_RESOLUTION_REVIEW','Nieuwe beoordeling vereist exact alle geobserveerde resoluties en één expliciete keuze.');
    const chosen=competition.branches.get(review.selectedEventIds[0]);
    requireThat(equal(review.effects,index.byId.get(review.selectedEventIds[0]).effects),'INVALID_RESOLUTION_REVIEW','Beoordeling mag gekozen resolutie niet ongemerkt wijzigen.');
    result={status:'known',state:chosen.state,resolved:[...chosen.resolved,{eventId:review.eventId,eventIds:[...review.resolves],selectedEventIds:[...review.selectedEventIds]}]};
    anchor=review;
  }else{
    const prefix=index.closure([first.eventId]);
    result=projectFirstResolution(indexEvents(prefix),first);anchor=first;remaining=resolutions.slice(1);
  }
  for(const next of remaining){
    requireThat(index.happensBefore(anchor.eventId,next.eventId),'UNSUPPORTED_RESOLUTION_CHAIN','Gelijktijdige latere resoluties vereisen aanvullende afhandeling.');
    requireThat(Object.hasOwn(next,'selectedEventIds'),'UNSUPPORTED_RESOLUTION_CHAIN','Volgende resolutie vereist volledige commandoselectie.');
    const observed=index.closure(next.parentEventIds);
    const segment=observed.filter(e=>index.happensBefore(anchor.eventId,e.eventId));
    assertEpochCoverage(index,anchor,observed,segment);
    const inspected=inspectEpoch(index,anchor.eventId,result.state,segment);
    const plan=selectionFromInspection({...index,order:segment,frontier:inspected.frontier},inspected,next.selectedEventIds,result.state);
    requireThat(equal(plan.resolves,next.resolves)&&equal(plan.effects,next.effects)&&equal(plan.frontier,next.parentEventIds),
      'INVALID_SELECTION_PLAN','Resolutie wijkt af van geobserveerde epoch.');
    result={status:'known',state:plan.state,resolved:[...result.resolved,{eventId:next.eventId,eventIds:[...next.resolves],selectedEventIds:[...next.selectedEventIds]}]};
    anchor=next;
  }
  const suffix=index.order.filter(e=>index.happensBefore(anchor.eventId,e.eventId));
  assertEpochCoverage(index,anchor,index.order,suffix);
  const out=inspectEpoch(index,anchor.eventId,result.state,suffix);
  return out.status==='known'?{status:'known',state:out.state,frontier:index.frontier,resolved:result.resolved}:
    {...out,frontier:index.frontier,conflict:{...out.conflicts[0],reason:out.conflicts[0].reasons[0]},resolved:result.resolved};
}
// First supported case: rival initial resolutions of exactly the same
// observed command history. Never use UUID/time or even identical effects
// to silently decide between separate decisions. No descendant is ignored.
function inspectInitialCompetition(index,competing){
  const first=competing[0];
  requireThat(competing.length<=64&&competing.every(r=>equal(r.parentEventIds,first.parentEventIds)&&equal(r.resolves,first.resolves)),
    'UNSUPPORTED_RESOLUTION_CHAIN','Alle concurrerende resoluties moeten dezelfde causale conflictbasis observeren.');
  const observed=index.closure(first.parentEventIds);
  requireThat(observed.every(e=>e.type==='command'),'UNSUPPORTED_RESOLUTION_CHAIN','Alleen concurrerende eerste resoluties ondersteund.');
  const branches=new Map(),covered=new Set(observed.map(e=>e.eventId));
  const unknown=new Set(observed.flatMap(e=>e.effects.map(x=>x.entityId)));
  for(const r of competing){
    const prefix=index.closure([r.eventId]),branch=projectFirstResolution(indexEvents(prefix),r);
    requireThat(branch.status==='known','INVALID_RESOLUTION_BRANCH','Oorspronkelijke resolutie is niet valide.');
    branches.set(r.eventId,branch);covered.add(r.eventId);
    for(const id of branch.state.keys())unknown.add(id);
  }
  const eventIds=ids(competing),entityIds=[...new Set(competing.flatMap(e=>e.effects.map(x=>x.entityId)))].sort();
  const conflict={id:'concurrent-resolution:'+eventIds.join(','),type:'concurrent-resolution',eventIds,entityIds,reason:'CONCURRENT_RESOLUTIONS'};
  const projection={status:'conflict',state:null,frontier:eventIds,conflict,conflicts:[{...conflict,reasons:[conflict.reason]}],
    blockedEventIds:eventIds,unknownEntityIds:[...unknown].sort(),safeState:new Map(),resolved:[]};
  return {branches,covered,projection};
}
function assertEpochCoverage(index,anchor,all,segment){
  const allowed=new Set([...index.closure([anchor.eventId]),...segment].map(e=>e.eventId));
  requireThat(all.every(e=>allowed.has(e.eventId)),'UNSUPPORTED_RESOLUTION_CONTINUATION','Late wijzigingen buiten de geobserveerde resolutiegrens vereisen aanvullende behandeling.');
}
export function planHistorySelection(events,selectedEventIds){
  const index=indexEvents(events),resolutions=index.order.filter(e=>e.type==='resolution');
  if(!resolutions.length)return selectionPlan(events,selectedEventIds);
  const result=projectHistory(events);
  requireThat(result.status==='conflict','INVALID_RESOLUTION_TARGET','Geen commandoconflict.');
  if(result.conflict?.type==='concurrent-resolution'){
    requireThat(Array.isArray(selectedEventIds)&&selectedEventIds.length===1&&result.frontier.includes(selectedEventIds[0]),
      'INVALID_RESOLUTION_REVIEW','Kies expliciet één volledige eerder vastgelegde resolutie.');
    const chosen=index.byId.get(selectedEventIds[0]),branch=projectHistory(index.closure([chosen.eventId]));
    return {resolves:[...result.frontier],selectedEventIds:[...selectedEventIds],effects:structuredClone(chosen.effects),state:branch.state,frontier:[...result.frontier]};
  }
  const anchor=resolutions.at(-1),prefix=index.closure([anchor.eventId]),base=projectHistory(prefix);
  const order=index.order.filter(e=>index.happensBefore(anchor.eventId,e.eventId));
  return selectionFromInspection({...index,order,frontier:result.frontier},result,selectedEventIds,base.state);
}
function projectFirstResolution(index,resolution){
  if(Object.hasOwn(resolution,'selectedEventIds'))return projectSelection(index,resolution);
  const observed=index.closure(resolution.parentEventIds);
  const candidates=resolution.resolves.map(id=>index.byId.get(id));
  requireThat(candidates.length===2&&equal(resolution.resolves,resolution.parentEventIds)&&
    candidates.every(e=>e.type==='command'&&e.effects.length===1&&e.effects[0].action==='patch'),
    'UNSUPPORTED_RESOLUTION_SCOPE','Deze kandidaat ondersteunt twee gelijktijdige enkelvoudige patches aan dezelfde entiteit.');
  const [a,b]=candidates.map(e=>e.effects[0]), replacement=resolution.effects[0];
  requireThat(a.entityId===b.entityId&&a.entityType===b.entityType&&resolution.effects.length===1&&
    replacement.action==='patch'&&replacement.entityId===a.entityId&&replacement.entityType===a.entityType,
    'INVALID_RESOLUTION_SCOPE','Resolutie moet dezelfde entiteit wijzigen.');
  // Both original branches must be independently valid. No malformed event
  // becomes acceptable merely because its effect is superseded.
  for(const event of candidates){
    requireThat(projectUncontested(index.closure([event.eventId])).status==='known',
      'INVALID_RESOLUTION_BRANCH','Oorspronkelijke conflicttak is niet valide.');
  }
  const combined=projectUncontested(observed);
  requireThat(combined.status==='conflict'&&combined.conflict.type==='concurrent-field'&&
    equal(combined.conflict.eventIds,resolution.resolves),
    'INVALID_RESOLUTION_TARGET','Geen overeenkomend veldconflict op de geobserveerde frontier.');
  const keys=[...new Set([...Object.keys(a.values),...Object.keys(b.values)])].sort();
  requireThat(equal(keys,Object.keys(replacement.values).sort()),'INCOMPLETE_RESOLUTION','Resolutie moet alle oorspronkelijke velden expliciet afhandelen.');
  // Non-conflicting values are not silently discarded or changed.
  for(const key of keys){
    const inA=Object.hasOwn(a.values,key),inB=Object.hasOwn(b.values,key);
    if(!inA||!inB||equal(a.values[key],b.values[key])){
      requireThat(equal(replacement.values[key],inA?a.values[key]:b.values[key]),
        'UNRELATED_RESOLUTION_CHANGE','Resolutie verandert een niet-conflicterend veld.');
    }
  }
  const suppressed=new Set(resolution.resolves);
  const common=observed.filter(e=>!suppressed.has(e.eventId));
  const baseline=projectUncontested(common);
  requireThat(baseline.status==='known','UNSUPPORTED_RESOLUTION_BASE','Voorafgaande historie is niet conflictvrij.');
  let state=applyEffects(baseline.state,resolution.effects);
  // Only an explicitly observed, linear continuation is supported here.
  // Concurrent/late resolutions or commands must never pick a UUID winner.
  const observedIds=new Set(ids(observed));
  const suffix=index.order.filter(e=>!observedIds.has(e.eventId)&&e.eventId!==resolution.eventId);
  let previous=resolution.eventId;
  for(const event of suffix){
    requireThat(event.type==='command'&&index.happensBefore(previous,event.eventId)&&event.parentEventIds.includes(previous),
      'UNSUPPORTED_RESOLUTION_CONTINUATION','Gelijktijdige of late wijzigingen na resolutie vereisen aanvullende conflictbehandeling.');
    requireThat(event.independent!==true,'INVALID_INDEPENDENT_CONTEXT','Onafhankelijke wijziging vereist een geobserveerd conflict.');
    state=applyEffects(state,event.effects);
    previous=event.eventId;
  }
  return {status:'known',state,frontier:index.frontier,resolved:[{eventId:resolution.eventId,eventIds:[...resolution.resolves]}]};
}
