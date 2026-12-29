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
async function network(){
 const remote=github0(),a=await start(remote),b=await second(remote),{page}=a;
 const actors=await Promise.all([maker(page),maker(b.page)]);
 assert.notEqual(...actors);
 await a.context.setOffline(true);
 await Promise.all([add(page,'Offline'),add(b.page,'Ander apparaat')]);
 await syncNow(b.page);await a.context.setOffline(false);
 await syncNow(page);await syncNow(b.page);
 await known(page,'Ander apparaat','Gedeeld','Offline');
 assert.deepEqual(await data(page),await data(b.page));
 const foreign=github0(),other=await start(foreign);await finish(other);
 for(const fault of [401,403,503,'disconnect','damaged','foreign','upload','lost-reply']){
  await add(page,String(fault));
  const local=await data(page),before=remote.content;
  let hits=0;
  remote.intercept=async({url,request,reply,route})=>{
   const put=request.method()==='PUT';
   if(!url.pathname.includes('/contents/')||put!==['upload','lost-reply'].includes(fault))return false;
   hits++;
   if(fault==='disconnect')await route.abort();
   else if(fault==='lost-reply'){
    const body=JSON.parse(request.postData());
    assert.equal(body.sha,'s'+remote.serial);
    remote.content=body.content;remote.serial++;remote.puts++;await route.abort();
   }else if(put)await reply(503,{});
   else if(typeof fault==='number')await reply(fault,{});
   else await reply(200,{sha:'s'+remote.serial,encoding:'base64',content:fault==='foreign'?foreign.content:'e30='});
   return true;
  };
  await failedSync(page);delete remote.intercept;
  assert.ok(hits>0);assert.equal(remote.content===before,fault!=='lost-reply');
  assert.deepEqual(await data(page),local);
  await syncNow(page);await syncNow(b.page);
  assert.deepEqual(await data(b.page),local);
  console.log('PASS synchronisatie na',fault);
 }
 const history=await data(page),puts=remote.puts;
 for(let i=0;i<4;i++){await syncNow(page);await syncNow(b.page);}
 console.log('Uploads in vier rondes zonder nieuwe inhoud:',remote.puts-puts);
 for(const [index,d] of [a,b].entries()){
  await reopen(d.page);assert.equal(await maker(d.page),actors[index]);assert.deepEqual(await data(d.page),history);
 }
 await finish(a,b);
}
async function interruptedStorage(){
 const remote=github0(),a=await start(remote),b=await second(remote),{page}=a;
 await add(page,'Lokaal');await add(b.page,'Op afstand');await syncNow(b.page);
 const before=await stored(page),local=await data(page);
 await settings(page,'sync');await breakWrite(page);await action(page,'settings-sync-now').click();
 await action(page,'retry-storage').waitFor();
 assert.equal(await stored(page),before);
 // Discard the unconfirmed session. Check what survived without startup sync.
 await a.context.setOffline(true);
 await reopen(page);assert.deepEqual(await data(page),local);
 await a.context.setOffline(false);
 await syncNow(page);await syncNow(b.page);
 await known(page,'Gedeeld','Lokaal','Op afstand');
 assert.deepEqual(await data(page),await data(b.page));await finish(a,b);
}
async function passwordFailure(){
 const a=await device(github0()),{page}=a;
 await create(page);await add(page,'Voor');
 const before=await stored(page),history=await data(page),next='Synthetic-next-password-42';
 await settings(page,'security');
 const f=form(page,'change-password');
 for(const [k,v] of Object.entries({current:password,next,confirm:next}))await f.locator('[name='+k+']').fill(v);
 await breakWrite(page);await f.locator('[type=submit]').click();
 await action(page,'retry-storage').waitFor();assert.equal(await stored(page),before);
 assert.deepEqual(await submit(page,command(project(id(),'Tijdens fout'))),['STORAGE_UNCERTAIN']);
 await reopen(page);assert.deepEqual(await data(page),history);
 await add(page,'Na');const after=await data(page);
 await page.reload();const open=form(page,'open');
 await open.locator('[name=password]').fill(next);await open.locator('[type=submit]').click();
 await page.getByText('Het wachtwoord is onjuist.').waitFor();
 await reopen(page);assert.deepEqual(await data(page),after);await known(page,'Na','Voor');
 await finish(a);
}
async function duringReset(){
 const a=await device(github0()),{page}=a;
 await create(page);await add(page,'Voor wissen');await prepareReset(page);
 // Submit from the original command handle at the actual reset marker write.
 await page.evaluate(async request=>{
  const api=await probe.commands(),set=Storage.prototype.setItem;
  Storage.prototype.setItem=function(key,value){
   set.call(this,key,value);
   if(value.includes('indexeddb-reset')){
    Storage.prototype.setItem=set;
    globalThis.outcome=api.submit({...request,input:{...request.input,actorId:api.actorId}}).then(r=>r.status,e=>e.code);
   }
  };
 },command(project(id(),'Tijdens wissen')));
 await action(page,'confirm-reset').click();
 await page.getByText(/Lokale reset bevestigd/).waitFor();
 assert.equal(await page.evaluate(()=>globalThis.outcome),'STORAGE_UNCERTAIN');
 await page.reload();await form(page,'create').waitFor();
 assert.equal(await form(page,'open').count(),0);
 const records=JSON.parse(await stored(page)).flat();
 assert.deepEqual(records.map(r=>r.state),['reset-tombstone']);
 assert.ok(!Object.hasOwn(records[0],'snapshot'));
 await finish(a);
}

try{
 await copiedDevice();console.log('PASS H1');
 await network();console.log('PASS offline, opnieuw verbinden en herhaald synchroniseren');
 await interruptedStorage();console.log('PASS hervatten na opslagfout');
 await passwordFailure();console.log('PASS Core #39');
 await duringReset();console.log('PASS Core #40');
}finally{await close();}
