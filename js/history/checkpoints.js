// Observations are local causal frontiers, not a proof of global history.
import {exact,uuid,timestamp,sortedUniqueIds,PROJECTION_VERSION,LIMITS,canonical,equal,requireThat} from '../data/schema.js';
import {indexEvents} from './causality.js';
import {projectUncontested} from './projection.js';
function snapshot(state){return [...state.values()].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0).map(canonical);}
export function createCheckpoint(events,{id,actorId,observedAt,frontier=indexEvents(events).frontier}){
  requireThat(uuid(id)&&uuid(actorId)&&timestamp(observedAt)&&sortedUniqueIds(frontier),'INVALID_CHECKPOINT','Ongeldig observatiepunt.');
  const observed=indexEvents(events).closure(frontier),projection=projectUncontested(observed);
  requireThat(projection.status==='known','UNKNOWN_CHECKPOINT','Geen betrouwbare projectie op deze frontier.');
  // A non-maximal, redundant frontier is not a canonical checkpoint.
  requireThat(equal(projection.frontier,frontier),'INVALID_FRONTIER','Checkpointfrontier is niet maximaal.');
  return {id,actorId,observedAt,frontier:[...frontier],projectionVersion:PROJECTION_VERSION,snapshot:snapshot(projection.state)};
}
export function assertCheckpoint(events,checkpoint){
  requireThat(exact(checkpoint,['id','actorId','observedAt','frontier','projectionVersion','snapshot'])&&checkpoint.projectionVersion===PROJECTION_VERSION&&Array.isArray(checkpoint.snapshot),
    'INVALID_CHECKPOINT','Onbekend checkpointcontract.');
  const expected=createCheckpoint(events,checkpoint);
  requireThat(equal(expected,checkpoint),'CHECKPOINT_MISMATCH','Checkpoint wijkt af van causale replay.');
}
export function observationAt(events,checkpoints,observedAt){
  const matches=checkpoints.filter(c=>c.observedAt===observedAt);
  if(matches.length===0)return {status:'unknown',reason:'NO_OBSERVATION'};
  for(const c of matches)assertCheckpoint(events,c);
  if(matches.some(c=>!equal(c.frontier,matches[0].frontier)))return {status:'unknown',reason:'AMBIGUOUS_OBSERVATION'};
  const index=indexEvents(events),known=index.closure(matches[0].frontier);
  return {status:'observed',snapshot:structuredClone(matches[0].snapshot),frontier:[...matches[0].frontier],
    globalComplete:false,eventsOutsideObservation:events.length-known.length};
}

// Full collection validation, including immutable identity and replay evidence.
// The budget bounds repeated observation replay before any vault installation.
export const MAX_CHECKPOINT_REPLAY_EVENTS=2_000_000;
export function assertCheckpoints(events,checkpoints){
  requireThat(Array.isArray(checkpoints)&&checkpoints.length<=LIMITS.checkpoints,'CHECKPOINT_LIMIT','Te veel observatiepunten.');
  const index=indexEvents(events),seen=new Set();let work=0;
  for(const cp of checkpoints){
    requireThat(cp&&uuid(cp.id)&&!seen.has(cp.id)&&!index.byId.has(cp.id),'CHECKPOINT_ID_COLLISION','Dubbele of ongeldige checkpointidentiteit.');
    seen.add(cp.id);
    // Charge a full scan for closure even for a sparse frontier.
    work+=Math.max(1,events.length);
    requireThat(work<=MAX_CHECKPOINT_REPLAY_EVENTS,'CHECKPOINT_REPLAY_LIMIT','Observatiecontrole overschrijdt de veilige werklimiet.');
    assertCheckpoint(events,cp);
  }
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
export function appendCheckpoint(data,{id,actorId,observedAt}){
  assertCheckpoints(data.events,data.checkpoints);
  const cp=createCheckpoint(data.events,{id,actorId,observedAt});
  requireThat(!data.checkpoints.some(x=>x.id===id)&&!indexEvents(data.events).byId.has(id),'CHECKPOINT_ID_COLLISION','Checkpoint-ID is reeds gebruikt.');
  const next=structuredClone(data);next.checkpoints.push(cp);
  assertCheckpoints(next.events,next.checkpoints);
  return {data:next,checkpoint:structuredClone(cp)};
}
