import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const root=process.argv[2];if(!root)throw Error('Release directory required.');
const bytes=await readFile('core-manifest.json');
assert.deepEqual(await readFile(resolve(root,'core-manifest.json')),bytes);
const manifest=JSON.parse(bytes);
for(const path of manifest.allowlist)assert.deepEqual(await readFile(resolve(root,path)),await readFile(path),'Release mismatch: '+path);
console.log('Official archive matches manifest and '+manifest.allowlist.length+' vendor files byte for byte.');
