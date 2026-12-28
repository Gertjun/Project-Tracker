import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyDomain} from '../js/data/schema.js';
import {prepareDomainMutation,assertAppendOnly} from '../js/domain/mutation-boundary.js';
import {initialData as foundation} from '../js/data/foundation.js';
import {validateCandidate} from '../js/data/candidate.js';
const id=n=>'c0000000-0000-4000-8000-'+n.toString(16).padStart(12,'0');
const actorId=id(100),p=id(200);
const request={kind:'command',input:{eventId:id(1),actorId,recordedAt:1000,effects:[{entityType:'project',entityId:p,action:'create',values:{title:'Synthetic',description:'',status:'active',priority:3,archived:false}}]}};
test('append-only mutation boundary adds exactly one event or checkpoint and preserves metadata',()=>{
 const base={...emptyDomain(),__pwaSync:{version:1,devices:{},deletions:{}}};
 const first=prepareDomainMutation(base,request).data;
 const second=prepareDomainMutation(first,{kind:'checkpoint',input:{id:id(300),actorId,observedAt:1100}}).data;
 assert.equal(second.events.length,1);assert.equal(second.checkpoints.length,1);
 assert.deepEqual(second.__pwaSync,base.__pwaSync);assert.deepEqual(first.events,second.events);
 assert.equal(base.events.length,0);assert.equal(first.checkpoints.length,0);
 // Offering exactly the same request again is safe (PT-D22); other content is not.
 assert.deepEqual(prepareDomainMutation(second,request),{status:'repeated',data:second,event:second.events[0]});
 assert.throws(()=>prepareDomainMutation(second,{...request,input:{...request.input,recordedAt:1001}}),e=>e.code==='EVENT_ID_COLLISION');
 assert.throws(()=>prepareDomainMutation(foundation(),request),e=>e.code==='INVALID_MUTATION_SCHEMA');
 assert.throws(()=>prepareDomainMutation(second,{kind:'replace',input:base}),e=>e.code==='INVALID_MUTATION_REQUEST');
});
test('individually valid but shortened/rewritten history is rejected by mutation boundary',()=>{
 const before=prepareDomainMutation(emptyDomain(),request).data;
 const shorter=emptyDomain(),rewritten=structuredClone(before);
 rewritten.events[0].effects[0].values.title='Rewritten';
 assert.equal(validateCandidate(shorter),true);assert.equal(validateCandidate(rewritten),true);
 assert.throws(()=>assertAppendOnly(before,shorter),e=>e.code==='HISTORY_LOSS');
 assert.throws(()=>assertAppendOnly(before,rewritten),e=>e.code==='HISTORY_LOSS');
 const withCheckpoint=prepareDomainMutation(before,{kind:'checkpoint',input:{id:id(300),actorId,observedAt:1100}}).data;
 assert.throws(()=>assertAppendOnly(withCheckpoint,before),e=>e.code==='HISTORY_LOSS');
 const meta={...before,__pwaSync:{version:1,devices:{},deletions:{}}};
 assert.throws(()=>assertAppendOnly(before,meta),e=>e.code==='CORE_METADATA_MUTATION');
});
