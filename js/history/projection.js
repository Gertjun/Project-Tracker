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
  // Read the actors from the order itself, so a segment of a history works too.
  const byActor=new Map();
  for(const {actorId,eventId} of order){if(!byActor.has(actorId))byActor.set(actorId,[]);byActor.get(actorId).push(eventId);}
  order.forEach((event,i)=>{
    concurrent[i]=[...frontier].some(id=>!index.happensBefore(id,event.eventId));
    let first=i;
    if(concurrent[i])for(const sequence of byActor.values()){
      // One actor's events are a causal chain: an event observes a prefix of it.
      let lo=0,hi=sequence.length;
      while(lo<hi){const mid=(lo+hi)>>1;if(index.happensBefore(sequence[mid],event.eventId))lo=mid+1;else hi=mid;}
      if(lo<sequence.length)first=Math.min(first,position.get(sequence[lo]));
    }
    firstUnseen[i]=first;
    for(const id of event.parentEventIds)frontier.delete(id);
    frontier.add(event.eventId);
  });
  const cut=[];let lowest=Infinity;
  for(let i=order.length-1;i>=0;i--){lowest=Math.min(lowest,firstUnseen[i]);cut[i]=lowest>=i;}
  return {concurrent,cut,position};
}
// Replays of observed histories, always in the one fixed order. Two merges of
// growing branches share almost all of that order, so a replay resumes from the
// last kept state before the first difference. Everything after it is replayed
// exactly as a full replay would do: same order, same state, same refusals.
const LANES=6;
function createLanes(tick){
  let lanes=[];
  // Keep states close to the end, and exponentially fewer further back.
  function thin(marks,length){
    const kept=new Map();
    for(const mark of marks)kept.set(Math.floor(Math.log2(length-mark.at+1)),mark);
    return [...kept.values()].sort((a,b)=>a.at-b.at);
  }
  return {
    clear(){lanes=[];},
    replay(base,region){
      let best=null;
      for(const lane of lanes){
        let same=0;const max=Math.min(lane.events.length,region.length);
        while(same<max&&lane.events[same]===region[same])same++;
        const mark=lane.marks.findLast(m=>m.at<=same);
        if(mark&&(!best||mark.at>best.mark.at))best={lane,mark,same};
      }
      const from=best?best.mark.at:0,state=(best?best.mark.state:base).fork();
      const marks=best?best.lane.marks.filter(m=>m.at<=from):[];
      for(let i=from;i<region.length;i++){
        const left=region.length-i;
        if(i>from&&left>=8&&(left&(left-1))===0)marks.push({at:i,state:state.fork()});
        tick();state.apply(region[i].effects);
      }
      if(from<region.length)marks.push({at:region.length,state:state.fork()});
      // A lane that is fully contained in this one has no further use.
      lanes=lanes.filter(lane=>!(lane===best?.lane&&best.same===lane.events.length));
      lanes.push({events:region,marks:thin(marks,region.length)});
      if(lanes.length>LANES)lanes.shift();
      return state;
    }
  };
}
// Each earlier event has already been checked on its own observed history.
// Start from the last state that every remaining event observes, and keep the
// state of a branch tip for as long as a later event or probe still needs it.
function createBranches(index,shape,start,tick,probes=[]){
  let base=start,baseAt=0;
  const branches=new Map(),uses=new Map(),lanes=createLanes(tick);
  const use=(ids,n)=>{for(const id of ids){const left=(uses.get(id)||0)+n;uses.set(id,left);if(left<=0)branches.delete(id);}};
  index.order.forEach((e,i)=>{if(shape.concurrent[i])use(e.parentEventIds,1);});
  for(const {frontier} of probes)if(frontier.length>1)use(frontier,1);
  function observed(ids){
    const kept=ids.length===1&&branches.get(ids[0]);
    if(kept){
      const last=uses.get(ids[0])===1;use(ids,-1);
      return last?kept:kept.fork();
    }
    const region=index.closure(ids).filter(e=>shape.position.get(e.eventId)>=baseAt);
    const branch=lanes.replay(base,region);
    use(ids,-1);return branch;
  }
  return {
    observed,
    enter(i,replay){
      if(!shape.cut[i])return;
      branches.clear();lanes.clear();
      if(shape.cut[i+1]===false){base=replay.fork();baseAt=i;}
    },
    // The replay itself keeps moving; a branch belongs to this event alone.
    keep(i,eventId,branch,replay){if(uses.get(eventId)>0)branches.set(eventId,shape.concurrent[i]?branch:replay.fork());}
  };
}
// Check every event of a history, or of a segment after a decision, on exactly
// what it observed. One walk; the work does not grow with (events x history).
// Returns the shared state, 'conflict' when only the combination is contested,
// or null when an event is not provably valid. Null is never a verdict: the
// caller must then use the exhaustive inspection and its own error codes.
// A probe asks for the state at a frontier, exactly as an event with those
// parents would observe it; the caller supplies maximal frontiers. It is only answered when that state is certain.
export function verifyObserved(index,baseState,{workLimit=MAX_REPLAY_WORK,onEvent,onVisit,onError,probes=[],anchor}={}){
  let work=0;
  const tick=()=>requireThat(++work<=workLimit,'REPLAY_LIMIT','Conflictinspectie overschrijdt de veilige werklimiet.');
  try{
    const shape=causalShape(index),replay=createReplay(baseState),branches=createBranches(index,shape,createReplay(baseState),tick,probes);
    const writes=createWriteIndex(index,tick),pairs=[],tips=new Set(anchor?[anchor]:[]),due=new Map();let contested=false;
    // A review may have observed work that this segment still has to apply.
    const last=id=>shape.position.get(id)??index.order.findLastIndex(e=>index.happensBefore(e.eventId,id));
    for(const probe of probes){
      const at=Math.max(...probe.frontier.map(last));
      if(!due.has(at))due.set(at,[]);due.get(at).push(probe);
    }
    for(const probe of due.get(-1)||[])probe.answer(replay.records());
    for(const [i,event] of index.order.entries()){
      tick();onVisit?.(event);
      if(event.type!=='command'||event.independent===true)return null;
      const concurrent=shape.concurrent[i];
      // Observing everything so far includes observing the conflict.
      if(contested&&!concurrent)return null;
      if(!contested)branches.enter(i,replay);
      for(const [a,b] of pairs){tick();if(index.happensBefore(a,event.eventId)&&index.happensBefore(b,event.eventId))return null;}
      const branch=concurrent?branches.observed(event.parentEventIds):replay;
      if(onEvent&&onEvent(event,branch)===false)return null;
      if(concurrent){
        branch.apply(event.effects);
        // Per actor the first incompatible write suffices: whoever observes a
        // later one also observes the first.
        const first=new Map();
        for(const effect of event.effects)for(const previous of writes.concurrent(event,effect.entityId)){
          const {actorId,actorSeq,eventId}=previous.event;
          if(incompatible(previous.effect,effect)&&!(first.get(actorId)?.actorSeq<=actorSeq))first.set(actorId,{actorSeq,eventId});
        }
        for(const {eventId} of first.values()){pairs.push([eventId,event.eventId]);contested=true;}
        if(!contested)try{replay.apply(event.effects);}
        catch(error){if(!(error instanceof HistoryError))throw error;contested=true;}
      }else replay.apply(event.effects);
      branches.keep(i,event.eventId,branch,replay);
      for(const effect of event.effects)writes.remember(event,effect);
      for(const id of event.parentEventIds)tips.delete(id);
      tips.add(event.eventId);
      for(const {frontier,answer} of due.get(i)||[]){
        const sees=id=>frontier.some(x=>x===id||index.happensBefore(id,x));
        if(pairs.some(([a,b])=>sees(a)&&sees(b)))continue;
        if(!contested&&frontier.length===tips.size&&frontier.every(id=>tips.has(id)))answer(replay.records());
        else if(frontier.length===1&&frontier[0]===event.eventId)answer(branch.records());
        else{
          let state=null;
          try{state=branches.observed(frontier);}catch(error){if(!(error instanceof HistoryError)||error.code==='REPLAY_LIMIT')throw error;}
          if(state)answer(state.records());
        }
      }
    }
    return contested?{status:'conflict'}:{status:'known',state:replay.snapshot()};
  }catch(error){if(error instanceof HistoryError){onError?.(error);return null;}throw error;}
}
export function projectUncontested(events,{workLimit=MAX_REPLAY_WORK}={}){
  requireThat(Number.isSafeInteger(workLimit)&&workLimit>0,'REPLAY_LIMIT','Ongeldige replaylimiet.');
  const index=indexEvents(events),processed=[],shape=causalShape(index);
  const replay=createReplay();let work=0;
  function tick(){requireThat(++work<=workLimit,'REPLAY_LIMIT','Projectiereconstructie overschrijdt de veilige werklimiet.');}
  const writes=createWriteIndex(index,tick);
  const branches=createBranches(index,shape,createReplay(),tick);
  for(const [i,event] of index.order.entries()){
    tick();
    branches.enter(i,replay);
    requireThat(event.type==='command','UNSUPPORTED_RESOLUTION','Expliciete conflictresolutie nog niet geïmplementeerd.');
    const concurrent=shape.concurrent[i];let branch=replay;
    // A non-causal reference must not become valid merely because another
    // branch happens to be replayed first.
    if(concurrent){
      branch=branches.observed(event.parentEventIds);
      branch.apply(event.effects);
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
    branches.keep(i,event.eventId,branch,replay);
    for(const effect of event.effects)writes.remember(event,effect);
    processed.push(event);
  }
  return {status:'known',state:replay.snapshot(),frontier:index.frontier};
}
