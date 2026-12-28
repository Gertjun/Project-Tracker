// Pure scope snapshots. No persisted status or inferred acceptance.
// Preliminary leaf-only contract; integration with immutable attempt events follows.
import {canonical,canonicalString,equal,requireThat,uuid} from '../data/schema.js';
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
// The item's own content and criteria, whether or not it is active or a leaf.
function scopeContent(state,targetId){
  const criteria=sorted([...state.values()].filter(r=>r.type==='criterion'&&r.fields.targetId===targetId&&!r.fields.archived)
    .map(r=>({id:r.id,...pick(r.fields,['text','required'])})));
  const target=state.get(targetId);
  return canonical({targetId,content:target?pick(target.fields,scopeFields):null,criteria});
}
// The same per field, also of each criterion, to see which of them an edit
// changed. That a criterion is there counts as a part of its own.
const scopeParts=({content,criteria})=>new Map([...Object.entries(content||{}),
  ...criteria.flatMap(({id,...fields})=>[[id,true],...Object.entries(fields).map(([k,v])=>[`${id}/${k}`,v])])].map(([k,v])=>[k,canonicalString(v)]));
// What keeps an item from being accepted by itself: whatever is not active among
// the item, its project and its ancestors, and its active children. Archived
// and cancelled are two obstacles: undoing one leaves the other.
function obstaclesTo(state,targetId){
  const chain=new Set([targetId]),found=[];
  for(const id of chain){
    const r=state.get(id);if(!r)continue;
    if(r.fields.archived)found.push(`${id}/archived`);
    if(r.fields.status==='cancelled')found.push(`${id}/cancelled`);
    for(const up of [r.fields.parentId,id===targetId?r.fields.projectId:null])if(up)chain.add(up);
  }
  for(const r of state.values())if(r.type==='workItem'&&r.fields.parentId===targetId&&live(r))found.push(r.id);
  return found;
}
export function leafScope(state,targetId){
  const target=state.get(targetId);
  requireThat(uuid(targetId)&&target?.type==='workItem'&&activeScope(state,targetId),'INVALID_ACCEPTANCE_SCOPE','Actief werkitem vereist.');
  requireThat(![...state.values()].some(r=>r.type==='workItem'&&r.fields.parentId===targetId&&live(r)),
    'NON_LEAF_SCOPE','Groepsacceptatie vereist expliciete bladversies.');
  const project=state.get(target.fields.projectId);
  requireThat(project?.type==='project'&&live(project),'INVALID_ACCEPTANCE_SCOPE','Actief project vereist.');
  return scopeContent(state,targetId);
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
// Of a project only being active counts, so its title is no scope change.
const touchesScope=x=>x.action!=='patch'||Object.keys(x.values).some(k=>x.entityType==='project'?k==='status':scopeKeys.has(k));
export function compareLeafRevision(events,observation){
  const comparison=compareLeafScope(events,observation);
  if(comparison.status!=='unchanged')return comparison;
  const index=indexEvents(events),{frontier,scope:{targetId}}=observation,view=createObservedView(index);
  const known=new Set(index.closure(frontier).map(e=>e.eventId)),related=relatedRecords(index,targetId);
  const touching=index.order.filter(e=>e.type==='command'&&e.independent!==true&&e.effects.some(x=>related.has(x.entityId)&&touchesScope(x)));
  // The content counts also while the item is not active or still has children.
  const scopeOf=state=>{
    const group=[...state.values()].some(r=>r.type==='workItem'&&r.fields.parentId===targetId&&live(r));
    return {status:!activeScope(state,targetId)?'inactive':group?'expanded':'leaf',scope:scopeContent(state,targetId)};
  };
  // The scope as a command saw it, and as it left it behind itself.
  const scopeAt=(event,after)=>{
    const {record}=view(event,{after}),state=new Map([...related].map(id=>[id,record(id)]).filter(([,r])=>r));
    return {...scopeOf(state),obstacles:obstaclesTo(state,targetId)};
  };
  const agreed=scopeParts(observation.scope);
  // An edit counts by what it changed itself. When the item was not fit for
  // acceptance on the past of that edit, and still is not, it counts if it adds
  // an obstacle or sets a part to something else than what was accepted.
  const revises=e=>{
    const [before,after]=[scopeAt(e,false),scopeAt(e,true)];
    if(before.status!==after.status)return true;
    if(after.status==='leaf')return !equal(before.scope,after.scope);
    if(after.obstacles.some(id=>!before.obstacles.includes(id)))return true;
    const [old,now]=[scopeParts(before.scope),scopeParts(after.scope)];
    return [...new Set([...old.keys(),...now.keys()])].some(k=>now.get(k)!==old.get(k)&&now.get(k)!==agreed.get(k));
  };
  const changed=touching.filter(e=>!known.has(e.eventId)&&revises(e)).map(e=>e.eventId);
  const decisions=decisionsAbout(index,new Set(touching.map(e=>e.eventId))),later=decisions.filter(e=>!known.has(e.eventId));
  if(later.length)changed.push(...revisingDecisions(index,{events,known,touching,decisions,later,view,revises,
    differs:state=>!equal(scopeOf(state),{status:'leaf',scope:observation.scope})}));
  return changed.length?{status:'changed',reason:'INTERVENING_SCOPE_REVISION',eventIds:changed.sort()}:{status:'unchanged'};
}
// The decisions that can alter this scope: those that settle a command which
// touches it, and the reviews that keep or reject such a decision.
function decisionsAbout(index,touching){
  const found=[],upTo=(a,b)=>a===b||index.happensBefore(a,b);
  for(const e of index.order)if(e.type==='resolution'){
    const review=e.resolves.every(id=>index.byId.get(id).type==='resolution');
    if(review?found.some(d=>e.resolves.some(id=>upTo(d.eventId,id))&&!e.resolves.every(id=>upTo(d.eventId,id))):e.resolves.some(id=>touching.has(id)))found.push(e);
  }
  return found;
}
// A later decision is a revision when what it stands for differs from the
// accepted scope, or when it drops or brings back a change that the acceptance
// was based on. A next decision that reverses it does not undo that.
function revisingDecisions(index,{events,known,touching,decisions,later,view,revises,differs}){
  const decided=new Map(),basis=touching.filter(e=>known.has(e.eventId));projectHistory(events,{decided});
  const leaves=decision=>{
    const {covered,state}=decided.get(decision.eventId),sees=id=>id===decision.eventId||index.happensBefore(id,decision.eventId);
    const sawBasis=basis.every(e=>sees(e.eventId)),open=touching.filter(e=>sees(e.eventId)&&!covered.has(e.eventId));
    if(sawBasis&&!open.length)return state;
    // Work it missed or left open still counts. Use the certain state of both
    // together; while that is a question, only what the decision settled itself.
    const both=new Set([...known,...index.closure([decision.eventId]).map(e=>e.eventId)]);
    const together=projectHistory(index.order.filter(e=>both.has(e.eventId)));
    if(together.status==='known')return together.state;
    return sawBasis&&!open.some(e=>known.has(e.eventId))?state:null;
  };
  const own=decisions.filter(e=>known.has(e.eventId)),last=index.order.findLast(e=>e.type==='resolution'&&known.has(e.eventId));
  const accepted=last?view(last,{after:true}).suppressed:new Set(),counted=basis.filter(revises).map(e=>e.eventId);
  // A decision about this scope can leave a question together with the accepted
  // work, also about other work. Then the decision that answers it is judged on
  // what it leaves, whatever it names itself; any further one is not.
  const about=new Set(later),waiting=[],changed=[],before=(a,b)=>index.happensBefore(a.eventId,b.eventId);
  for(const decision of index.order)if(decision.type==='resolution'&&!known.has(decision.eventId)){
    const asked=waiting.filter(w=>before(w.decision,decision)&&!w.answers.some(e=>before(e,decision)));
    if(!about.has(decision)&&!asked.length)continue;
    if(about.has(decision)){
      const {suppressed}=view(decision,{after:true}),sawAll=own.every(e=>before(e,decision));
      if(counted.some(id=>index.happensBefore(id,decision.eventId)&&(accepted.has(id)?sawAll&&!suppressed.has(id):suppressed.has(id)))){changed.push(decision.eventId);continue;}
    }
    const state=leaves(decision);
    if(state){for(const w of asked)w.answers.push(decision);if(differs(state))changed.push(decision.eventId);}
    else if(about.has(decision))waiting.push({decision,answers:[]});
  }
  return changed;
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
