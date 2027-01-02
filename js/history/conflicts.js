// Multi-conflict inspection for command-only history. The safeState is a
// deliberately incomplete read model, NOT the authoritative project state.
// No domain writes or sync installation are authorized by this inspection.
import {HistoryError,equal,requireThat} from '../data/schema.js';
import {indexEvents} from './causality.js';
import {projectUncontested,createWriteIndex,verifyObserved,MAX_REPLAY_WORK} from './projection.js';
import {emptyState,applyEffects,assertState,createReplay} from '../domain/state.js';
import {assertHistoricalRecords} from '../domain/historical-records.js';
import {projectHistory} from './resolution.js';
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
export function independentPart(order){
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
        const observesBlocked=(index.parentsOf?.(e)??e.parentEventIds).some(id=>tainted.has(id));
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
// A review can have observed events that the segment still has to apply.
// Then a parent can lie outside the segment while older work lies inside it, so
// follow the parents through whatever is already settled.
function segmentView(index,order,anchor){
  const ids=new Set([anchor,...order.map(e=>e.eventId)]),nonTips=new Set(),within=new Map();
  const nearest=id=>{
    const found=new Set(),stack=[id],seen=new Set(stack);
    while(stack.length){
      const x=stack.pop();
      if(ids.has(x)&&x!==anchor){found.add(x);continue;}
      if(within.has(x)){for(const y of within.get(x))found.add(y);continue;}
      for(const y of index.byId.get(x).parentEventIds)if(!seen.has(y)){seen.add(y);stack.push(y);}
    }
    if(!ids.has(id)||id===anchor)within.set(id,[...found]);
    return found;
  };
  const carried=order.some(e=>index.happensBefore(e.eventId,anchor));
  const parentsOf=e=>carried?[...new Set(e.parentEventIds.flatMap(id=>[...nearest(id)]))]:e.parentEventIds;
  for(const e of [index.byId.get(anchor),...order]){
    for(const id of parentsOf(e))if(ids.has(id))nonTips.add(id);
    if(e.eventId!==anchor&&index.happensBefore(anchor,e.eventId))nonTips.add(anchor);
  }
  return {...index,order,frontier:sorted([...ids].filter(id=>!nonTips.has(id))),parentsOf};
}
// What a verified decision stands for. `covered`: every event accounted for in
// `state`, applied or explicitly not applied. `voided`: covered events without
// any effect on it (rejected decisions and what a review could not carry over).
// `twins`: rivals that made exactly the same choice as the chosen decision.
// `rejected`: decisions that a later review did not choose.
export function decisionEntry(index,id,state,{covered,voided=new Set(),twins=new Map(),rejected=new Set(),resolved=[]}={}){
  covered??=new Set(index.closure([id]).map(e=>e.eventId));
  return {state,covered,voided,twins,rejected,resolved};
}
// An independent write was made during an open conflict, so its own past has no
// single known state. It is valid if the whole history up to it is admissible.
function ownPastValid(index,events,decided){
  const tips=events.filter(e=>!events.some(x=>index.happensBefore(e.eventId,x.eventId)));
  decided.valid??=new Map();
  return tips.every(e=>{
    if(!decided.valid.has(e.eventId)){
      // An event cannot vouch for itself while its own history is judged.
      decided.valid.set(e.eventId,false);
      const nested=new Map();nested.valid=decided.valid;let valid=true;
      try{projectHistory(index.closure([e.eventId]),{decided:nested});}
      catch(error){if(!(error instanceof HistoryError)||error.code==='REPLAY_LIMIT')throw error;valid=false;}
      decided.valid.set(e.eventId,valid);
    }
    return decided.valid.get(e.eventId);
  });
}
const ownDecision=(index,event)=>index.order.findLast(r=>r.type==='resolution'&&index.happensBefore(r.eventId,event.eventId))?.eventId??null;
// Independent writes that missed the decision. If the conflict they observed is
// settled by now, they are ordinary commands on top of that decision. If they
// still observe an open conflict, they stay independent (`open`).
function settleIndependents(index,anchor,entry,order,decided){
  const open=new Set(),settled=new Set(),late=order.filter(e=>e.independent===true&&!index.happensBefore(anchor,e.eventId));
  if(!late.length)return {order,open};
  const prefix=prefixOf(index,entry);let work=0;
  const charge=(n=1)=>requireThat((work+=n)<=MAX_REPLAY_WORK,'REPLAY_LIMIT','Resolutie-epoch overschrijdt de veilige werklimiet.');
  for(const e of late){
    const [parent]=e.parentEventIds,single=e.parentEventIds.length===1;
    let known=single&&settled.has(parent);
    if(!known&&!(single&&open.has(parent))){
      const past=order.filter(x=>index.happensBefore(x.eventId,e.eventId)).map(x=>settled.has(x.eventId)?{...x,independent:false}:x);
      try{known=inspectProjection(segmentView(index,past,anchor),charge,open,entry.state,[...prefix,...past]).status==='known';}
      catch(error){if(!(error instanceof HistoryError)||error.code==='REPLAY_LIMIT')throw error;}
    }
    (known?settled:open).add(e.eventId);
  }
  return {order:order.map(e=>settled.has(e.eventId)?{...e,independent:false}:e),open};
}
const prefixOf=(index,entry)=>index.order.filter(e=>entry.covered.has(e.eventId));
// A decision repeats creations of commands it applies; only those own the id.
export const createdIn=prefix=>new Set(prefix.filter(e=>e.type==='command').flatMap(e=>e.effects.filter(x=>x.action==='create').map(x=>x.entityId)));
// Same rules as the exhaustive walk in inspectEpoch, without a replay per event.
// Returns null whenever a rule is not provably met; never a rejection.
function verifyEpoch(index,anchor,entry,order,decided,{workLimit=MAX_REPLAY_WORK,probes,onEvent}={}){
  const reserved=createdIn(prefixOf(index,entry));
  if(order.some(e=>e.type!=='command'||e.effects.some(x=>x.action==='create'&&reserved.has(x.entityId))))return null;
  const late=order.filter(e=>!index.happensBefore(anchor,e.eventId));
  const plain=late.some(e=>e.independent===true)?settleIndependents(index,anchor,entry,order,decided).order:order;
  if(plain.some(e=>e.independent===true))return null;
  if(late.length){
    const priors=observedTargets(index,late,decided,workLimit);
    if(!priors||notCarried(index,entry,late,priors,decided,workLimit).length)return null;
  }
  return verifyObserved(segmentView(index,plain,anchor),entry.state,{workLimit,probes,anchor,onEvent});
}
// Answer probes at frontiers whose latest decision is `anchor` (or that observe
// no decision at all). Unanswered means: use the exhaustive projection.
export function probeObserved(index,anchor,decided,order,probes){
  if(!anchor)return verifyObserved({...index,order},emptyState(),{probes});
  return verifyEpoch(index,anchor,decided.get(anchor),order,decided,{probes});
}
// Verify events on exactly what they observed themselves, each group on its own
// latest decision. Returns the records they wrote to as they saw them, or null.
export function observedTargets(index,events,decided,workLimit=MAX_REPLAY_WORK){
  const targets=new Map(),groups=new Map(),decisions=index.order.filter(e=>e.type==='resolution');
  if(!ownPastValid(index,events.filter(e=>e.independent===true),decided))return null;
  for(const e of events)if(e.independent!==true){
    const own=decisions.findLast(r=>index.happensBefore(r.eventId,e.eventId))?.eventId??null;
    if(!groups.has(own))groups.set(own,[]);
    groups.get(own).push(e);
  }
  for(const [own,group] of groups){
    const wanted=new Set(group.map(e=>e.eventId)),tips=group.filter(e=>!group.some(x=>index.happensBefore(e.eventId,x.eventId)));
    const past=index.order.filter(e=>tips.some(t=>t===e||index.happensBefore(e.eventId,t.eventId)));
    const onEvent=(event,state)=>{if(wanted.has(event.eventId))targets.set(event.eventId,event.effects.map(x=>state.read(x.entityId)));};
    let verified;
    if(own===null)verified=verifyObserved({...index,order:past},emptyState(),{workLimit,onEvent});
    else{
      const entry=decided.get(own);
      // Unreviewed rivals leave no certain state to have worked on.
      if(!entry||past.some(e=>e.type==='resolution'&&!entry.covered.has(e.eventId)))return null;
      verified=verifyEpoch(index,own,entry,past.filter(e=>!entry.covered.has(e.eventId)),decided,{workLimit,onEvent});
    }
    if(!verified)return null;
  }
  return targets;
}
// Events that did not observe a decision keep their exact meaning on top of it
// only if every record they write to is the same as they saw it, and nobody
// else wrote to it unseen. All other rules are validated on the decided state.
// Returns the events for which this does not hold, in the fixed order. `open`
// are independent writes that still observe an open conflict in this segment.
export function notCarried(index,entry,events,priors,decided,workLimit=MAX_REPLAY_WORK,open=new Set()){
  const writes=new Map(),refused=new Set(),here=new Set(events.map(e=>e.eventId)),ids=new Set(events.flatMap(e=>e.effects.map(x=>x.entityId)));
  const collect=e=>{for(const x of e.effects)if(ids.has(x.entityId)){
    if(!writes.has(x.entityId))writes.set(x.entityId,new Set());
    writes.get(x.entityId).add(e.eventId);
  }};
  for(const e of prefixOf(index,entry))if(!entry.voided.has(e.eventId))collect(e);
  const sees=(id,event)=>index.happensBefore(id,event.eventId)||(entry.twins.get(id)||[]).some(twin=>index.happensBefore(twin,event.eventId));
  const unseen=event=>event.effects.some(x=>[...writes.get(x.entityId)||[]].some(id=>!sees(id,event)));
  // Its past has no single state to compare, but equal writes give an equal
  // record: everything that counted for it must count here as well.
  function sameWrites(event){
    const own=ownDecision(index,event),before=own===null?null:decided.get(own)?.voided;
    return event.effects.every(x=>index.order.every(w=>!index.happensBefore(w.eventId,event.eventId)||!w.effects.some(y=>y.entityId===x.entityId)||
      before?.has(w.eventId)||writes.get(x.entityId)?.has(w.eventId)||here.has(w.eventId)&&!refused.has(w.eventId)));
  }
  const holds=(event,state)=>!unseen(event)&&(event.independent===true?sameWrites(event):
    event.effects.every((x,i)=>equal(priors.get(event.eventId)[i],state.read(x.entityId))));
  const originals=new Map(events.map(e=>[e.eventId,e])),plain=e=>e.independent===true?{...e,independent:false}:e;
  while(true){
    let current=null,failure=null;const before=refused.size;
    const verified=verifyObserved({...index,order:events.filter(e=>!refused.has(e.eventId)&&!open.has(e.eventId)).map(plain)},entry.state,{workLimit,
      onVisit:e=>{current=e;},onEvent:(e,state)=>{if(!holds(originals.get(e.eventId),state))refused.add(e.eventId);},onError:e=>{failure=e;}});
    // A limit says nothing about the event; it must never leave work out.
    if(failure?.code==='REPLAY_LIMIT'||!verified&&!current)throw failure||new HistoryError('INVALID_REPLAY','Late wijzigingen konden niet worden gecontroleerd.');
    if(!verified&&refused.size===before)refused.add(current.eventId);
    for(const e of events)if(open.has(e.eventId)&&!refused.has(e.eventId)&&(unseen(e)||!sameWrites(e)))refused.add(e.eventId);
    // Work built on something that does not hold may itself no longer hold.
    if(refused.size===before)return events.filter(e=>refused.has(e.eventId)).map(e=>e.eventId);
  }
}
// The late work in a segment that cannot be carried over, or null when that
// cannot be established because the late work itself is not valid.
export function lateRefusals(index,anchor,entry,order,decided){
  const late=order.filter(e=>!index.happensBefore(anchor,e.eventId)),priors=observedTargets(index,late,decided);
  if(!priors)return null;
  return notCarried(index,entry,late,priors,decided,MAX_REPLAY_WORK,settleIndependents(index,anchor,entry,order,decided).open);
}
export function inspectEpoch(index,anchor,entry,original,decided,{workLimit=MAX_REPLAY_WORK}={}){
  requireThat(Number.isSafeInteger(workLimit)&&workLimit>0,'REPLAY_LIMIT','Ongeldige replaylimiet.');
  const baseState=entry.state,prefix=prefixOf(index,entry),prefixIds=entry.covered;
  const {order,open}=settleIndependents(index,anchor,entry,original,decided);
  const segmentIds=new Set(order.map(e=>e.eventId)),reserved=createdIn(prefix);
  const verified=new Set(),marked=independentPart(order),independents=independentStates();
  const observed=verifyEpoch(index,anchor,entry,original.filter(e=>!marked.has(e.eventId)),decided,{workLimit});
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
    if(open.has(e.eventId)){
      charge(Math.max(1,prefix.length+order.length));
      const own=original.filter(x=>x.eventId===e.eventId||!index.happensBefore(anchor,x.eventId)&&index.happensBefore(x.eventId,e.eventId));
      requireThat(lateRefusals(index,anchor,entry,own,decided)?.length===0,'UNSUPPORTED_RESOLUTION_CONTINUATION','Late wijziging raakt een gewijzigde of onzekere entiteit.');
    }else if(!index.happensBefore(anchor,e.eventId)){
      // A late branch has not observed the resolved state. Validate it on
      // its actual past, never on a fabricated parent frontier.
      linear=false;
      charge(Math.max(1,prefix.length+order.length));
      const own=original.filter(x=>x.eventId===e.eventId||!index.happensBefore(anchor,x.eventId)&&index.happensBefore(x.eventId,e.eventId));
      if(!own.some(x=>x.independent===true)){
        const prior=projectHistory(index.closure(e.parentEventIds));
        requireThat(prior.status==='known','UNSUPPORTED_RESOLUTION_CONTINUATION','Late tak moet zelfstandig conflictvrij zijn.');
        applyEffects(prior.state,e.effects);
      }
      charge(Math.max(1,baseState.size));
      requireThat(lateRefusals(index,anchor,entry,own,decided)?.length===0,
        'UNSUPPORTED_RESOLUTION_CONTINUATION','Late wijziging raakt een gewijzigde of onzekere entiteit.');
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
