// Future APP adapter: no arbitrary replacement payloads or mutation callbacks.
// Preparation plus explicit guarded Core commit. No active schema-2 wiring.
import {equal,exact,requireThat} from '../data/schema.js';
import {assertCandidate,assertDraft} from '../data/candidate.js';
import {appendCommand,appendSelection,appendIndependentCommand} from './commands.js';
import {appendCheckpoint} from '../history/checkpoints.js';
export function assertAppendOnly(before,after){
  assertCandidate(before);assertCandidate(after);
  assertExtension(before,after);
}
function assertExtension(before,after){
  requireThat(before.schema===2&&after.schema===2,'INVALID_MUTATION_SCHEMA','Domeinmutatie vereist schema 2.');
  for(const [key,identity] of [['events','eventId'],['checkpoints','id']]){
    const next=new Map(after[key].map(row=>[row[identity],row]));
    requireThat(before[key].every(row=>next.has(row[identity])&&equal(row,next.get(row[identity]))),
      'HISTORY_LOSS','Domeinmutatie mag geen bestaande historie wijzigen of verwijderen.');
  }
  requireThat(equal(before.__pwaSync,after.__pwaSync),'CORE_METADATA_MUTATION','Core-metadata mag niet door een domeincommando worden gewijzigd.');
}
export function prepareDomainMutation(data,request){
  requireThat(exact(request,['kind','input'])&&['command','checkpoint'].includes(request.kind),
    'INVALID_MUTATION_REQUEST','Gebruik uitsluitend een ondersteund domeincommando.');
  requireThat(data.schema===2,'INVALID_MUTATION_SCHEMA','Migreer schema 1 expliciet voor domeinmutaties.');
  assertCandidate(data);
  const result=request.kind==='command'?appendCommand(data,request.input):appendCheckpoint(data,request.input);
  assertAppendOnly(data,result.data);
  requireThat(result.data.events.length===data.events.length+(request.kind==='command'?1:0)&&
    result.data.checkpoints.length===data.checkpoints.length+(request.kind==='checkpoint'?1:0),
    'INVALID_MUTATION_COUNT','Mutatie moet precies één registratie toevoegen.');
  return result;
}

export async function commitDomainMutation(vault,request){
  const handle=vault.beginDataUpdate();
  try{
    requireThat(request?.input?.actorId===vault.getDeviceId(),'INVALID_MUTATION_ACTOR','Gebruik de actuele lokale actoridentiteit.');
    const prepared=prepareDomainMutation(handle.data,request);
    await vault.commitDataUpdate(handle,prepared.data);
    return prepared;
  }finally{vault.cancelDataUpdate(handle);}
}

// Only isolated workspace fixtures use this route while phase 2 is open.
export function prepareWorkspaceMutation(data,request){
  requireThat(exact(request,['kind','input'])&&['command','checkpoint','selection','independent'].includes(request.kind),
    'INVALID_MUTATION_REQUEST','Gebruik uitsluitend een ondersteund domeincommando.');
  requireThat(data.schema===2,'INVALID_MUTATION_SCHEMA','Migreer schema 1 expliciet voor domeinmutaties.');
  const before=assertDraft(data);
  if(['command','checkpoint'].includes(request.kind))return prepareDomainMutation(data,request);
  requireThat(before.status==='conflict','INVALID_RESOLUTION_TARGET','Geen geobserveerd conflict.');
  const result=request.kind==='selection'?appendSelection(data,request.input):appendIndependentCommand(data,request.input);
  assertDraft(result.data);assertExtension(data,result.data);
  requireThat(result.data.events.length===data.events.length+1&&result.data.checkpoints.length===data.checkpoints.length,
    'INVALID_MUTATION_COUNT','Mutatie moet precies één registratie toevoegen.');
  return result;
}
export async function commitWorkspaceMutation(vault,request){
  const handle=vault.beginDataUpdate();
  try{
    requireThat(request?.input?.actorId===vault.getDeviceId(),'INVALID_MUTATION_ACTOR','Gebruik de actuele lokale actoridentiteit.');
    const prepared=prepareWorkspaceMutation(handle.data,request);
    await vault.commitDataUpdate(handle,prepared.data);
    return prepared;
  }finally{vault.cancelDataUpdate(handle);}
}
