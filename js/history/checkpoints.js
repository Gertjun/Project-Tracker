// Observations are local causal frontiers, not a proof of global history.
import {exact,uuid,timestamp,sortedUniqueIds,PROJECTION_VERSION,LIMITS,HistoryError,canonical,canonicalString,equal,requireThat} from '../data/schema.js';
import {indexEvents} from './causality.js';
import {projectHistory} from './resolution.js';
import {probeObserved} from './conflicts.js';
function snapshot(state){return [...state.values()].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0).map(canonical);}
function checkpointMetadata({id,actorId,observedAt,frontier}){
  requireThat(uuid(id)&&uuid(actorId)&&timestamp(observedAt)&&sortedUniqueIds(frontier),'INVALID_CHECKPOINT','Ongeldig observatiepunt.');
  return {id,actorId,observedAt,frontier:[...frontier],projectionVersion:PROJECTION_VERSION};
}
function verifiedSnapshot(index,frontier,fullProjection){
  const observed=index.closure(frontier);
  // Only an internally computed projection for this invocation can be reused.
  // The exact maximal frontier and full causal closure must both match.
  const reuse=fullProjection?.status==='known'&&observed.length===index.order.length&&
    equal(frontier,index.frontier)&&equal(frontier,fullProjection.frontier);
  const projection=reuse?fullProjection:projectHistory(observed);
  requireThat(projection.status==='known','UNKNOWN_CHECKPOINT','Geen betrouwbare projectie op deze frontier.');
  requireThat(equal(projection.frontier,frontier),'INVALID_FRONTIER','Checkpointfrontier is niet maximaal.');
  return snapshot(projection.state);
}
// A single replay result per invocation bounds retained snapshot memory.
function reuseCheckpointSnapshot(index,fullProjection){
  let previousKey=null,previousSnapshot;
  return frontier=>{
    const key=JSON.stringify(frontier);
    if(key!==previousKey){
      previousSnapshot=verifiedSnapshot(index,frontier,fullProjection);
      previousKey=key;
    }
    return previousSnapshot;
  };
}
export function createCheckpoint(events,{id,actorId,observedAt,frontier}){
  const index=indexEvents(events),meta=checkpointMetadata({id,actorId,observedAt,frontier:frontier===undefined?index.frontier:frontier});
  return {...meta,snapshot:verifiedSnapshot(index,meta.frontier)};
}
function assertCheckpointUsing(checkpoint,getSnapshot,textOf=canonicalString){
  requireThat(exact(checkpoint,['id','actorId','observedAt','frontier','projectionVersion','snapshot'])&&checkpoint.projectionVersion===PROJECTION_VERSION&&Array.isArray(checkpoint.snapshot),
    'INVALID_CHECKPOINT','Onbekend checkpointcontract.');
  const meta=checkpointMetadata(checkpoint);
  const expected=getSnapshot(meta.frontier);
  const {snapshot:actual,...metadata}=checkpoint;
  // Compare metadata and one ordered record at a time. For JSON payloads
  // this is the same canonical equality, without two full snapshot strings.
  // Never reuse an earlier checkpoint's validation or skip a trailing row.
  const matches=Object.prototype.propertyIsEnumerable.call(checkpoint,'snapshot')&&
    equal(meta,metadata)&&expected.length===actual.length&&
    expected.every((record,i)=>Object.hasOwn(actual,i)&&textOf(record)===canonicalString(actual[i]));
  requireThat(matches,'CHECKPOINT_MISMATCH','Checkpoint wijkt af van causale replay.');
}
export function assertCheckpoint(events,checkpoint){
  assertCheckpointUsing(checkpoint,frontier=>verifiedSnapshot(indexEvents(events),frontier));
}
// Public observation reads must not turn a corrupt collection into a
// seemingly trustworthy point (or gap). Validate the whole collection,
// including identities and the same replay budget as payload admission.
// Callers still use the full workspace inspection for domain admission.
export function observationAt(events,checkpoints,observedAt){
  requireThat(timestamp(observedAt),'INVALID_OBSERVATION_TIME','Ongeldig observatiemoment.');
  const index=assertCheckpointsUsing(events,checkpoints);
  const matches=checkpoints.filter(c=>c.observedAt===observedAt);
  if(matches.length===0)return {status:'unknown',reason:'NO_OBSERVATION'};
  if(matches.some(c=>!equal(c.frontier,matches[0].frontier)))return {status:'unknown',reason:'AMBIGUOUS_OBSERVATION'};
  const known=index.closure(matches[0].frontier);
  return {status:'observed',snapshot:structuredClone(matches[0].snapshot),frontier:[...matches[0].frontier],
    globalComplete:false,eventsOutsideObservation:events.length-known.length};
}

// Compare all observations during ONE walk per decision, instead of replaying
// the history for each of them. This only establishes that a checkpoint is
// right. Whatever is not established here is judged by the exhaustive replay
// below, which alone decides on a refusal and its error code.
function establishedCheckpoints(index,events,checkpoints,decided){
  const established=new Set(),byFrontier=new Map(),groups=new Map();
  for(const cp of checkpoints){
    try{checkpointMetadata(cp);}catch{continue;}
    if(!cp.frontier.every(id=>index.byId.has(id)))continue;
    // A redundant ancestor makes the frontier invalid, wherever it lies.
    if(cp.frontier.some(a=>cp.frontier.some(b=>index.happensBefore(a,b))))continue;
    const key=cp.frontier.join();
    if(!byFrontier.has(key))byFrontier.set(key,{frontier:cp.frontier,rows:[]});
    byFrontier.get(key).rows.push(cp);
  }
  const resolutions=index.order.filter(e=>e.type==='resolution');
  if(resolutions.length&&byFrontier.size&&!decided){
    decided=new Map();
    try{projectHistory(events,{decided});}catch(error){if(!(error instanceof HistoryError))throw error;}
  }
  const texts=new WeakMap();
  const textOf=record=>{let text=texts.get(record);if(text===undefined)texts.set(record,text=canonicalString(record));return text;};
  const sees=(frontier,id)=>frontier.some(x=>x===id||index.happensBefore(id,x));
  for(const {frontier,rows} of byFrontier.values()){
    const observed=resolutions.filter(e=>sees(frontier,e.eventId)),anchor=observed.at(-1)?.eventId??null;
    // Rival decisions without a review have no certain state.
    if(anchor&&(!decided.has(anchor)||!observed.every(e=>e.eventId===anchor||index.happensBefore(e.eventId,anchor))))continue;
    if(!groups.has(anchor))groups.set(anchor,[]);
    groups.get(anchor).push({frontier,answer(records){
      const expected=records.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
      for(const cp of rows)try{assertCheckpointUsing(cp,()=>expected,textOf);established.add(cp);}
      catch(error){if(!(error instanceof HistoryError))throw error;}
    }});
  }
  for(const [anchor,probes] of groups){
    // One actor's events are a chain, so the furthest observed one covers all.
    const reach=new Map();
    for(const [actor,sequence] of index.byActor){
      let furthest=0;
      for(const {frontier} of probes){
        let lo=furthest+1,hi=sequence.size+1;
        while(lo<hi){const mid=(lo+hi)>>1;if(sees(frontier,sequence.get(mid)))lo=mid+1;else hi=mid;}
        furthest=lo-1;
      }
      reach.set(actor,furthest);
    }
    const order=index.order.filter(e=>e.actorSeq<=reach.get(e.actorId)&&
      !(anchor&&decided.get(anchor).covered.has(e.eventId)));
    probeObserved(index,anchor,decided,order,probes);
  }
  return established;
}
// Full collection validation, including immutable identity and replay evidence.
// The budget bounds repeated EXHAUSTIVE replay before any vault installation.
// Established checkpoints cost no replay, so a valid collection cannot use up
// the budget and lock the vault.
export const MAX_CHECKPOINT_REPLAY_EVENTS=2_000_000;
function assertCheckpointsUsing(events,checkpoints,fullProjection,decided,index=indexEvents(events)){
  requireThat(Array.isArray(checkpoints)&&checkpoints.length<=LIMITS.checkpoints,'CHECKPOINT_LIMIT','Te veel observatiepunten.');
  const seen=new Set();let work=0;
  const getSnapshot=reuseCheckpointSnapshot(index,fullProjection),established=establishedCheckpoints(index,events,checkpoints,decided);
  for(const cp of checkpoints){
    requireThat(cp&&uuid(cp.id)&&!seen.has(cp.id)&&!index.byId.has(cp.id),'CHECKPOINT_ID_COLLISION','Dubbele of ongeldige checkpointidentiteit.');
    seen.add(cp.id);
    if(established.has(cp))continue;
    // Charge a full scan for closure even for a sparse frontier.
    work+=Math.max(1,events.length);
    requireThat(work<=MAX_CHECKPOINT_REPLAY_EVENTS,'CHECKPOINT_REPLAY_LIMIT','Observatiecontrole overschrijdt de veilige werklimiet.');
    assertCheckpointUsing(cp,getSnapshot);
  }
  return index;
}
export function assertCheckpoints(events,checkpoints){
  assertCheckpointsUsing(events,checkpoints);
}
// Keep the trusted full replay private to this synchronous call; callers
// cannot supply a projection or a cached state as validation evidence.
export function projectAndAssertCheckpoints(events,checkpoints,index=indexEvents(events)){
  const decided=new Map(),projection=projectHistory(events,{decided,index});
  assertCheckpointsUsing(events,checkpoints,projection,decided,index);
  return projection;
}
export function unionCheckpoints(events,a,b){
  // Inputs are checked independently by the payload contract before union.
  const byId=new Map();
  for(const cp of [...a,...b]){
    const old=byId.get(cp.id);
    requireThat(!old||equal(old,cp),'CHECKPOINT_ID_COLLISION','Checkpoint-ID heeft verschillende inhoud.');
    if(!old)byId.set(cp.id,cp);
  }
  const result=[...byId.values()].sort((x,y)=>x.id<y.id?-1:x.id>y.id?1:0).map(canonical);
  assertCheckpoints(events,result);return result;
}
// The checkpoint on everything in data, which the caller has just inspected and
// must validate again together with this checkpoint.
export function nextCheckpoint(data,{index,projection},{id,actorId,observedAt}){
  const meta=checkpointMetadata({id,actorId,observedAt,frontier:index.frontier});
  requireThat(projection.status==='known','UNKNOWN_CHECKPOINT','Geen betrouwbare projectie op deze frontier.');
  requireThat(!data.checkpoints.some(x=>x.id===id)&&!index.byId.has(id),'CHECKPOINT_ID_COLLISION','Checkpoint-ID is reeds gebruikt.');
  requireThat(data.checkpoints.length<LIMITS.checkpoints,'CHECKPOINT_LIMIT','Te veel observatiepunten.');
  return {...meta,snapshot:snapshot(projection.state)};
}
export function appendCheckpoint(data,{id,actorId,observedAt}){
  assertCheckpoints(data.events,data.checkpoints);
  const cp=createCheckpoint(data.events,{id,actorId,observedAt});
  requireThat(!data.checkpoints.some(x=>x.id===id)&&!indexEvents(data.events).byId.has(id),'CHECKPOINT_ID_COLLISION','Checkpoint-ID is reeds gebruikt.');
  const next=structuredClone(data);next.checkpoints.push(cp);
  assertCheckpoints(next.events,next.checkpoints);
  return {data:next,checkpoint:structuredClone(cp)};
}
