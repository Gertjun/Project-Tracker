// Two releases for the same origin: the shipped app (schema 1, exactly as in
// this repository) and a synthetic next release that carries the schema-2 test
// copy under its own version. Synthetic only; nothing here is ever distributed.
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {APP} from '../../js/config.js';
import {instrumentApp,form,password,github} from './workspace-harness.mjs';

export const shipped=APP.version,next='99.0.0';
const originals=new Map();
for(const path of ['js/config.js','js/app.js'])originals.set(path,await readFile(path));
const modules=[];
for(const dir of ['js/data','js/domain','js/history'])for(const name of await readdir(dir))modules.push('./'+dir+'/'+name);
function swap(text,from,to){
  assert.equal(text.split(from).length,2,'Niet precies één keer gevonden: '+from);
  return text.replace(from,()=>to);
}
// `edit` changes one file of the next release, to imitate a faulty release.
export function serve(release,edit=(_path,text)=>text){
  assert.ok([shipped,next].includes(release));
  instrumentApp((path,body)=>{
    if(release===shipped)return originals.get(path)??body;
    if(!['js/config.js','js/app.js','sw.js'].includes(path))return body;
    let text=body.toString('utf8');
    if(path==='js/config.js')text=swap(text,"version: '"+shipped+"'","version: '"+next+"'");
    if(path==='sw.js'){
      text=swap(text,"VERSION = '"+shipped+"'","VERSION = '"+next+"'");
      const extra=modules.filter(file=>!text.includes("'"+file+"'"));
      assert.ok(extra.length);
      text=swap(text,'const PRECACHE = [','const PRECACHE = ['+extra.map(file=>"'"+file+"',").join(''));
    }
    return edit(path,text);
  });
}
// The shipped app has no test hook: wrap render in the page, as in
// indexeddb-browser.mjs.
export async function unlockShipped(page){
  await form(page,'open').waitFor();
  await page.evaluate(async()=>{
    const {app}=await import('./js/app.js');
    if(globalThis.observed)return;
    globalThis.observed=true;const render=app.render;
    app.render=(node,ctx)=>{globalThis.appContext=ctx;return render(node,ctx);};
  });
  await form(page,'open').locator('[name=password]').fill(password);
  await form(page,'open').locator('[type=submit]').click();
  await page.getByText('Nog geen projecten',{exact:true}).waitFor();
}
export async function createShipped(page,settings={}){
  const f=form(page,'create');await f.waitFor();
  for(const name of ['password','confirm'])await f.locator('[name='+name+']').fill(password);
  await f.locator('[type=submit]').click();await unlockShipped(page);
  await page.evaluate(async extra=>globalThis.appContext.setDeviceSettings({...await globalThis.appContext.getDeviceSettings(),...extra}),
    {autoLockMinutes:12,...settings});
}
export const connected={github,autoSync:true};
export async function lock(page){
  await page.locator('#btn-lock').click();
  await page.getByText('Kluis vergrendeld.',{exact:true}).waitFor();
}
export const settingsOf=page=>page.evaluate(()=>(globalThis.probe?.ctx??globalThis.appContext).getDeviceSettings());
// What must survive an upgrade: the key wrapping, the password settings and the
// device identity, read from the exact stored bytes.
export function identity(bytes){
  const records=JSON.parse(bytes).flat().filter(row=>row.snapshot);
  assert.equal(records.length,1);
  assert.equal(records[0].state,'active');
  const {envelope,deviceId}=records[0].snapshot,{kdf,wrappedKey}=JSON.parse(envelope);
  assert.ok(kdf&&wrappedKey&&deviceId);
  return {kdf,wrappedKey,deviceId};
}
