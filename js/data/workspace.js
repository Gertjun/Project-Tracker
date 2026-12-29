// Isolated schema-2 workspace contract for encrypted integration fixtures.
// Accept only fully validated supported conflicts. Unsupported histories and
// corruption still fail closed. NOT connected to APP or a production vault.
import {validatePayload as validateFoundation,RESTORE_ADDS,RESTORE_NOTHING_NEW} from './foundation.js';
import {assertDraft,migrateCandidate,unionCandidate} from './candidate.js';
import {equal,requireThat,same} from './schema.js';
// Full inspection is the only supported read boundary for schema-2 clients.
// A first-conflict projection alone does not establish a safe read subset.
export function inspectWorkspace(data){return assertDraft(data);}
// Core offers the same content for validation several times during one write.
// Exactly that content, compared value by value, needs no second replay. Only
// the command adapter adds what it has just validated itself, and only for as
// long as its write runs: nothing of the vault may stay behind after that.
const proven=new Set();
export async function withProven(run){
  const own=new Set();
  try{return await run(data=>{own.add(data);proven.add(data);});}
  finally{for(const data of own)proven.delete(data);}
}
const isProven=data=>{for(const known of proven)if(same(known,data))return true;return false;};
export function validateWorkspace(data){
  try{if(validateFoundation(data)||isProven(data))return true;assertDraft(data);return true;}catch{return false;}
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
  const added=b.events.filter(e=>!old.has(e.eventId)).length,newPoints=c.checkpoints.length-a.checkpoints.length;
  const domain=structuredClone(c);delete domain.__pwaSync;
  requireThat(equal(domain,expected.data),'PREVIEW_MISMATCH','Herstelvoorbeeld wijkt af van volledige historie-union.');
  const result=expected.projection;
  return [
    {label:'Wat samenvoegen doet',value:added||newPoints?RESTORE_ADDS:RESTORE_NOTHING_NEW},
    {label:'Wijzigingen in deze kluis',value:a.events.length},
    {label:'Nieuwe wijzigingen uit de back-up',value:added},
    {label:'Wijzigingen die je al had',value:b.events.length-added},
    {label:'Wijzigingen die verdwijnen',value:0},
    {label:'Nieuwe meetpunten uit de back-up',value:newPoints},
    {label:'Conflicten waarover je een keuze maakt',value:result.status==='conflict'?result.conflicts.length:0},
    {label:'Onderdelen die op die keuze wachten',value:result.status==='conflict'?result.unknownEntityIds.length:0},
    {label:'Volledigheid',value:'Telt alleen deze kluis en deze back-up. Een ander apparaat kan meer wijzigingen hebben.'}
  ];
}
