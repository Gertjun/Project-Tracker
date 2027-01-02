// Regression of the app screens on the localStorage shell of the pinned Core.
// Only the served test copy of config.js differs;
// the shipped app selects IndexedDB (see indexeddb-browser.mjs).
const line="  vaultStorageBackend: 'indexedDB',\n";
export function legacyStorageConfig(path,bytes){
 if(path!=='js/config.js')return bytes;
 const text=bytes.toString('utf8');
 if(text.split(line).length!==2)throw new Error('Opslagkeuze in js/config.js niet gevonden.');
 return Buffer.from(text.replace(line,''));
}
