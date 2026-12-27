// Pure scope snapshots. No persisted status or inferred acceptance.
// Preliminary leaf-only contract; integration with immutable attempt events follows.
import {canonical,equal,requireThat,uuid} from '../data/schema.js';
import {projectHistory} from '../history/resolution.js';
import {indexEvents} from '../history/causality.js';
import {createObservedView} from './observed-view.js';
const live=r=>r&&!r.fields.archived&&r.fields.status!=='cancelled';
// An active leaf must belong to an active project and an entirely active
// ancestor chain. Keep cancelled scope in history, not in current measures.
export function activeScope(state,targetId){
  const target=state.get(targetId);
  if(target?.type!=='workItem'||!live(target)||!live(state.get(target.fields.projectId)))return false;
  let parentId=target.fields.parentId;const seen=new Set([targetId]);
  while(parentId){
    if(seen.has(parentId))return false;
    seen.add(parentId);
    const parent=state.get(parentId);
    if(parent?.type!=='workItem'||!live(parent)||parent.fields.projectId!==target.fields.projectId)return false;
    parentId=parent.fields.parentId;
  }
  return true;
}

const pick=(fields,keys)=>Object.fromEntries(keys.filter(k=>Object.hasOwn(fields,k)).map(k=>[k,fields[k]]));
const scopeFields=['projectId','parentId','kind','title','description','required','acceptanceRequired','progressMode'];
const sorted=rows=>rows.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
export function leafScope(state,targetId){
  const target=state.get(targetId);
  requireThat(uuid(targetId)&&target?.type==='workItem'&&activeScope(state,targetId),'INVALID_ACCEPTANCE_SCOPE','Actief werkitem vereist.');
  requireThat(![...state.values()].some(r=>r.type==='workItem'&&r.fields.parentId===targetId&&live(r)),
    'NON_LEAF_SCOPE','Groepsacceptatie vereist expliciete bladversies.');
  const project=state.get(target.fields.projectId);
  requireThat(project?.type==='project'&&live(project),'INVALID_ACCEPTANCE_SCOPE','Actief project vereist.');
  const criteria=sorted([...state.values()].filter(r=>r.type==='criterion'&&r.fields.targetId===targetId&&!r.fields.archived)
    .map(r=>({id:r.id,...pick(r.fields,['text','required'])})));
  return canonical({targetId,content:pick(target.fields,scopeFields),criteria});
}
export function captureLeafScope(events,targetId,frontier=indexEvents(events).frontier){
  const observed=indexEvents(events).closure(frontier),projected=projectHistory(observed);
  requireThat(projected.status==='known','UNKNOWN_ACCEPTANCE_SCOPE','Geen betrouwbare scope op deze frontier.');
  requireThat(equal(projected.frontier,frontier),'INVALID_FRONTIER','Niet-maximale frontier.');
  return {frontier:[...frontier],scope:leafScope(projected.state,targetId)};
}
export function compareLeafScope(events,observation){
  const before=captureLeafScope(events,observation.scope.targetId,observation.frontier);
  requireThat(equal(before,observation),'INVALID_SCOPE_SNAPSHOT','Scope wijkt af van causale historie.');
  const current=projectHistory(events);
  if(current.status!=='known')return {status:'unknown',reason:'CONFLICT'};
  const target=current.state.get(observation.scope.targetId);
  if(!activeScope(current.state,observation.scope.targetId))return {status:'changed',reason:'INACTIVE'};
  if([...current.state.values()].some(r=>r.type==='workItem'&&r.fields.parentId===target.id&&live(r)))return {status:'changed',reason:'SCOPE_EXPANDED'};
  const now=leafScope(current.state,target.id);
  return equal(now,before.scope)?{status:'unchanged'}:{status:'changed',reason:'CONTENT_OR_CRITERIA'};
}

// Compare each later change with its own causal past. A later reversal does
// not erase the intervening scope change. This is a conservative revision
// check, not an acceptance decision. Only events that can touch this scope are
// examined, so other work and conflicts elsewhere never make it unknown.
const scopeKeys=new Set([...scopeFields,'status','targetId','text']);
const touchesScope=x=>x.action!=='patch'||Object.keys(x.values).some(k=>scopeKeys.has(k));
export function compareLeafRevision(events,observation){
  const comparison=compareLeafScope(events,observation);
  if(comparison.status!=='unchanged')return comparison;
  const index=indexEvents(events),{frontier,scope:{targetId}}=observation,view=createObservedView(index);
  const known=new Set(index.closure(frontier).map(e=>e.eventId)),related=relatedRecords(index,targetId);
  const touching=index.order.filter(e=>e.type==='command'&&e.independent!==true&&e.effects.some(x=>related.has(x.entityId)&&touchesScope(x)));
  // The scope as a command saw it, and as it left it behind itself.
  const scopeAt=(event,after)=>{
    const {record}=view(event,{after}),state=new Map();
    for(const id of related){const r=record(id);if(r)state.set(id,r);}
    if(!activeScope(state,targetId))return {status:'inactive'};
    if([...state.values()].some(r=>r.type==='workItem'&&r.fields.parentId===targetId&&live(r)))return {status:'expanded'};
    return {status:'leaf',scope:leafScope(state,targetId)};
  };
  const revises=e=>!equal(scopeAt(e,false),scopeAt(e,true));
  const changed=touching.filter(e=>!known.has(e.eventId)&&revises(e)).map(e=>e.eventId);
  // A later decision can also drop, or bring back, a scope change that the
  // acceptance was based on. That is a revision too, even when a next decision
  // reverses it.
  const later=index.order.filter(e=>e.type==='resolution'&&!known.has(e.eventId));
  const basis=later.length?touching.filter(e=>known.has(e.eventId)&&revises(e)).map(e=>e.eventId):[];
  if(basis.length){
    const own=index.order.filter(e=>e.type==='resolution'&&known.has(e.eventId)),last=own.at(-1);
    const accepted=last?view(last,{after:true}).suppressed:new Set();
    for(const decision of later){
      const {suppressed}=view(decision,{after:true}),sawAll=own.every(e=>index.happensBefore(e.eventId,decision.eventId));
      if(basis.some(id=>index.happensBefore(id,decision.eventId)&&(accepted.has(id)?sawAll&&!suppressed.has(id):suppressed.has(id))))changed.push(decision.eventId);
    }
  }
  return changed.length?{status:'changed',reason:'INTERVENING_SCOPE_REVISION',eventIds:changed.sort()}:{status:'unchanged'};
}
// Every record that was ever part of the scope: the item, its project, its
// criteria, its children and its ancestors.
function relatedRecords(index,targetId){
  const parents=new Map(),related=new Set([targetId]);
  for(const e of index.order)for(const {entityId:id,entityType:type,values} of e.effects){
    if(type==='criterion'&&values?.targetId===targetId||type==='workItem'&&values?.parentId===targetId)related.add(id);
    if(type!=='workItem')continue;
    if(!parents.has(id))parents.set(id,new Set());
    for(const up of [values?.parentId,values?.projectId])if(up)parents.get(id).add(up);
  }
  const queue=[targetId];
  for(const id of queue)for(const up of parents.get(id)||[])if(!related.has(up)){related.add(up);queue.push(up);}
  return related;
}
