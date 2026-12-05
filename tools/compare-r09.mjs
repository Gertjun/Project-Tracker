// Controlled diagnostic only. The baseline and candidate are executed in
// separate fresh Node processes on the same runner, using the same domain test.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {resolve} from 'node:path';
import {readFileSync} from 'node:fs';
const baseline=resolve(process.argv[2]??'');
const candidate=process.cwd();
assert.notEqual(baseline,candidate);
const sha=cwd=>{
 const r=spawnSync('git',['rev-parse','HEAD'],{cwd,encoding:'utf8'});
 assert.equal(r.status,0,r.stderr);return r.stdout.trim();
};
const baselineSha=sha(baseline),candidateSha=sha(candidate);
assert.equal(baselineSha,'1cc5cb6dbb9cffb36c8f46fd3876f6979d723483');
assert.notEqual(candidateSha,baselineSha);
const testPath='tests/history-performance.test.js';
const pattern='^stress diagnostic 100000 events, 10000 work items and a verified checkpoint$';
// The stress workload must be identical, not merely similarly named.
const source=cwd=>readFileSync(resolve(cwd,testPath),'utf8').split("test('stress diagnostic 100000 events, 10000 work items and a verified checkpoint'")[1]?.split("\n});")[0];
assert.ok(source(baseline));assert.equal(source(candidate),source(baseline),'Stress fixture changed');
const rows=[];
for(const [round,order] of [[1,['baseline','candidate']],[2,['candidate','baseline']],[3,['baseline','candidate']]]){
 for(const variant of order){
  const cwd=variant==='baseline'?baseline:candidate;
  const r=spawnSync('/usr/bin/time',['-f','R09_PROCESS_MAX_RSS_KIB %M',process.execPath,
    '--experimental-default-type=module','--test-name-pattern='+pattern,testPath],
    {cwd,encoding:'utf8',timeout:180000,maxBuffer:4*1024*1024});
  assert.equal(r.status,0,r.error?.message??r.stderr+'\n'+r.stdout);
  assert.match(r.stdout,/# pass 1\b/);
  const diagnostic=r.stdout.match(/PERF_STRESS_DOMAIN (\{[^\n]+\})/);
  const rss=r.stderr.match(/R09_PROCESS_MAX_RSS_KIB (\d+)/);
  assert.ok(diagnostic&&rss,'Missing diagnostic or OS peak RSS');
  const data=JSON.parse(diagnostic[1]);
  assert.equal(data.events,100000);assert.equal(data.items,10000);assert.equal(data.projects,10);
  assert.equal(data.checkpoints,1);assert.equal(data.bytes,44365729);
  const row={variant,round,commit:variant==='baseline'?baselineSha:candidateSha,peakRssKiB:Number(rss[1]),...data};
  rows.push(row);console.log('R09_AB_RUN '+JSON.stringify(row));
 }
}
const metric=(rows,key)=>{const a=rows.map(r=>r[key]).sort((a,b)=>a-b);return {min:a[0],median:a[1],max:a[2]};};
const summarize=variant=>Object.fromEntries(['peakRssKiB','replayMs','checkpointAndValidationMs','heapUsedBytes'].map(k=>[k,metric(rows.filter(r=>r.variant===variant),k)]));
console.log('R09_AB_SUMMARY '+JSON.stringify({node:process.version,platform:process.platform,arch:process.arch,baselineSha,candidateSha,baseline:summarize('baseline'),candidate:summarize('candidate'),limitations:'Linux Node process peak including fixture construction and validation; no renderer/PSS or native evidence; no timing threshold'}));
