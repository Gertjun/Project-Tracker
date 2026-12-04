// Multi-conflict inspection for command-only history. The safeState is a
// deliberately incomplete read model, NOT the authoritative project state.
// No domain writes or sync installation are authorized by this inspection.
import {HistoryError,equal,requireThat} from '../data/schema.js';
import {indexEvents} from './causality.js';
import {projectUncontested} from './projection.js';
import {emptyState,applyEffects,assertState} from '../domain/state.js';
import {assertHistoricalRecords} from '../domain/historical-records.js';
const sorted=x=>[...new Set(x)].sort();
const relationKeys=['projectId','parentId','targetId','predecessorId','successorId','categoryId','ownerId','reviewerLabel','relatedId','decisionId','baselineId','actionId','supersedes','workItemId','correctionOf'];
const relationLists=['criterionIds','evidenceIds','supersedesAll'];
const incompatible=(a,b)=>{
  if(a.entityType!==b.entityType||a.action!=='patch'||b.action!=='patch')return 'entity-lifecycle';
  return Object.keys(a.values).some(k=>Object.hasOwn(b.values,k)&&!equal(a.values[k],b.values[k]))?'concurrent-field':null;
};
function connectedGroups(edges){
  const graph=new Map();
  for(const edge of edges){
    const ids=edge.eventIds;
    for(const id of ids){if(!graph.has(id))graph.set(id,new Set());for(const other of ids)graph.get(id).add(other);}
  }
  const seen=new Set(),groups=[];
  for(const id of sorted(graph.keys())){
    if(seen.has(id))continue;
    const queue=[id],members=new Set([id]);seen.add(id);
    for(let i=0;i<queue.length;i++)for(const other of graph.get(queue[i]))if(!seen.has(other)){seen.add(other);members.add(other);queue.push(other);}
    const evidence=edges.filter(edge=>edge.eventIds.some(x=>members.has(x)));
    const eventIds=sorted(members),types=sorted(evidence.map(x=>x.type));
    const type=types.length===1?types[0]:'combined';
    groups.push({id:type+':'+eventIds.join(','),type,eventIds,reasons:sorted(evidence.map(x=>x.reason))});
  }
  return groups.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
}
export function inspectConflicts(events,{workLimit=200000}={}){
  requireThat(Number.isSafeInteger(workLimit)&&workLimit>0,'REPLAY_LIMIT','Ongeldige replaylimiet.');
  const index=indexEvents(events);
  requireThat(index.order.every(e=>e.type==='command'),'UNSUPPORTED_CONFLICT_INSPECTION','Meerdere resoluties vereisen nog een uitgebreid replaycontract.');
  let work=0;
  const charge=(n=1)=>requireThat((work+=n)<=workLimit,'REPLAY_LIMIT','Conflictinspectie overschrijdt de veilige werklimiet.');
  // Check EVERY command on its own observed past, including events after
  // a conflict in the global order. Corrupt branches must not be hidden.
  for(const event of index.order){
    charge(Math.max(1,events.length));
    const prior=projectUncontested(index.closure(event.parentEventIds));
    requireThat(prior.status==='known','UNSUPPORTED_CONFLICT_DESCENDANT','Commando observeert een nog onopgelost conflict.');
    applyEffects(prior.state,event.effects);
  }
  assertHistoricalRecords(events);
  const writes=new Map(),edges=[];
  for(const event of index.order)for(const effect of event.effects){
    const old=writes.get(effect.entityId)||[];
    for(const prior of old){
      charge();
      if(index.happensBefore(prior.eventId,event.eventId))continue;
      const type=incompatible(prior.effect,effect);
      if(type)edges.push({type,eventIds:[prior.eventId,event.eventId],reason:type==='concurrent-field'?'INCOMPATIBLE_FIELD':'INCOMPATIBLE_LIFECYCLE'});
    }
    old.push({eventId:event.eventId,effect});writes.set(effect.entityId,old);
  }
  // Withhold all effects of each conflicting command and all descendants.
  // Never apply just the non-conflicting fields of an atomic command.
  function blockedFor(groups){
    const roots=new Set(groups.flatMap(g=>g.eventIds)),blocked=new Set(roots);
    for(const e of index.order){
      charge();
      if(e.parentEventIds.some(id=>blocked.has(id)))blocked.add(e.eventId);
    }
    return blocked;
  }
  let groups=connectedGroups(edges),blocked=blockedFor(groups),state;
  // Replay only the surviving causally closed commands; individually valid
  // concurrent structural changes can still violate combined invariants.
  // In that case withhold the entire concurrent group conservatively.
  while(true){
    state=emptyState();const applied=[];let failure=null;
    for(const e of index.order){
      charge();
      if(blocked.has(e.eventId))continue;
      try{state=applyEffects(state,e.effects);applied.push(e);}
      catch(error){
        if(!(error instanceof HistoryError))throw error;
        const others=applied.filter(x=>!index.happensBefore(x.eventId,e.eventId));
        requireThat(others.length>0,'INVALID_REPLAY','Ongeldige niet-concurrerende reconstructie.');
        failure={type:'structural',eventIds:sorted([e.eventId,...others.map(x=>x.eventId)]),reason:error.code};break;
      }
    }
    if(!failure)break;
    edges.push(failure);groups=connectedGroups(edges);blocked=blockedFor(groups);
  }
  if(!groups.length)return {status:'known',state,frontier:index.frontier,conflicts:[],blockedEventIds:[],unknownEntityIds:[],safeState:state};
  // Derive a conservative undirected relation closure over ALL historical
  // references (including withheld effects). A project, sibling, or linked
  // project must not be presented as complete if its scope is uncertain.
  const graph=new Map();
  function link(a,b){
    if(typeof b!=='string')return;
    if(!graph.has(a))graph.set(a,new Set());if(!graph.has(b))graph.set(b,new Set());
    graph.get(a).add(b);graph.get(b).add(a);
  }
  for(const event of index.order)for(const effect of event.effects){
    const v=effect.values||{};
    for(const key of relationKeys)if(v[key])link(effect.entityId,v[key]);
    for(const key of relationLists)for(const id of v[key]||[])link(effect.entityId,id);
  }
  function related(seed){
    const seen=new Set(seed),queue=[...seen];
    for(let i=0;i<queue.length;i++){charge();for(const id of graph.get(queue[i])||[])if(!seen.has(id)){seen.add(id);queue.push(id);}}
    return sorted(seen);
  }
  const unknownEntityIds=related(index.order.filter(e=>blocked.has(e.eventId)).flatMap(e=>e.effects.map(x=>x.entityId)));
  const unknown=new Set(unknownEntityIds),safeState=new Map([...state].filter(([id])=>!unknown.has(id)));
  // Verify closed-world invariants on the read subset. If the relation
  // model misses a link, withhold ALL data rather than expose invalid state.
  assertState(safeState);
  const conflicts=groups.map(g=>({...g,entityIds:sorted(g.eventIds.flatMap(id=>index.byId.get(id).effects.map(x=>x.entityId)))}));
  return {status:'conflict',state:null,frontier:index.frontier,conflicts,blockedEventIds:sorted(blocked),unknownEntityIds,safeState};
}
