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
  // Iterate causal decision layers. A layer can contain rival resolutions
  // only on an identical observed frontier. Neither iteration order nor
  // UUID order selects a winner. No recursive resolution-chain replay.
  let remaining=resolutions,result=null,anchor=null,competition=null;
  while(remaining.length){
    const first=remaining[0];
    const group=remaining.filter(r=>r===first||!index.happensBefore(first.eventId,r.eventId));
    requireThat(group.length<=64&&group.every(r=>equal(r.parentEventIds,first.parentEventIds)&&equal(r.resolves,first.resolves)),
      'UNSUPPORTED_RESOLUTION_CHAIN','Alle concurrerende resoluties moeten dezelfde causale conflictbasis observeren.');
    const groupIds=new Set(ids(group));
    remaining=remaining.filter(r=>!groupIds.has(r.eventId));
    const branches=new Map();
    if(competition){
      // A review is itself a decision, which can have concurrent rivals.
      // It must observe all previous rival tips, not a subset.
      for(const review of group){
        requireThat(equal(review.parentEventIds,competition.projection.frontier)&&equal(review.resolves,competition.projection.frontier)&&
          review.selectedEventIds?.length===1&&competition.branches.has(review.selectedEventIds[0]),
          'INVALID_RESOLUTION_REVIEW','Nieuwe beoordeling vereist exact alle geobserveerde resoluties en één expliciete keuze.');
        const chosen=competition.branches.get(review.selectedEventIds[0]);
        requireThat(equal(review.effects,index.byId.get(review.selectedEventIds[0]).effects),'INVALID_RESOLUTION_REVIEW','Beoordeling mag gekozen resolutie niet ongemerkt wijzigen.');
        branches.set(review.eventId,{status:'known',state:chosen.state,resolved:[...chosen.resolved,{eventId:review.eventId,eventIds:[...review.resolves],selectedEventIds:[...review.selectedEventIds]}]});
      }
    }else if(anchor){
      const observed=index.closure(first.parentEventIds);
      const segment=observed.filter(e=>index.happensBefore(anchor.eventId,e.eventId));
      assertEpochCoverage(index,anchor,observed,segment);
      const inspected=inspectEpoch(index,anchor.eventId,result.state,segment);
      for(const next of group){
        requireThat(index.happensBefore(anchor.eventId,next.eventId)&&Object.hasOwn(next,'selectedEventIds'),
          'UNSUPPORTED_RESOLUTION_CHAIN','Volgende resolutie vereist volledige commandoselectie op de vorige causale grens.');
        const plan=selectionFromInspection({...index,order:segment,frontier:inspected.frontier},inspected,next.selectedEventIds,result.state);
        requireThat(equal(plan.resolves,next.resolves)&&equal(plan.effects,next.effects)&&equal(plan.frontier,next.parentEventIds),
          'INVALID_SELECTION_PLAN','Resolutie wijkt af van geobserveerde epoch.');
        branches.set(next.eventId,{status:'known',state:plan.state,resolved:[...result.resolved,{eventId:next.eventId,eventIds:[...next.resolves],selectedEventIds:[...next.selectedEventIds]}]});
      }
    }else{
      const observed=index.closure(first.parentEventIds);
      requireThat(observed.every(e=>e.type==='command'),'UNSUPPORTED_RESOLUTION_CHAIN','Eerste resoluties vereisen command-only voorgeschiedenis.');
      for(const r of group){
        const branch=projectFirstResolution(indexEvents(index.closure([r.eventId])),r);
        requireThat(branch.status==='known','INVALID_RESOLUTION_BRANCH','Oorspronkelijke resolutie is niet valide.');
        branches.set(r.eventId,branch);
      }
    }
    if(group.length===1){
      anchor=first;result=branches.get(first.eventId);competition=null;
    }else{
      competition=describeCompetition(index,group,branches);
    }
  }
  if(competition){
    requireThat(index.order.length===competition.covered.size,'UNSUPPORTED_RESOLUTION_CONTINUATION','Afstammelingen van concurrerende resoluties vereisen aanvullende behandeling.');
    return competition.projection;
  }
  const suffix=index.order.filter(e=>index.happensBefore(anchor.eventId,e.eventId));
  assertEpochCoverage(index,anchor,index.order,suffix);
  const out=inspectEpoch(index,anchor.eventId,result.state,suffix);
  return out.status==='known'?{status:'known',state:out.state,frontier:index.frontier,resolved:result.resolved}:
    {...out,frontier:index.frontier,conflict:{...out.conflicts[0],reason:out.conflicts[0].reasons[0]},resolved:result.resolved};
}
// A rival layer is an explicit unknown projection. The original decisions
// and checkpoints remain in the history, including nonselected branches.
function describeCompetition(index,group,branches){
  const eventIds=ids(group),observed=index.closure(eventIds);
  const covered=new Set(ids(observed));
  const unknown=new Set(observed.flatMap(e=>e.effects.map(x=>x.entityId)));
  for(const branch of branches.values())for(const id of branch.state.keys())unknown.add(id);
  const entityIds=[...new Set(group.flatMap(e=>e.effects.map(x=>x.entityId)))].sort();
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
