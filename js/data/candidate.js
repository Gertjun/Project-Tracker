// Isolated phase-2 data boundary. NOT wired to APP yet.
// Conflicting histories are retained by a separate draft union but may not be
// installed until complete conflict validation and resolution are implemented.
import {validatePayload as validateFoundation} from './foundation.js';
import {emptyDomain,assertDomainEnvelope,canonical,requireThat} from './schema.js';
import {unionEvents,indexEvents} from '../history/causality.js';
import {projectHistory} from '../history/resolution.js';
import {assertHistoricalRecords} from '../domain/historical-records.js';
import {assertCheckpoints,unionCheckpoints} from '../history/checkpoints.js';
export function assertCandidate(data){
  assertDomainEnvelope(data);
  assertHistoricalRecords(data.events);
  const result=projectHistory(data.events);
  requireThat(result.status==='known','UNRESOLVED_CONFLICT','Volledige conflictvalidatie is nog niet beschikbaar.');
  assertCheckpoints(data.events,data.checkpoints);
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
export function unionCandidate(local,remote){
  const a=migrateCandidate(local),b=migrateCandidate(remote);
  const events=unionEvents(a.events,b.events),checkpoints=unionCheckpoints(events,a.checkpoints,b.checkpoints);
  const data={...emptyDomain(),events,checkpoints};
  const projection=projectHistory(events);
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
