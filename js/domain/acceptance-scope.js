// Pure scope snapshots. No persisted status or inferred acceptance.
// Preliminary leaf-only contract; integration with immutable attempt events follows.
import {canonical,equal,requireThat,uuid} from '../data/schema.js';
import {projectHistory} from '../history/resolution.js';
import {indexEvents} from '../history/causality.js';
const live=r=>r&&!r.fields.archived&&r.fields.status!=='cancelled';
const pick=(fields,keys)=>Object.fromEntries(keys.filter(k=>Object.hasOwn(fields,k)).map(k=>[k,fields[k]]));
const scopeFields=['projectId','parentId','kind','title','description','required','acceptanceRequired','progressMode'];
const sorted=rows=>rows.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
export function leafScope(state,targetId){
  const target=state.get(targetId);
  requireThat(uuid(targetId)&&target?.type==='workItem'&&live(target),'INVALID_ACCEPTANCE_SCOPE','Actief werkitem vereist.');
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
  if(!live(target)||!live(current.state.get(target.fields.projectId)))return {status:'changed',reason:'INACTIVE'};
  if([...current.state.values()].some(r=>r.type==='workItem'&&r.fields.parentId===target.id&&live(r)))return {status:'changed',reason:'SCOPE_EXPANDED'};
  const now=leafScope(current.state,target.id);
  return equal(now,before.scope)?{status:'unchanged'}:{status:'changed',reason:'CONTENT_OR_CRITERIA'};
}
