// Pure command preparation; the shell will persist through ctx.update only
// after the complete phase-2 validation/reconciliation contract is ready.
import {assertDomainEnvelope,EVENT_VERSION,LIMITS,requireThat} from '../data/schema.js';
import {indexEvents,assertEvent} from '../history/causality.js';
import {projectUncontested} from '../history/projection.js';
import {applyEffects} from './state.js';
export function appendCommand(data,{eventId,actorId,recordedAt,effectiveDate,reason,effects}){
  assertDomainEnvelope(data);
  requireThat(data.checkpoints.length===0,'UNSUPPORTED_CHECKPOINTS','Checkpointvalidatie nog niet aangesloten.');
  requireThat(data.events.length<LIMITS.events,'EVENT_LIMIT','Eventlimiet bereikt.');
  const index=indexEvents(data.events),projection=projectUncontested(data.events);
  requireThat(projection.status==='known','UNRESOLVED_CONFLICT','Los het conflict op voordat een commando wordt toegevoegd.');
  requireThat(!index.byId.has(eventId),'EVENT_ID_COLLISION','Event-ID is reeds gebruikt.');
  const actorSeq=(index.byActor.get(actorId)?.size||0)+1;
  const event={eventId,actorId,actorSeq,parentEventIds:index.frontier,eventVersion:EVENT_VERSION,recordedAt,type:'command',effects:structuredClone(effects)};
  if(effectiveDate!==undefined)event.effectiveDate=effectiveDate;
  if(reason!==undefined)event.reason=reason;
  assertEvent(event);
  const state=applyEffects(projection.state,event.effects);
  const next=structuredClone(data);next.events.push(event);indexEvents(next.events);
  return {data:next,event:structuredClone(event),state};
}
