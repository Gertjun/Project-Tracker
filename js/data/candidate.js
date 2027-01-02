// Isolated phase-2 data boundary. NOT wired to APP yet.
// Conflicting histories are retained by a separate draft union but may not be
// installed until complete conflict validation and resolution are implemented.
import {validatePayload as validateFoundation} from './foundation.js';
import {emptyDomain,assertDomainEnvelope,canonical,requireThat} from './schema.js';
import {indexEvents,unionEvents} from '../history/causality.js';
import {inspectConflicts} from '../history/conflicts.js';
import {assertHistoricalRecords} from '../domain/historical-records.js';
import {projectAndAssertCheckpoints,unionCheckpoints} from '../history/checkpoints.js';
// Validity of a detached draft is deliberately distinct from installability.
export function assertDraft(data){return inspectDraft(data).projection;}
// The same, with the index of exactly these events. Both are only valid for
// this data in the current synchronous call and must never be kept.
export function inspectDraft(data){
  assertDomainEnvelope(data);
  const index=indexEvents(data.events);
  return {index,projection:projectDraft(data,index)};
}
function projectDraft(data,index){
  assertHistoricalRecords(data.events,index);
  const result=projectAndAssertCheckpoints(data.events,data.checkpoints,index);
  if(result.status==='known'||Array.isArray(result.conflicts))return result;
  const inspected=inspectConflicts(data.events);
  requireThat(inspected.status==='conflict','INCONSISTENT_PROJECTION','Conflictinspectie wijkt af van projectie.');
  return {...inspected,conflict:result.conflict};
}
export function assertCandidate(data){
  const result=assertDraft(data);
  requireThat(result.status==='known','UNRESOLVED_CONFLICT','Conflicterende conceptkluis kan nog niet worden geïnstalleerd.');
  return result;
}
export function validateCandidate(data){
  try{if(validateFoundation(data))return true;assertCandidate(data);return true;}catch{return false;}
}
export function migrateCandidate(data){
  if(validateFoundation(data)){
    const migrated=emptyDomain();
    if(Object.hasOwn(data,'__pwaSync'))migrated.__pwaSync=structuredClone(data.__pwaSync);
    assertCandidate(migrated);return migrated;
  }
  assertCandidate(data);
  return structuredClone(data);
}
function detachedInput(data){
  if(validateFoundation(data))return migrateCandidate(data);
  assertDraft(data);
  return structuredClone(data);
}
export function unionCandidate(local,remote){
  const a=detachedInput(local),b=detachedInput(remote);
  const events=unionEvents(a.events,b.events),checkpoints=unionCheckpoints(events,a.checkpoints,b.checkpoints);
  const data={...emptyDomain(),events,checkpoints};
  const projection=assertDraft(data);
  // A conflict result is only a detached draft, not an accepted payload.
  // Never strip either input's events to manufacture a valid projection.
  return {data:canonical(data),projection};
}
export function mergeCandidate(local,remote){
  const result=unionCandidate(local,remote);
  requireThat(result.projection.status==='known','UNRESOLVED_CONFLICT','Samenvoeging vereist volledige conflictvalidatie.');
  assertCandidate(result.data);return result.data;
}
export function reconcileCandidate(current,incoming,{operation}={}){
  requireThat(['restore','download','force'].includes(operation),'INVALID_OPERATION','Onbekende reconciliatieoperatie.');
  return mergeCandidate(current,incoming);
}
export function candidateMutationTimestamp(data){
  const d=migrateCandidate(data);
  // Descriptive recordedAt only. Never used as causality or a merge winner.
  return d.events.length?d.events.reduce((max,e)=>Math.max(max,e.recordedAt),0):null;
}
export function summarizeCandidateRestore(current,incoming,candidate){
  const a=migrateCandidate(current),b=migrateCandidate(incoming),c=migrateCandidate(candidate);
  const existing=new Set(a.events.map(e=>e.eventId)),added=b.events.filter(e=>!existing.has(e.eventId)).length;
  const mergedIds=new Set(c.events.map(e=>e.eventId));
  requireThat(a.events.every(e=>mergedIds.has(e.eventId))&&b.events.every(e=>mergedIds.has(e.eventId)),'HISTORY_LOSS','Herstel zou historie verliezen.');
  // Check exact expected union, not only identities.
  const expected=mergeCandidate(a,b);
  requireThat(JSON.stringify(canonical({...c,__pwaSync:undefined}))===JSON.stringify(canonical(expected)),
    'PREVIEW_MISMATCH','Herstelvoorbeeld wijkt af van de verwachte union.');
  return [
    {label:'Bestaande historische events',value:a.events.length},
    {label:'Aanvullende events uit back-up',value:added},
    {label:'Dubbele events',value:b.events.length-added},
    {label:'Verloren bestaande events',value:0},
    {label:'Observatiepunten na herstel',value:c.checkpoints.length},
    {label:'Nieuwe conflicten',value:0},
    {label:'Historiedekking',value:'Alleen vastgelegde observaties; wereldwijde volledigheid onbekend'}
  ];
}
