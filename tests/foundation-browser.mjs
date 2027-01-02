import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname } from 'node:path';
import { APP } from '../js/config.js';
import { legacyStorageConfig } from './legacy-storage-config.mjs';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE);
const mime={'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png'};
const server=createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  if(!url.pathname.startsWith('/Project-Tracker/')) return res.writeHead(404).end();
  const path=url.pathname.slice('/Project-Tracker/'.length)||'index.html';
  const type=mime[extname(path)];
  if(!type || !/^[a-zA-Z0-9._/-]+$/.test(path) || path.split('/').includes('..')) return res.writeHead(404).end();
  try {const bytes=legacyStorageConfig(path,await readFile(path));res.writeHead(200,{'Content-Type':type}).end(bytes);}catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
let browser;
try {
  const executablePath=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
  browser=await chromium.launch(executablePath?{executablePath}:{channel:'chrome'});
  const origin='http://127.0.0.1:'+server.address().port;
  const context=await browser.newContext({viewport:{width:320,height:640}});
  await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const page=await context.newPage(); const errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(15000);
  await page.goto(origin+'/Project-Tracker/');
  await page.locator('#screen-setup').waitFor();
  const password='Synthetic-project-password-42';
  const setupStart=performance.now();
  const setup=page.locator('#form-setup-new');
  await setup.locator('[name=password]').fill(password);
  await setup.locator('[name=confirm]').fill(password);
  await setup.locator('[type=submit]').click();
  await page.locator('#screen-app').waitFor();
  await page.getByText('Nog geen projecten',{exact:true}).waitFor();
  console.log('Synthetische lege kluis setup + render (ms):',Math.round(performance.now()-setupStart));
  for(const [id,title] of [['planning','Nog geen planning'],['actions','Nog geen acties'],['analysis','Nog geen analysegegevens']]){
    await page.locator('.app-nav-btn[data-screen='+id+']').click();
    await page.getByText(title,{exact:true}).waitFor();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
  }
  await page.locator('.app-nav-btn[data-screen=settings]').click();
  await page.locator('#dlg-settings').waitFor();
  await page.locator('.app-nav-btn[data-screen=portfolio]').click();
  await page.getByRole('combobox',{name:'Thema'}).selectOption('black');
  assert.equal(await page.locator('html').getAttribute('data-pwa-theme'),'black');
  await page.evaluate(async()=>{ const v=await import('./js/core/vault.js'); if(v.getData().appId!=='project-tracker') throw Error('app identity'); try{await v.setData({schema:1,items:[]});}catch{return;}throw Error('foreign payload accepted');});
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
  const names=await page.evaluate(()=>caches.keys());
  assert.ok(names.includes('shell:/Project-Tracker/:'+APP.version));
  await page.locator('#btn-lock').click();
  await page.locator('#screen-lock').waitFor();
  await context.setOffline(true);
  await page.reload();
  const unlockStart=performance.now();
  await page.locator('#form-unlock [name=password]').fill(password);
  await page.locator('#form-unlock [type=submit]').click();
  await page.getByText('Nog geen projecten',{exact:true}).waitFor();
  console.log('Synthetische lege kluis offline unlock + render (ms):',Math.round(performance.now()-unlockStart));
  assert.equal(await page.locator('html').getAttribute('data-pwa-theme'),'black');
  await page.setViewportSize({width:768,height:1024});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),768);
  await page.setViewportSize({width:1280,height:800});
  await page.locator('.app-nav-btn[data-screen=planning]').click();
  await page.getByText('Nog geen planning',{exact:true}).waitFor();
  assert.deepEqual(errors,[]);
  console.log('PASS: foundation setup, identity, navigation, theme, lock and offline reopen');
  // Capacity characterization only: real browser storage + pinned Core crypto.
  // The byte-equivalent synthetic payload is deliberately not a domain fixture.
  // Separate empty origin context; no active app, actual remote or credentials.
  const capacityContext=await browser.newContext();
  await capacityContext.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  try {
    const probe=await capacityContext.newPage();
    await probe.goto(origin+'/Project-Tracker/tests/fixtures/storage-probe.html');
    const result=await probe.evaluate(async()=>{
      const {createVault}=await import('../../js/core/vault-factory.js');
      const {decryptJSON}=await import('../../js/core/crypto.js');
      const targetBytes=4197132;
      const small={schema:1,syntheticText:'small'};
      const empty={schema:1,syntheticText:''};
      const large={...empty,syntheticText:'x'.repeat(targetBytes-new TextEncoder().encode(JSON.stringify(empty)).length)};
      const validator=d=>d?.schema===1&&typeof d.syntheticText==='string'&&Object.keys(d).length===2;
      const v=createVault({storagePrefix:'pt-capacity-probe',kdfIterations:100000,validatePayload:validator,restoreMode:'merge',reconcilePayload:(a,b)=>b});
      const pw='Synthetic capacity probe password';
      await v.create(pw,small);
      const oldRaw=localStorage.getItem(v.KEYS.vault),oldRevision=v.getPersistedRevision();
      const handle=v.beginDataUpdate();
      let error=null;
      try{await v.commitDataUpdate(handle,large);}catch(e){error={name:e.name,message:e.message};}
      const status=v.getStorageStatus();
      const raw=localStorage.getItem(v.KEYS.vault);
      const persisted=await decryptJSON(JSON.parse(raw).payload,v.getDataKey());
      const recovery=await v.createRecoveryEnvelope();
      const recoveryPlain=await decryptJSON(recovery.payload,v.getDataKey());
      const info={plainBytes:new TextEncoder().encode(JSON.stringify(large)).length,
        envelopeBytes:new TextEncoder().encode(JSON.stringify(recovery)).length,
        durable:!error&&!status.pending&&persisted.syntheticText===large.syntheticText,
        pending:status.pending,error,storageError:status.lastError?.message??null,
        previousBytesIntact:raw===oldRaw,previousRevisionIntact:v.getPersistedRevision()===oldRevision,
        previousPayloadIntact:persisted.syntheticText===small.syntheticText,
        memoryIntact:v.getData().syntheticText===large.syntheticText,
        recoveryIntact:recoveryPlain.syntheticText===large.syntheticText};
      if(info.durable){v.lock();await v.unlockWithPassword(pw);info.reopenIntact=v.getData().syntheticText===large.syntheticText;await v.dispose();}
      else{
        let refused=false;
        try{await v.flush();}catch(e){refused=e.name==='StorageWriteError';}
        info.flushRefused=refused;
        // Pending state is not a successful write; close only this synthetic
        // browser context after verifying recoverability and old durable bytes.
      }
      return info;
    });
    console.log('CAPACITY_REFERENCE '+JSON.stringify(result));
    assert.equal(result.plainBytes,4197132);
    assert.ok(result.envelopeBytes>result.plainBytes);
    assert.equal(result.memoryIntact,true);
    assert.equal(result.recoveryIntact,true);
    if(result.durable){
      assert.equal(result.pending,false);assert.equal(result.reopenIntact,true);
      console.log('CAPACITY_RESULT reference-sized synthetic payload persisted and reopened in this Chromium runner');
    }else{
      assert.equal(result.pending,true);assert.equal(result.previousBytesIntact,true);
      assert.equal(result.previousRevisionIntact,true);assert.equal(result.previousPayloadIntact,true);
      assert.equal(result.flushRefused,true);assert.match(result.error?.message??'',/opslag.*vol/i);
      // Characterize the separate known Core 1.11.0 status-label defect.
      // A green characterization is NOT a capacity or diagnostic acceptance.
      if(!/opslag.*vol/i.test(result.storageError??'')){
        assert.equal(result.storageError,'Opslaan is mislukt.');
        console.log('CAPACITY_STATUS BLOCKER: direct error reports quota, storage status is generic');
      }
      console.log('CAPACITY_RESULT BLOCKER: reference-sized synthetic payload exceeds browser storage; previous durable envelope intact; recovery only, NOT capacity acceptance');
    }
  }finally{await capacityContext.close();}

} finally {await browser?.close();await new Promise(r=>server.close(r));}
