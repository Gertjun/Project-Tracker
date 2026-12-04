// Safe first projection stage: no winner on ambiguity.
// Resolution and localized conflict projection will extend this contract.
import {HistoryError,equal,requireThat} from '../data/schema.js';
import {indexEvents} from './causality.js';
import {emptyState,applyEffects} from '../domain/state.js';
export const MAX_REPLAY_WORK=2_000_000;
const sortedUnique=values=>[...new Set(values)].sort();
function conflict(type,events,entities,reason){
  const eventIds=sortedUnique(events),entityIds=sortedUnique(entities);
  return {status:'conflict',state:null,conflict:{id:type+':'+eventIds.join(','),type,eventIds,entityIds,reason}};
}
function incompatible(a,b){
  if(a.entityType!==b.entityType||a.action!=='patch'||b.action!=='patch')return 'entity-lifecycle';
  for(const key of Object.keys(a.values))if(Object.hasOwn(b.values,key)&&!equal(a.values[key],b.values[key]))return 'concurrent-field';
  return null;
}
export function projectUncontested(events,{workLimit=MAX_REPLAY_WORK}={}){
  requireThat(Number.isSafeInteger(workLimit)&&workLimit>0,'REPLAY_LIMIT','Ongeldige replaylimiet.');
  const index=indexEvents(events),processed=[],writes=new Map(),frontier=new Set();
  let state=emptyState(),work=0;
  function tick(){requireThat(++work<=workLimit,'REPLAY_LIMIT','Projectiereconstructie overschrijdt de veilige werklimiet.');}
  // Each earlier event has already been checked on its own observed history.
  function replayObserved(ids){
    let result=emptyState();
    for(const e of index.closure(ids)){tick();result=applyEffects(result,e.effects);}
    return result;
  }
  for(const event of index.order){
    tick();
    requireThat(event.type==='command','UNSUPPORTED_RESOLUTION','Expliciete conflictresolutie nog niet geïmplementeerd.');
    const concurrent=[...frontier].some(id=>!index.happensBefore(id,event.eventId));
    // A non-causal reference must not become valid merely because another
    // branch happens to be replayed first.
    if(concurrent)applyEffects(replayObserved(event.parentEventIds),event.effects);
    for(const effect of event.effects){
      for(const previous of writes.get(effect.entityId)||[]){
        tick();
        if(index.happensBefore(previous.event.eventId,event.eventId))continue;
        const type=incompatible(previous.effect,effect);
        if(type)return conflict(type,[previous.event.eventId,event.eventId],[effect.entityId],'Gelijktijdige onverenigbare commando-effecten.');
      }
    }
    try{state=applyEffects(state,event.effects);}
    catch(error){
      if(!concurrent||!(error instanceof HistoryError))throw error;
      // The command is valid in its own causal context, but not combined.
      // No UUID-order winner: withhold the entire ambiguous projection.
      const group=processed.filter(e=>!index.happensBefore(e.eventId,event.eventId)).concat(event);
      return conflict('structural',group.map(e=>e.eventId),group.flatMap(e=>e.effects.map(x=>x.entityId)),error.code);
    }
    for(const effect of event.effects){
      if(!writes.has(effect.entityId))writes.set(effect.entityId,[]);
      writes.get(effect.entityId).push({event,effect});
    }
    processed.push(event);
    for(const id of event.parentEventIds)frontier.delete(id);
    frontier.add(event.eventId);
  }
  return {status:'known',state,frontier:index.frontier};
}
