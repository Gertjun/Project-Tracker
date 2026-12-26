// The shipped configuration: Core 1.12.1 with the vault in IndexedDB.
// Schema 1 is still empty, so device settings and the sync administration
// prove that something was really stored. Synthetic data and GitHub only.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {extname,join} from 'node:path';
import {APP} from '../js/config.js';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE);
const oldRoot=process.env.PT_LOCALSTORAGE_ROOT;
assert.ok(oldRoot,'Check out the exact last localStorage version (0.1.2).');
assert.equal(APP.vaultStorageBackend,'indexedDB');
const mime={'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.svg':'image/svg+xml'};
let root='.';
const server=createServer(async(req,res)=>{
 const url=new URL(req.url,'http://localhost');
 if(url.pathname==='/blank/')return res.writeHead(200,{'Content-Type':'text/html'}).end('<!doctype html><title>blank</title>');
 const path=url.pathname.startsWith('/Project-Tracker/')?url.pathname.slice(17)||'index.html':'',type=mime[extname(path)];
 if(!type||!/^[-a-zA-Z0-9._/]+$/.test(path)||path.split('/').includes('..'))return res.writeHead(404).end();
 try{const body=await readFile(join(root,path));res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store'}).end(body);}catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const executablePath=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
const browser=await chromium.launch(executablePath?{executablePath}:{channel:'chrome'});
const origin='http://127.0.0.1:'+server.address().port,site=origin+'/Project-Tracker/',password='Synthetic-project-password-42';
const form=(page,action)=>page.locator('form[data-action='+action+']');
const go=(page,screen)=>page.locator('.app-nav-btn[data-screen='+screen+']').click();
const settings=async(page,id)=>{await go(page,'settings');await page.locator('[data-action=settings-page-'+id+']').click();};
const marker=page=>page.evaluate(k=>localStorage.getItem(k),APP.storagePrefix+':vault');
const width=page=>page.evaluate(()=>document.documentElement.scrollWidth);
const data=page=>page.evaluate(()=>globalThis.appContext.data);
const autoLock=page=>page.evaluate(async()=>(await globalThis.appContext.getDeviceSettings()).autoLockMinutes);
const setAutoLock=(page,minutes)=>page.evaluate(async minutes=>globalThis.appContext.setDeviceSettings({...await globalThis.appContext.getDeviceSettings(),autoLockMinutes:minutes}),minutes);
const home=page=>page.getByText('Nog geen projecten',{exact:true}).waitFor();
const lock=async page=>{await page.locator('#btn-lock').click();await page.getByText('Kluis vergrendeld.',{exact:true}).waitFor();};
// Observe the real app context by wrapping render in the page; the shipped
// runtime has no test hook.
async function unlock(page,secret=password){
 await form(page,'open').waitFor();
 await page.evaluate(async()=>{const {app}=await import('./js/app.js');if(globalThis.observed)return;globalThis.observed=true;
  const render=app.render;app.render=(node,ctx)=>{globalThis.appContext=ctx;return render(node,ctx);};});
 await form(page,'open').locator('[name=password]').fill(secret);await form(page,'open').locator('[type=submit]').click();
}
async function create(page){
 const f=form(page,'create');await f.waitFor();await f.locator('[name=password]').fill(password);await f.locator('[name=confirm]').fill(password);
 await f.locator('[type=submit]').click();await unlock(page);await home(page);
}
async function session(viewport={width:390,height:844}){
 const context=await browser.newContext({viewport,acceptDownloads:true}),outside=[],errors=[],remote={content:null,serial:1,gets:0};
 await context.route(url=>!url.href.startsWith(origin+'/'),async route=>{
  const request=route.request(),url=new URL(request.url());outside.push(url.href);
  if(url.origin!=='https://api.github.com')return route.abort();
  const headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'};
  if(request.method()==='OPTIONS')return route.fulfill({status:204,headers});
  const reply=(code,json)=>route.fulfill({status:code,headers,contentType:'application/json',body:JSON.stringify(json)});
  if(request.method()==='PUT'){remote.path=url.pathname;remote.content=JSON.parse(request.postData()).content;return reply(200,{content:{sha:'s'+(++remote.serial)}});}
  if(url.pathname==='/repos/fixture/data')return reply(200,{private:true,default_branch:'main'});
  remote.gets++;return remote.content===null?reply(404,{}):reply(200,{sha:'s'+remote.serial,encoding:'base64',content:remote.content});
 });
 const page=await context.newPage();page.setDefaultTimeout(20000);page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 return {context,page,remote,outside,errors};
}
try{
 {
  const {context,page,remote,outside,errors}=await session({width:320,height:640});
  await page.goto(site);await form(page,'create').waitFor();assert.equal(await width(page),320);await create(page);
  const reference=JSON.parse(await marker(page));assert.ok(!('ct' in reference)&&reference.backend,'localStorage holds only the reference');
  for(const [id,title] of [['planning','Nog geen planning'],['actions','Nog geen acties'],['analysis','Nog geen analysegegevens']]){
   await go(page,id);await page.getByText(title,{exact:true}).waitFor();assert.equal(await width(page),320);
  }
  await go(page,'portfolio');await page.getByRole('combobox',{name:'Thema'}).selectOption('black');
  assert.equal(await page.evaluate(()=>globalThis.appContext.update(()=>({schema:1,items:[]})).then(()=>'accepted',()=>'refused')),'refused');
  assert.equal((await data(page)).appId,'project-tracker');
  await setAutoLock(page,12);
  assert.ok((await page.evaluate(()=>caches.keys())).includes('shell:/Project-Tracker/:'+APP.version));
  await lock(page);await context.setOffline(true);await page.reload();
  await unlock(page,'Wrong password entirely');await page.getByText('Het wachtwoord is onjuist.').waitFor();assert.equal(await page.locator('#app-root').count(),0);
  await page.reload();await unlock(page);await home(page);
  assert.equal(await autoLock(page),12);assert.equal(await page.locator('html').getAttribute('data-pwa-theme'),'black');
  await context.setOffline(false);assert.deepEqual(outside,[]);
  console.log('PASS: nieuwe kluis in IndexedDB, schermen op 320 px, vreemde gegevens geweigerd, offline heropenen');
  // Encrypted backup, with the preview that this app switches on.
  await settings(page,'backup');
  const [saved]=await Promise.all([page.waitForEvent('download'),page.locator('[data-action=save-backup]').click()]);
  const backup=await readFile(await saved.path());assert.doesNotMatch(backup.toString(),/foundation/);
  await page.locator('[data-action=reveal]').click();await home(page);
  await settings(page,'backup');await page.locator('[data-action=backup-restore]').click();
  const restore=form(page,'prepare-restore-preview');await restore.locator('[name=restoreFile]').setInputFiles({name:'b.json',mimeType:'application/json',buffer:backup});
  await restore.locator('[name=restorePassword]').fill(password);await restore.locator('[type=submit]').click();
  await page.getByText('Lege foundation; historie nog niet actief').waitFor();await page.locator('[data-action=confirm-restore-preview]').click();
  await page.getByText('Back-up lokaal samengevoegd.').waitFor();await home(page);assert.equal(await autoLock(page),12);
  console.log('PASS: versleutelde back-up bewaren, voorbeeld bekijken en samenvoegen');
  // Sync through the shell, then a second, empty device from GitHub.
  await settings(page,'sync');await page.locator('[data-action=settings-sync-connection]').click();const link=form(page,'connection-settings');
  assert.equal(await link.locator('[name=path]').inputValue(),APP.defaultDataPath);
  for(const [k,v] of Object.entries({owner:'fixture',repo:'data',token:'synthetic-token-only'}))await link.locator('[name='+k+']').fill(v);
  await link.locator('[type=submit]').click();await page.getByText(/Verbinding opgeslagen/).waitFor();
  await page.locator('[data-action=sync-now]').click();await page.getByText(/Synchronisatie bevestigd/).waitFor();
  assert.ok(remote.path.endsWith(APP.defaultDataPath));assert.doesNotMatch(Buffer.from(remote.content,'base64').toString(),/foundation|synthetic-token/);
  const other=await session();other.remote.content=remote.content;await other.page.goto(site);
  await other.page.locator('details[data-fold=restoreRemote] summary').click();const get=form(other.page,'restoreRemote');
  for(const [k,v] of Object.entries({owner:'fixture',repo:'data',token:'synthetic-token-only',password}))await get.locator('[name='+k+']').fill(v);
  await get.locator('[type=submit]').click();await other.page.getByText(/Je kluis is teruggezet/).waitFor();await unlock(other.page);await home(other.page);
  assert.equal((await data(other.page)).appId,'project-tracker');
  assert.ok([...outside,...other.outside].every(u=>u.startsWith('https://api.github.com/repos/fixture/data')));
  assert.deepEqual(errors,[]);assert.deepEqual(other.errors,[]);await other.context.close();await context.close();
  console.log('PASS: synchroniseren en terughalen op een tweede apparaat (nagebootst GitHub)');
 }
 {
  // Another window only covers the screen; the same screen comes back.
  const {context,page}=await session(),blank=await context.newPage();await blank.goto(origin+'/blank/');
  await (await context.newCDPSession(page)).send('Emulation.setFocusEmulationEnabled',{enabled:false});
  await page.bringToFront();await page.goto(site);await create(page);await go(page,'planning');
  await page.evaluate(()=>{globalThis.shown=document.querySelector('#app-root').firstElementChild;});
  await blank.bringToFront();await page.waitForFunction(()=>!document.hasFocus()&&!document.querySelector('#privacy-cover').hidden);
  await page.bringToFront();await page.waitForFunction(()=>document.querySelector('#app-root')?.checkVisibility());
  assert.equal(await page.evaluate(()=>globalThis.shown.isConnected),true);await context.close();
  console.log('PASS: ander venster schermt af; hetzelfde scherm komt terug');
 }
 {
  // Exact last localStorage version, updated through the real service worker.
  const {context,page,errors}=await session();root=oldRoot;await page.goto(site);
  const setup=page.locator('#form-setup-new');await setup.waitFor();await setup.locator('[name=password]').fill(password);await setup.locator('[name=confirm]').fill(password);await setup.locator('[type=submit]').click();await home(page);
  await page.getByRole('combobox',{name:'Thema'}).selectOption('navy');
  const old=await page.evaluate(async()=>{const v=await import('./js/core/vault.js');await v.setDeviceSettings({...await v.getDeviceSettings(),autoLockMinutes:10});await v.flush();return v.getData();});
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
  await page.locator('#btn-lock').click();await page.locator('#screen-lock').waitFor();const before=await marker(page);assert.ok(before);
  root='.';await page.evaluate(async()=>(await navigator.serviceWorker.getRegistration()).update());
  await page.locator('#update-banner').waitFor();await Promise.all([page.waitForEvent('framenavigated'),page.locator('#update-btn').click()]);
  const move=form(page,'migrate');await move.waitFor();assert.equal(await marker(page),before,'nothing moves without a choice');
  await move.locator('[name=password]').fill('Wrong password entirely');await move.locator('[type=submit]').click();await page.getByText('Het wachtwoord is onjuist.').waitFor();assert.equal(await marker(page),before);
  await page.locator('[data-action=inspect]').first().click();await move.locator('[name=password]').fill(password);await move.locator('[type=submit]').click();
  await unlock(page);await home(page);const now=await data(page);
  for(const key of Object.keys(old))if(key!=='__pwaSync')assert.deepEqual(now[key],old[key],key);
  assert.equal(await autoLock(page),10);assert.equal(await page.locator('html').getAttribute('data-pwa-theme'),'navy');
  await lock(page);await page.reload();await unlock(page);await home(page);assert.deepEqual(errors,[]);await context.close();
  console.log('PASS: overzetten vanaf 0.1.2 via de updatemelding; fout wachtwoord wijzigt niets; instellingen gelijk');
 }
 {
  // The size that localStorage refuses (R08, foundation-browser.mjs), through
  // the same Core storage as the app. Not a domain fixture and no acceptance
  // of other browsers or devices.
  const {context,page}=await session();await page.goto(site+'tests/fixtures/storage-probe.html');
  const result=await page.evaluate(async()=>{
   const {createIndexedVaultStartup}=await import('../../js/core/indexeddb-vault-session.js');
   const secret='Synthetic capacity probe password',bytes=4197132,empty={schema:1,syntheticText:''};
   const large={...empty,syntheticText:'x'.repeat(bytes-new TextEncoder().encode(JSON.stringify(empty)).length)};
   const startup=createIndexedVaultStartup({storagePrefix:'pt-capacity-idb',kdfIterations:100000,restoreMode:'merge',reconcilePayload:(a,b)=>b,
    validatePayload:d=>d?.schema===1&&typeof d.syntheticText==='string'});
   const run=async(action,options={})=>{const offer=await startup.inspect();return startup.execute(offer,action,{password:secret,...options});};
   await run('create',{initialData:{schema:1,syntheticText:'small'}});
   const first=await run('open'),handle=first.beginDataUpdate();await first.commitDataUpdate(handle,large);
   const status=first.getStorageStatus();await first.close();
   const second=await run('open'),same=second.getData().syntheticText===large.syntheticText;await second.close();
   return {plainBytes:new TextEncoder().encode(JSON.stringify(large)).length,pending:status.pending,same};
  });
  assert.deepEqual(result,{plainBytes:4197132,pending:false,same:true});await context.close();
  console.log('PASS: 4.197.132 bytes bewaard en heropend in IndexedDB');
 }
}finally{await browser.close();await new Promise(r=>server.close(r));}
