// Isolated schema-2 workspace contract for encrypted integration fixtures.
// Accept only fully validated supported conflicts. Unsupported histories and
// corruption still fail closed. NOT connected to APP or a production vault.
import {validatePayload as validateFoundation} from './foundation.js';
import {assertDraft,migrateCandidate,unionCandidate} from './candidate.js';
import {equal,requireThat} from './schema.js';
// Full inspection is the only supported read boundary for schema-2 clients.
// A first-conflict projection alone does not establish a safe read subset.
export function inspectWorkspace(data){return assertDraft(data);}
export function validateWorkspace(data){
  try{if(validateFoundation(data))return true;assertDraft(data);return true;}catch{return false;}
}
export function migrateWorkspace(data){
  if(validateFoundation(data))return migrateCandidate(data);
  assertDraft(data);return structuredClone(data);
}
export function mergeWorkspace(local,remote){
  return unionCandidate(local,remote).data;
}
export function reconcileWorkspace(current,incoming,{operation}={}){
  requireThat(['restore','download','force'].includes(operation),'INVALID_OPERATION','Onbekende reconciliatieoperatie.');
  return mergeWorkspace(current,incoming);
}
export function summarizeWorkspaceRestore(current,incoming,candidate){
  const a=migrateWorkspace(current),b=migrateWorkspace(incoming),c=migrateWorkspace(candidate);
  const expected=unionCandidate(a,b),old=new Set(a.events.map(e=>e.eventId));
  const added=b.events.filter(e=>!old.has(e.eventId)).length;
  const domain=structuredClone(c);delete domain.__pwaSync;
  requireThat(equal(domain,expected.data),'PREVIEW_MISMATCH','Herstelvoorbeeld wijkt af van volledige historie-union.');
  const result=expected.projection;
  return [
    {label:'Bestaande historische events',value:a.events.length},
    {label:'Aanvullende events uit back-up',value:added},
    {label:'Dubbele events',value:b.events.length-added},
    {label:'Verloren bestaande events',value:0},
    {label:'Observatiepunten na herstel',value:c.checkpoints.length},
    {label:'Conflictgroepen na herstel',value:result.status==='conflict'?result.conflicts.length:0},
    {label:'Afgeschermde entiteiten',value:result.status==='conflict'?result.unknownEntityIds.length:0},
    {label:'Historiedekking',value:'Alleen vastgelegde observaties; wereldwijde volledigheid onbekend'}
  ];
}
