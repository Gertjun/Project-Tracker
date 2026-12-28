// First deliberately bounded explicit resolution contract. The original
// events are retained; only their effects in the current projection are replaced.
import {LIMITS,equal,requireThat} from '../data/schema.js';
import {isImmutable} from '../domain/entities.js';
import {indexEvents} from './causality.js';
import {projectUncontested} from './projection.js';
import {applyEffects} from '../domain/state.js';
import {projectSelection,selectionPlan,selectionFromInspection,combineEffects} from './selection.js';
import {inspectConflicts,inspectEpoch,createdIn,decisionEntry,observedTargets,lateRefusals} from './conflicts.js';
const ids=items=>items.map(x=>x.eventId).sort();
const sameChoice=(a,b)=>equal(a.effects,b.effects)&&equal(a.selectedEventIds??null,b.selectedEventIds??null);
// `decided` optionally receives what each verified decision stands for.
// `index` may only be the index of exactly these events from the same call.
export function projectHistory(events,{decided,index}={}){return analyse(events,decided,index).projection;}
function analyse(events,decided=new Map(),index=indexEvents(events)){
  const resolutions=index.order.filter(e=>e.type==='resolution');
  if(!resolutions.length){
    if(!events.some(e=>e.independent===true))return {index,projection:projectUncontested(events,{index})};
    const out=inspectConflicts(events);
    return {index,projection:out.status==='conflict'?{...out,conflict:{...out.conflicts[0],reason:out.conflicts[0].reasons[0]}}:out};
  }
  // Each decision is judged on exactly what it observed itself, in causal
  // order. Decisions that did not see each other are rivals, also when they
  // observed different work. No order or UUID selects a winner between them.
  const contexts=new Map();
  for(const decision of resolutions){
    const key=decision.parentEventIds.join();
    if(!contexts.has(key))contexts.set(key,contextOf(index,index.closure(decision.parentEventIds),decided));
    decided.set(decision.eventId,entryOf(index,decision,contexts.get(key),decided));
  }
  const {competition,anchor,entry,segment,clash}=contextOf(index,index.order,decided);
  if(competition)return {index,decided,competition,projection:describeCompetition(index,competition,decided)};
  if(clash)return {index,decided,anchor,clash,projection:describeClash(index,anchor,entry,clash,entry.resolved)};
  const out=inspectEpoch(index,anchor,entry,segment,decided);
  return {index,decided,anchor,projection:out.status==='known'?{status:'known',state:out.state,frontier:index.frontier,resolved:entry.resolved}:
    {...out,frontier:index.frontier,conflict:{...out.conflicts[0],reason:out.conflicts[0].reasons[0]},resolved:entry.resolved}};
}
// The latest decisions in an observed history: none, one, or rivals.
function contextOf(index,observed,decided){
  const decisions=observed.filter(e=>e.type==='resolution');
  const latest=decisions.filter(e=>!decisions.some(x=>index.happensBefore(e.eventId,x.eventId)));
  if(!latest.length)return {observed};
  if(latest.length>1){
    requireThat(latest.length<=64,'UNSUPPORTED_RESOLUTION_CHAIN','Te veel gelijktijdige resoluties.');
    return {observed,competition:{ids:ids(latest)}};
  }
  const anchor=latest[0].eventId,entry=decided.get(anchor),segment=observed.filter(e=>!entry.covered.has(e.eventId));
  return {observed,anchor,entry,segment,clash:lateClash(index,anchor,entry,segment,decided)};
}
function entryOf(index,decision,context,decided){
  const {observed,competition,anchor,entry,segment,clash}=context,{eventId}=decision;
  const step={eventId,eventIds:[...decision.resolves],...(Object.hasOwn(decision,'selectedEventIds')?{selectedEventIds:[...decision.selectedEventIds]}:{})};
  if(competition){
    // A review is itself a decision, which can have concurrent rivals. It must
    // name all latest rivals that it observed, not a subset.
    requireThat(decision.selectedEventIds?.length===1&&competition.ids.includes(decision.selectedEventIds[0])&&
      equal(decision.resolves,competition.ids)&&equal(decision.parentEventIds,observedTips(index,observed)),
      'INVALID_RESOLUTION_REVIEW','Nieuwe beoordeling vereist exact alle geobserveerde resoluties en één expliciete keuze.');
    const [chosenId]=decision.selectedEventIds;
    requireThat(equal(decision.effects,index.byId.get(chosenId).effects),'INVALID_RESOLUTION_REVIEW','Beoordeling mag gekozen resolutie niet ongemerkt wijzigen.');
    const out=reviewedEntry(index,competition,decided,chosenId,observed);
    verifyRivalWork(index,observed.filter(e=>!out.covered.has(e.eventId)),decided);
    out.covered.add(eventId);out.voided.add(eventId);out.resolved=[...out.resolved,step];
    return out;
  }
  if(!anchor){
    const branch=projectFirstResolution(indexEvents(index.closure([eventId])),decision);
    requireThat(branch.status==='known','INVALID_RESOLUTION_BRANCH','Oorspronkelijke resolutie is niet valide.');
    return {...(Object.hasOwn(decision,'selectedEventIds')?selectedEntry(index,decision,branch):decisionEntry(index,eventId,branch.state)),resolved:branch.resolved};
  }
  requireThat(Object.hasOwn(decision,'selectedEventIds'),'UNSUPPORTED_RESOLUTION_CHAIN','Volgende resolutie vereist volledige commandoselectie op de vorige causale grens.');
  const frontier=observedTips(index,observed);
  context.inspected??=clash||inspectEpoch(index,anchor,entry,segment,decided);
  const plan=clash?lateSelection(index,anchor,entry,clash,decision.selectedEventIds,frontier):
    selectionFromInspection({...index,order:segment,frontier},context.inspected,decision.selectedEventIds,entry.state);
  requireThat(equal(plan.resolves,decision.resolves)&&equal(plan.effects,decision.effects)&&equal(plan.frontier,decision.parentEventIds),
    'INVALID_SELECTION_PLAN','Resolutie wijkt af van geobserveerde epoch.');
  return {...(clash?lateEntry(index,decision,entry,plan):selectedEntry(index,decision,plan,entry)),resolved:[...entry.resolved,step]};
}
// What a choice between commands stands for. The selected commands count
// themselves, so the decision adds no write of its own; the others are void.
function selectedEntry(index,decision,{state,carried},previous){
  const open=new Set(carried),covered=new Set(index.closure([decision.eventId]).map(e=>e.eventId).filter(id=>!open.has(id)));
  const voided=new Set([...previous?.voided||[],decision.eventId,...decision.resolves.filter(id=>!decision.selectedEventIds.includes(id))]);
  return decisionEntry(index,decision.eventId,state,{covered,voided,twins:previous?.twins,rejected:previous?.rejected});
}
// Work that observed one of the rival decisions, or none, but not all of them.
// Every event must be valid on what it saw itself, whatever is chosen later.
function verifyRivalWork(index,events,decided){
  if(!events.length)return new Map();
  const priors=observedTargets(index,events,decided);
  if(priors)return priors;
  // Not verified: find the exact reason, on the full past of each event.
  let work=0;
  for(const e of events){
    requireThat((work+=index.order.length)<=200_000,'REPLAY_LIMIT','Conflictinspectie overschrijdt de veilige werklimiet.');
    const prior=projectHistory(index.closure(e.parentEventIds));
    requireThat(e.type==='command'&&(prior.status==='known'||e.independent===true),'UNSUPPORTED_RESOLUTION_CONTINUATION','Werk na een van de keuzes moet zelfstandig conflictvrij zijn.');
    if(e.independent!==true)applyEffects(prior.state,e.effects);
  }
  requireThat(false,'UNSUPPORTED_RESOLUTION_CONTINUATION','Werk na een van de keuzes kan niet worden gecontroleerd.');
}
// What the choice for one rival stands for. The rivals are settled; all other
// work, of whatever device, still has to be applied on top of the chosen one.
function reviewedEntry(index,competition,decided,chosenId,observed){
  const chosen=decided.get(chosenId),original=index.byId.get(chosenId);
  const decisions=observed.filter(e=>e.type==='resolution').map(e=>e.eventId),twins=new Map(chosen.twins);
  const same=competition.ids.filter(id=>id!==chosenId&&sameChoice(index.byId.get(id),original));
  // A chosen review stands for the decision it chose, and so do its twins.
  for(let id=chosenId;id;id=chosenDecision(index,id))twins.set(id,[...new Set([...(twins.get(id)||[]),...same])]);
  // The rivals may also have settled conflicts that the chosen one never saw.
  // What they left out there stays left out, unless another of them chose it.
  const rejected=decisions.filter(id=>!chosen.covered.has(id)),others=competition.ids.filter(id=>id!==chosenId).map(id=>decided.get(id));
  const picked=new Set(others.flatMap(entry=>rejected.filter(id=>entry.covered.has(id)&&!entry.rejected.has(id)).flatMap(id=>index.byId.get(id).selectedEventIds||[])));
  // Work that it did see but left open (carried) is not for a rival to drop: it
  // still applies on top of the chosen decision, or comes back as a question.
  // The same holds for work that yet another rival saw and did not leave out:
  // then the rivals disagree about it, and no one of them may decide alone.
  const kept=e=>competition.ids.some(id=>id!==chosenId&&index.happensBefore(e.eventId,id)&&!decided.get(id).voided.has(e.eventId));
  const leftOut=observed.filter(e=>e.type==='command'&&!chosen.covered.has(e.eventId)&&!index.happensBefore(e.eventId,chosenId)&&!picked.has(e.eventId)&&
    others.some(entry=>entry.covered.has(e.eventId)&&entry.voided.has(e.eventId))&&!kept(e)).map(e=>e.eventId);
  return decisionEntry(index,chosenId,chosen.state,{covered:new Set([...chosen.covered,...decisions,...leftOut]),
    voided:new Set([...chosen.voided,...rejected,...leftOut]),twins,rejected:new Set([...chosen.rejected,...rejected]),resolved:chosen.resolved});
}
const observedTips=(index,observed)=>{const inner=new Set(observed.flatMap(e=>e.parentEventIds));return observed.map(e=>e.eventId).filter(id=>!inner.has(id)).sort();};
// Work that missed a decision and does not hold on top of it. This is an
// explicit conflict between that decision and those commands; nothing is
// applied or dropped until somebody chooses. Null: there is no such work, or
// the segment is invalid, which inspectEpoch then judges.
function lateClash(index,anchorId,entry,segment,decided){
  const late=segment.filter(e=>!index.happensBefore(anchorId,e.eventId));
  if(!late.length||segment.some(e=>e.type!=='command'))return null;
  const reserved=createdIn(index.order.filter(e=>entry.covered.has(e.eventId)));
  if(segment.some(e=>e.effects.some(x=>x.action==='create'&&reserved.has(x.entityId))))return null;
  const refused=lateRefusals(index,anchorId,entry,segment,decided);
  if(!refused?.length)return null;
  // Nobody can have continued on this conflict without choosing first.
  if(late.length!==segment.length)verifyRivalWork(index,segment,decided);
  // One resolution can name a limited number of events; the rest comes next.
  return refused.slice(0,LIMITS.resolves-1);
}
// Keep the decision and leave the late commands out, or apply selected late
// commands on top of it. Several edits of one record count as one edit.
function lateSelection(index,anchorId,entry,clash,selectedEventIds,frontier){
  const resolves=[anchorId,...clash].sort(),selected=[...new Set(selectedEventIds)].sort(),keep=equal(selected,[anchorId]);
  requireThat(selected.length>0&&equal(selected,selectedEventIds)&&(keep||selected.every(id=>clash.includes(id))),
    'INVALID_SELECTION','Kies de eerdere keuze, of een of meer van de late wijzigingen.');
  if(keep)return {resolves,selectedEventIds:selected,effects:structuredClone(index.byId.get(anchorId).effects),state:entry.state,frontier,keep};
  requireThat(selected.every(id=>index.byId.get(id).effects.every(x=>!isImmutable(x.entityType))),'IMMUTABLE_SELECTION','Historische registraties horen bij wat toen is waargenomen en kunnen niet alsnog worden toegepast.');
  const effects=combineEffects(index,selected);
  return {resolves,selectedEventIds:selected,effects,state:applyEffects(entry.state,effects),frontier,keep};
}
function lateEntry(index,decision,entry,{resolves,state,keep}){
  const covered=new Set([...entry.covered,...resolves,decision.eventId]);
  const voided=new Set([...entry.voided,...resolves.filter(id=>!entry.covered.has(id))]);
  if(keep)voided.add(decision.eventId);
  return decisionEntry(index,decision.eventId,state,{covered,voided,twins:entry.twins,rejected:entry.rejected});
}
function describeClash(index,anchorId,entry,clash,resolved){
  const eventIds=[anchorId,...clash].sort(),entityIds=[...new Set(clash.flatMap(id=>index.byId.get(id).effects.map(x=>x.entityId)))].sort();
  const conflict={id:'late-change:'+eventIds.join(','),type:'late-change',eventIds,entityIds,reason:'LATE_CHANGE_AFTER_DECISION'};
  const unknown=new Set([...entry.state.keys(),...index.order.flatMap(e=>e.effects.map(x=>x.entityId))]);
  return {status:'conflict',state:null,frontier:index.frontier,conflict,conflicts:[{...conflict,reasons:[conflict.reason]}],
    blockedEventIds:[...clash].sort(),unknownEntityIds:[...unknown].sort(),safeState:new Map(),resolved};
}
const chosenDecision=(index,id)=>{const e=index.byId.get(id),next=e.selectedEventIds?.length===1&&index.byId.get(e.selectedEventIds[0]);return next?.type==='resolution'?next.eventId:null;};
// A rival layer is an explicit unknown projection. The original decisions
// and checkpoints remain in the history, including nonselected branches.
function describeCompetition(index,competition,decided){
  const eventIds=competition.ids,entries=eventIds.map(id=>decided.get(id));
  const work=index.order.filter(e=>!entries.some(entry=>entry.covered.has(e.eventId)));
  verifyRivalWork(index,work,decided);
  const unknown=new Set(index.order.flatMap(e=>e.effects.map(x=>x.entityId)));
  for(const {state} of entries)for(const id of state.keys())unknown.add(id);
  const entityIds=[...new Set(eventIds.flatMap(id=>index.byId.get(id).effects.map(x=>x.entityId)))].sort();
  const conflict={id:'concurrent-resolution:'+eventIds.join(','),type:'concurrent-resolution',eventIds,entityIds,reason:'CONCURRENT_RESOLUTIONS'};
  return {status:'conflict',state:null,frontier:index.frontier,conflict,conflicts:[{...conflict,reasons:[conflict.reason]}],
    blockedEventIds:[...eventIds,...ids(work)].sort(),unknownEntityIds:[...unknown].sort(),safeState:new Map(),resolved:[]};
}
export function planHistorySelection(events,selectedEventIds){
  if(!events.some(e=>e?.type==='resolution'))return selectionPlan(events,selectedEventIds);
  const {index,decided,anchor,competition,clash,projection:result}=analyse(events);
  requireThat(result.status==='conflict','INVALID_RESOLUTION_TARGET','Geen commandoconflict.');
  if(competition){
    requireThat(Array.isArray(selectedEventIds)&&selectedEventIds.length===1&&competition.ids.includes(selectedEventIds[0]),
      'INVALID_RESOLUTION_REVIEW','Kies expliciet één volledige eerder vastgelegde resolutie.');
    const [chosenId]=selectedEventIds;
    return {resolves:[...competition.ids],selectedEventIds:[chosenId],effects:structuredClone(index.byId.get(chosenId).effects),state:decided.get(chosenId).state,frontier:[...result.frontier]};
  }
  const entry=decided.get(anchor),order=index.order.filter(e=>!entry.covered.has(e.eventId));
  if(clash)return lateSelection(index,anchor,entry,clash,selectedEventIds,[...result.frontier]);
  return selectionFromInspection({...index,order,frontier:result.frontier},result,selectedEventIds,entry.state);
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
