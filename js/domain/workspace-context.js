// Isolated PT-D22 adapter. Only the trusted host receives the Core context.
import {assertJsonValue} from "../core/vault-factory.js";
import {HistoryError,requireThat,uuid} from '../data/schema.js';
import {prepareWorkspaceMutation,assertWorkspaceAppendOnly} from './mutation-boundary.js';

function maker(settings){
  if(!Object.hasOwn(settings,'workspaceActorId'))return null;
  requireThat(uuid(settings.workspaceActorId),'INVALID_MUTATION_ACTOR','Het opgeslagen maker-ID is ongeldig.');
  return settings.workspaceActorId;
}
function uncertain(){
  return new HistoryError('STORAGE_UNCERTAIN',
    'Het is onzeker of de opdracht is opgeslagen. Probeer eerst de opslag opnieuw. Herhaal daarna dezelfde opdracht met dezelfde ID.');
}
function ready(ctx){
  const status=ctx.getStorageStatus();
  if(status.busy&&!status.closed&&!status.blocked)throw new HistoryError('WORKSPACE_BUSY',
    'De werkruimte is nog bezig. Wacht tot de vorige bewerking klaar is en probeer het opnieuw.');
  if(status.pending||status.blocked||status.closed)throw uncertain();
}

// Initialize separately from submissions. Concurrent opens must keep the first ID.
export async function openWorkspaceCommands(ctx){
  let actorId;
  try{
    ready(ctx);
    requireThat(ctx.data?.schema===2,'INVALID_MUTATION_SCHEMA','Domeinopdrachten vereisen schema 2.');
    actorId=maker(await ctx.getAppDeviceSettings());
    if(!actorId){
      const settings=await ctx.updateAppDeviceSettings(current=>
        maker(current)?current:{...current,workspaceActorId:crypto.randomUUID()});
      actorId=maker(settings);
      requireThat(actorId,'INVALID_MUTATION_ACTOR','Het maker-ID ontbreekt.');
    }
  }catch(error){
    if(error instanceof HistoryError)throw error;
    throw new HistoryError('WORKSPACE_UNAVAILABLE','Controleer de opslag en open de werkruimte opnieuw.');
  }
  async function submit(request){
    // Avoid starting a Core mutation for known refusals and repetitions.
    // Always prepare a new write against the actual revision inside update.
    const repeated=Symbol('already stored');
    let prepared=false;
    try{
      ready(ctx);
      requireThat(request?.input?.actorId===actorId,'INVALID_MUTATION_ACTOR','Gebruik het lokale maker-ID.');
      try{assertJsonValue(request);}catch{throw new HistoryError('INVALID_MUTATION_REQUEST','Gebruik alleen geldige JSON-waarden.');}
      const preview=prepareWorkspaceMutation(ctx.data,request);
      if(preview.status==='repeated')return {status:'repeated'};
      const snapshot=structuredClone(request);
      await ctx.update(before=>{
        const result=prepareWorkspaceMutation(before,snapshot);
        // Returning the unchanged draft would still commit it in Core.
        if(result.status==='repeated')throw repeated;
        assertWorkspaceAppendOnly(before,result.data);
        prepared=true;
        return result.data;
      });
      return {status:'committed'};
    }catch(error){
      if(error===repeated)return {status:'repeated'};
      if(!prepared&&error instanceof HistoryError)throw error;
      throw uncertain();
    }
  }
  return Object.freeze({actorId,submit});
}
