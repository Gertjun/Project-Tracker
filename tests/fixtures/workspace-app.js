// Test copy of js/app.js, served only by tests/workspace-browser.mjs: the real
// shell and Core with the isolated schema-2 workspace. Never part of the app.
import {h} from './core/dom.js';
import {emptyDomain,SCHEMA} from './data/schema.js';
import {migrateWorkspace,mergeWorkspace} from './data/workspace.js';
import {openWorkspaceCommands} from './domain/workspace-context.js';

// Trusted test host. A screen would only receive the result of commands().
const probe=globalThis.probe={ctx:null,commands:async()=>{
  const ctx=probe.ctx;
  if(probe.owner!==ctx){probe.api=await openWorkspaceCommands(ctx);probe.owner=ctx;}
  return probe.api;
}};
export const app={
  screens:[{id:'portfolio',label:'Portfolio',icon:'overview'}],
  schemaVersion:SCHEMA,initialData:emptyDomain,migrate:migrateWorkspace,merge:mergeWorkspace,
  render(root,ctx){
    probe.ctx=ctx;
    root.replaceChildren(h('p',{id:'probe-count'},'Registraties: '+(ctx.data.events.length+ctx.data.checkpoints.length)),
      h('input',{id:'probe-input','aria-label':'Proefinvoer'}));
  }
};
