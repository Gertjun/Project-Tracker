// Observations are local causal frontiers, not a proof of global history.
import {exact,uuid,timestamp,sortedUniqueIds,PROJECTION_VERSION,canonical,equal,requireThat} from '../data/schema.js';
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
