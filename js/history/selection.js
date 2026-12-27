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
  requireThat(resolves.length>=2,'IMMUTABLE_SELECTION','Historische registraties zijn geen kiesbare alternatieven.');
  const selected=sorted(selectedEventIds),chosen=new Set(selected);
  requireThat(selected.length>0&&equal(selected,selectedEventIds)&&selected.every(id=>named.has(id)),
    'INVALID_SELECTION','Selecteer expliciet volledige conflictkandidaten.');
  const originals=resolves.map(id=>index.byId.get(id));
  requireThat(originals.every(e=>e.effects.every(x=>!isImmutable(x.entityType))),
    'IMMUTABLE_SELECTION','Historische registraties mogen niet via commandoselectie worden onderdrukt.');
  const context={index,inspected,baseState,resolves,originals,named,selected,chosen,carried:inspected.blockedEventIds.filter(id=>!named.has(id))};
  // Whatever can be settled at once keeps exactly that outcome. Only a choice
  // that would be refused is tried again with dependent commands left open.
  try{return settleAtOnce(context);}
  catch(error){
    if(!(error instanceof HistoryError))throw error;
    const plan=settleDependents(context);
    if(!plan)throw error;
    return plan;
  }
}
// The state after applying the chosen effects, with `apart` left out of it.
function settledState({index,baseState},apart,effects){
  const replay=createReplay(baseState);
  for(const e of index.order)if(!apart.has(e.eventId))replay.apply(e.effects);
  if(effects.length)replay.apply(effects);
  return replay.snapshot();
}
// Everything outside the conflict that none of the chosen commands builds on.
const unseenByAny=({index,named,selected},carried)=>{
  const open=new Set(carried);
  return index.order.filter(e=>!named.has(e.eventId)&&(open.has(e.eventId)||!selected.some(id=>index.happensBefore(e.eventId,id)))).map(e=>e.eventId);
};
function settleAtOnce(context){
  const {index,inspected,resolves,originals,selected,chosen}=context;let {carried}=context;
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
  const settledWith=open=>settledState(context,new Set([...resolves,...open]),effects);
  let state;
  try{state=settledWith(carried);}
  catch(error){
    // Concurrent work outside the conflict can clash with the chosen command as
    // well. Then settle only what that command builds on, and judge the rest on
    // top of it, like any other work that missed this choice.
    if(!(error instanceof HistoryError))throw error;
    const open=unseenByAny(context,carried);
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
// A chosen command can build on work that stays open, such as a task that was
// created after another conflicting command. It cannot be applied before that
// work, so it stays open as well and is judged right after it. The choice itself
// still counts: the alternatives to it are settled. Null: not possible either.
function settleDependents(context){
  const {index,inspected,originals,named,selected,chosen}=context;
  const groupOf=new Map(inspected.conflicts.flatMap(c=>c.eventIds.map(id=>[id,c.id])));
  // Per record and actor the first write suffices: one actor's events are a
  // chain, so whoever saw a later write also saw the first.
  const writers=()=>{
    const first=new Map();
    return {
      add(e){for(const {entityId} of e.effects){if(!first.has(entityId))first.set(entityId,new Map());const row=first.get(entityId);if(!row.has(e.actorId)||row.get(e.actorId).actorSeq>e.actorSeq)row.set(e.actorId,e);}},
      before:e=>e.effects.some(x=>[...first.get(x.entityId)?.values()||[]].some(w=>index.happensBefore(w.eventId,e.eventId)))
    };
  };
  const skipped=writers(),skippedIn=new Map();
  for(const e of originals)if(!chosen.has(e.eventId)){
    skipped.add(e);const group=groupOf.get(e.eventId);
    if(!skippedIn.has(group))skippedIn.set(group,writers());
    skippedIn.get(group).add(e);
  }
  // Within one group an edit is never chosen without the edit it builds on.
  if(selected.some(id=>skippedIn.get(groupOf.get(id))?.before(index.byId.get(id))))return null;
  // Every group needs a choice, except one about records whose earlier change
  // was not chosen: none of its commands can hold, so it comes back later.
  const postponed=new Set();
  for(const c of inspected.conflicts)if(!c.eventIds.some(id=>chosen.has(id))){
    if(!c.eventIds.every(id=>skipped.before(index.byId.get(id))))return null;
    for(const id of c.eventIds)postponed.add(id);
  }
  const resolves=context.resolves.filter(id=>!postponed.has(id)),carried=[...context.carried,...context.resolves.filter(id=>postponed.has(id))];
  if(resolves.length<2)return null;
  // Work that at least one chosen command missed. One actor's events are a chain
  // here too: the first chosen one saw the least.
  const least=new Map(),held=new Set(carried);
  for(const id of selected){const e=index.byId.get(id),old=least.get(e.actorId);if(!old||e.actorSeq<old.actorSeq)least.set(e.actorId,e);}
  const unseenBySome=()=>index.order.map(e=>e.eventId).filter(id=>held.has(id)||!named.has(id)&&![...least.values()].every(e=>index.happensBefore(id,e.eventId)));
  const unseen=()=>sorted([...unseenByAny(context,context.carried),...carried]);
  let effects;
  try{effects=combineEffects(index,selected);}catch(error){if(!(error instanceof HistoryError))throw error;return null;}
  let size=-1;
  for(const attempt of [()=>carried,unseen,unseenBySome]){
    const open=attempt();
    if(open.length===size)continue;
    size=open.length;
    const later=writers(),apply=[],deferred=[];
    for(const id of open)later.add(index.byId.get(id));
    for(const e of index.order)if(chosen.has(e.eventId)){
      if(later.before(e)||skipped.before(e)){deferred.push(e.eventId);later.add(e);}else apply.push(e.eventId);
    }
    try{
      const state=settledState(context,new Set([...context.resolves,...open]),combineEffects(index,apply));
      return {resolves,selectedEventIds:selected,effects,state,carried:sorted([...open,...deferred]),frontier:index.frontier};
    }catch(error){if(!(error instanceof HistoryError))throw error;}
  }
  return null;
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
