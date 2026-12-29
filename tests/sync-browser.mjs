import assert from 'node:assert/strict';
import {password,id,project,command,form,action,unlock,reopen,submit,data,maker,stored,breakWrite,
 setSync,syncNow,device,second,link,create,github0,close,settings,reveal,known,backup,offer} from './fixtures/workspace-harness.mjs';

async function start(remote){
 const a=await device(remote);
 await create(a.page);await setSync(a.page,false);
 await add(a.page,'Gedeeld');await syncNow(a.page);
 return a;
}
async function add(page,title){
 assert.deepEqual(await submit(page,command(project(id(),title))),['committed']);
}
async function finish(...devices){
 for(const {context,errors} of devices){assert.deepEqual(errors,[]);await context.close();}
}
async function failedSync(page){
 await settings(page,'sync');await action(page,'settings-sync-now').click();
 await page.getByText(/Synchronisatie of statuscontrole niet bevestigd/).waitFor();
 await reveal(page);
}
async function prepareReset(page){
 await settings(page,'danger');
 await page.locator('[name=confirmLocalReset]').check();
 await page.locator('[name=resetWord]').fill('WISSEN');
}
async function reset(page){
 await action(page,'confirm-reset').click();
 await page.getByText(/Lokale reset bevestigd/).waitFor();
 await page.reload();await form(page,'create').waitFor();
 assert.equal(await form(page,'open').count(),0);
}

async function copiedDevice(){
 const remote=github0(),a=await start(remote),original=await maker(a.page);
 // Copy the isolated browser profile before either device continues.
 const b=await device(remote,'',await a.context.storageState({indexedDB:true})),{page}=b;
 await unlock(page);assert.equal(await maker(page),original);
 await add(page,'Alleen op kopie');const file=await backup(page),local=await data(page);
 await add(a.page,'Alleen op origineel');await syncNow(a.page);
 const canonical=await data(a.page),remoteBefore={...remote};
 for(let attempt=0;attempt<2;attempt++){
  await failedSync(page);assert.deepEqual(await data(page),local);assert.equal(await maker(page),original);
  assert.deepEqual(remote,remoteBefore);
 }
 const bytes=await stored(a.page);
 await offer(a.page,file);await a.page.getByText('Herstelvoorbeeld niet beschikbaar.').waitFor();
 assert.equal(await action(a.page,'confirm-restore-preview').count(),0);
 assert.equal(await stored(a.page),bytes);await reveal(a.page);
 assert.deepEqual(await data(a.page),canonical);
 await known(page,'Alleen op kopie','Gedeeld');await known(a.page,'Alleen op origineel','Gedeeld');
 const note=(await data(page)).events.find(e=>!canonical.events.some(c=>c.eventId===e.eventId)).effects[0].values.title;
 await prepareReset(page);await reset(page);
 assert.deepEqual(remote,remoteBefore);assert.deepEqual(await data(a.page),canonical);
 await link(page);assert.notEqual(await maker(page),original);assert.deepEqual(await data(page),canonical);
 await add(page,note);await syncNow(page);await syncNow(a.page);
 await reopen(page);await reopen(a.page);
 await known(page,'Alleen op kopie','Alleen op origineel','Gedeeld');
 assert.equal((await data(page)).events.length,3);assert.deepEqual(await data(page),await data(a.page));
 assert.equal(await maker(a.page),original);await finish(a,b);
}
try{await copiedDevice();console.log('PASS H1');}finally{await close();}
