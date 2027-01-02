// WP2.6. Serve the shipped client against a detached synthetic IndexedDB copy.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {id,project,command,checkpoint,device,github0,create,submit,stored,close,
  instrumentApp,form,password,unlock,data} from './fixtures/workspace-harness.mjs';

try {
  const remote=github0(), a=await device(remote);
  await create(a.page);
  const marker='private-'+id();
  for(const request of [command(project(id(),marker)),checkpoint()])
    assert.deepEqual(await submit(a.page,request),['committed']);
  const expected=await data(a.page);
  const lock=async page=>{
    await page.locator('#btn-lock').click();
    await page.getByText('Kluis vergrendeld.',{exact:true}).waitFor();
  };
  await lock(a.page);
  const bytes=await stored(a.page);
  assert.ok(bytes.length>500&&!bytes.includes(marker));
  const copy=await a.context.storageState({indexedDB:true});
  assert.deepEqual(a.errors,[]);
  await a.context.close();

  const originals=new Map();
  for(const path of ['js/config.js','js/app.js'])originals.set(path,await readFile(path));
  instrumentApp((path,body)=>originals.get(path)??body);
  const old=await device(remote,'',copy);
  const open=form(old.page,'open');
  await open.waitFor();
  assert.equal(await stored(old.page),bytes);
  await open.locator('[name=password]').fill(password);
  await open.locator('[type=submit]').click();
  await old.page.getByText('De app kan deze kluisinhoud niet veilig openen.',{exact:false}).waitFor();
  assert.ok(!(await old.page.locator('body').innerText()).includes(marker));
  assert.equal(await stored(old.page),bytes);
  assert.deepEqual(old.errors,[]);
  const retained=await old.context.storageState({indexedDB:true});
  await old.context.close();

  instrumentApp((path,body)=>body);
  const current=await device(remote,'',retained);
  await unlock(current.page);
  assert.deepEqual(await data(current.page),expected);
  await lock(current.page);
  await current.page.waitForFunction(()=>!!navigator.serviceWorker.controller);
  await current.page.reload();
  await form(current.page,'open').waitFor();
  assert.ok(await current.page.evaluate(()=>!!navigator.serviceWorker.controller));
  const url=current.page.url();
  await current.page.close();
  await current.context.setOffline(true);
  const fresh=await current.context.newPage();
  fresh.on('pageerror',e=>current.errors.push(e.message));
  await fresh.goto(url);
  await unlock(fresh);
  assert.deepEqual(await data(fresh),expected);
  assert.equal(remote.puts,0);
  assert.deepEqual(current.errors,[]);
  await current.context.close();
  console.log('PASS WP2.6 old client refusal and offline reopen');
} finally {await close();}
