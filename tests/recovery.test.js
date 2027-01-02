import test from 'node:test';
import assert from 'node:assert/strict';
import {initialData,migrate,merge,validatePayload,reconcilePayload,SCHEMA,summarizeRestore} from '../js/data/foundation.js';
import {createVault,PayloadValidationError} from '../js/core/vault-factory.js';
import {createSync} from '../js/core/sync-factory.js';
import {encryptJSON} from '../js/core/crypto.js';
const pw='Synthetic-project-password-42', backupPw='Synthetic-backup-password-42';
const memory=()=>{const m=new Map();return {get length(){return m.size},key:i=>[...m.keys()][i]??null,getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),snapshot:()=>JSON.stringify([...m])};};
const make=(storage,storagePrefix,strict=true)=>createVault({storage,storagePrefix,kdfIterations:100000,...(strict?{validatePayload,reconcilePayload,restoreMode:'merge'}:{})});
const foreign=()=>({schema:1,items:[]});
test('foreign local vault cannot unlock; authorized encrypted export retains bytes',async()=>{
 const s=memory(),old=make(s,'foreign',false);let envelope;
 try{await old.create(pw,foreign());await old.flush();envelope=old.getEnvelope();}finally{await old.dispose();}
 const v=make(s,'foreign');try{const before=s.snapshot(),rev=v.getRevision();await assert.rejects(v.unlockWithPassword(pw),PayloadValidationError);assert.equal(v.isUnlocked(),false);await assert.rejects(v.exportInvalidLocalEnvelope('wrong'));assert.deepEqual(await v.exportInvalidLocalEnvelope(pw),envelope);assert.equal(s.snapshot(),before);assert.equal(v.getRevision(),rev);}finally{await v.dispose();}
});
test('foreign writes, backup and remote are rejected without persist or PUT; valid cross-key restore keeps active wrapping',async()=>{
 const s=memory(),v=make(s,'active'),wrong=make(memory(),'wrong',false),backup=make(memory(),'backup');const nativeFetch=globalThis.fetch;
 try{
  await v.create(pw,initialData());await v.flush();await wrong.create(pw,foreign());await wrong.flush();
  await backup.create(backupPw,initialData());await backup.flush();
  const env=v.getEnvelope(),before=s.snapshot(),rev=v.getRevision();
  await assert.rejects(v.setData(foreign()),PayloadValidationError);
  await assert.rejects(v.restoreBackup(wrong.getEnvelope(),pw),PayloadValidationError);
  assert.equal(s.snapshot(),before);assert.equal(v.getRevision(),rev);
  let remote={...env,payload:await encryptJSON(foreign(),v.getDataKey())},puts=0;
  globalThis.fetch=async(_url,opts)=>{
   if(opts.method==='PUT'){puts++;return Response.json({content:{sha:'new-sha'}});}
   return Response.json({sha:'remote-sha',encoding:'base64',content:Buffer.from(JSON.stringify(remote)).toString('base64')});
  };
  const sync=createSync({vault:v,appName:'Synthetic Project Tracker'});
  const opts={settings:{owner:'fixture',repo:'fixture',branch:'main',path:'fixture.json',token:'synthetic'},merge,migrate,schemaVersion:SCHEMA};
  await assert.rejects(sync.syncNow(opts),PayloadValidationError);assert.equal(puts,0);assert.equal(s.snapshot(),before);assert.equal(v.getRevision(),rev);
  remote=env;await sync.syncNow(opts);assert.equal(puts,1);assert.equal(validatePayload(v.getData()),true);
  const active=v.getEnvelope().wrappedKey;
  const result=await v.restoreBackup(backup.getEnvelope(),backupPw);assert.equal(result.mode,'merge');assert.equal(result.activeKeyChanged,false);assert.deepEqual(v.getEnvelope().wrappedKey,active);
  await v.flush();v.lock();await v.unlockWithPassword(pw);assert.equal(validatePayload(v.getData()),true);
 }finally{globalThis.fetch=nativeFetch;await wrong.dispose();await backup.dispose();await v.dispose();}
});
test('same-origin vaults with distinct prefixes remain isolated',async()=>{
 const s=memory(),a=make(s,'pt-fixture'),b=make(s,'sibling-fixture',false);
 try{await a.create(pw,initialData());await b.create(backupPw,foreign());await a.flush();await b.flush();await a.reset();assert.deepEqual(b.getData(),foreign());b.lock();await b.unlockWithPassword(backupPw);assert.deepEqual(b.getData(),foreign());}finally{await a.dispose();await b.dispose();}
});

test('actual foundation opt-in preview validates backup, cancel and confirm without changing active wrapping',async()=>{
 const storage=memory(),v=createVault({storage,storagePrefix:'pt-preview',kdfIterations:100000,validatePayload,reconcilePayload,restoreMode:'merge',summarizeRestore});
 const b=make(memory(),'pt-preview-backup'),foreignVault=make(memory(),'pt-preview-foreign',false);
 try{
  await v.create(pw,initialData());await b.create(backupPw,initialData());await foreignVault.create(backupPw,foreign());
  await v.setDeviceSettings({fixture:'settings'});
  const before=storage.snapshot(),rev=v.getRevision(),wrapping=v.getEnvelope().wrappedKey;
  await assert.rejects(v.prepareRestorePreview(foreignVault.getEnvelope(),backupPw),PayloadValidationError);
  const p=await v.prepareRestorePreview(b.getEnvelope(),backupPw);
  assert.match(p.summary[0].value,/^Vult alleen aan\. .*Oude waarden komen niet terug\.$/);
  assert.equal(storage.snapshot(),before);assert.equal(v.getRevision(),rev);
  assert.equal(v.cancelRestorePreview(p),true);await assert.rejects(v.commitRestorePreview(p));assert.equal(storage.snapshot(),before);
  const q=await v.prepareRestorePreview(b.getEnvelope(),backupPw);
  assert.equal((await v.commitRestorePreview(q)).mode,'merge');
  assert.deepEqual(v.getEnvelope().wrappedKey,wrapping);assert.deepEqual(await v.getDeviceSettings(),{fixture:'settings'});
  v.lock();await v.unlockWithPassword(pw);assert.equal(validatePayload(v.getData()),true);
 }finally{await v.dispose();await b.dispose();await foreignVault.dispose();}
});
