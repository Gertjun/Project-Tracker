import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname } from 'node:path';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE);
const mime={'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png'};
const server=createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  if(!url.pathname.startsWith('/Project-Tracker/')) return res.writeHead(404).end();
  const path=url.pathname.slice('/Project-Tracker/'.length)||'index.html';
  const type=mime[extname(path)];
  if(!type || !/^[a-zA-Z0-9._/-]+$/.test(path) || path.split('/').includes('..')) return res.writeHead(404).end();
  try {const bytes=await readFile(path);res.writeHead(200,{'Content-Type':type}).end(bytes);}catch{res.writeHead(404).end();}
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
  assert.ok(names.includes('shell:/Project-Tracker/:0.1.2'));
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
} finally {await browser?.close();await new Promise(r=>server.close(r));}
