// Isolated PT-D22 adapter. Only the trusted host receives the Core context.
import {assertJsonValue} from "../core/vault-factory.js";
import {HistoryError,requireThat,same,uuid} from '../data/schema.js';
import {withProven} from '../data/workspace.js';
import {prepareWorkspaceMutation,assertExtension} from './mutation-boundary.js';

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
    // A write is always based on the actual revision inside update. The first
    // preparation only counts there when the data is still exactly the same.
    const repeated=Symbol('already stored');
    let prepared=false;
    try{
      ready(ctx);
      requireThat(request?.input?.actorId===actorId,'INVALID_MUTATION_ACTOR','Gebruik het lokale maker-ID.');
      try{assertJsonValue(request);}catch{throw new HistoryError('INVALID_MUTATION_REQUEST','Gebruik alleen geldige JSON-waarden.');}
      const snapshot=structuredClone(request),base=ctx.data,preview=prepareWorkspaceMutation(base,snapshot);
      if(preview.status==='repeated')return {status:'repeated'};
      await withProven(prove=>{prove(base);return ctx.update(before=>{
        const result=same(base,before)?preview:prepareWorkspaceMutation(before,snapshot);
        // Returning the unchanged draft would still commit it in Core.
        if(result.status==='repeated')throw repeated;
        // The preparation validated both; compare them here once more.
        assertExtension(before,result.data);
        prepared=true;prove(result.data);
        return result.data;
      });});
      return {status:'committed'};
    }catch(error){
      if(error===repeated)return {status:'repeated'};
      if(!prepared&&error instanceof HistoryError)throw error;
      throw uncertain();
    }
  }
  return Object.freeze({actorId,submit});
}
