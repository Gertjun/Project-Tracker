// Shared harness for the schema-2 browser tests: the real shell, Core and
// IndexedDB. Only the served test copies of js/config.js and js/app.js select
// schema 2; the shipped app stays on schema 1. Synthetic data and GitHub only.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {extname} from 'node:path';
import {APP} from '../../js/config.js';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE);
const mime={'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.svg':'image/svg+xml'};
const syncDelay=3000;
function served(path,bytes){
 if(path!=='js/config.js')return bytes;
 let text=bytes.toString('utf8');
 for(const [from,to] of [
  ["import { validatePayload, reconcilePayload, summarizeRestore } from './data/foundation.js';","import { validateWorkspace as validatePayload, reconcileWorkspace as reconcilePayload, summarizeWorkspaceRestore as summarizeRestore } from './data/workspace.js';"],
  ['syncDelaySeconds: 20,','syncDelaySeconds: '+syncDelay/1000+',']]){
  if(text.split(from).length!==2)throw new Error('Niet gevonden in js/config.js: '+from);
  text=text.replace(from,to);
 }
 return Buffer.from(text);
}
let instrument=(_path,body)=>body;
export function instrumentApp(transform){instrument=transform;}
const server=createServer(async(req,res)=>{
 const url=new URL(req.url,'http://localhost'),path=url.pathname.startsWith('/Project-Tracker/')?url.pathname.slice(17)||'index.html':'',type=mime[extname(path)];
 if(!type||!/^[-a-zA-Z0-9._/]+$/.test(path)||path.split('/').includes('..'))return res.writeHead(404).end();
 try{const body=served(path,await readFile(path==='js/app.js'?'tests/fixtures/workspace-app.js':path));res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store'}).end(instrument(path,body));}catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const executablePath=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
const browser=await chromium.launch(executablePath?{executablePath}:{channel:'chrome'});
// localhost, because a passkey does not work on an IP address.
const origin='http://localhost:'+server.address().port,site=origin+'/Project-Tracker/';
export const password='Synthetic-project-password-42';
export const github={owner:'fixture',repo:'data',branch:'main',path:APP.defaultDataPath,token:'synthetic-token-only'};

// Descending identities: the order of entry differs from the stored order.
let serial=0xffffffff;
export const id=()=>(serial--).toString(16)+'-0000-4000-8000-000000000000';
export const project=(entityId,title)=>({entityType:'project',entityId,action:'create',values:{title,description:'',status:'active',priority:3,archived:false}});
export const task=(entityId,projectId,title)=>({entityType:'workItem',entityId,action:'create',values:{projectId,parentId:null,kind:'task',title,status:'todo',archived:false,required:true,acceptanceRequired:true,weight:1,progressMode:'manual',progress:0,orderKey:0}});
export const retitle=(entityId,title)=>({entityType:'workItem',entityId,action:'patch',values:{title}});
export const command=(...effects)=>({kind:'command',input:{eventId:id(),recordedAt:1000,effects}});
export const checkpoint=()=>({kind:'checkpoint',input:{id:id(),observedAt:2000}});

export const form=(page,action)=>page.locator('form[data-action='+action+']');
export const action=(page,name)=>page.locator('[data-action='+name+']');
export const ready=page=>page.locator('#probe-count').waitFor();
export async function unlock(page,secret=password){await form(page,'open').locator('[name=password]').fill(secret);await form(page,'open').locator('[type=submit]').click();await ready(page);}
export async function reopen(page){await page.reload();await form(page,'open').waitFor();await unlock(page);}
// Every request gets the local maker ID, unless the test sets another one.
// Several requests in one call are offered in the same turn.
export const submit=(page,...requests)=>page.evaluate(async requests=>{
 const api=await globalThis.probe.commands();
 return Promise.all(requests.map(r=>api.submit({...r,input:{actorId:api.actorId,...r.input}}).then(x=>x.status,e=>e.code??String(e))));
},requests);
export const data=page=>page.evaluate(()=>{const {__pwaSync,...domain}=globalThis.probe.ctx.data;return domain;});
export const maker=page=>page.evaluate(async()=>(await globalThis.probe.commands()).actorId);
export const count=async page=>{const d=await data(page);return [d.events.length,d.checkpoints.length];};
// The exact stored bytes, read outside Core.
export const stored=page=>page.evaluate(name=>new Promise((resolve,reject)=>{
 const open=indexedDB.open(name);open.onerror=()=>reject(open.error);
 open.onsuccess=()=>{const db=open.result,tx=db.transaction([...db.objectStoreNames]),rows=[...db.objectStoreNames].map(n=>tx.objectStore(n).getAll());
  tx.oncomplete=()=>{db.close();resolve(JSON.stringify(rows.map(r=>r.result)));};};
}),'pwa-core-vault:'+APP.storagePrefix);
export const view=page=>page.evaluate(async()=>{
 const {inspectWorkspace}=await import('./js/data/workspace.js'),result=inspectWorkspace(globalThis.probe.ctx.data);
 return {status:result.status,titles:result.status==='known'?[...result.state.values()].map(x=>x.fields.title).sort():null};
});
// Abort the next IndexedDB write, as a browser does on a failing disk.
export const breakWrite=page=>page.evaluate(()=>{const put=IDBObjectStore.prototype.put;
 IDBObjectStore.prototype.put=function(...args){IDBObjectStore.prototype.put=put;const request=put.apply(this,args);this.transaction.abort();return request;};});
// The number of IndexedDB writes that these requests cause.
export const writes=async(page,...requests)=>{
 await page.evaluate(()=>{const put=IDBObjectStore.prototype.put;globalThis.puts=0;globalThis.restorePut=()=>{IDBObjectStore.prototype.put=put;};
  IDBObjectStore.prototype.put=function(...args){globalThis.puts++;return put.apply(this,args);};});
 assert.deepEqual((await submit(page,...requests)).slice(0,1),['committed']);
 return page.evaluate(()=>{globalThis.restorePut();return globalThis.puts;});
};
export const setSync=(page,autoSync)=>page.evaluate(async([github,autoSync])=>globalThis.probe.ctx.setDeviceSettings({...await globalThis.probe.ctx.getDeviceSettings(),github,autoSync}),[github,autoSync]);
export async function syncNow(page){
 await page.locator('.app-nav-btn[data-screen=settings]').click();await action(page,'settings-page-sync').click();
 await action(page,'settings-sync-now').click();await page.getByText(/Synchronisatie bevestigd/).waitFor();
 await page.locator('.app-nav-btn[data-screen=portfolio]').click();await ready(page);
}
export async function device(remote,hash='',storageState){
 const context=await browser.newContext({storageState,viewport:{width:900,height:800}}),errors=[];
 await context.route(url=>!url.href.startsWith(origin+'/'),async route=>{
  const request=route.request(),url=new URL(request.url());
  if(url.origin!=='https://api.github.com'||!url.pathname.startsWith('/repos/fixture/data'))return route.abort();
  const headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'};
  if(request.method()==='OPTIONS')return route.fulfill({status:204,headers});
  const reply=(status,json)=>route.fulfill({status,headers,contentType:'application/json',body:JSON.stringify(json)});
  if(await remote.intercept?.({request,url,reply,route}))return;
  if(request.method()==='PUT'){
   const body=JSON.parse(request.postData());
   if((body.sha??null)!==(remote.content===null?null:'s'+remote.serial))return reply(409,{});
   remote.content=body.content;remote.puts++;return reply(200,{content:{sha:'s'+(++remote.serial)}});
  }
  if(url.pathname==='/repos/fixture/data')return reply(200,{private:true,default_branch:'main'});
  return remote.content===null?reply(404,{}):reply(200,{sha:'s'+remote.serial,encoding:'base64',content:remote.content});
 });
 const page=await context.newPage();page.setDefaultTimeout(20000);page.on('pageerror',e=>errors.push(e.message));
 await page.goto(site+hash);
 return {context,page,errors};
}
export async function create(page){
 const f=form(page,'create');await f.waitFor();await f.locator('[name=password]').fill(password);await f.locator('[name=confirm]').fill(password);await f.locator('[type=submit]').click();
 await form(page,'open').waitFor();await unlock(page);
}
// A second device that fetches the vault from the imitated GitHub.
export async function second(remote){
 const b=await device(remote);await link(b.page);return b;
}
export async function link(page){
 await page.locator('details[data-fold=restoreRemote] summary').click();const get=form(page,'restoreRemote');
 for(const [k,v] of Object.entries({owner:github.owner,repo:github.repo,token:github.token,password}))await get.locator('[name='+k+']').fill(v);
 await get.locator('[type=submit]').click();await page.getByText(/Je kluis is teruggezet/).waitFor();await unlock(page);await setSync(page,false);
}
export const github0=()=>({content:null,serial:1,puts:0});
export async function close(){await browser.close();await new Promise(r=>server.close(r));}

export const go=async(page,screen)=>page.locator('.app-nav-btn[data-screen='+screen+']').click();
export const settings=async(page,name)=>{await go(page,'settings');await action(page,'settings-page-'+name).click();};
export const reveal=async page=>{await action(page,'reveal').click();if(!await page.locator('#probe-count').isVisible())await go(page,'portfolio');await ready(page);};
export const known=async(page,...titles)=>assert.deepEqual(await view(page),{status:'known',titles});
export async function backup(page){
 await settings(page,'backup');
 const [file]=await Promise.all([page.waitForEvent('download'),action(page,'save-backup').click()]);
 const bytes=await readFile(await file.path());await reveal(page);return bytes;
}
export async function offer(page,buffer,secret=password){
 await settings(page,'backup');await action(page,'backup-restore').click();const f=form(page,'prepare-restore-preview');
 await f.locator('[name=restoreFile]').setInputFiles({name:'b.json',mimeType:'application/json',buffer});
 await f.locator('[name=restorePassword]').fill(secret);await f.locator('[type=submit]').click();
}
