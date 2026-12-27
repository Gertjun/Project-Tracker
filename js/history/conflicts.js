// Multi-conflict inspection for command-only history. The safeState is a
// deliberately incomplete read model, NOT the authoritative project state.
// No domain writes or sync installation are authorized by this inspection.
import {HistoryError,equal,requireThat} from '../data/schema.js';
import {indexEvents} from './causality.js';
import {projectUncontested,createWriteIndex,verifyObserved,MAX_REPLAY_WORK} from './projection.js';
import {emptyState,applyEffects,assertState,createReplay} from '../domain/state.js';
import {assertHistoricalRecords} from '../domain/historical-records.js';
const sorted=x=>[...new Set(x)].sort();
const relationKeys=['projectId','parentId','targetId','predecessorId','successorId','categoryId','ownerId','reviewerLabel','relatedId','decisionId','baselineId','actionId','supersedes','workItemId','correctionOf','templateId'];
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
// Allow only non-relational changes to an already verified project.
// This is an explicit event intent, not an exemption from validation.
export function assertIndependentEffects(prior,effects){
  requireThat(prior.status==='conflict','INVALID_INDEPENDENT_CONTEXT','Onafhankelijke wijziging vereist een geobserveerd conflict.');
  requireThat(effects.every(e=>e.entityType==='project'&&e.action==='patch'&&
    prior.safeState.get(e.entityId)?.type==='project'&&Object.keys(e.values).every(k=>['title','description','priority'].includes(k))),
    'UNSAFE_CONFLICT_WRITE','Alleen niet-getroffen projecten en niet-relationele velden zijn toegestaan.');
  return applyEffects(prior.safeState,effects);
}
// Only for a history that the single walk could NOT verify: the exhaustive walk
// then merely looks for the exact reason to refuse it. Whatever is verified has
// the same budget as any other projection, also while a conflict is open.
const REFUSAL_WORK=200_000;
// Commands that carry, or observe, an independent write during an open conflict.
// All others form a causally closed history that is verified in a single walk.
function independentPart(order){
  const marked=new Set();
  for(const e of order)if(e.independent===true||e.parentEventIds.some(id=>marked.has(id)))marked.add(e.eventId);
  return marked;
}
// The safe read state that each independent write leaves behind. The next write
// on the same device observes exactly that, so it needs no new inspection.
function independentStates(){
  const after=new Map();
  return {
    prior:event=>event.parentEventIds.length===1?after.get(event.parentEventIds[0]):undefined,
    accept(event,prior){after.set(event.eventId,{status:'conflict',safeState:assertIndependentEffects(prior,event.effects)});}
  };
}
const knownProjection=(state,frontier)=>({status:'known',state,frontier,conflicts:[],blockedEventIds:[],unknownEntityIds:[],safeState:state});
export function inspectConflicts(events,{workLimit=MAX_REPLAY_WORK}={}){
  requireThat(Number.isSafeInteger(workLimit)&&workLimit>0,'REPLAY_LIMIT','Ongeldige replaylimiet.');
  const index=indexEvents(events);
  requireThat(index.order.every(e=>e.type==='command'),'UNSUPPORTED_CONFLICT_INSPECTION','Meerdere resoluties vereisen nog een uitgebreid replaycontract.');
  const verified=new Set(),marked=independentPart(index.order),independents=independentStates();
  const observed=verifyObserved({...index,order:index.order.filter(e=>!marked.has(e.eventId))},emptyState(),{workLimit});
  let work=0;const limit=observed?workLimit:Math.min(workLimit,REFUSAL_WORK);
  const charge=(n=1)=>requireThat((work+=n)<=limit,'REPLAY_LIMIT','Conflictinspectie overschrijdt de veilige werklimiet.');
  if(observed?.status==='known'&&!marked.size){assertHistoricalRecords(events);return knownProjection(observed.state,index.frontier);}
  let linear=!observed,previous=null,linearReplay=createReplay();
  // Validate in topological order. Only already verified independent events
  // may bypass causal blocking in a smaller observed prefix.
  for(const event of index.order){
    if(observed&&!marked.has(event.eventId))continue;
    if(linear&&(!previous||index.happensBefore(previous,event.eventId))){
      charge();
      requireThat(event.independent!==true,'INVALID_INDEPENDENT_CONTEXT','Onafhankelijke wijziging vereist een geobserveerd conflict.');
      linearReplay.apply(event.effects);previous=event.eventId;
      continue;
    }
    linear=false;
    const known=event.independent===true&&independents.prior(event);
    if(known){charge();independents.accept(event,known);verified.add(event.eventId);continue;}
    charge(Math.max(1,events.length));
    const past=index.closure(event.parentEventIds);
    const prior=event.independent===true||past.some(e=>e.independent===true)
      ? inspectProjection(indexEvents(past),charge,verified)
      : projectUncontested(past);
    if(event.independent===true){
      independents.accept(event,prior);
      verified.add(event.eventId);
    }else{
      requireThat(prior.status==='known','UNSUPPORTED_CONFLICT_DESCENDANT','Commando observeert een nog onopgelost conflict.');
      applyEffects(prior.state,event.effects);
    }
  }
  assertHistoricalRecords(events);
  return inspectProjection(index,charge,verified);
}
function inspectProjection(index,charge,verified,baseState=emptyState(),history=index.order){
  const writes=createWriteIndex(index,charge),edges=[];
  for(const event of index.order)for(const effect of event.effects){
    charge();
    for(const prior of writes.concurrent(event,effect.entityId)){
      const type=incompatible(prior.effect,effect);
      if(type)edges.push({type,eventIds:[prior.event.eventId,event.eventId],reason:type==='concurrent-field'?'INCOMPATIBLE_FIELD':'INCOMPATIBLE_LIFECYCLE'});
    }
    writes.remember(event,effect);
  }
  // Derive a conservative undirected relation closure over ALL historical
  // references (including withheld effects). A project, sibling, or linked
  // project must not be presented as complete if its scope is uncertain.
  const graph=new Map();
  function link(a,b){
    if(typeof b!=='string')return;
    if(!graph.has(a))graph.set(a,new Set());if(!graph.has(b))graph.set(b,new Set());
    graph.get(a).add(b);graph.get(b).add(a);
  }
  for(const event of history)for(const effect of event.effects){
    const v=effect.values||{};
    for(const key of relationKeys)if(v[key])link(effect.entityId,v[key]);
    for(const key of relationLists)for(const id of v[key]||[])link(effect.entityId,id);
  }
  function related(seed){
    const seen=new Set(seed),queue=[...seen];
    for(let i=0;i<queue.length;i++){charge();for(const id of graph.get(queue[i])||[])if(!seen.has(id)){seen.add(id);queue.push(id);}}
    return sorted(seen);
  }
  // Withhold all effects of each conflicting command and unsafe descendants.
  // Never apply just the non-conflicting fields of an atomic command.
  function blockedFor(groups){
    const roots=new Set(groups.flatMap(g=>g.eventIds)),blocked=new Set(roots);
    // A verified independent patch may observe a blocked event without
    // depending on its effects. Later relationships can enlarge uncertainty.
    // Iterate monotonically to a fixed point, never unblock a root.
    let changed=true;
    while(changed){
      changed=false;
      const unknown=new Set(related(index.order.filter(e=>blocked.has(e.eventId)).flatMap(e=>e.effects.map(x=>x.entityId))));
      const tainted=new Set(blocked);
      for(const e of index.order){
        charge();
        const observesBlocked=e.parentEventIds.some(id=>tainted.has(id));
        if(observesBlocked)tainted.add(e.eventId);
        if(blocked.has(e.eventId))continue;
        if(observesBlocked&&(!verified.has(e.eventId)||e.effects.some(x=>unknown.has(x.entityId)))){
          blocked.add(e.eventId);changed=true;
        }
      }
    }
    return blocked;
  }
  let groups=connectedGroups(edges),blocked=blockedFor(groups),state;
  // Replay only the surviving causally closed commands; individually valid
  // concurrent structural changes can still violate combined invariants.
  // In that case withhold the entire concurrent group conservatively.
  while(true){
    const replay=createReplay(baseState),applied=[];let failure=null;
    for(const e of index.order){
      charge();
      if(blocked.has(e.eventId))continue;
      try{replay.apply(e.effects);applied.push(e);}
      catch(error){
        if(!(error instanceof HistoryError))throw error;
        const others=applied.filter(x=>!index.happensBefore(x.eventId,e.eventId));
        requireThat(others.length>0,'INVALID_REPLAY','Ongeldige niet-concurrerende reconstructie.');
        failure={type:'structural',eventIds:sorted([e.eventId,...others.map(x=>x.eventId)]),reason:error.code};break;
      }
    }
    if(!failure){state=replay.snapshot();break;}
    edges.push(failure);groups=connectedGroups(edges);blocked=blockedFor(groups);
  }
  if(!groups.length)return {status:'known',state,frontier:index.frontier,conflicts:[],blockedEventIds:[],unknownEntityIds:[],safeState:state};
  const unknownEntityIds=related(index.order.filter(e=>blocked.has(e.eventId)).flatMap(e=>e.effects.map(x=>x.entityId)));
  const unknown=new Set(unknownEntityIds),safeState=new Map([...state].filter(([id])=>!unknown.has(id)));
  // Verify closed-world invariants on the read subset. If the relation
  // model misses a link, withhold ALL data rather than expose invalid state.
  assertState(safeState);
  const conflicts=groups.map(g=>({...g,entityIds:sorted(g.eventIds.flatMap(id=>index.byId.get(id).effects.map(x=>x.entityId)))}));
  return {status:'conflict',state:null,frontier:index.frontier,conflicts,blockedEventIds:sorted(blocked),unknownEntityIds,safeState};
}

// A segment is a derived view of the ORIGINAL index, never a rewritten
// event stream. Original UUIDs, actor sequences and parents remain intact.
function segmentView(index,order,anchor){
  const ids=new Set([anchor,...order.map(e=>e.eventId)]),nonTips=new Set();
  for(const e of order)for(const id of e.parentEventIds)if(ids.has(id))nonTips.add(id);
  return {...index,order,frontier:sorted([...ids].filter(id=>!nonTips.has(id)))};
}
// The same non-relational fields are validated by the private replay path.
// No structural, progress, lifecycle, or acceptance changes are rebased.
const lateTextPatch=x=>['project','workItem'].includes(x.entityType)&&x.action==='patch'&&Object.keys(x.values).every(k=>k==='title'||k==='description');
// Same rules as the exhaustive walk in inspectEpoch, without a replay per event.
// Returns null whenever a rule is not provably met; never a rejection.
function verifyEpoch(index,anchor,baseState,order,prefix,reserved,workLimit,probes){
  const segment=segmentView(index,order,anchor);
  if(order.some(e=>e.type!=='command'||e.independent===true||e.effects.some(x=>x.action==='create'&&reserved.has(x.entityId))))return null;
  const late=order.filter(e=>!index.happensBefore(anchor,e.eventId));
  if(late.length&&!verifyLate(index,baseState,prefix,late,workLimit))return null;
  return verifyObserved(segment,baseState,{workLimit,probes,anchor});
}
// Answer probes at frontiers whose latest decision is `anchor` (or that observe
// no decision at all). Unanswered means: use the exhaustive projection.
export function probeObserved(index,anchor,baseState,order,probes){
  if(!anchor)return verifyObserved({...index,order},emptyState(),{probes});
  const prefix=index.closure([anchor]);
  const reserved=new Set(prefix.flatMap(e=>e.effects.filter(x=>x.action==='create').map(x=>x.entityId)));
  return verifyEpoch(index,anchor,baseState,order,prefix,reserved,MAX_REPLAY_WORK,probes);
}
function verifyLate(index,baseState,prefix,late,workLimit){
  if(!late.every(e=>e.effects.every(lateTextPatch)))return false;
  // What the late branches observed themselves: commands only, no decision.
  const tips=late.filter(e=>!late.some(x=>index.happensBefore(e.eventId,x.eventId)));
  const past=index.order.filter(e=>tips.some(t=>t===e||index.happensBefore(e.eventId,t.eventId)));
  if(past.some(e=>e.type!=='command'||e.independent===true))return false;
  const prefixWrites=new Map(),lateWrites=new Map(),lateIds=new Set(late.map(e=>e.eventId));
  const add=(map,event,effect)=>{if(!map.has(effect.entityId))map.set(effect.entityId,[]);map.get(effect.entityId).push({event,effect});};
  for(const e of prefix)for(const effect of e.effects)add(prefixWrites,e,effect);
  for(const e of late)for(const effect of e.effects)add(lateWrites,e,effect);
  // Compare whole records, not just the edited field. Even if a value was
  // reverted, an unobserved prefix write to a target remains a barrier.
  const untouched=(event,prior)=>!lateIds.has(event.eventId)||event.effects.every(({entityId:id})=>{
    const seen=x=>index.happensBefore(x.event.eventId,event.eventId),record=prior.read(id),base=baseState.get(id);
    if(!record||!base||!(prefixWrites.get(id)||[]).every(seen))return false;
    const fields=Object.assign({},base.fields,...lateWrites.get(id).filter(seen).map(x=>x.effect.values));
    return equal(record,{...base,fields});
  });
  return verifyObserved({...index,order:past},emptyState(),{workLimit,onEvent:untouched})!==null;
}
export function inspectEpoch(index,anchor,baseState,order,{workLimit=MAX_REPLAY_WORK}={}){
  requireThat(Number.isSafeInteger(workLimit)&&workLimit>0,'REPLAY_LIMIT','Ongeldige replaylimiet.');
  const prefix=index.closure([anchor]),prefixIds=new Set(prefix.map(e=>e.eventId));
  const segmentIds=new Set(order.map(e=>e.eventId)),reserved=new Set(prefix.flatMap(e=>e.effects.filter(x=>x.action==='create').map(x=>x.entityId)));
  const verified=new Set(),marked=independentPart(order),independents=independentStates();
  const observed=verifyEpoch(index,anchor,baseState,order.filter(e=>!marked.has(e.eventId)),prefix,reserved,workLimit);
  let work=0;const limit=observed?workLimit:Math.min(workLimit,REFUSAL_WORK);
  const charge=(n=1)=>requireThat((work+=n)<=limit,'REPLAY_LIMIT','Resolutie-epoch overschrijdt de veilige werklimiet.');
  if(observed?.status==='known'&&!marked.size)return knownProjection(observed.state,segmentView(index,order,anchor).frontier);
  let linear=!observed,previous=anchor,linearReplay=createReplay(baseState);
  for(const e of order){
    if(observed&&!marked.has(e.eventId))continue;
    charge();
    requireThat(e.type==='command'&&e.parentEventIds.every(id=>prefixIds.has(id)||segmentIds.has(id)),
      'UNSUPPORTED_RESOLUTION_CONTINUATION','Nieuwe commando’s moeten binnen de gecontroleerde historie vallen.');
    requireThat(!e.effects.some(x=>x.action==='create'&&reserved.has(x.entityId)),'ENTITY_ID_COLLISION','Historische identiteit blijft gereserveerd.');
    if(!index.happensBefore(anchor,e.eventId)){
      // A late branch has not observed the resolved state. Validate it on
      // its actual command-only past, never on a fabricated parent frontier.
      linear=false;
      charge(Math.max(1,prefix.length+order.length));
      const observed=index.closure(e.parentEventIds);
      requireThat(e.independent!==true&&observed.every(x=>x.type==='command'&&x.independent!==true)&&
        e.effects.every(lateTextPatch),
        'UNSUPPORTED_RESOLUTION_CONTINUATION','Late tak vereist een bestaande niet-relationele tekstwijziging aan een project of werkitem.');
      const prior=projectUncontested(observed);
      requireThat(prior.status==='known','UNSUPPORTED_RESOLUTION_CONTINUATION','Late tak moet zelfstandig conflictvrij zijn.');
      applyEffects(prior.state,e.effects);
      const observedIds=new Set(observed.map(x=>x.eventId));
      // Reconstruct only the late ancestors actually observed by this
      // command on top of the resolved base. They were independently
      // validated earlier in topological order, and are text-only patches.
      // Compare whole records, not just the edited field.
      const lateAncestors=observed.filter(x=>segmentIds.has(x.eventId));
      const rebased=createReplay(baseState);
      for(const x of lateAncestors){
        charge(Math.max(1,baseState.size));
        requireThat(!index.happensBefore(anchor,x.eventId)&&x.independent!==true&&
          x.effects.every(lateTextPatch),
          'UNSUPPORTED_RESOLUTION_CONTINUATION','Late voorgeschiedenis moet uitsluitend bewezen tekstpatches bevatten.');
        rebased.apply(x.effects);
      }
      const expected=rebased.snapshot();
      // Even if a value was reverted, an unobserved prefix write to a
      // target remains a barrier. Never silently transfer intent.
      for(const effect of e.effects){
        const id=effect.entityId;
        requireThat(prior.state.has(id)&&expected.has(id)&&
          equal(prior.state.get(id),expected.get(id))&&
          !prefix.some(x=>!observedIds.has(x.eventId)&&x.effects.some(y=>y.entityId===id)),
          'UNSUPPORTED_RESOLUTION_CONTINUATION','Late wijziging raakt een gewijzigde of onzekere entiteit.');
      }
      continue;
    }
    if(linear&&index.happensBefore(previous,e.eventId)){
      requireThat(e.independent!==true,'INVALID_INDEPENDENT_CONTEXT','Onafhankelijke wijziging vereist een geobserveerd conflict.');
      linearReplay.apply(e.effects);previous=e.eventId;
      continue;
    }
    linear=false;
    const known=e.independent===true&&independents.prior(e);
    if(known){charge();independents.accept(e,known);verified.add(e.eventId);continue;}
    charge(Math.max(1,baseState.size+order.length));
    const past=index.closure(e.parentEventIds).filter(x=>segmentIds.has(x.eventId));
    const prior=inspectProjection(segmentView(index,past,anchor),charge,verified,baseState,[...prefix,...past]);
    if(e.independent===true){independents.accept(e,prior);verified.add(e.eventId);}
    else{requireThat(prior.status==='known','UNSUPPORTED_CONFLICT_DESCENDANT','Commando observeert een nog onopgelost conflict.');applyEffects(prior.state,e.effects);}
  }
  return inspectProjection(segmentView(index,order,anchor),charge,verified,baseState,[...prefix,...order]);
}
