// Future APP adapter: no arbitrary replacement payloads or mutation callbacks.
// Preparation plus explicit guarded Core commit. No active schema-2 wiring.
import {assertJsonValue} from '../core/vault-factory.js';
import {canonical,equal,exact,requireThat} from '../data/schema.js';
import {assertCandidate,assertDraft,inspectDraft} from '../data/candidate.js';
import {nextCommand,appendSelection,appendIndependentCommand} from './commands.js';
import {nextCheckpoint} from '../history/checkpoints.js';
// Exactly these fields per request. A misspelled or unsupported field must not
// be dropped silently: the user would believe that it was recorded.
const inputs={
  command:[['eventId','actorId','recordedAt','effects'],['effectiveDate','reason']],
  independent:[['eventId','actorId','recordedAt','effects'],['reason']],
  selection:[['eventId','actorId','recordedAt','reason','selectedEventIds']],
  checkpoint:[['id','actorId','observedAt']]
};
function assertRequest(data,request,kinds){
  requireThat(exact(request,['kind','input'])&&kinds.includes(request.kind)&&exact(request.input,...inputs[request.kind]),
    'INVALID_MUTATION_REQUEST','Gebruik uitsluitend een ondersteund domeincommando.');
  requireThat(data.schema===2,'INVALID_MUTATION_SCHEMA','Migreer schema 1 expliciet voor domeinmutaties.');
}
// A caller cannot always know whether an interrupted write was stored. Offering
// the same request again is then safe: a registration with this identity and
// exactly this content already exists, so nothing is added. The same identity
// with other content stays a collision.
function findRepeated(data,{kind,input}){
  const asked=input;
  const validateRepeat=()=>{
    try{assertJsonValue(input);}catch{requireThat(false,'INVALID_MUTATION_REQUEST','Gebruik alleen geldige JSON-waarden.');}
  };
  if(kind==='checkpoint'){
    const old=data.checkpoints.find(x=>x.id===input.id);
    if(old)validateRepeat();
    return old&&equal(asked,{id:old.id,actorId:old.actorId,observedAt:old.observedAt})?{checkpoint:structuredClone(old)}:null;
  }
  const old=data.events.find(x=>x.eventId===input.eventId);
  const oldKind=!old?null:old.type==='resolution'?'selection':old.independent===true?'independent':'command';
  if(oldKind!==kind)return null;
  validateRepeat();
  const [required,optional=[]]=inputs[kind];
  const stored=Object.fromEntries([...required,...optional].filter(key=>Object.hasOwn(old,key)).map(key=>[key,old[key]]));
  return equal(asked,stored)?{event:structuredClone(old)}:null;
}
const repeated=(data,found)=>({status:'repeated',data:structuredClone(data),...found});
// Store the order in which a merge leaves the lists. Otherwise the first sync
// without any news looks like a change and redraws the screen (PT-D17).
const byIdentity=key=>(a,b)=>a[key]<b[key]?-1:a[key]>b[key]?1:0;
function mergeOrder(data){
  const {__pwaSync,...domain}=data;
  const next=canonical({...domain,events:[...data.events].sort(byIdentity('eventId')),checkpoints:[...data.checkpoints].sort(byIdentity('id'))});
  return Object.hasOwn(data,'__pwaSync')?{...next,__pwaSync}:next;
}
export function assertAppendOnly(before,after){
  assertCandidate(before);assertCandidate(after);
  assertExtension(before,after);
}
// The same for a vault with an open conflict. Validity of `after` alone never
// shows that history was kept, nor that schema 2 was not replaced by schema 1.
export function assertWorkspaceAppendOnly(before,after){
  requireThat(before?.schema===2&&after?.schema===2,'INVALID_MUTATION_SCHEMA','Domeinmutatie vereist schema 2.');
  assertDraft(before);assertDraft(after);
  assertExtension(before,after);
}
// Only the comparison, for data that has already been validated.
export function assertExtension(before,after){
  requireThat(before.schema===2&&after.schema===2,'INVALID_MUTATION_SCHEMA','Domeinmutatie vereist schema 2.');
  for(const [key,identity] of [['events','eventId'],['checkpoints','id']]){
    const next=new Map(after[key].map(row=>[row[identity],row]));
    requireThat(before[key].every(row=>next.has(row[identity])&&equal(row,next.get(row[identity]))),
      'HISTORY_LOSS','Domeinmutatie mag geen bestaande historie wijzigen of verwijderen.');
  }
  requireThat(equal(before.__pwaSync,after.__pwaSync),'CORE_METADATA_MUTATION','Core-metadata mag niet door een domeincommando worden gewijzigd.');
}
// Returns status 'prepared' with exactly one added registration, or 'repeated'
// with unchanged data when this exact request was already stored.
export function prepareDomainMutation(data,request){
  assertRequest(data,request,['command','checkpoint']);
  const before=inspectDraft(data);
  assertKnown(before.projection);
  const found=findRepeated(data,request);
  if(found)return repeated(data,found);
  return addToKnown(data,before,request);
}
const assertKnown=projection=>requireThat(projection.status==='known','UNRESOLVED_CONFLICT','Los het conflict op voordat een registratie wordt toegevoegd.');
// `before` is the inspection of exactly this data by the caller. The complete
// result is validated once, in the form in which it will be stored.
function addToKnown(data,before,request){
  const event=request.kind==='command',added=event?nextCommand(data,before,request.input):{checkpoint:nextCheckpoint(data,before,request.input)};
  const result={status:'prepared',...structuredClone(added),data:mergeOrder({...data,
    events:event?[...data.events,added.event]:data.events,checkpoints:event?data.checkpoints:[...data.checkpoints,added.checkpoint]})};
  assertCandidate(result.data);assertExtension(data,result.data);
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
    if(prepared.status==='prepared')await vault.commitDataUpdate(handle,prepared.data);
    return prepared;
  }finally{vault.cancelDataUpdate(handle);}
}

// Only isolated workspace fixtures use this route while phase 2 is open.
export function prepareWorkspaceMutation(data,request){
  assertRequest(data,request,['command','checkpoint','selection','independent']);
  const before=inspectDraft(data),found=findRepeated(data,request);
  if(found)return repeated(data,found);
  if(['command','checkpoint'].includes(request.kind)){assertKnown(before.projection);return addToKnown(data,before,request);}
  requireThat(before.projection.status==='conflict','INVALID_RESOLUTION_TARGET','Geen geobserveerd conflict.');
  const added=request.kind==='selection'?appendSelection(data,request.input):appendIndependentCommand(data,request.input);
  const result={status:'prepared',...added,data:mergeOrder(added.data)};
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
    if(prepared.status==='prepared')await vault.commitDataUpdate(handle,prepared.data);
    return prepared;
  }finally{vault.cancelDataUpdate(handle);}
}
