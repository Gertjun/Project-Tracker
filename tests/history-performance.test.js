// Diagnostic workload, not a platform benchmark or a release threshold.
import test from 'node:test';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {projectHistory} from '../js/history/resolution.js';
import {indexEvents} from '../js/history/causality.js';
import {projectUncontested} from '../js/history/projection.js';
import {emptyDomain} from '../js/data/schema.js';
import {validateCandidate} from '../js/data/candidate.js';
const id=n=>'d0000000-0000-4000-8000-'+n.toString(16).padStart(12,'0');
function fixture(count,projects){
 const actorId=id(100000),events=[];
 for(let n=1;n<=count;n++){
  const entityId=id(200000+((n-1)%projects));
  const effect=n<=projects?{entityType:'project',entityId,action:'create',values:{title:'Synthetic '+n,description:'',status:'active',priority:3,archived:false}}:
    {entityType:'project',entityId,action:'patch',values:{description:'Synthetic revision '+n}};
  events.push({eventId:id(n),actorId,actorSeq:n,parentEventIds:n===1?[]:[id(n-1)],eventVersion:1,recordedAt:1000+n,type:'command',effects:[effect]});
 }
 return {...emptyDomain(),events};
}
test('diagnostic replay measurements for 100, 1000 and 10000 linear events, no timing threshold',t=>{
 for(const count of [100,1000,10000]){
  const data=fixture(count,10),a=performance.now(),index=indexEvents(data.events),b=performance.now(),out=projectHistory(data.events),c=performance.now();
  assert.equal(index.order.length,count);assert.equal(out.status,'known');assert.equal(out.state.size,10);
  assert.equal(validateCandidate(data),true);const d=performance.now();
  t.diagnostic('PERF '+JSON.stringify({events:count,projects:10,bytes:Buffer.byteLength(JSON.stringify(data)),indexMs:Math.round(b-a),replayMs:Math.round(c-b),validationMs:Math.round(d-c)}));
 }
});
test('formerly blocked 2100 same-entity writes and 10000 writes remain intact; work limit still enforced',t=>{
 for(const count of [2100,10000]){
  const data=fixture(count,1),start=performance.now(),p=projectHistory(data.events);
  assert.equal(p.status,'known');assert.equal(p.state.size,1);
  assert.equal([...p.state.values()][0].fields.description,'Synthetic revision '+count);
  assert.equal(data.events.length,count);assert.equal(validateCandidate(data),true);
  t.diagnostic('PERF_HOT '+JSON.stringify({events:count,ms:Math.round(performance.now()-start)}));
  assert.throws(()=>projectUncontested(data.events,{workLimit:count-1}),e=>e.code==='REPLAY_LIMIT');
 }
});
