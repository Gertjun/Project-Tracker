// Pure scope snapshots. No persisted status or inferred acceptance.
// Preliminary leaf-only contract; integration with immutable attempt events follows.
import {canonical,equal,requireThat,uuid} from '../data/schema.js';
import {projectHistory} from '../history/resolution.js';
import {indexEvents} from '../history/causality.js';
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

// Compare each new event against its own causal past. A later reversal does
// not erase the intervening scope change. This is a conservative revision
// check, not an acceptance decision. Bounds are provisional, never prune.
export function compareLeafRevision(events,observation){
  const comparison=compareLeafScope(events,observation);
  if(comparison.status!=='unchanged')return comparison;
  const index=indexEvents(events),known=new Set(index.closure(observation.frontier).map(e=>e.eventId));
  const later=index.order.filter(e=>!known.has(e.eventId));
  if(later.length>256||later.length*Math.max(1,events.length)>200000)
    return {status:'unknown',reason:'REVISION_REPLAY_LIMIT'};
  const targetId=observation.scope.targetId, changed=[];
  function scopeAt(frontier){
    const p=projectHistory(index.closure(frontier));
    if(p.status!=='known')return {status:'unknown'};
    const target=p.state.get(targetId);
    if(!activeScope(p.state,targetId))return {status:'inactive'};
    if([...p.state.values()].some(r=>r.type==='workItem'&&r.fields.parentId===targetId&&live(r)))return {status:'expanded'};
    return {status:'leaf',scope:leafScope(p.state,targetId)};
  }
  for(const event of later){
    const before=scopeAt(event.parentEventIds),after=scopeAt([event.eventId]);
    if(before.status==='unknown'||after.status==='unknown')
      return {status:'unknown',reason:'REVISION_CONFLICT'};
    if(!equal(before,after))changed.push(event.eventId);
  }
  return changed.length?{status:'changed',reason:'INTERVENING_SCOPE_REVISION',eventIds:changed.sort()}:{status:'unchanged'};
}
