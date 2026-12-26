// Safe first projection stage: no winner on ambiguity.
// Resolution and localized conflict projection will extend this contract.
import {HistoryError,equal,requireThat} from '../data/schema.js';
import {indexEvents} from './causality.js';
import {createReplay} from '../domain/state.js';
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
// For one actor, sequence numbers form a strict causal chain. A new
// event observes a prefix of each actor's writes, never an arbitrary subset.
// Retain every original write; skip only the proven causal prefix.
export function createWriteIndex(index,tick){
  const entities=new Map();let sequence=0;
  function remember(event,effect){
    let actors=entities.get(effect.entityId);
    if(!actors)entities.set(effect.entityId,actors=new Map());
    let rows=actors.get(event.actorId);
    if(!rows)actors.set(event.actorId,rows=[]);
    rows.push({event,effect,order:sequence++});
  }
  function concurrent(event,entityId){
    const matches=[];
    for(const rows of entities.get(entityId)?.values()||[]){
      let lo=0,hi=rows.length;
      while(lo<hi){
        tick();const mid=lo+((hi-lo)>>1);
        if(index.happensBefore(rows[mid].event.eventId,event.eventId))lo=mid+1;else hi=mid;
      }
      for(let i=lo;i<rows.length;i++){tick();matches.push(rows[i]);}
    }
    // Preserve the original deterministic iteration order, not a winner.
    return matches.sort((a,b)=>a.order-b.order);
  }
  return {remember,concurrent};
}
// Walk the fixed topological order once. concurrent[i]: event i does not observe
// everything before it. cut[i]: every event from i on observes everything before
// i, so the state at i is a safe common base for all of them.
function causalShape(index){
  const {order}=index,position=new Map(order.map((e,i)=>[e.eventId,i])),concurrent=[],firstUnseen=[],frontier=new Set();
  order.forEach((event,i)=>{
    concurrent[i]=[...frontier].some(id=>!index.happensBefore(id,event.eventId));
    let first=i;
    if(concurrent[i])for(const sequence of index.byActor.values()){
      // One actor's events are a causal chain: an event observes a prefix of it.
      let lo=1,hi=sequence.size+1;
      while(lo<hi){const mid=(lo+hi)>>1;if(index.happensBefore(sequence.get(mid),event.eventId))lo=mid+1;else hi=mid;}
      if(lo<=sequence.size)first=Math.min(first,position.get(sequence.get(lo)));
    }
    firstUnseen[i]=first;
    for(const id of event.parentEventIds)frontier.delete(id);
    frontier.add(event.eventId);
  });
  const cut=[];let lowest=Infinity;
  for(let i=order.length-1;i>=0;i--){lowest=Math.min(lowest,firstUnseen[i]);cut[i]=lowest>=i;}
  return {concurrent,cut,position};
}
export function projectUncontested(events,{workLimit=MAX_REPLAY_WORK}={}){
  requireThat(Number.isSafeInteger(workLimit)&&workLimit>0,'REPLAY_LIMIT','Ongeldige replaylimiet.');
  const index=indexEvents(events),processed=[],shape=causalShape(index);
  const replay=createReplay();let work=0;
  function tick(){requireThat(++work<=workLimit,'REPLAY_LIMIT','Projectiereconstructie overschrijdt de veilige werklimiet.');}
  const writes=createWriteIndex(index,tick);
  // Each earlier event has already been checked on its own observed history.
  // Start from the last state that every remaining event observes, and keep the
  // state of each branch tip so a branch is not rebuilt for its next event.
  let base=createReplay(),baseAt=0;
  const branches=new Map();
  function observedBranch(ids){
    const key=ids.join(),kept=branches.get(key);
    if(kept){branches.delete(key);return kept;}
    const observed=base.fork();
    for(const e of index.closure(ids))if(shape.position.get(e.eventId)>=baseAt){tick();observed.apply(e.effects);}
    return observed;
  }
  for(const [i,event] of index.order.entries()){
    tick();
    if(shape.cut[i]){
      branches.clear();
      if(shape.cut[i+1]===false){base=replay.fork();baseAt=i;}
    }
    requireThat(event.type==='command','UNSUPPORTED_RESOLUTION','Expliciete conflictresolutie nog niet geïmplementeerd.');
    const concurrent=shape.concurrent[i];
    // A non-causal reference must not become valid merely because another
    // branch happens to be replayed first.
    if(concurrent){
      const branch=observedBranch(event.parentEventIds);
      branch.apply(event.effects);branches.set(event.eventId,branch);
    }
    // If the event observes all processed tips, it observes the entire
    // processed prefix. No previous write can be concurrent.
    if(concurrent)for(const effect of event.effects){
      for(const previous of writes.concurrent(event,effect.entityId)){
        const type=incompatible(previous.effect,effect);
        if(type)return conflict(type,[previous.event.eventId,event.eventId],[effect.entityId],'Gelijktijdige onverenigbare commando-effecten.');
      }
    }
    try{replay.apply(event.effects);}
    catch(error){
      if(!concurrent||!(error instanceof HistoryError))throw error;
      // The command is valid in its own causal context, but not combined.
      // No UUID-order winner: withhold the entire ambiguous projection.
      const group=processed.filter(e=>!index.happensBefore(e.eventId,event.eventId)).concat(event);
      return conflict('structural',group.map(e=>e.eventId),group.flatMap(e=>e.effects.map(x=>x.entityId)),error.code);
    }
    for(const effect of event.effects)writes.remember(event,effect);
    processed.push(event);
  }
  return {status:'known',state:replay.snapshot(),frontier:index.frontier};
}
