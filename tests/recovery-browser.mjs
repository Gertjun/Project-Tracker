// WP2.5 step 2: restore with real history through the shell, Core and IndexedDB.
// The harness describes the test copy of the app. Synthetic data only; the
// passkey is Chromium's virtual authenticator, not a real device.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {password,id,project,task,retitle,command,checkpoint,form,action,ready,unlock,reopen,submit,data,maker,count,stored,view,breakWrite,setSync,syncNow,device,second,create,github0,close} from './fixtures/workspace-harness.mjs';

const go=async(page,screen)=>page.locator('.app-nav-btn[data-screen='+screen+']').click();
const settings=async(page,name)=>{await go(page,'settings');await action(page,'settings-page-'+name).click();};
const reveal=async page=>{await action(page,'reveal').click();if(!await page.locator('#probe-count').isVisible())await go(page,'portfolio');await ready(page);};
const known=async(page,...titles)=>assert.deepEqual(await view(page),{status:'known',titles});
async function backup(page){
 await settings(page,'backup');
 const [file]=await Promise.all([page.waitForEvent('download'),action(page,'save-backup').click()]);
 const bytes=await readFile(await file.path());await reveal(page);return bytes;
}
async function offer(page,buffer,secret=password){
 await settings(page,'backup');await action(page,'backup-restore').click();const f=form(page,'prepare-restore-preview');
 await f.locator('[name=restoreFile]').setInputFiles({name:'b.json',mimeType:'application/json',buffer});
 await f.locator('[name=restorePassword]').fill(secret);await f.locator('[type=submit]').click();
}
async function preview(page,buffer,secret){
 await offer(page,buffer,secret);await action(page,'confirm-restore-preview').waitFor();
 return page.evaluate(()=>Object.fromEntries([...document.querySelectorAll('dl dt')].map(x=>[x.textContent,x.nextElementSibling.textContent])));
}
async function confirm(page){
 await action(page,'confirm-restore-preview').click();await page.getByText('Back-up lokaal samengevoegd.').waitFor();
 if(!await page.locator('#probe-count').isVisible())await go(page,'portfolio');await ready(page);
}
const restore=async(page,buffer,secret)=>{const rows=await preview(page,buffer,secret);await confirm(page);return rows;};
const numbers=rows=>['Wijzigingen in deze kluis','Nieuwe wijzigingen uit de back-up','Wijzigingen die je al had','Wijzigingen die verdwijnen','Nieuwe meetpunten uit de back-up','Conflicten waarover je een keuze maakt'].map(k=>Number(rows[k]));
const says=(rows,start)=>{assert.ok(rows['Wat samenvoegen doet'].startsWith(start),rows['Wat samenvoegen doet']);assert.match(rows['Wat samenvoegen doet'],/Oude waarden komen niet terug\.$/);};
// Two devices that share one project with one task.
async function pairOfDevices(){
 const remote=github0(),a=await device(remote);await create(a.page);await setSync(a.page,false);
 const p=id(),t=id();assert.deepEqual(await submit(a.page,command(project(p,'Project'),task(t,p,'Taak'))),['committed']);await syncNow(a.page);
 return {remote,a,b:await second(remote),p,t};
}
const finish=async(...devices)=>{for(const {context,errors} of devices){assert.deepEqual(errors,[]);await context.close();}};

const scenarios={
 async 'oude back-up vult aan en zet niets terug; annuleren en weigeren wijzigt niets'(){
  const {a,b,t}=await pairOfDevices(),{page}=a,actor=await maker(page),old=await backup(page);
  assert.ok(!old.toString().includes('Taak')&&!old.toString().includes(actor),'backup encrypted');
  assert.deepEqual(await submit(page,command(retitle(t,'Na de back-up')),checkpoint()),['committed','committed']);
  const bytes=await stored(page);
  // Nothing new: say so, and an older title does not come back.
  const rows=await preview(page,old);says(rows,'Deze back-up bevat niets nieuws.');assert.deepEqual(numbers(rows),[2,0,1,0,0,0]);
  assert.equal(await stored(page),bytes);
  await action(page,'cancel-restore-preview').click();await page.getByText(/Samenvoegen geannuleerd/).waitFor();assert.equal(await stored(page),bytes);await reveal(page);
  for(const [buffer,secret] of [[old,'Verkeerd wachtwoord 123'],[Buffer.from('{"x":1}'),password],[old.subarray(0,old.length>>1),password]]){
   await offer(page,buffer,secret);await page.getByText('Herstelvoorbeeld niet beschikbaar.').or(action(page,'reveal')).first().waitFor();
   assert.equal(await action(page,'confirm-restore-preview').count(),0);assert.equal(await stored(page),bytes);await reveal(page);
  }
  await restore(page,old);await known(page,'Na de back-up','Project');assert.deepEqual(await count(page),[2,1]);assert.equal(await maker(page),actor);
  // The other device made something else; its backup adds exactly that.
  assert.deepEqual(await submit(b.page,command(project(id(),'Alleen op B')),checkpoint()),['committed','committed']);
  const added=await restore(page,await backup(b.page));says(added,'Vult alleen aan.');assert.deepEqual(numbers(added),[2,1,1,0,1,0]);
  await known(page,'Alleen op B','Na de back-up','Project');
  // Work goes on under the same maker and reaches the other device.
  assert.deepEqual(await submit(page,command(retitle(t,'Na herstel'))),['committed']);await syncNow(page);await syncNow(b.page);
  assert.equal(await maker(page),actor);await known(b.page,'Alleen op B','Na herstel','Project');assert.deepEqual(await data(page),await data(b.page));
  await finish(a,b);
 },
 async 'conflict in een back-up staat in het voorbeeld en is daarna te kiezen'(){
  const {a,b,t}=await pairOfDevices(),{page}=a,left=command(retitle(t,'Titel A')),right=command(retitle(t,'Titel B'));
  await submit(page,left);await submit(b.page,right);
  const rows=await restore(page,await backup(b.page));says(rows,'Vult alleen aan.');assert.deepEqual(numbers(rows),[2,1,1,0,0,1]);assert.ok(Number(rows['Onderdelen die op die keuze wachten'])>0);
  assert.deepEqual(await view(page),{status:'conflict',titles:null});
  assert.deepEqual(await submit(page,{kind:'selection',input:{eventId:id(),recordedAt:3000,reason:'Keuze',selectedEventIds:[right.input.eventId]}}),['committed']);
  await syncNow(page);await syncNow(b.page);await known(page,'Project','Titel B');assert.deepEqual(await data(page),await data(b.page));
  await finish(a,b);
 },
 async 'afgebroken herstel: alles of niets, en opnieuw proberen lukt'(){
  const {a,b}=await pairOfDevices(),{page}=a,actor=await maker(page);
  await submit(b.page,command(project(id(),'Uit back-up')));const file=await backup(b.page),before=await stored(page),same=await data(page);
  // Closed while the preview is open. Opening the app syncs, which writes the
  // same data again: compare the bytes before and the data after.
  await preview(page,file);assert.equal(await stored(page),before);await reopen(page);assert.deepEqual(await data(page),same);
  // The write fails and the app closes.
  await preview(page,file);const intact=await stored(page);await breakWrite(page);await action(page,'confirm-restore-preview').click();await action(page,'retry-storage').waitFor();
  assert.equal(await stored(page),intact);await reopen(page);assert.deepEqual(await data(page),same);
  // The write fails and the shell repairs the storage.
  await preview(page,file);await breakWrite(page);await action(page,'confirm-restore-preview').click();await action(page,'retry-storage').click();
  await page.getByText(/Opslag bevestigd/).waitFor();await reveal(page);await known(page,'Project','Taak','Uit back-up');
  const once=await data(page);await restore(page,file);assert.deepEqual(await data(page),once);assert.equal(await maker(page),actor);
  // Stored, but the app closes before it hears so.
  await submit(b.page,command(project(id(),'Zonder antwoord')));const last=await backup(b.page),old=await stored(page);
  await preview(page,last);await page.evaluate(()=>{const put=IDBObjectStore.prototype.put;
   IDBObjectStore.prototype.put=function(...args){IDBObjectStore.prototype.put=put;const request=put.apply(this,args);this.transaction.oncomplete=null;return request;};});
  await action(page,'confirm-restore-preview').click();for(let i=0;await stored(page)===old;i++){assert.ok(i<200);await page.waitForTimeout(25);}
  await reopen(page);await known(page,'Project','Taak','Uit back-up','Zonder antwoord');assert.equal(await maker(page),actor);
  await finish(a,b);
 },
 async 'back-up op een leeg apparaat en koppelen met QR: volledige historie en een eigen maker-ID'(){
  const {remote,a,b,t}=await pairOfDevices();await submit(a.page,checkpoint());await syncNow(a.page);
  const file=await backup(a.page),{page}=await (async()=>{const c=await device(remote);devices.push(c);return c;})();
  await page.locator('details[data-fold=restoreBackup] summary').click();const f=form(page,'restoreBackup');
  const give=async secret=>{await f.locator('[name=restoreFile]').setInputFiles({name:'b.json',mimeType:'application/json',buffer:file});await f.locator('[name=password]').fill(secret);await f.locator('[type=submit]').click();};
  await give('Verkeerd wachtwoord 123');await form(page,'create').waitFor();assert.equal(await form(page,'open').count(),0);
  if(!await f.isVisible())await page.locator('details[data-fold=restoreBackup] summary').click();
  await give(password);await page.getByText(/Je kluis is teruggezet/).waitFor();await unlock(page);await setSync(page,false);
  assert.deepEqual(await data(page),await data(a.page));
  // Pair another empty device with the link inside the QR code.
  await settings(a.page,'sync');await action(a.page,'settings-sync-pair').click();await a.page.locator('[name=confirmPairAccess]').check();await action(a.page,'create-pair-code').click();
  const code=await a.page.getByLabel('Geheime koppelcode').inputValue();assert.ok(await a.page.locator('[data-pair-qr]').isVisible());await action(a.page,'close-pair-code').click();await reveal(a.page);
  const d=await device(remote,'#'+new URLSearchParams({pair:code}));devices.push(d);
  await form(d.page,'pair').waitFor();assert.ok(!d.page.url().includes('pair'));await form(d.page,'pair').locator('[type=submit]').click();await form(d.page,'open').waitFor();await unlock(d.page);await setSync(d.page,false);
  assert.deepEqual(await data(d.page),await data(a.page));
  const all=[a.page,b.page,page,d.page],makers=[];for(const x of all)makers.push(await maker(x));assert.equal(new Set(makers).size,4);
  // All four make something and end up with the same history.
  for(const [n,x] of all.entries())assert.deepEqual(await submit(x,command(project(id(),'Van '+n))),['committed']);
  for(const x of [...all,...all])await syncNow(x);
  for(const x of all){assert.deepEqual(await data(x),await data(a.page));await known(x,'Project','Taak','Van 0','Van 1','Van 2','Van 3');}
  assert.deepEqual(await submit(page,command(retitle(t,'Gewijzigd'))),['committed']);
  await finish(a,b,...devices.splice(0));
 },
 async 'sleutels: wachtwoord en passkey blijven werken na synchroniseren en na beide soorten back-up'(){
  const {a,b,t}=await pairOfDevices(),{page}=a,cdp=await a.context.newCDPSession(page);await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator',{options:{protocol:'ctap2',ctap2Version:'ctap2_1',transport:'internal',hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true,hasPrf:true}});
  const first=await backup(page),next='Synthetic-new-password-43';
  await settings(page,'security');const f=form(page,'change-password');
  for(const [k,v] of Object.entries({current:password,next,confirm:next}))await f.locator('[name='+k+']').fill(v);
  await f.locator('[type=submit]').click();await page.getByText(/Wachtwoord lokaal gewijzigd/).waitFor();await page.reload();await form(page,'open').waitFor();await unlock(page,next);
  await settings(page,'security');await action(page,'new-passkey').click();await page.getByText(/Passkey ingesteld op dit apparaat/).waitFor();
  // The app starts the passkey by itself; no password is typed here.
  const viaPasskey=async()=>{await page.reload();await ready(page);};
  await viaPasskey();
  await submit(b.page,command(retitle(t,'Van B')));await syncNow(b.page);await syncNow(page);await viaPasskey();await known(page,'Project','Van B');
  // Same data key, but the password from before the change.
  await restore(page,first,password);await viaPasskey();
  // Another vault: another data key and another password.
  const other=await device(github0());await create(other.page);await submit(other.page,command(project(id(),'Uit andere kluis')));
  assert.deepEqual(numbers(await restore(page,await backup(other.page))),[2,1,0,0,0,0]);await viaPasskey();await syncNow(page);await viaPasskey();
  await known(page,'Project','Uit andere kluis','Van B');await syncNow(b.page);assert.deepEqual(await data(b.page),await data(page));
  // Only the current password opens the vault.
  await cdp.send('WebAuthn.disable');await page.reload();await form(page,'open').waitFor();
  await form(page,'open').locator('[name=password]').fill(password);await form(page,'open').locator('[type=submit]').click();await page.getByText('Het wachtwoord is onjuist.').waitFor();
  await page.reload();await form(page,'open').waitFor();await unlock(page,next);await known(page,'Project','Uit andere kluis','Van B');
  await finish(a,b,other);
 }
};
const devices=[];
try{
 // Independent browser profiles, so the scenarios can run side by side.
 const results=await Promise.allSettled(Object.entries(scenarios).map(async([name,run])=>{
  try{await run();console.log('PASS: '+name);}catch(error){console.log('FAIL: '+name+'\n'+error.stack);throw error;}
 }));
 if(results.some(r=>r.status==='rejected'))process.exitCode=1;
}finally{await close();}
