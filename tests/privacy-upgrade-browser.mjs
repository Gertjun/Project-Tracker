// WP2.6: synthetic test copy only. The distributed app stays on schema 1.
import assert from 'node:assert/strict';
import {APP} from '../js/config.js';
import {validatePayload,initialData} from '../js/data/foundation.js';
import {validateWorkspace,migrateWorkspace} from '../js/data/workspace.js';
import {id,project,command,checkpoint,device,github0,create,submit,stored,reopen,form,password,unlock,close} from './fixtures/workspace-harness.mjs';

try {
  const remote=github0();
  const {context,page,errors}=await device(remote);
  await create(page);
  const marker='WP26-private-'+id(), entityId=id();
  const logged=[];
  page.on('console',message=>logged.push(message.text()));
  const first=command(project(entityId,marker));
  const archive=command({entityType:'project',entityId,action:'archive'});
  const read=()=>page.evaluate(()=>globalThis.probe.ctx.data);
  const checkPrivacy=async()=>{
    const bytes=await stored(page);
    assert.ok(bytes.length>500);
    assert.ok(!bytes.includes(marker));
    assert.ok(!logged.join('\n').includes(marker));
    assert.equal(await page.evaluate(async marker=>{
      if(JSON.stringify([localStorage,sessionStorage]).includes(marker))return true;
      for(const name of await caches.keys()){
        const cache=await caches.open(name);
        for(const req of await cache.keys()){
          if(req.url.includes(marker)||(await (await cache.match(req)).text()).includes(marker))return true;
        }
      }
      return false;
    },marker),false);
  };
  for(const request of [first,checkpoint(),archive])assert.deepEqual(await submit(page,request),['committed']);
  const before=await read();
  assert.equal(before.events.length,2);
  assert.equal(before.checkpoints[0].snapshot[0].fields.title,marker);
  assert.equal(before.checkpoints[0].snapshot[0].fields.archived,false);
  assert.deepEqual(before.__pwaSync?.deletions??{},{});
  assert.equal(validatePayload(initialData()),true);
  assert.equal(validatePayload(before),false);
  assert.equal(validateWorkspace(before),true);
  await checkPrivacy();
  const bytes=await stored(page);
  for(const kind of ['snapshot','ledger']){
    const bad=structuredClone(before);
    if(kind==='snapshot')bad.checkpoints[0].snapshot[0].fields.title='invalid';
    else bad.__pwaSync={version:1,devices:{},deletions:{['events:'+first.input.eventId]:123}};
    assert.equal(validateWorkspace(bad),false);
    assert.throws(()=>migrateWorkspace(bad));
    assert.equal(await page.evaluate(async value=>{
      try{await globalThis.probe.ctx.update(()=>value);return false;}
      catch{return true;}
    },bad),true);
    assert.deepEqual(await read(),before);
    assert.equal(await stored(page),bytes);
  }
  await page.locator('#btn-lock').click();
  await page.getByText('Kluis vergrendeld.',{exact:true}).waitFor();
  await reopen(page);
  const after=await read();
  assert.deepEqual(after.events,before.events);
  assert.deepEqual(after.checkpoints,before.checkpoints);
  assert.deepEqual(after.__pwaSync?.deletions??{},{});
  assert.equal(after.events.find(e=>e.eventId===archive.input.eventId).effects[0].action,'archive');
  await checkPrivacy();
  console.log('PASS WP2.6: archive, privacy marker, old validator, corrupt snapshot and ledger, durable reopen');

  // Damage the stored record itself, outside the app, while the vault is locked.
  const lock=async()=>{
    await page.locator('#btn-lock').click();
    await page.getByText('Kluis vergrendeld.',{exact:true}).waitFor();
  };
  await lock();
  const healthy=await stored(page);
  const record=()=>structuredClone(JSON.parse(healthy).flat().find(row=>row.snapshot));
  // Put another value in the place of the one vault record.
  const rewrite=value=>page.evaluate(([name,value])=>new Promise((resolve,reject)=>{
    const open=indexedDB.open(name);
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
      const db=open.result, tx=db.transaction([...db.objectStoreNames],'readwrite');
      let changed=0;
      for(const store of db.objectStoreNames)tx.objectStore(store).openCursor().onsuccess=event=>{
        const cursor=event.target.result;
        if(!cursor)return;
        if(cursor.value.snapshot){
          cursor.update(value);
          changed++;
        }
        cursor.continue();
      };
      tx.oncomplete=()=>{db.close();resolve(changed);};
      tx.onabort=()=>{db.close();reject(tx.error);};
    };
  }),['pwa-core-vault:'+APP.storagePrefix,value]);
  const damage={
    'one changed character in the history':row=>{
      const envelope=JSON.parse(row.snapshot.envelope), text=envelope.payload.data, at=text.length>>1;
      envelope.payload.data=text.slice(0,at)+(text[at]==='A'?'B':'A')+text.slice(at+1);
      row.snapshot.envelope=JSON.stringify(envelope);return row;
    },
    'half a vault':row=>{
      row.snapshot.envelope=row.snapshot.envelope.slice(0,row.snapshot.envelope.length>>1);return row;
    },
    'no vault':row=>{delete row.snapshot.envelope;return row;}
  };
  for(const [name,change] of Object.entries(damage)){
    assert.equal(await rewrite(change(record())),1,name);
    const broken=await stored(page);
    assert.notEqual(broken,healthy,name);
    await page.reload();
    const refusal=page.getByText(/niet bevestigd|inconsistent|niet veilig openen|onjuist/).first();
    await form(page,'open').or(refusal).first().waitFor();
    if(await form(page,'open').isVisible()){
      await form(page,'open').locator('[name=password]').fill(password);
      await form(page,'open').locator('[type=submit]').click();
      await refusal.waitFor();
    }
    // Refused without showing, repairing or replacing anything.
    assert.equal(await page.locator('#probe-count').count(),0,name);
    assert.equal(await form(page,'create').count(),0,name);
    assert.equal(await stored(page),broken,name);
    // With the original bytes back, the same history opens again.
    assert.equal(await rewrite(record()),1);
    assert.equal(await stored(page),healthy,name);
    await page.reload();
    await unlock(page);
    assert.deepEqual((await read()).events,before.events,name);
    assert.deepEqual((await read()).checkpoints,before.checkpoints,name);
    await lock();
    assert.equal(await stored(page),healthy,name);
  }
  assert.ok(!logged.join('\n').includes(marker));
  assert.equal(remote.puts,0);
  assert.deepEqual(errors,[]);
  await context.close();
  console.log('PASS WP2.6: a damaged record in IndexedDB is refused and left as it is');
} finally {await close();}
