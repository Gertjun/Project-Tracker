// First deliberately bounded explicit resolution contract. The original
// events are retained; only their effects in the current projection are replaced.
import {equal,requireThat} from '../data/schema.js';
import {indexEvents} from './causality.js';
import {projectUncontested} from './projection.js';
import {applyEffects} from '../domain/state.js';
import {projectSelection} from './selection.js';
import {inspectConflicts} from './conflicts.js';
const ids=items=>items.map(x=>x.eventId).sort();
export function projectHistory(events){
  const index=indexEvents(events), resolutions=index.order.filter(e=>e.type==='resolution');
  if(!resolutions.length){
    if(!events.some(e=>e.independent===true))return projectUncontested(events);
    const out=inspectConflicts(events);
    return out.status==='conflict'?{...out,conflict:{...out.conflicts[0],reason:out.conflicts[0].reasons[0]}}:out;
  }
  requireThat(resolutions.length===1,'UNSUPPORTED_RESOLUTION_CHAIN','Meerdere resoluties vereisen nog aanvullende conflictvalidatie.');
  const resolution=resolutions[0];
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
