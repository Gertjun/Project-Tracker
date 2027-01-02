import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {APP_ID,SCHEMA,initialData,validatePayload,migrate,merge,reconcilePayload,getMutationTimestamp,summarizeRestore} from '../js/data/foundation.js';
import {APP} from '../js/config.js';
test('strict empty identity, no foreign or future payload and no ledger tombstones',()=>{
  const d=initialData(), meta={version:1,devices:{device1:{createdAt:1,lastSeenAt:2,acknowledged:{}}},deletions:{}};
  assert.deepEqual(d,{appId:'project-tracker',schema:1,stage:'foundation'});
  for(const x of [{},{schema:1,items:[]},{...d,appId:'films-series-backlog'},{...d,schema:2},{...d,stage:'domain'},{...d,events:[]},{...d,__pwaSync:null},{...d,__pwaSync:{...meta,deletions:{'events:x':2}}},{...d,__pwaSync:{...meta,devices:{x:{createdAt:1,acknowledged:{x:1}}}}}]){
    assert.equal(validatePayload(x),false);assert.throws(()=>migrate(x));assert.throws(()=>merge(d,x));assert.throws(()=>reconcilePayload(d,x,{operation:'restore'}));
  }
  assert.equal(validatePayload(d),true);
  const x={...d,__pwaSync:meta};assert.equal(validatePayload(x),true);
  assert.deepEqual(migrate(x),x);assert.notEqual(migrate(x).__pwaSync,meta);
  for(const operation of ['restore','download','force'])assert.deepEqual(reconcilePayload(d,x,{operation}),d);
  assert.throws(()=>reconcilePayload(d,x,{operation:'bad'}));assert.equal(getMutationTimestamp(d),null);
});
test('config, manifest, scope, version and release pin align',async()=>{
  assert.equal(APP.storagePrefix,APP_ID);assert.equal(APP.defaultDataPath,'workspaces/project-tracker/pwa-core-v1/vault.json');
  assert.equal(APP.defaultOwner,'Gertjun');assert.equal(APP.defaultRepo,'SyncData');
  assert.equal(APP.coreVersion,'1.12.3');assert.equal(APP.revisionBoundUpdates,true);assert.equal(APP.vaultStorageBackend,'indexedDB');assert.equal(APP.restoreMode,'merge');assert.equal(APP.summarizeRestore,summarizeRestore);assert.equal(APP.validatePayload,validatePayload);assert.equal(APP.reconcilePayload,reconcilePayload);
  const manifest=JSON.parse(await readFile(new URL('../manifest.webmanifest',import.meta.url)));
  const lock=JSON.parse(await readFile(new URL('../pwa-core.lock.json',import.meta.url)));
  const worker=await readFile(new URL('../sw.js',import.meta.url),'utf8');
  assert.equal(manifest.name,APP.name);assert.equal(manifest.scope,'./');assert.equal(manifest.id,'./');assert.equal(manifest.start_url,'./');assert.equal(manifest.orientation,'any');assert.equal(lock.version,APP.coreVersion);
  assert.ok(worker.includes("const VERSION = '"+APP.version+"'"));assert.ok(worker.includes('./js/data/foundation.js'));assert.ok(!worker.includes('./js/items.js'));
});
test('all PNG icon headers and dimensions',async()=>{
 for(const [name,n] of [['favicon-32.png',32],['apple-touch-icon.png',180],['icon-192.png',192],['icon-512.png',512],['icon-maskable-512.png',512]]){
  const b=await readFile(new URL('../icons/'+name,import.meta.url));assert.deepEqual([...b.subarray(0,8)],[137,80,78,71,13,10,26,10]);assert.equal(b.readUInt32BE(16),n);assert.equal(b.readUInt32BE(20),n);
 }
});

test('foundation preview is opt-in and accurately describes only empty schema 1',()=>{
 const rows=summarizeRestore(initialData(),initialData(),initialData());
 assert.match(rows[0].value,/^Vult alleen aan\. .*Oude waarden komen niet terug\.$/);
 assert.equal(rows[1].value,0);assert.equal(rows[2].value,0);assert.equal(rows[3].value,'Nog niet in gebruik in deze versie.');
 assert.throws(()=>summarizeRestore(initialData(),{...initialData(),schema:2},initialData()));
});
