// R09 controlled diagnostic: exact historical and direct references, identical workload.
// Temporary sibling modules preserve the original imports; no tracked test or runtime file changes.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {resolve} from 'node:path';
import {readFileSync,writeFileSync,unlinkSync} from 'node:fs';
function workload(source){
 const marker="test('stress diagnostic 100000 events, 10000 work items and a verified checkpoint',t=>{";
 const start=source.indexOf(marker);
 if(start<0||source.indexOf(marker,start+1)>=0)throw Error('Stress test not unique');
 const end=source.indexOf('\n});',start);
 if(end<0)throw Error('Stress test end missing');
 const helper=source.split('\n').filter(line=>line.startsWith('const id='));
 if(helper.length!==1)throw Error('ID helper not unique');
 return {start,end:end+4,body:source.slice(start,end+4),helper:helper[0]};
}
function instrument(source){
 const {start,end,body}=workload(source);
 const replace=(s,a,b)=>{if(s.split(a).length!==2)throw Error('Instrument anchor not unique: '+a);return s.replace(a,b);};
 let test=replace(body," const actorId=id(500000),events=[],items=10000,projects=10,count=100000;"," const fixtureStart=performance.now();\n const actorId=id(500000),events=[],items=10000,projects=10,count=100000;\n const twoActors=process.env.R09_ACTORS==='2';");
 test=replace(test,"events.push({eventId:id(n),actorId,actorSeq:n,","events.push({eventId:id(n),actorId:twoActors&&n%2===0?id(500001):actorId,actorSeq:twoActors?Math.ceil(n/2):n,");
 test=replace(test," const start=performance.now(),p=projectHistory(events),replayed=performance.now();",
 " const fixtureMs=Math.round(performance.now()-fixtureStart);\n"+
 " const fixtureMemory=process.memoryUsage();\n"+
 " t.diagnostic('R09_FIXTURE '+JSON.stringify({fixtureMs,events:events.length,rssBytes:fixtureMemory.rss,heapUsedBytes:fixtureMemory.heapUsed,peakSoFarKiB:process.resourceUsage().maxRSS}));\n"+
 " if(process.env.R09_FIXTURE_ONLY==='1'){assert.equal(events.length,count);assert.equal(events.at(-1).eventId,id(count));return;}\n"+
 " const start=performance.now(),p=projectHistory(events),replayed=performance.now();");
 test=replace(test," const end=performance.now();"," const end=performance.now();\n"+
 " const validationMemory=process.memoryUsage();\n"+
 " t.diagnostic('R09_VALIDATION_BOUNDARY '+JSON.stringify({rssBytes:validationMemory.rss,heapUsedBytes:validationMemory.heapUsed,peakSoFarKiB:process.resourceUsage().maxRSS}));");
 return source.slice(0,start)+test+source.slice(end);
}
const historical=resolve(process.argv[2]??''),reference=resolve(process.argv[3]??''),candidate=process.cwd();
assert.equal(new Set([historical,reference,candidate]).size,3);
const variants={historical,reference,candidate};
const sha=cwd=>{
 const r=spawnSync('git',['rev-parse','HEAD'],{cwd,encoding:'utf8'});
 assert.equal(r.status,0,r.stderr);return r.stdout.trim();
};
const commits=Object.fromEntries(Object.entries(variants).map(([v,cwd])=>[v,sha(cwd)]));
assert.equal(commits.historical,'1cc5cb6dbb9cffb36c8f46fd3876f6979d723483');
assert.equal(commits.reference,'369079ecf9d808178f24199db76afc7bce7dc187');
assert.equal(new Set(Object.values(commits)).size,3);
const testPath='tests/history-performance.test.js';
const pattern='^stress diagnostic 100000 events, 10000 work items and a verified checkpoint$';
const original=Object.fromEntries(Object.entries(variants).map(([v,cwd])=>[v,readFileSync(resolve(cwd,testPath),'utf8')]));
const base=workload(original.historical);
for(const source of Object.values(original)){
 const w=workload(source);assert.equal(w.body,base.body,'Stress workload changed');assert.equal(w.helper,base.helper,'ID helper changed');
}
// Compare the unchanged branch workload on the same runner.
const branchPattern='^branched reference-size history preserves conflicts, safe subset and original checkpoint$';
function exactSection(source,anchor,endMarker){
 const start=source.indexOf(anchor);
 assert.ok(start>=0&&source.indexOf(anchor,start+1)===-1,'Missing or ambiguous branch fixture');
 const end=source.indexOf(endMarker,start);
 assert.ok(end>=0,'Incomplete branch fixture');
 return source.slice(start,end+endMarker.length);
}
const branchSections=source=>[
 exactSection(source,'function referenceEvents(){','\n}'),
 exactSection(source,"test('branched reference-size history preserves conflicts, safe subset and original checkpoint',t=>{",'\n});')
];
for(const source of Object.values(original))assert.deepEqual(branchSections(source),branchSections(original.historical),'Branch fixture changed');
const temporary='tests/.r09-measure-'+process.pid+'.mjs',created=[];
const parse=(output,tag)=>{
 const lines=output.split('\n').filter(line=>line.includes(tag+' '));
 assert.equal(lines.length,1,'Missing or repeated '+tag);
 return JSON.parse(lines[0].slice(lines[0].indexOf(tag+' ')+tag.length+1));
};
function run(variant,round,fixtureOnly,actors){
 const cwd=variants[variant];
 const r=spawnSync('/usr/bin/time',['-f','R09_PROCESS_MAX_RSS_KIB %M',process.execPath,
  '--experimental-default-type=module','--test-name-pattern='+pattern,temporary],
  {cwd,encoding:'utf8',timeout:180000,maxBuffer:4*1024*1024,env:{...process.env,R09_FIXTURE_ONLY:fixtureOnly?'1':'0',R09_ACTORS:String(actors)}});
 assert.equal(r.status,0,r.error?.message??r.stderr+'\n'+r.stdout);
 assert.match(r.stdout,/# pass 1\b/);
 const rss=r.stderr.match(/R09_PROCESS_MAX_RSS_KIB (\d+)/);
 assert.ok(rss,'Missing OS peak RSS');
 const fixture=parse(r.stdout,'R09_FIXTURE');assert.equal(fixture.events,100000);
 assert.ok(Number.isSafeInteger(fixture.fixtureMs)&&fixture.fixtureMs>=0);
 for(const key of ['rssBytes','heapUsedBytes','peakSoFarKiB'])assert.ok(Number.isSafeInteger(fixture[key])&&fixture[key]>0);
 const peakRssKiB=Number(rss[1]);assert.ok(peakRssKiB>0);
 const row={variant,round,actors,commit:commits[variant],phase:fixtureOnly?'fixture-only':'full',peakRssKiB,fixture};
 if(!fixtureOnly){
  const data=parse(r.stdout,'PERF_STRESS_DOMAIN'),validationBoundary=parse(r.stdout,'R09_VALIDATION_BOUNDARY');
  assert.equal(data.events,100000);assert.equal(data.items,10000);assert.equal(data.projects,10);
  assert.equal(data.checkpoints,1);assert.equal(data.bytes,actors===1?44365729:44354622);
  for(const key of ['rssBytes','heapUsedBytes','peakSoFarKiB'])assert.ok(Number.isSafeInteger(validationBoundary[key])&&validationBoundary[key]>0);
  Object.assign(row,{...data,validationBoundary});
 }else assert.ok(!r.stdout.includes('PERF_STRESS_DOMAIN '),'Fixture-only executed full validation');
 console.log('R09_AB_RUN '+JSON.stringify(row));return row;
}
function runBranch(variant,round){
 const cwd=variants[variant];
 const r=spawnSync('/usr/bin/time',['-f','R09_PROCESS_MAX_RSS_KIB %M',process.execPath,
  '--experimental-default-type=module','--test-name-pattern='+branchPattern,temporary],
  {cwd,encoding:'utf8',timeout:180000,maxBuffer:4*1024*1024,env:{...process.env,R09_FIXTURE_ONLY:'0',R09_ACTORS:'1'}});
 assert.equal(r.status,0,r.error?.message??r.stderr+'\n'+r.stdout);
 assert.match(r.stdout,/# pass 1\b/);
 const rss=r.stderr.match(/R09_PROCESS_MAX_RSS_KIB (\d+)/);
 assert.ok(rss,'Missing branch process RSS');
 const data=parse(r.stdout,'PERF_REFERENCE_BRANCH');
 assert.equal(data.events,10004);assert.equal(data.projects,10);assert.equal(data.items,1000);
 assert.equal(data.conflicts,1);assert.equal(data.blocked,4);assert.equal(data.safeEntities,808);
 for(const key of ['inspectMs','checkpointVerifyMs'])assert.ok(Number.isSafeInteger(data[key])&&data[key]>=0);
 const peakRssKiB=Number(rss[1]);assert.ok(peakRssKiB>0);
 const row={variant,round,commit:commits[variant],phase:'branch-reference',peakRssKiB,...data};
 console.log('R09_BRANCH_RUN '+JSON.stringify(row));return row;
}
const branchRows=[];
const rows=[];
try{
 for(const [variant,cwd] of Object.entries(variants)){
  const file=resolve(cwd,temporary);writeFileSync(file,instrument(original[variant]),{flag:'wx'});created.push(file);
 }
 const orders=[['historical','reference','candidate'],['reference','candidate','historical'],['candidate','historical','reference']];
 for(const actors of [1,2])for(const [i,order] of orders.entries())for(const variant of order){
  rows.push(run(variant,i+1,true,actors));rows.push(run(variant,i+1,false,actors));
 }
 for(const [i,order] of orders.entries())for(const variant of order)branchRows.push(runBranch(variant,i+1));
}finally{for(const file of created)unlinkSync(file);}
const metric=(rows,fn)=>{
 const a=rows.map(fn).sort((x,y)=>x-y);assert.equal(a.length,3);assert.ok(a.every(Number.isFinite));
 return {min:a[0],median:a[1],max:a[2]};
};
const summarize=(variant,actors)=>{
 const fixture=rows.filter(r=>r.actors===actors&&r.variant===variant&&r.phase==='fixture-only'),full=rows.filter(r=>r.actors===actors&&r.variant===variant&&r.phase==='full');
 return {fixtureOnlyPeakRssKiB:metric(fixture,r=>r.peakRssKiB),fixtureOnlyMs:metric(fixture,r=>r.fixture.fixtureMs),
  fullPeakRssKiB:metric(full,r=>r.peakRssKiB),fullFixtureMs:metric(full,r=>r.fixture.fixtureMs),
  fixtureBoundaryRssBytes:metric(full,r=>r.fixture.rssBytes),validationBoundaryRssBytes:metric(full,r=>r.validationBoundary.rssBytes),
  validationBoundaryPeakSoFarKiB:metric(full,r=>r.validationBoundary.peakSoFarKiB),
  replayMs:metric(full,r=>r.replayMs),checkpointAndValidationMs:metric(full,r=>r.checkpointAndValidationMs),
  heapUsedBytes:metric(full,r=>r.heapUsedBytes)};
};
for(const actors of [1,2])console.log((actors===1?'R09_AB_SUMMARY ':'R09_MULTI_ACTOR_SUMMARY ')+JSON.stringify({node:process.version,platform:process.platform,arch:process.arch,commits,actors,
 historical:summarize('historical',actors),reference:summarize('reference',actors),candidate:summarize('candidate',actors),
 limitations:'Fixture-only and full are separate fresh processes; boundary RSS is a snapshot, peak-so-far is cumulative, full peak includes fixture and validation; no subtraction as isolated validation peak, no renderer/PSS/native evidence or timing threshold'}));

const summarizeBranch=variant=>{
 const group=branchRows.filter(r=>r.variant===variant);
 return {peakRssKiB:metric(group,r=>r.peakRssKiB),inspectMs:metric(group,r=>r.inspectMs),checkpointVerifyMs:metric(group,r=>r.checkpointVerifyMs)};
};
console.log('R09_BRANCH_SUMMARY '+JSON.stringify({node:process.version,platform:process.platform,arch:process.arch,commits,events:10004,projects:10,items:1000,conflicts:1,blocked:4,safeEntities:808,
 historical:summarizeBranch('historical'),reference:summarizeBranch('reference'),candidate:summarizeBranch('candidate'),limitations:'Whole process peak includes fixture, creation/verification of original checkpoint and both forward/reversed inspection; no isolated operation peak or browser/native threshold'}));
