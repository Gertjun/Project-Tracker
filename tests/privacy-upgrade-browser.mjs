// WP2.6: synthetic test copy only. The distributed app stays on schema 1.
import assert from 'node:assert/strict';
import {validatePayload,initialData} from '../js/data/foundation.js';
import {validateWorkspace,migrateWorkspace} from '../js/data/workspace.js';
import {id,project,command,checkpoint,device,github0,create,submit,stored,reopen,close} from './fixtures/workspace-harness.mjs';

try {
  const remote=github0();
  const {context,page,errors}=await device(remote);
  await create(page);
  const marker='WP26-private-'+id(), entityId=id();
  const first=command(project(entityId,marker));
  const archive=command({entityType:'project',entityId,action:'archive'});
  const read=()=>page.evaluate(()=>globalThis.probe.ctx.data);
  const checkPrivacy=async()=>{
    const bytes=await stored(page);
    assert.ok(bytes.length>500);
    assert.ok(!bytes.includes(marker));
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
  assert.equal(remote.puts,0);
  assert.deepEqual(errors,[]);
  await context.close();
  console.log('PASS WP2.6: archive, privacy marker, old validator, corrupt snapshot and ledger, durable reopen');
} finally {await close();}
