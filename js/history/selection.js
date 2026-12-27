// Explicit selection of whole commands, not a timestamp winner. All originals
// remain in the history. Work that continued on a conflicting command is not
// part of the choice: it is `carried`, and judged on top of the chosen state.
import {HistoryError,canonical,equal,requireThat} from '../data/schema.js';
import {isImmutable} from '../domain/entities.js';
import {indexEvents} from './causality.js';
import {inspectConflicts} from './conflicts.js';
import {emptyState,applyEffects,createReplay} from '../domain/state.js';
const sorted=x=>[...new Set(x)].sort();
const effectOrder=(a,b)=>a.entityId<b.entityId?-1:a.entityId>b.entityId?1:0;
// The joint effect of selected commands, one per record. Later edits may build
// on earlier ones; edits that did not see each other must not contradict, since
// neither the fixed order nor a clock may pick the winner.
export function combineEffects(index,selected){
  const combined=new Map(),chosen=new Set(selected);
  for(const event of index.order)if(chosen.has(event.eventId))for(const effect of event.effects){
    const old=combined.get(effect.entityId);
    if(!old){combined.set(effect.entityId,{effect,sources:[{event,effect}]});continue;}
    const compatible=effect.action==='patch'&&['create','patch'].includes(old.effect.action)&&old.sources.every(x=>index.happensBefore(x.event.eventId,event.eventId)||
      x.effect.action==='patch'&&Object.keys(effect.values).every(k=>!Object.hasOwn(x.effect.values,k)||equal(x.effect.values[k],effect.values[k])));
    requireThat(compatible,'OVERLAPPING_SELECTION','Geselecteerde commando’s overlappen; kies er minder.');
    old.effect={...old.effect,values:{...old.effect.values,...effect.values}};old.sources.push({event,effect});
  }
  return [...combined.values()].map(x=>x.effect).sort(effectOrder).map(canonical);
}
export function selectionPlan(events,selectedEventIds){
  const index=indexEvents(events);
  requireThat(index.order.every(e=>e.type==='command'),'UNSUPPORTED_SELECTION_HISTORY','Selectie na eerdere resoluties nog niet ondersteund.');
  const inspected=inspectConflicts(events);
  return selectionFromInspection(index,inspected,selectedEventIds);
}
export function selectionFromInspection(index,inspected,selectedEventIds,baseState=emptyState()){
  requireThat(inspected.status==='conflict','INVALID_RESOLUTION_TARGET','Geen commandoconflict.');
  // A structural group withholds everything concurrent. Registrations in it are
  // observations, not alternatives, so they are carried as well.
  const registers=id=>index.byId.get(id).effects.every(x=>isImmutable(x.entityType));
  const resolves=sorted(inspected.conflicts.flatMap(c=>c.eventIds)).filter(id=>!registers(id)),named=new Set(resolves);
  let carried=inspected.blockedEventIds.filter(id=>!named.has(id));
  requireThat(resolves.length>=2,'IMMUTABLE_SELECTION','Historische registraties zijn geen kiesbare alternatieven.');
  const selected=sorted(selectedEventIds),chosen=new Set(selected);
  requireThat(selected.length>0&&equal(selected,selectedEventIds)&&selected.every(id=>named.has(id)),
    'INVALID_SELECTION','Selecteer expliciet volledige conflictkandidaten.');
  const originals=resolves.map(id=>index.byId.get(id));
  requireThat(originals.every(e=>e.effects.every(x=>!isImmutable(x.entityType))),
    'IMMUTABLE_SELECTION','Historische registraties mogen niet via commandoselectie worden onderdrukt.');
  // An edit that builds on an earlier edit of the same record needs that one too.
  const writes=(e,ids)=>e.effects.some(x=>ids.has(x.entityId));
  for(const id of selected){
    const touched=new Set(index.byId.get(id).effects.map(x=>x.entityId));
    requireThat(originals.every(e=>chosen.has(e.eventId)||!index.happensBefore(e.eventId,id)||!writes(e,touched)),
      'INCOMPLETE_SELECTION','Kies ook de eerdere wijziging waarop deze voortbouwt.');
  }
  const effects=combineEffects(index,selected);
  // The inspection already checked each surviving event on its own observed
  // past. Independent patches can retain parent links to suppressed commands.
  const settledWith=open=>{
    const apart=new Set([...resolves,...open]),replay=createReplay(baseState);
    for(const e of index.order)if(!apart.has(e.eventId))replay.apply(e.effects);
    replay.apply(effects);
    return replay.snapshot();
  };
  let state;
  try{state=settledWith(carried);}
  catch(error){
    // Concurrent work outside the conflict can clash with the chosen command as
    // well. Then settle only what that command builds on, and judge the rest on
    // top of it, like any other work that missed this choice.
    if(!(error instanceof HistoryError))throw error;
    const open=index.order.filter(e=>!named.has(e.eventId)&&(carried.includes(e.eventId)||!selected.some(id=>index.happensBefore(e.eventId,id)))).map(e=>e.eventId);
    if(open.length===carried.length)throw error;
    try{state=settledWith(open);}catch{throw error;}
    carried=open.sort();
  }
  // A chosen subset cannot leave another conflicting group implicit:
  // every group must have at least one explicitly selected command.
  requireThat(inspected.conflicts.every(c=>c.eventIds.some(id=>chosen.has(id))),
    'INCOMPLETE_SELECTION','Kies voor elke conflictgroep minimaal één volledig commando.');
  return {resolves,selectedEventIds:selected,effects,state,carried,frontier:index.frontier};
}
export function projectSelection(index,resolution){
  const observed=index.closure(resolution.parentEventIds);
  const plan=selectionPlan(observed,resolution.selectedEventIds);
  requireThat(equal(plan.resolves,resolution.resolves)&&equal(plan.effects,resolution.effects)&&equal(plan.frontier,resolution.parentEventIds),
    'INVALID_SELECTION_PLAN','Resolutie wijkt af van de volledige geobserveerde selectie.');
  let state=plan.state;
  const observedIds=new Set(observed.map(e=>e.eventId));
  // Suppressed create IDs remain reserved permanently. Reusing an identity
  // would incorrectly connect unrelated historical observations.
  const reserved=new Set(observed.filter(e=>resolution.resolves.includes(e.eventId)&&!resolution.selectedEventIds.includes(e.eventId))
    .flatMap(e=>e.effects.filter(x=>x.action==='create').map(x=>x.entityId)));
  const suffix=index.order.filter(e=>!observedIds.has(e.eventId)&&e.eventId!==resolution.eventId);
  let previous=resolution.eventId;
  for(const event of suffix){
    requireThat(event.type==='command'&&index.happensBefore(previous,event.eventId)&&event.parentEventIds.includes(previous),
      'UNSUPPORTED_RESOLUTION_CONTINUATION','Gelijktijdige of late wijzigingen na resolutie vereisen aanvullende conflictbehandeling.');
    requireThat(!event.effects.some(e=>e.action==='create'&&reserved.has(e.entityId)),
      'ENTITY_ID_COLLISION','Identiteit uit onderdrukt commando blijft gereserveerd.');
    requireThat(event.independent!==true,'INVALID_INDEPENDENT_CONTEXT','Onafhankelijke wijziging vereist een geobserveerd conflict.');
    state=applyEffects(state,event.effects);previous=event.eventId;
  }
  return {status:'known',state,carried:plan.carried,frontier:index.frontier,resolved:[{eventId:resolution.eventId,eventIds:[...resolution.resolves],selectedEventIds:[...resolution.selectedEventIds]}]};
}
