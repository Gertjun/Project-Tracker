// WP2.6. Serve the shipped client against a detached synthetic IndexedDB copy.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {id,project,command,checkpoint,device,github0,create,submit,stored,close,
  instrumentApp,form,password,unlock,data,
  setSync,syncNow,github,second} from './fixtures/workspace-harness.mjs';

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

  // The same refusal with GitHub and automatic sync switched on, while the
  // schema-2 vault is also on the imitated GitHub.
  const shared=github0(), b=await device(shared);
  await create(b.page);
  const secret='private-'+id();
  assert.deepEqual(await submit(b.page,command(project(id(),secret))),['committed']);
  await setSync(b.page,true);
  await syncNow(b.page);
  const history=await data(b.page);
  await lock(b.page);
  const linked=await stored(b.page), vault=await b.context.storageState({indexedDB:true});
  assert.deepEqual(b.errors,[]);
  await b.context.close();
  const uploaded=shared.content, puts=shared.puts;
  assert.ok(puts>0);
  const traffic=[];
  shared.intercept=({request})=>{traffic.push(request.method());return false;};

  instrumentApp((path,body)=>originals.get(path)??body);
  const stale=await device(shared,'',vault);
  await form(stale.page,'open').locator('[name=password]').fill(password);
  await form(stale.page,'open').locator('[type=submit]').click();
  await stale.page.getByText('De app kan deze kluisinhoud niet veilig openen.',{exact:false}).waitFor();
  // Coming back online is what starts a sync by itself in an open vault.
  await stale.context.setOffline(true);
  await stale.context.setOffline(false);
  await stale.page.waitForTimeout(3000);
  assert.deepEqual(traffic,[]);
  assert.equal(await stored(stale.page),linked);
  assert.deepEqual(stale.errors,[]);
  await stale.context.close();

  // An empty device with the old version reads the vault once and stores nothing.
  const empty=await device(shared);
  await form(empty.page,'create').waitFor();
  const nothing=await stored(empty.page);
  await empty.page.locator('details[data-fold=restoreRemote] summary').click();
  const get=form(empty.page,'restoreRemote');
  for(const [name,value] of Object.entries({owner:github.owner,repo:github.repo,token:github.token,password}))
    await get.locator('[name='+name+']').fill(value);
  await get.locator('[type=submit]').click();
  await empty.page.getByText('De inhoud past niet bij deze app of deze appversie.',{exact:false}).waitFor();
  assert.deepEqual(traffic,['GET']);
  assert.equal(await stored(empty.page),nothing);
  assert.ok(!(await empty.page.locator('body').innerText()).includes(secret));
  assert.deepEqual(empty.errors,[]);
  await empty.context.close();
  assert.equal(shared.content,uploaded);
  assert.equal(shared.puts,puts);

  // The new version still reads the same vault from GitHub.
  instrumentApp((path,body)=>body);
  const next=await second(shared);
  assert.deepEqual(await data(next.page),history);
  assert.deepEqual(next.errors,[]);
  await next.context.close();
  console.log('PASS WP2.6 old client with GitHub: no upload, nothing stored on an empty device');
} finally {await close();}
