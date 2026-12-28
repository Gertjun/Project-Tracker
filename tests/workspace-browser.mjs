// WP2.2 steps 3 and 4: domain commands through the real shell, Core context and
// IndexedDB. Only the served test copies of js/config.js and js/app.js select
// schema 2; the shipped app stays on schema 1. Synthetic data and GitHub only.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {extname} from 'node:path';
import {APP} from '../js/config.js';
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
const server=createServer(async(req,res)=>{
 const url=new URL(req.url,'http://localhost'),path=url.pathname.startsWith('/Project-Tracker/')?url.pathname.slice(17)||'index.html':'',type=mime[extname(path)];
 if(!type||!/^[-a-zA-Z0-9._/]+$/.test(path)||path.split('/').includes('..'))return res.writeHead(404).end();
 try{const body=served(path,await readFile(path==='js/app.js'?'tests/fixtures/workspace-app.js':path));res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store'}).end(body);}catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const executablePath=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
const browser=await chromium.launch(executablePath?{executablePath}:{channel:'chrome'});
const origin='http://127.0.0.1:'+server.address().port,site=origin+'/Project-Tracker/',password='Synthetic-project-password-42';
const github={owner:'fixture',repo:'data',branch:'main',path:APP.defaultDataPath,token:'synthetic-token-only'};

// Descending identities: the order of entry differs from the stored order.
let serial=0xffffffff;
const id=()=>(serial--).toString(16)+'-0000-4000-8000-000000000000';
const project=(entityId,title)=>({entityType:'project',entityId,action:'create',values:{title,description:'',status:'active',priority:3,archived:false}});
const task=(entityId,projectId,title)=>({entityType:'workItem',entityId,action:'create',values:{projectId,parentId:null,kind:'task',title,status:'todo',archived:false,required:true,acceptanceRequired:true,weight:1,progressMode:'manual',progress:0,orderKey:0}});
const retitle=(entityId,title)=>({entityType:'workItem',entityId,action:'patch',values:{title}});
const command=(...effects)=>({kind:'command',input:{eventId:id(),recordedAt:1000,effects}});
const checkpoint=()=>({kind:'checkpoint',input:{id:id(),observedAt:2000}});

const form=(page,action)=>page.locator('form[data-action='+action+']');
const action=(page,name)=>page.locator('[data-action='+name+']');
const ready=page=>page.locator('#probe-count').waitFor();
async function unlock(page){await form(page,'open').locator('[name=password]').fill(password);await form(page,'open').locator('[type=submit]').click();await ready(page);}
async function reopen(page){await page.reload();await form(page,'open').waitFor();await unlock(page);}
// Every request gets the local maker ID, unless the test sets another one.
// Several requests in one call are offered in the same turn.
const submit=(page,...requests)=>page.evaluate(async requests=>{
 const api=await globalThis.probe.commands();
 return Promise.all(requests.map(r=>api.submit({...r,input:{actorId:api.actorId,...r.input}}).then(x=>x.status,e=>e.code??String(e))));
},requests);
const data=page=>page.evaluate(()=>{const {__pwaSync,...domain}=globalThis.probe.ctx.data;return domain;});
const maker=page=>page.evaluate(async()=>(await globalThis.probe.commands()).actorId);
const count=async page=>{const d=await data(page);return [d.events.length,d.checkpoints.length];};
// The exact stored bytes, read outside Core.
const stored=page=>page.evaluate(name=>new Promise((resolve,reject)=>{
 const open=indexedDB.open(name);open.onerror=()=>reject(open.error);
 open.onsuccess=()=>{const db=open.result,tx=db.transaction([...db.objectStoreNames]),rows=[...db.objectStoreNames].map(n=>tx.objectStore(n).getAll());
  tx.oncomplete=()=>{db.close();resolve(JSON.stringify(rows.map(r=>r.result)));};};
}),'pwa-core-vault:'+APP.storagePrefix);
const view=page=>page.evaluate(async()=>{
 const {inspectWorkspace}=await import('./js/data/workspace.js'),result=inspectWorkspace(globalThis.probe.ctx.data);
 return {status:result.status,titles:result.status==='known'?[...result.state.values()].map(x=>x.fields.title).sort():null};
});
// Abort the next IndexedDB write, as a browser does on a failing disk.
const breakWrite=page=>page.evaluate(()=>{const put=IDBObjectStore.prototype.put;
 IDBObjectStore.prototype.put=function(...args){IDBObjectStore.prototype.put=put;const request=put.apply(this,args);this.transaction.abort();return request;};});
// The number of IndexedDB writes that these requests cause.
const writes=async(page,...requests)=>{
 await page.evaluate(()=>{const put=IDBObjectStore.prototype.put;globalThis.puts=0;globalThis.restorePut=()=>{IDBObjectStore.prototype.put=put;};
  IDBObjectStore.prototype.put=function(...args){globalThis.puts++;return put.apply(this,args);};});
 assert.deepEqual((await submit(page,...requests)).slice(0,1),['committed']);
 return page.evaluate(()=>{globalThis.restorePut();return globalThis.puts;});
};
const setSync=(page,autoSync)=>page.evaluate(async([github,autoSync])=>globalThis.probe.ctx.setDeviceSettings({...await globalThis.probe.ctx.getDeviceSettings(),github,autoSync}),[github,autoSync]);
async function syncNow(page){
 await page.locator('.app-nav-btn[data-screen=settings]').click();await action(page,'settings-page-sync').click();
 await action(page,'settings-sync-now').click();await page.getByText(/Synchronisatie bevestigd/).waitFor();
 await page.locator('.app-nav-btn[data-screen=portfolio]').click();await ready(page);
}
async function device(remote){
 const context=await browser.newContext({viewport:{width:900,height:800}}),errors=[];
 await context.route(url=>!url.href.startsWith(origin+'/'),async route=>{
  const request=route.request(),url=new URL(request.url());
  if(url.origin!=='https://api.github.com'||!url.pathname.startsWith('/repos/fixture/data'))return route.abort();
  const headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'};
  if(request.method()==='OPTIONS')return route.fulfill({status:204,headers});
  const reply=(status,json)=>route.fulfill({status,headers,contentType:'application/json',body:JSON.stringify(json)});
  if(request.method()==='PUT'){
   const body=JSON.parse(request.postData());
   if((body.sha??null)!==(remote.content===null?null:'s'+remote.serial))return reply(409,{});
   remote.content=body.content;remote.puts++;return reply(200,{content:{sha:'s'+(++remote.serial)}});
  }
  if(url.pathname==='/repos/fixture/data')return reply(200,{private:true,default_branch:'main'});
  return remote.content===null?reply(404,{}):reply(200,{sha:'s'+remote.serial,encoding:'base64',content:remote.content});
 });
 const page=await context.newPage();page.setDefaultTimeout(20000);page.on('pageerror',e=>errors.push(e.message));
 await page.goto(site);
 return {context,page,errors};
}
async function create(page){
 const f=form(page,'create');await f.waitFor();await f.locator('[name=password]').fill(password);await f.locator('[name=confirm]').fill(password);await f.locator('[type=submit]').click();
 await form(page,'open').waitFor();await unlock(page);
}
const github0=()=>({content:null,serial:1,puts:0});
try{
 {
  const {context,page,errors}=await device(github0());await create(page);
  // One maker ID and complete registrations, also after closing.
  const actor=await maker(page),p=id(),first=command(project(p,'Eerste project'),task(id(),p,'Eerste taak')),point=checkpoint();
  assert.deepEqual(await submit(page,first,point,first),['committed','committed','repeated']);
  assert.deepEqual(await count(page),[1,1]);
  // A repeat that is refused inside the queue does not write either.
  const twice=command(project(id(),'Tweemaal'));
  assert.equal(await writes(page,command(project(id(),'Eenmaal'))),await writes(page,twice,twice));
  assert.deepEqual(await count(page),[3,1]);
  await page.locator('#btn-lock').click();await page.getByText('Kluis vergrendeld.',{exact:true}).waitFor();await reopen(page);
  assert.equal(await maker(page),actor);
  const bytes=await stored(page);assert.ok(bytes.length>500);assert.ok(!bytes.includes('Eerste')&&!bytes.includes(actor),'stored encrypted');
  assert.deepEqual(await submit(page,first,point),['repeated','repeated']);
  // A refusal leaves the stored record byte for byte the same.
  const changed={...first,input:{...first.input,recordedAt:1001}};
  for(const [request,code] of [
   [command(project(id(),'Goed'),task(id(),id(),'Onbekend project')),'INVALID_REFERENCE'],
   [{...command(project(id(),'Vreemd')),input:{...command(project(id(),'Vreemd')).input,actorId:id()}},'INVALID_MUTATION_ACTOR'],
   [changed,'EVENT_ID_COLLISION'],
   [{...point,input:{...point.input,observedAt:2001}},'CHECKPOINT_ID_COLLISION'],
   [{...command(project(id(),'Veld')),input:{...command(project(id(),'Veld')).input,extra:1}},'INVALID_MUTATION_REQUEST']]){
   assert.deepEqual(await submit(page,request),[code]);
  }
  assert.equal(await stored(page),bytes);assert.deepEqual(await count(page),[3,1]);
  assert.deepEqual(errors,[]);await context.close();
  console.log('PASS: opdrachten bewaard en heropend in IndexedDB; herhalen en weigeren schrijft niets');
 }
 {
  const {context,page,errors}=await device(github0());await create(page);await maker(page);
  // Offered while another write is running: wait, not a storage repair.
  const slow=command(project(id(),'Loopt')),other=command(project(id(),'Wacht'));
  assert.deepEqual(await page.evaluate(async([slow,other])=>{
   const {ctx,commands}=globalThis.probe,api=await commands(),own=r=>({...r,input:{actorId:api.actorId,...r.input}}),result=x=>x.then(y=>y.status,e=>e.code);
   const running=result(api.submit(own(slow)));
   for(let i=0;!ctx.getStorageStatus().busy;i++){if(i>1e5)throw new Error('write never started');await Promise.resolve();}
   return [await result(api.submit(own(other))),await result(api.submit(own(slow))),await running,await result(api.submit(own(other)))];
  },[slow,other]),['WORKSPACE_BUSY','WORKSPACE_BUSY','committed','committed']);
  // A failed write, repaired through the shell. The queued one never started.
  const failed=command(project(id(),'Mislukt'),project(id(),'Hoort erbij')),queued=command(project(id(),'Daarna')),before=await stored(page);
  await breakWrite(page);
  assert.deepEqual(await submit(page,failed,queued),['STORAGE_UNCERTAIN','STORAGE_UNCERTAIN']);
  assert.equal(await stored(page),before);
  await action(page,'retry-storage').click();await page.getByText(/Opslag bevestigd/).waitFor();await action(page,'reveal').click();await ready(page);
  assert.deepEqual(await count(page),[3,0]);
  assert.deepEqual(await submit(page,failed,queued,failed),['repeated','committed','repeated']);
  assert.deepEqual(await count(page),[4,0]);
  // Failed, and the page closed without repair: nothing of it was kept.
  const lost=command(project(id(),'Verloren'),project(id(),'Ook verloren')),kept=await stored(page);
  await breakWrite(page);assert.deepEqual(await submit(page,lost),['STORAGE_UNCERTAIN']);
  await reopen(page);assert.equal(await stored(page),kept);assert.deepEqual(await count(page),[4,0]);
  assert.deepEqual(await submit(page,lost,lost),['committed','repeated']);
  // Stored, but the page closes while the answer is still outstanding.
  const unheard=command(project(id(),'Geen antwoord')),old=await stored(page);
  await page.evaluate(async r=>{
   const api=await globalThis.probe.commands(),put=IDBObjectStore.prototype.put;
   IDBObjectStore.prototype.put=function(...args){IDBObjectStore.prototype.put=put;const request=put.apply(this,args);this.transaction.oncomplete=null;return request;};
   globalThis.answer='outstanding';
   const settle=x=>{globalThis.answer=x;};void api.submit({...r,input:{actorId:api.actorId,...r.input}}).then(settle,settle);
  },unheard);
  for(let i=0;await stored(page)===old;i++){assert.ok(i<200);await page.waitForTimeout(25);}
  await page.waitForTimeout(250);assert.equal(await page.evaluate(()=>globalThis.answer),'outstanding');
  await reopen(page);assert.deepEqual(await submit(page,unheard),['repeated']);assert.deepEqual(await count(page),[6,0]);
  assert.deepEqual(errors,[]);await context.close();
  console.log('PASS: wachten tijdens opslaan; na een mislukte of onbeantwoorde opslag blijft precies één registratie over');
 }
 {
  const remote=github0(),{context,page,errors}=await device(remote);await create(page);await setSync(page,true);
  assert.deepEqual(await submit(page,command(project(id(),'Een')),command(project(id(),'Twee'))),['committed','committed']);
  const uploaded=async n=>{for(let i=0;remote.puts<n;i++){assert.ok(i<100,'no automatic upload');await page.waitForTimeout(100);}await page.waitForFunction(()=>document.querySelector('#probe-input')?.checkVisibility());};
  await uploaded(1);
  // A refusal does not cancel the sync of an earlier command, neither before
  // nor inside the Core queue (Core #96).
  const good=command(project(id(),'Drie'));
  const clash={...good,input:{...good.input,recordedAt:1001}};
  const updates=()=>page.evaluate(()=>globalThis.probe.updates),before=await updates();
  // Inside the queue: offered together, so 'good' is not stored yet.
  assert.deepEqual(await submit(page,good,clash),['committed','EVENT_ID_COLLISION']);assert.equal(await updates(),before+2);
  // Before the queue: 'good' is stored now, so no Core update starts.
  assert.deepEqual(await submit(page,clash),['EVENT_ID_COLLISION']);assert.equal(await updates(),before+2);
  assert.equal(await page.evaluate(()=>globalThis.probe.ctx.update(()=>{throw new Error('refused');}).then(()=>'accepted',e=>e.message)),'refused');
  // Another device uploaded the same data again. That forces a merge, but it
  // brings no news: the screen and typed input stay. Another order in the
  // lists would already redraw it.
  remote.serial++;
  const input=page.locator('#probe-input');await input.fill('Nog niet opgeslagen');await input.blur();
  await page.evaluate(()=>{globalThis.shown=document.querySelector('#probe-input');});
  await uploaded(2);
  assert.equal(await input.inputValue(),'Nog niet opgeslagen');assert.equal(await page.evaluate(()=>globalThis.shown.isConnected),true);
  assert.ok(!Buffer.from(remote.content,'base64').toString().includes('Drie'),'uploaded encrypted');
  assert.deepEqual(errors,[]);await context.close();
  console.log('PASS: synchroniseren zonder nieuws bewaart getypte invoer; een geweigerde opdracht houdt synchronisatie niet tegen');
 }
 {
  // Two devices, one conflict: a command counts completely or not at all.
  const remote=github0(),a=await device(remote);await create(a.page);await setSync(a.page,false);
  const p=id(),t=id();
  assert.deepEqual(await submit(a.page,command(project(p,'Project'),task(t,p,'Taak'))),['committed']);await syncNow(a.page);
  const b=await device(remote);await b.page.locator('details[data-fold=restoreRemote] summary').click();const get=form(b.page,'restoreRemote');
  for(const [k,v] of Object.entries({owner:github.owner,repo:github.repo,token:github.token,password}))await get.locator('[name='+k+']').fill(v);
  await get.locator('[type=submit]').click();await b.page.getByText(/Je kluis is teruggezet/).waitFor();await unlock(b.page);await setSync(b.page,false);
  assert.notEqual(await maker(a.page),await maker(b.page));
  const left=command(retitle(t,'Taak A'),project(id(),'Alleen A')),right=command(retitle(t,'Taak B'),project(id(),'Alleen B'));
  assert.deepEqual(await submit(a.page,left),['committed']);assert.deepEqual(await submit(b.page,right),['committed']);
  await syncNow(a.page);await syncNow(b.page);await syncNow(a.page);
  assert.deepEqual(await data(a.page),await data(b.page));assert.deepEqual(await count(a.page),[3,0]);assert.deepEqual(await view(a.page),{status:'conflict',titles:null});
  const bytes=await stored(a.page);
  assert.deepEqual(await submit(a.page,left,command(project(id(),'Te vroeg'))),['repeated','UNRESOLVED_CONFLICT']);assert.equal(await stored(a.page),bytes);
  const choice={kind:'selection',input:{eventId:id(),recordedAt:3000,reason:'Keuze voor A',selectedEventIds:[left.input.eventId]}};
  assert.deepEqual(await submit(a.page,choice,choice),['committed','repeated']);
  await syncNow(a.page);await syncNow(b.page);
  assert.deepEqual(await data(a.page),await data(b.page));assert.deepEqual(await count(b.page),[4,0]);
  for(const {page} of [a,b])assert.deepEqual(await view(page),{status:'known',titles:['Alleen A','Project','Taak A']});
  assert.deepEqual(await submit(b.page,right),['repeated']);
  assert.deepEqual([...a.errors,...b.errors],[]);await a.context.close();await b.context.close();
  console.log('PASS: twee apparaten met een conflict; elke opdracht telt helemaal mee of helemaal niet');
 }
 {
  // PT-D22: at most 1 s per command with 10,000 simple changes. Includes Core,
  // encryption, IndexedDB and drawing the test screen.
  const {context,page,errors}=await device(github0());await create(page);await maker(page);
  const target='c0000000-0000-4000-8000-000000000005';
  await page.evaluate(async()=>{
   const id=(n,p)=>p+'0000000-0000-4000-8000-'+n.toString(16).padStart(12,'0'),events=[];
   for(let n=1;n<=10000;n++){
    const effect=n<=10?{entityType:'project',entityId:id(n,'b'),action:'create',values:{title:'Project '+n,description:'',status:'active',priority:3,archived:false}}:
     n<=1010?{entityType:'workItem',entityId:id(n-11,'c'),action:'create',values:{projectId:id(1+(n-11)%10,'b'),parentId:null,kind:'task',title:'Taak '+n,status:'todo',archived:false,required:true,acceptanceRequired:true,weight:1,progressMode:'manual',progress:0,orderKey:n}}:
     {entityType:'workItem',entityId:id((n-1011)%1000,'c'),action:'patch',values:n%2?{title:'Versie '+n}:{status:'doing',progress:0.5}};
    events.push({eventId:id(n,'d'),actorId:id(1,'a'),actorSeq:n,parentEventIds:n===1?[]:[id(n-1,'d')],eventVersion:1,recordedAt:1000+n,type:'command',effects:[effect]});
   }
   await globalThis.probe.ctx.update(data=>({...data,events}));
  });
  const timed=async request=>page.evaluate(async r=>{
   const api=await globalThis.probe.commands(),start=performance.now();
   const {status}=await api.submit({...r,input:{actorId:api.actorId,...r.input}});
   return [status,Math.round(performance.now()-start)];
  },request);
  const median=rows=>{assert.ok(rows.every(([status])=>status==='committed'));return rows.map(x=>x[1]).sort((a,b)=>a-b)[rows.length>>1];};
  const changes=[],additions=[];
  for(let n=0;n<5;n++)changes.push(await timed(command(retitle(target,'Snel '+n))));
  for(let n=0;n<5;n++)additions.push(await timed(command(task(id(),'b0000000-0000-4000-8000-000000000001','Nieuw '+n))));
  const observed=[await timed(checkpoint()),await timed(command(retitle(target,'Na meetpunt')))];
  assert.deepEqual(await count(page),[10011,1]);
  console.log('SPEED '+JSON.stringify({changes,additions,observed}));
  assert.ok(median(changes)<=1000,'change within 1 s');assert.ok(median(additions)<=1000,'addition within 1 s');
  assert.deepEqual(errors,[]);await context.close();
  console.log('PASS: een opdracht bij 10.000 eenvoudige wijzigingen blijft binnen 1 seconde');
 }
}finally{await browser.close();await new Promise(r=>server.close(r));}
