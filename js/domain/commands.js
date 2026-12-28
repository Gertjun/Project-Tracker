// Pure command preparation; the shell will persist through ctx.update only
// after the complete phase-2 validation/reconciliation contract is ready.
import {assertDomainEnvelope,EVENT_VERSION,LIMITS,requireThat} from '../data/schema.js';
import {indexEvents,assertEvent} from '../history/causality.js';
import {projectHistory,planHistorySelection} from '../history/resolution.js';
import {inspectConflicts,assertIndependentEffects} from '../history/conflicts.js';
import {applyEffects} from './state.js';
import {assertLocalTimeZones} from './entities.js';
import {assertHistoricalRecords} from './historical-records.js';
import {assertCheckpoints} from '../history/checkpoints.js';
// The next event on data, which the caller has just inspected and must validate
// again together with this event.
export function nextCommand(data,{index,projection},{eventId,actorId,recordedAt,effectiveDate,reason,effects}){
  requireThat(data.events.length<LIMITS.events,'EVENT_LIMIT','Eventlimiet bereikt.');
  requireThat(projection.status==='known','UNRESOLVED_CONFLICT','Los het conflict op voordat een commando wordt toegevoegd.');
  requireThat(!index.byId.has(eventId)&&!data.checkpoints.some(x=>x.id===eventId),'EVENT_ID_COLLISION','Event-ID is reeds gebruikt.');
  const actorSeq=(index.byActor.get(actorId)?.size||0)+1;
  const event={eventId,actorId,actorSeq,parentEventIds:index.frontier,eventVersion:EVENT_VERSION,recordedAt,type:'command',effects:structuredClone(effects)};
  if(effectiveDate!==undefined)event.effectiveDate=effectiveDate;
  if(reason!==undefined)event.reason=reason;
  assertEvent(event);assertLocalTimeZones(event.effects);
  return {event,state:applyEffects(projection.state,event.effects)};
}
export function appendCommand(data,input){
  assertDomainEnvelope(data);
  assertCheckpoints(data.events,data.checkpoints);
  const {event,state}=nextCommand(data,{index:indexEvents(data.events),projection:projectHistory(data.events)},input);
  const next=structuredClone(data);next.events.push(event);indexEvents(next.events);assertHistoricalRecords(next.events);requireThat(projectHistory(next.events).status==='known','UNRESOLVED_CONFLICT','Commando levert geen geldige projectie.');assertCheckpoints(next.events,next.checkpoints);
  return {data:next,event:structuredClone(event),state};
}

export function appendResolution(data,{eventId,actorId,recordedAt,reason,resolves,effects,selectedEventIds}){
  assertDomainEnvelope(data);assertCheckpoints(data.events,data.checkpoints);
  const index=indexEvents(data.events);
  requireThat(data.events.length<LIMITS.events,'EVENT_LIMIT','Eventlimiet bereikt.');
  requireThat(!index.byId.has(eventId)&&!data.checkpoints.some(x=>x.id===eventId),'EVENT_ID_COLLISION','Event-ID is reeds gebruikt.');
  const event={eventId,actorId,actorSeq:(index.byActor.get(actorId)?.size||0)+1,
    parentEventIds:index.frontier,eventVersion:EVENT_VERSION,recordedAt,type:'resolution',
    reason,resolves:structuredClone(resolves),effects:structuredClone(effects)};
  if(selectedEventIds!==undefined)event.selectedEventIds=structuredClone(selectedEventIds);
  assertEvent(event);
  const next=structuredClone(data);next.events.push(event);
  assertHistoricalRecords(next.events);
  const projection=projectHistory(next.events);
  // After a review, work of two devices can still clash with each other. That is
  // a new, ordinary conflict and never a reason to refuse the review itself.
  requireThat(projection.status==='known'||projection.resolved?.some(r=>r.eventId===eventId),'UNRESOLVED_CONFLICT','Resolutie levert geen geldige projectie.');
  assertCheckpoints(next.events,next.checkpoints);
  return {data:next,event:structuredClone(event),state:projection.state};
}

export function appendSelection(data,{eventId,actorId,recordedAt,reason,selectedEventIds}){
  assertDomainEnvelope(data);
  const plan=planHistorySelection(data.events,selectedEventIds);
  return appendResolution(data,{eventId,actorId,recordedAt,reason,resolves:plan.resolves,effects:plan.effects,selectedEventIds:plan.selectedEventIds});
}

export function appendIndependentCommand(data,{eventId,actorId,recordedAt,reason,effects}){
  assertDomainEnvelope(data);assertCheckpoints(data.events,data.checkpoints);
  const index=indexEvents(data.events),prior=projectHistory(data.events);
  requireThat(data.events.length<LIMITS.events,'EVENT_LIMIT','Eventlimiet bereikt.');
  requireThat(!index.byId.has(eventId)&&!data.checkpoints.some(x=>x.id===eventId),'EVENT_ID_COLLISION','Event-ID is reeds gebruikt.');
  const event={eventId,actorId,actorSeq:(index.byActor.get(actorId)?.size||0)+1,
    parentEventIds:index.frontier,eventVersion:EVENT_VERSION,recordedAt,type:'command',independent:true,effects:structuredClone(effects)};
  if(reason!==undefined)event.reason=reason;
  assertEvent(event);assertIndependentEffects(Array.isArray(prior.conflicts)||prior.status!=='conflict'?prior:inspectConflicts(data.events),event.effects);
  const next=structuredClone(data);next.events.push(event);
  assertHistoricalRecords(next.events);
  const projection=projectHistory(next.events);
  requireThat(projection.status==='conflict'&&!projection.blockedEventIds.includes(eventId)&&
    event.effects.every(e=>projection.safeState.has(e.entityId)),'UNSAFE_CONFLICT_WRITE','Wijziging is niet onafhankelijk.');
  assertCheckpoints(next.events,next.checkpoints);
  return {data:next,event:structuredClone(event),projection};
}
