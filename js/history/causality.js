import {LIMITS,EVENT_VERSION,exact,uuid,positiveInt,timestamp,dateOnly,sortedUniqueIds,title,canonical,canonicalString,requireThat} from '../data/schema.js';
import {assertEffect} from '../domain/entities.js';
export function assertEvent(event) {
  requireThat(exact(event,['eventId','actorId','actorSeq','parentEventIds','eventVersion','recordedAt','type','effects'],['effectiveDate','reason','resolves','selectedEventIds','independent'])&&
    uuid(event.eventId)&&uuid(event.actorId)&&positiveInt(event.actorSeq)&&event.actorSeq<=LIMITS.events&&
    event.eventVersion===EVENT_VERSION&&timestamp(event.recordedAt)&&sortedUniqueIds(event.parentEventIds)&&
    !event.parentEventIds.includes(event.eventId)&&['command','resolution'].includes(event.type)&&
    Array.isArray(event.effects)&&event.effects.length>0&&event.effects.length<=(event.type==='resolution'?LIMITS.resolves:LIMITS.effects)&&
    (!Object.hasOwn(event,'effectiveDate')||dateOnly(event.effectiveDate))&&
    (!Object.hasOwn(event,'reason')||title(event.reason)),
    'INVALID_EVENT','Ongeldig of niet-ondersteund event.');
  if(event.type==='resolution')requireThat(title(event.reason)&&sortedUniqueIds(event.resolves,LIMITS.resolves)&&event.resolves.length>=2,
    'INVALID_RESOLUTION','Resolutie vereist reden en conflictkandidaten.');
  else requireThat(!Object.hasOwn(event,'resolves')&&!Object.hasOwn(event,'selectedEventIds'),'INVALID_EVENT','Resolutieverwijzing bij gewoon commando.');
  if(Object.hasOwn(event,'selectedEventIds'))requireThat(event.type==='resolution'&&sortedUniqueIds(event.selectedEventIds,LIMITS.resolves)&&
    event.selectedEventIds.length>0&&new Set([...event.resolves,...event.selectedEventIds]).size===event.resolves.length,
    'INVALID_SELECTION','Selectie moet expliciet naar conflictkandidaten verwijzen.');
  if(Object.hasOwn(event,'independent'))requireThat(event.type==='command'&&event.independent===true,'INVALID_INDEPENDENT_EVENT','Ongeldige onafhankelijke wijziging.');
  const seen=new Set();
  for(const effect of event.effects){
    assertEffect(effect);
    requireThat(!seen.has(effect.entityId),'DUPLICATE_EFFECT','Meerdere effecten voor dezelfde entiteit in één commando.');
    seen.add(effect.entityId);
  }
}
// Small binary heap; deterministic Kahn order, no recursive traversal.
class MinHeap {
  values=[];
  push(x){const a=this.values;let i=a.length;a.push(x);while(i>0){const p=(i-1)>>1;if(a[p]<=x)break;a[i]=a[p];i=p;}a[i]=x;}
  pop(){const a=this.values;const first=a[0],x=a.pop();if(a.length){let i=0;while(i*2+1<a.length){let j=i*2+1;if(j+1<a.length&&a[j+1]<a[j])j++;if(a[j]>=x)break;a[i]=a[j];i=j;}a[i]=x;}return first;}
  get length(){return this.values.length;}
}
export function indexEvents(events) {
  requireThat(Array.isArray(events)&&events.length<=LIMITS.events,'EVENT_LIMIT','Eventlimiet overschreden.');
  const byId=new Map(), byActor=new Map(), children=new Map(), indegree=new Map(), vectors=new Map();
  for(const event of events){
    assertEvent(event);
    const {eventId,actorId,actorSeq}=event;
    requireThat(!byId.has(eventId),'DUPLICATE_EVENT','Dubbel event-ID in kluis.');
    byId.set(eventId,event);children.set(eventId,[]);indegree.set(eventId,event.parentEventIds.length);
    if(!byActor.has(actorId))byActor.set(actorId,new Map());
    const seq=byActor.get(actorId);
    requireThat(!seq.has(actorSeq),'ACTOR_COLLISION','Actorvolgnummer is hergebruikt.');
    seq.set(actorSeq,eventId);
  }
  requireThat(byActor.size<=LIMITS.actors,'ACTOR_LIMIT','Te veel actoridentiteiten.');
  // One validated actor uses one scalar per event rather than a Map per event.
  // Retain the original immutable observation at index construction; never
  // infer it from recordedAt or a later caller-mutated event.
  const soleActor=byActor.size===1?byActor.keys().next().value:null;
  const sequenceAt=(v,actor)=>soleActor!==null?(actor===soleActor?v:0):(v.get(actor)||0);
  const ready=new MinHeap(), frontier=[];
  for(const [id,event] of byId){
    for(const parent of event.parentEventIds){
      requireThat(byId.has(parent),'MISSING_PARENT','Causale voorganger ontbreekt.');
      children.get(parent).push(id);
    }
    if(event.parentEventIds.length===0)ready.push(id);
  }
  const order=[];
  while(ready.length){
    const id=ready.pop(),event=byId.get(id);let v=soleActor!==null?0:new Map();
    for(const p of event.parentEventIds){
      const parent=vectors.get(p);
      if(soleActor!==null)v=Math.max(v,parent);
      else for(const [actor,seq] of parent)v.set(actor,Math.max(v.get(actor)||0,seq));
    }
    requireThat(sequenceAt(v,event.actorId)===event.actorSeq-1,'ACTOR_CHAIN','Actorhistorie is niet aaneengesloten.');
    if(event.type==='resolution')for(const resolved of event.resolves){
      const other=byId.get(resolved);
      requireThat(other&&sequenceAt(v,other.actorId)>=other.actorSeq,'UNOBSERVED_RESOLUTION','Resolutie observeert niet alle kandidaten.');
    }
    if(soleActor!==null)v=event.actorSeq;else v.set(event.actorId,event.actorSeq);
    vectors.set(id,v);order.push(event);
    if(children.get(id).length===0)frontier.push(id);
    for(const child of children.get(id)){const n=indegree.get(child)-1;indegree.set(child,n);if(n===0)ready.push(child);}
  }
  requireThat(order.length===events.length,'CAUSAL_CYCLE','Causale cyclus.');
  const happensBefore=(a,b)=>{
    const x=byId.get(a),v=vectors.get(b);
    requireThat(x&&v,'UNKNOWN_EVENT','Onbekend event.');
    return a!==b&&sequenceAt(v,x.actorId)>=x.actorSeq;
  };
  const closure=ids=>{
    requireThat(sortedUniqueIds(ids,LIMITS.parents),'INVALID_FRONTIER','Ongeldige frontier.');
    let v=soleActor!==null?0:new Map();
    for(const id of ids){
      requireThat(vectors.has(id),'UNKNOWN_FRONTIER','Frontier verwijst naar onbekend event.');
      const observed=vectors.get(id);
      if(soleActor!==null)v=Math.max(v,observed);
      else for(const [actor,seq] of observed)v.set(actor,Math.max(v.get(actor)||0,seq));
    }
    return order.filter(e=>sequenceAt(v,e.actorId)>=e.actorSeq);
  };
  return {order,byId,byActor,frontier:frontier.sort(),happensBefore,closure};
}
export function unionEvents(a,b){
  indexEvents(a);indexEvents(b);
  const merged=new Map(a.map(e=>[e.eventId,e]));
  for(const e of b){
    const old=merged.get(e.eventId);
    requireThat(!old||canonicalString(old)===canonicalString(e),'EVENT_ID_COLLISION','Event-ID heeft verschillende inhoud.');
    if(!old)merged.set(e.eventId,e);
  }
  const result=[...merged.values()].sort((x,y)=>x.eventId<y.eventId?-1:x.eventId>y.eventId?1:0).map(e=>canonical(e));
  indexEvents(result);return result;
}
