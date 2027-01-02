// WP2.2 steps 3 and 4: domain commands through the real shell, Core context and
// IndexedDB. The harness describes the test copy of the app.
import assert from 'node:assert/strict';
import {id,project,task,retitle,command,checkpoint,action,ready,reopen,submit,data,maker,count,stored,view,breakWrite,writes,setSync,syncNow,device,second,create,github0,close} from './fixtures/workspace-harness.mjs';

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
  const b=await second(remote);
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
}finally{await close();}
