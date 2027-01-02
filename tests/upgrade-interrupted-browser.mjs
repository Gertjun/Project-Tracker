// WP2.6: interrupt the step from schema 1 to schema 2 in IndexedDB and recover.
// Every scenario starts from a copy of one vault made by the shipped app and
// synchronized with the imitated GitHub. Synthetic data only; the distributed
// app stays on schema 1.
import assert from 'node:assert/strict';
import {id,project,command,checkpoint,device,github0,submit,stored,data,count,form,action,password,unlock,reopen,maker,syncNow,second,known,close} from './fixtures/workspace-harness.mjs';
import {serve,shipped,next,createShipped,unlockShipped,lock,settingsOf,identity,connected} from './fixtures/app-releases.mjs';

const enter=async page=>{await form(page,'open').waitFor();await form(page,'open').locator('[name=password]').fill(password);await form(page,'open').locator('[type=submit]').click();};
// Let the next write of the vault go wrong. Each way remembers the attempt, so
// that a scenario cannot pass without a migration that really tried to write.
const sabotage=(page,how)=>page.evaluate(how=>{
  const put=IDBObjectStore.prototype.put;globalThis.attempts=0;
  IDBObjectStore.prototype.put=function(...args){
    globalThis.attempts++;IDBObjectStore.prototype.put=put;
    if(how==='quota')throw new DOMException('synthetic','QuotaExceededError');
    const request=put.apply(this,args);
    if(how==='abort')this.transaction.abort();
    // Stored, but the app never hears so.
    if(how==='silent')this.transaction.oncomplete=null;
    // Keep the transaction open, so that closing the page interrupts it.
    if(how==='hang'){const store=this,again=()=>{store.get('x').onsuccess=again;};again();}
    return request;
  };
},how);
const attempted=page=>page.waitForFunction(()=>globalThis.attempts===1);

// The source: a real schema-1 vault with settings and a synchronized copy.
serve(shipped);
const origin=github0();
const source=await (async()=>{
  const a=await device(origin);await createShipped(a.page,connected);
  await lock(a.page);await a.page.reload();await unlockShipped(a.page);
  for(let i=0;origin.content===null;i++){assert.ok(i<400,'no upload');await a.page.waitForTimeout(25);}
  await lock(a.page);
  const bytes=await stored(a.page),state=await a.context.storageState({indexedDB:true});
  assert.deepEqual(a.errors,[]);await a.context.close();
  return {bytes,state,who:identity(bytes),remote:origin.content};
})();
// Offline, so that opening does not write a sync result first.
async function start(release=next,edit){
  serve(release,edit);
  const remote={...github0(),content:source.remote,serial:origin.serial},a=await device(remote,'',source.state);
  await form(a.page,'open').waitFor();await a.page.waitForFunction(()=>!!navigator.serviceWorker.controller);
  assert.equal(await stored(a.page),source.bytes);
  await a.context.setOffline(true);
  return {...a,remote};
}
// After recovery: schema 2 without invented history, the same key, device and
// settings, and normal work that reaches GitHub and an empty second device.
async function recovered({context,page,errors,remote}){
  assert.deepEqual(await count(page),[0,0]);assert.equal((await data(page)).schema,2);
  assert.deepEqual(identity(await stored(page)),source.who);
  const settings=await settingsOf(page);assert.equal(settings.autoLockMinutes,12);assert.deepEqual(settings.github,connected.github);
  assert.equal(remote.puts,0);assert.equal(remote.content,source.remote);
  const actor=await maker(page),marker='WP26-herstel-'+id();
  for(const request of [command(project(id(),marker)),checkpoint()])assert.deepEqual(await submit(page,request),['committed']);
  await context.setOffline(false);await reopen(page);
  assert.deepEqual(await count(page),[1,1]);assert.equal(await maker(page),actor);
  await syncNow(page);assert.ok(remote.puts>0);
  for(const text of [await stored(page),Buffer.from(remote.content,'base64').toString()])assert.ok(!text.includes(marker));
  const b=await second(remote);await known(b.page,marker);assert.deepEqual(await data(b.page),await data(page));
  assert.deepEqual([...errors,...b.errors],[]);await b.context.close();await context.close();
}

const scenarios=[
['schrijffout of volle opslag: de oude kluis blijft byte voor byte staan, herladen en opnieuw openen herstelt',async()=>{
  for(const how of ['abort','quota']){
    const a=await start(),{page}=a;
    await sabotage(page,how);await enter(page);await attempted(page);
    await action(page,'retry-storage').waitFor();
    assert.equal(await page.locator('#probe-count').count(),0);
    assert.equal(await stored(page),source.bytes);
    await page.reload();assert.equal(await stored(page),source.bytes);
    await unlock(page);await recovered(a);
  }
}],
['schrijffout: opslag opnieuw proberen in hetzelfde venster herstelt, na opnieuw ontgrendelen',async()=>{
  const a=await start(),{page}=a;
  await sabotage(page,'abort');await enter(page);await attempted(page);
  await action(page,'retry-storage').click();await page.getByText(/Opslag bevestigd/).waitFor();
  const upgraded=await stored(page);assert.notEqual(upgraded,source.bytes);
  // After a failed migration the shell only offers to lock; the user unlocks again.
  await action(page,'lock').click();await action(page,'inspect').click();await unlock(page);
  assert.equal(await stored(page),upgraded);await recovered(a);
}],
['app sluit tijdens het schrijven: niets half opgeslagen; de oude versie opent de kluis nog',async()=>{
  const a=await start();
  await sabotage(a.page,'hang');await enter(a.page);await attempted(a.page);
  const url=a.page.url();await a.page.close();
  const page=await a.context.newPage();page.setDefaultTimeout(20000);page.on('pageerror',e=>a.errors.push(e.message));
  await page.goto(url);await form(page,'open').waitFor();
  assert.equal(await stored(page),source.bytes);
  // The interrupted attempt does not block a return to the old version.
  const copy=await a.context.storageState({indexedDB:true});
  await unlock(page);await recovered({...a,page});
  serve(shipped);
  const old=await device({...github0(),content:source.remote,serial:origin.serial},'',copy);
  await unlockShipped(old.page);assert.equal((await settingsOf(old.page)).autoLockMinutes,12);
  assert.deepEqual(old.errors,[]);await old.context.close();
}],
['opgeslagen zonder bevestiging: heropenen zet niet nog eens om',async()=>{
  const a=await start(),{page}=a;
  await sabotage(page,'silent');await enter(page);await attempted(page);
  for(let i=0;await stored(page)===source.bytes;i++){assert.ok(i<200,'nothing stored');await page.waitForTimeout(25);}
  assert.equal(await page.locator('#probe-count').count(),0);
  const upgraded=await stored(page);
  await page.reload();await form(page,'open').waitFor();
  await page.evaluate(()=>{const put=IDBObjectStore.prototype.put;globalThis.attempts=0;
    IDBObjectStore.prototype.put=function(...args){globalThis.attempts++;return put.apply(this,args);};});
  await unlock(page);
  assert.equal(await page.evaluate(()=>globalThis.attempts),0);assert.equal(await stored(page),upgraded);
  await recovered(a);
}],
['een foute omzetting wordt geweigerd zonder schrijven; een herstelde versie opent dezelfde kluis',async()=>{
  const faults={
    'gooit een fout':"()=>{throw new Error('synthetic');}",
    'levert ongeldige gegevens':'data=>({...migrateWorkspace(data),events:[{}]})',
    'blijft op schema 1':'data=>data'
  };
  for(const [name,code] of Object.entries(faults)){
    const a=await start(next,(path,text)=>path==='js/app.js'?text.replace('migrate:migrateWorkspace','migrate:data=>{globalThis.migrations=(globalThis.migrations??0)+1;return ('+code+')(data);}'):text);
    await a.page.evaluate(()=>{const put=IDBObjectStore.prototype.put;globalThis.attempts=0;
      IDBObjectStore.prototype.put=function(...args){globalThis.attempts++;return put.apply(this,args);};});
    await enter(a.page);await a.page.getByText('Kluis vergrendeld.',{exact:true}).waitFor();
    assert.equal(await a.page.evaluate(()=>globalThis.migrations),1,name);
    assert.equal(await a.page.locator('#probe-count').count(),0);
    assert.equal(await a.page.evaluate(()=>globalThis.attempts),0,name);
    assert.equal(await stored(a.page),source.bytes,name);
    const copy=await a.context.storageState({indexedDB:true});
    assert.equal(a.remote.puts,0);assert.deepEqual(a.errors,[]);await a.context.close();
    serve(next);
    const fixed=await device(a.remote,'',copy);await fixed.page.waitForFunction(()=>!!navigator.serviceWorker.controller);
    await fixed.context.setOffline(true);await unlock(fixed.page);await recovered({...fixed,remote:a.remote});
  }
}]];
try{for(const [name,run] of scenarios){await run();console.log('PASS WP2.6: '+name);}}
finally{await close();}
