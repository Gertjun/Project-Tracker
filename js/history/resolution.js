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
  for(let i=1;i<resolutions.length;i++)requireThat(index.happensBefore(resolutions[i-1].eventId,resolutions[i].eventId),
    'UNSUPPORTED_RESOLUTION_CHAIN','Gelijktijdige resoluties vereisen expliciete afzonderlijke afhandeling.');
  const first=resolutions[0],prefix=index.closure([first.eventId]);
  let result=projectFirstResolution(indexEvents(prefix),first),anchor=first;
  for(const next of resolutions.slice(1)){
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
function assertEpochCoverage(index,anchor,all,segment){
  const allowed=new Set([...index.closure([anchor.eventId]),...segment].map(e=>e.eventId));
  requireThat(all.every(e=>allowed.has(e.eventId)),'UNSUPPORTED_RESOLUTION_CONTINUATION','Late wijzigingen buiten de geobserveerde resolutiegrens vereisen aanvullende behandeling.');
}
export function planHistorySelection(events,selectedEventIds){
  const index=indexEvents(events),resolutions=index.order.filter(e=>e.type==='resolution');
  if(!resolutions.length)return selectionPlan(events,selectedEventIds);
  const result=projectHistory(events);
  requireThat(result.status==='conflict','INVALID_RESOLUTION_TARGET','Geen commandoconflict.');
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
