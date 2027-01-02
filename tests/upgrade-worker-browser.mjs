// WP2.6: from the shipped schema-1 app to a synthetic schema-2 release through
// the real service worker and the update button. The distributed app stays on
// schema 1. Chromium only; no proof for iPhone, iPad or Safari.
import assert from 'node:assert/strict';
import {id,project,command,checkpoint,device,github0,submit,stored,data,count,form,password,unlock,reopen,ready,close} from './fixtures/workspace-harness.mjs';
import {serve,shipped,next,createShipped,unlockShipped,lock,settingsOf,identity} from './fixtures/app-releases.mjs';

// The version that the page runs, the version of the worker that controls it,
// and the versions that have a cache of their own.
const versions=page=>page.evaluate(async()=>{
  const {APP}=await import('./js/config.js');
  const worker=await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(new Error('no version from the worker')),5000);
    navigator.serviceWorker.addEventListener('message',function listen(event){
      if(event.data?.type!=='VERSION')return;
      clearTimeout(timer);navigator.serviceWorker.removeEventListener('message',listen);resolve(event.data.version);
    });
    navigator.serviceWorker.controller.postMessage({type:'GET_VERSION'});
  });
  const caches_=(await caches.keys()).filter(key=>key.startsWith('shell:/Project-Tracker/:')).map(key=>key.split(':').at(-1)).sort();
  return {page:APP.version,worker,caches:caches_};
});
const only=version=>({page:version,worker:version,caches:[version]});
const controlled=page=>page.waitForFunction(()=>!!navigator.serviceWorker.controller);
const look=page=>page.evaluate(async()=>{await (await navigator.serviceWorker.getRegistration()).update();});
const offer=async page=>{await look(page);await page.locator('#update-banner').waitFor();};
const accept=page=>Promise.all([page.waitForEvent('framenavigated'),page.locator('#update-btn').click()]);
const refused=page=>page.getByText('De app kan deze kluisinhoud niet veilig openen.',{exact:false}).waitFor();
async function start(){
  serve(shipped);
  const remote=github0(),a=await device(remote);
  await createShipped(a.page);await controlled(a.page);
  return {...a,remote};
}

const scenarios=[
['bijwerken gebeurt pas na de knop; daarna offline omzetten, werken en koud starten; terug naar de oude versie weigert zonder verlies',async()=>{
  const {context,page,errors,remote}=await start();
  await page.evaluate(()=>caches.open('shell:/Andere-app/:1.0.0'));
  await lock(page);await page.reload();await unlockShipped(page);
  const before=await stored(page),who=identity(before);

  // The new worker waits. Until the button is used the old version keeps
  // working, also after a reload without a connection.
  serve(next);await offer(page);
  assert.deepEqual(await versions(page),{page:shipped,worker:shipped,caches:[shipped,next]});
  await lock(page);await context.setOffline(true);await page.reload();await unlockShipped(page);
  assert.equal((await versions(page)).worker,shipped);
  assert.equal(await stored(page),before);

  // The swap itself does not touch the vault, and needs no connection.
  await page.locator('#update-banner').waitFor();await accept(page);
  await form(page,'open').waitFor();await controlled(page);
  assert.deepEqual(await versions(page),only(next));
  assert.ok((await page.evaluate(()=>caches.keys())).includes('shell:/Andere-app/:1.0.0'));
  assert.equal(await stored(page),before);

  // Migration happens at the first unlock, still offline: only the cache.
  await unlock(page);
  assert.deepEqual(await count(page),[0,0]);assert.equal((await data(page)).schema,2);
  assert.equal((await settingsOf(page)).autoLockMinutes,12);
  assert.deepEqual(identity(await stored(page)),who);
  const marker='WP26-upgrade-'+id(),first=command(project(id(),marker));
  for(const request of [first,checkpoint()])assert.deepEqual(await submit(page,request),['committed']);
  const expected=await data(page);
  await lock(page);
  const url=page.url();await page.close();
  const fresh=await context.newPage();fresh.setDefaultTimeout(20000);fresh.on('pageerror',e=>errors.push(e.message));
  await fresh.goto(url);await unlock(fresh);
  assert.deepEqual(await versions(fresh),only(next));assert.deepEqual(await data(fresh),expected);
  await lock(fresh);const upgraded=await stored(fresh);assert.ok(!upgraded.includes(marker));

  // Back to the old version through the same update route.
  await context.setOffline(false);serve(shipped);await offer(fresh);await accept(fresh);
  await form(fresh,'open').waitFor();await controlled(fresh);
  assert.deepEqual(await versions(fresh),only(shipped));
  await form(fresh,'open').locator('[name=password]').fill(password);await form(fresh,'open').locator('[type=submit]').click();
  await refused(fresh);
  assert.ok(!(await fresh.locator('body').innerText()).includes(marker));
  assert.equal(await stored(fresh),upgraded);

  // And forward again: nothing was lost.
  serve(next);await offer(fresh);await accept(fresh);await unlock(fresh);
  assert.deepEqual(await data(fresh),expected);
  assert.deepEqual(await submit(fresh,command(project(id(),'Na terugkeer'))),['committed']);
  assert.deepEqual(identity(await stored(fresh)),who);
  assert.equal(remote.puts,0);assert.deepEqual(errors,[]);await context.close();
}],
['een onvolledige nieuwe versie wordt niet geïnstalleerd; de oude blijft offline werken en een herstelde versie slaagt',async()=>{
  const {context,page,errors}=await start();
  await lock(page);const before=await stored(page);
  serve(next,(path,text)=>path==='sw.js'?text.replace('const PRECACHE = [',"const PRECACHE = ['./js/ontbreekt.js',"):text);
  await page.evaluate(async()=>{
    const registration=await navigator.serviceWorker.getRegistration();
    const gone=new Promise(resolve=>registration.addEventListener('updatefound',()=>{
      const worker=registration.installing;worker.addEventListener('statechange',()=>{if(worker.state==='redundant')resolve();});
    }));
    await registration.update().catch(()=>{});await gone;
  });
  assert.equal(await page.locator('#update-banner').isVisible(),false);
  await context.setOffline(true);await page.reload();await unlockShipped(page);
  const now=await versions(page);assert.equal(now.page,shipped);assert.equal(now.worker,shipped);
  assert.equal(await stored(page),before);await lock(page);

  await context.setOffline(false);serve(next);await offer(page);await accept(page);await unlock(page);
  assert.deepEqual(await versions(page),only(next));assert.equal((await data(page)).schema,2);
  assert.deepEqual(errors,[]);await context.close();
}],
['bijwerken in een ander tabblad vergrendelt de open oude versie; die schrijft niet meer in de nieuwe kluis',async()=>{
  const {context,page:old,errors}=await start(),before=await stored(old),who=identity(before);
  const other=await context.newPage();other.setDefaultTimeout(20000);other.on('pageerror',e=>errors.push(e.message));
  await other.goto(old.url());
  // The vault is open in the first tab, so this tab gets no access to it.
  await other.getByText('De kluis is in een ander tabblad geopend.').waitFor();
  const late=()=>old.evaluate(()=>globalThis.appContext.setDeviceSettings({autoLockMinutes:1}).then(()=>'stored',()=>'refused'));
  serve(next);await offer(other);await accept(other);
  await old.getByText('Andere appversie actief.',{exact:false}).waitFor({state:'attached'});
  assert.equal(await late(),'refused');
  assert.equal(await old.evaluate(()=>{try{return !!globalThis.appContext.data;}catch{return false;}}),false);
  assert.equal(await stored(other),before);

  await unlock(other);assert.equal((await data(other)).schema,2);
  assert.deepEqual(await submit(other,command(project(id(),'Nieuw'))),['committed']);
  const after=await stored(other);
  assert.equal(await late(),'refused');assert.equal(await stored(other),after);
  assert.equal((await settingsOf(other)).autoLockMinutes,12);assert.deepEqual(identity(after),who);
  await old.close();await reopen(other);await ready(other);assert.deepEqual(await count(other),[1,0]);
  assert.deepEqual(errors,[]);await context.close();
}]];
// One server and therefore one served release at a time: run in order.
try{for(const [name,run] of scenarios){await run();console.log('PASS WP2.6: '+name);}}
finally{await close();}
