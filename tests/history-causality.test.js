import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyDomain,assertDomainEnvelope,canonicalString,LIMITS} from '../js/data/schema.js';
import {indexEvents,unionEvents,assertEvent} from '../js/history/causality.js';
const id=n=>'00000000-0000-4000-8000-'+n.toString(16).padStart(12,'0');
const actorA=id(100),actorB=id(101),actorC=id(102),project=id(200);
const effect=(entityId=project,title='Synthetic project')=>({entityType:'project',entityId,action:'create',values:{title,description:'',status:'draft',priority:3,archived:false}});
const patch=title=>({entityType:'project',entityId:project,action:'patch',values:{title}});
const event=(n,actorId,actorSeq,parents=[],effects=[effect()],extra={})=>({eventId:id(n),actorId,actorSeq,parentEventIds:parents.map(id).sort(),eventVersion:1,recordedAt:2000-n,type:'command',effects,...extra});
const a=event(1,actorA,1);
const b=event(2,actorA,2,[1],[patch('A')]);
const c=event(3,actorB,1,[1],[patch('B')]);
const d=event(4,actorC,1,[2,3],[patch('Resolved')],{type:'resolution',reason:'Synthetic resolution',resolves:[id(2),id(3)]});
const code=(fn,c)=>assert.throws(fn,e=>e.code===c);
test('causal order ignores clock skew, closure and concurrent branches',()=>{
 const i=indexEvents([d,c,a,b]);
 assert.deepEqual(i.order.map(e=>e.eventId),[id(1),id(2),id(3),id(4)]);
 assert.deepEqual(i.frontier,[id(4)]);assert.equal(i.happensBefore(id(1),id(4)),true);
 assert.equal(i.happensBefore(id(2),id(3)),false);assert.equal(i.happensBefore(id(3),id(2)),false);
 assert.deepEqual(i.closure([id(2)]).map(e=>e.eventId),[id(1),id(2)]);
 assert.deepEqual(i.closure([id(2),id(3)]).map(e=>e.eventId),[id(1),id(2),id(3)]);
});
test('union associative commutative idempotent and detached; canonical field order',()=>{
 const x=[a,b],y=[a,c],z=[a,b,c,d];
 assert.deepEqual(unionEvents(x,y),unionEvents(y,x));
 assert.deepEqual(unionEvents(x,x),x);
 assert.deepEqual(unionEvents(unionEvents(x,y),z),unionEvents(x,unionEvents(y,z)));
 const merged=unionEvents(x,y);merged[0].effects[0].values.title='Mutated';assert.equal(a.effects[0].values.title,'Synthetic project');
 const reordered=Object.fromEntries(Object.entries(a).reverse());assert.equal(canonicalString(a),canonicalString(reordered));
 assert.deepEqual(unionEvents([a],[reordered]),[a]);
});
test('missing parents, cycles, actor sequence reuse/gap, unobserved resolution and divergent ID reject',()=>{
 code(()=>indexEvents([b]),'MISSING_PARENT');
 code(()=>indexEvents([a,a]),'DUPLICATE_EVENT');
 code(()=>indexEvents([a,event(2,actorA,1)]),'ACTOR_COLLISION');
 code(()=>indexEvents([a,event(2,actorA,3,[1])]),'ACTOR_CHAIN');
 code(()=>indexEvents([event(1,actorA,1,[2]),event(2,actorB,1,[1])]),'CAUSAL_CYCLE');
 code(()=>indexEvents([a,b,c,{...d,parentEventIds:[id(2)]}]),'UNOBSERVED_RESOLUTION');
 code(()=>unionEvents([a],[{...a,recordedAt:999}]),'EVENT_ID_COLLISION');
 code(()=>unionEvents([a,b],[a,event(5,actorA,2,[1])]),'ACTOR_COLLISION');
});
test('strict versions, dates, numeric fields, unknown properties and atomic effect envelopes',()=>{
 assertDomainEnvelope(emptyDomain());
 code(()=>assertDomainEnvelope({...emptyDomain(),schema:3}),'INVALID_PAYLOAD');
 code(()=>assertDomainEnvelope({...emptyDomain(),__pwaSync:{version:1,devices:{},deletions:{'events:x':1}}}),'INVALID_PAYLOAD');
 for(const e of [{...a,eventVersion:2},{...a,effectiveDate:'2026-02-30'},{...a,parentEventIds:[id(1)]},{...a,unknown:true}])code(()=>assertEvent(e),'INVALID_EVENT');
 code(()=>assertEvent({...a,effects:[effect(),patch('x')]}),'DUPLICATE_EFFECT');
 code(()=>assertEvent({...a,effects:[{...effect(),values:{...effect().values,deleted:true}}]}),'INVALID_ENTITY');
 code(()=>assertEvent({...a,effects:[{...effect(),values:{...effect().values,portfolioWeight:Infinity}}]}),'INVALID_ENTITY');
});

test('compact single-actor vectors agree with independent parent traversal, including redundant parents and skewed IDs',()=>{
 // Neither clock time nor UUID lexical order represents the causal sequence.
 const ids=[18,9,16,2,13,7,3,14,5,12,4,11,6,10,8,15,1,17];
 const chain=ids.map((n,i)=>event(n,actorA,i+1,i===0?[]:i%3===0?[ids[i-1],ids[i-3]]:[ids[i-1]],[i===0?effect():patch('Step '+i)]));
 const byId=new Map(chain.map(e=>[e.eventId,e]));
 function ancestors(frontier){
  const seen=new Set(),pending=[...frontier];
  while(pending.length){const next=pending.pop();if(seen.has(next))continue;seen.add(next);pending.push(...byId.get(next).parentEventIds);}
  return seen;
 }
 const lists=[chain,[...chain].reverse(),[...chain.slice(7),...chain.slice(0,7)]];
 for(const input of lists){
  const ix=indexEvents(input);
  assert.deepEqual(ix.order.map(e=>e.eventId),ids.map(id));assert.deepEqual(ix.frontier,[id(ids.at(-1))]);
  for(const a of chain)for(const b of chain)assert.equal(ix.happensBefore(a.eventId,b.eventId),a!==b&&ancestors([b.eventId]).has(a.eventId));
  for(const frontier of [[],...ids.map(n=>[id(n)]),[id(ids[3]),id(ids[15])].sort(),[id(ids[2]),id(ids[17])].sort()]){
   const expected=ancestors(frontier);assert.deepEqual(ix.closure(frontier),chain.filter(e=>expected.has(e.eventId)));
  }
  code(()=>ix.closure([id(999)]),'UNKNOWN_FRONTIER');
  code(()=>ix.closure([id(1),id(1)]),'INVALID_FRONTIER');
  code(()=>ix.happensBefore(id(999),chain[0].eventId),'UNKNOWN_EVENT');
  code(()=>ix.happensBefore(chain[0].eventId,id(999)),'UNKNOWN_EVENT');
 }
 const empty=indexEvents([]);assert.deepEqual(empty.closure([]),[]);assert.deepEqual(empty.frontier,[]);
 // Index queries retain the captured observation, not the later caller-mutated sequence.
 const detached=structuredClone(chain),ix=indexEvents(detached);detached.at(-1).actorSeq=1;
 assert.equal(ix.happensBefore(detached[10].eventId,detached.at(-1).eventId),true);
});
test('single actor compression does not bypass validation of causality or resolution observation',()=>{
 const first=event(21,actorA,1),second=event(22,actorA,2,[21],[patch('Second')]);
 const third=event(23,actorA,3,[22],[patch('Third')],{type:'resolution',reason:'Synthetic observation',resolves:[id(21),id(22)]});
 assert.deepEqual(indexEvents([third,first,second]).order,[first,second,third]);
 const future=event(24,actorA,4,[23],[patch('Future')]);
 code(()=>indexEvents([first,second,{...third,resolves:[id(21),id(24)]},future]),'UNOBSERVED_RESOLUTION');
 code(()=>indexEvents([first,{...second,parentEventIds:[]}]),'ACTOR_CHAIN');
 code(()=>indexEvents([first,{...second,actorSeq:3}]),'ACTOR_CHAIN');
 code(()=>indexEvents([first,{...second,parentEventIds:[id(999)]}]),'MISSING_PARENT');
 code(()=>indexEvents([first,{...second,actorSeq:1}]),'ACTOR_COLLISION');
 code(()=>indexEvents([{...first,parentEventIds:[id(22)]},second]),'CAUSAL_CYCLE');
});

test('WP2.1 exact UUID, version and collection admission bounds',()=>{
 const make=(...args)=>({...event(...args),recordedAt:1000});
 const envelope=emptyDomain();
 // Envelope shape limits only; replay still validates every record.
 for(const [key,limit] of [['events',LIMITS.events],['checkpoints',LIMITS.checkpoints]]){
  assertDomainEnvelope({...envelope,[key]:Array(limit).fill(null)});
  code(()=>assertDomainEnvelope({...envelope,[key]:Array(limit+1).fill(null)}),'INVALID_PAYLOAD');
 }
 for(const values of [{appId:'foreign'},{stage:'foundation'},{schema:1},{projectionVersion:2},{unknown:1}])
  code(()=>assertDomainEnvelope({...envelope,...values}),'INVALID_PAYLOAD');
 const actors=Array.from({length:LIMITS.actors},(_,i)=>make(1000+i,id(2000+i),1,[],[effect(id(3000+i))]));
 assert.equal(indexEvents(actors).byActor.size,LIMITS.actors);
 code(()=>indexEvents([...actors,make(4000,id(5000),1,[],[effect(id(6000))])]),'ACTOR_LIMIT');
 const parents=Array.from({length:LIMITS.parents},(_,i)=>i+1000);
 assertEvent(make(7000,actorA,LIMITS.events,parents));
 code(()=>assertEvent(make(7000,actorA,LIMITS.events,[...parents,8000])),'INVALID_EVENT');
 code(()=>assertEvent(make(7000,actorA,LIMITS.events+1,parents)),'INVALID_EVENT');
 const effects=Array.from({length:LIMITS.effects},(_,i)=>effect(id(i+9000)));
 assertEvent(make(7000,actorA,1,[],effects));
 code(()=>assertEvent(make(7000,actorA,1,[],[...effects,effect(id(10000))])),'INVALID_EVENT');
 code(()=>assertEvent(make(7000,actorA,1,[],[])),'INVALID_EVENT');
 for(const bad of ['00000000-0000-3000-8000-000000000001','00000000-0000-4000-7000-000000000001','00000000-0000-4000-8000-00000000000A','not-uuid'])
  for(const key of ['eventId','actorId'])code(()=>assertEvent({...a,[key]:bad}),'INVALID_EVENT');
 code(()=>assertEvent({...a,effects:[effect('not-uuid')]}),'INVALID_EFFECT');
 const edge=effect(project,'x'.repeat(LIMITS.title));edge.values.description='x'.repeat(LIMITS.text);edge.values.portfolioWeight=1e12;
 assertEvent({...a,effects:[edge]});
 for(const values of [{title:'x'.repeat(LIMITS.title+1)},{description:'x'.repeat(LIMITS.text+1)},{portfolioWeight:1e12+1},{portfolioWeight:-1},{priority:0},{priority:6}])
  code(()=>assertEvent({...a,effects:[{...edge,values:{...edge.values,...values}}]}),'INVALID_ENTITY');
 assertEvent({...a,recordedAt:8640000000000000,effectiveDate:'2024-02-29'});
 for(const values of [{recordedAt:8640000000000001},{recordedAt:-1},{recordedAt:0.5},{effectiveDate:'2025-02-29'},{eventVersion:0}])
  code(()=>assertEvent({...a,...values}),'INVALID_EVENT');
});
