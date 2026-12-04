// Future APP adapter: no arbitrary replacement payloads or mutation callbacks.
// Preparation plus explicit guarded Core commit. No active schema-2 wiring.
import {equal,exact,requireThat} from '../data/schema.js';
import {assertCandidate} from '../data/candidate.js';
import {appendCommand} from './commands.js';
import {appendCheckpoint} from '../history/checkpoints.js';
export function assertAppendOnly(before,after){
  assertCandidate(before);assertCandidate(after);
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
