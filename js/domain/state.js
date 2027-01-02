// Atomic projection primitives. A projection is a derived Map, never persisted.
import {assertEffect,assertEntity} from './entities.js';
import {assertTemplateVersion} from './project-template.js';
import {HistoryError,requireThat,uuid} from '../data/schema.js';
export const emptyState=()=>new Map();
const rank={phase:0,package:1,task:2,subtask:3};
const active=r=>!!r&&!r.fields.archived;
const projectOf=r=>r?.type==='project'?r.id:r?.fields.projectId;
function acyclic(edges,code){
  // A record without relations cannot be part of a cycle.
  if(!edges.length)return;
  const nodes=new Set(edges.flat()),outgoing=new Map([...nodes].map(x=>[x,[]])), indegree=new Map([...nodes].map(x=>[x,0]));
  for(const [a,b] of edges){outgoing.get(a).push(b);indegree.set(b,indegree.get(b)+1);}
  const ready=[...nodes].filter(x=>indegree.get(x)===0);
  let count=0;
  while(ready.length){const a=ready.pop();count++;for(const b of outgoing.get(a)){const n=indegree.get(b)-1;indegree.set(b,n);if(n===0)ready.push(b);}}
  requireThat(count===nodes.size,code,'Cyclische relatie.');
}
// Append-only registrations refer to existing records; nothing in assertState
// depends on them in the other direction. So a NEW registration can be checked
// on its own against a state that is already valid. Templates are excluded:
// their version chain is a graph and needs the full validation.
const registrations=new Set(['acceptanceAttempt','testRecord','baseline','timeEntry','costEntry']);
function assertRegistration(state,id,r){
  const f=r.fields;
  const ref=(refId,types)=>{
    const x=state.get(refId);
    requireThat(x&&types.includes(x.type),'INVALID_REFERENCE','Verwijzing naar ontbrekende of onjuiste entiteit.');
    return x;
  };
  const sameProject=(x,p)=>requireThat(projectOf(x)===p,'CROSS_PROJECT_REFERENCE','Relatie moet binnen hetzelfde project liggen.');
  if(f.projectId)ref(f.projectId,['project']);
  if(r.type==='baseline')for(const previousId of f.supersedesAll||(f.supersedes?[f.supersedes]:[])){requireThat(previousId!==id,'INVALID_SUPERSEDES','Baseline verwijst naar zichzelf.');sameProject(ref(previousId,['baseline']),f.projectId);}
  if(['acceptanceAttempt','testRecord'].includes(r.type)){
    const t=ref(f.targetId,['project','workItem']),p=projectOf(t);
    // Historical membership is checked on the record's observed frontier, not against today's mutable criterion target.
    for(const cid of f.criterionIds)ref(cid,['criterion']);
    for(const eid of f.evidenceIds)sameProject(ref(eid,['reference']),p);
    if(f.reviewerLabel!=null)ref(f.reviewerLabel,['personLabel']);
    for(const previousId of f.supersedesAll||(f.supersedes?[f.supersedes]:[])){const previous=ref(previousId,[r.type]);requireThat(previous.id!==id&&previous.fields.targetId===t.id,'INVALID_SUPERSEDES','Ongeldige voorgaande poging.');}
  }
  if(['timeEntry','costEntry'].includes(r.type)){
    if(f.workItemId)sameProject(ref(f.workItemId,['workItem']),f.projectId);
    if(f.correctionOf){requireThat(f.correctionOf!==id,'INVALID_CORRECTION','Correctie verwijst naar zichzelf.');const previous=ref(f.correctionOf,[r.type]);sameProject(previous,f.projectId);if(r.type==='costEntry')requireThat(previous.fields.currency===f.currency,'CURRENCY_MISMATCH','Correctie heeft andere valuta.');}
  }
}
// What one record refers to itself, on a state (or anything with its get).
function assertRelations(state,r){
  const f=r.fields,live=active(r);
  function ref(id,types,requiredActive=false){
    const x=state.get(id);
    requireThat(x&&types.includes(x.type),'INVALID_REFERENCE','Verwijzing naar ontbrekende of onjuiste entiteit.');
    requireThat(!requiredActive||active(x),'ARCHIVED_REFERENCE','Actieve registratie verwijst naar gearchiveerde entiteit.');
    return x;
  }
  const sameProject=(x,p)=>requireThat(projectOf(x)===p,'CROSS_PROJECT_REFERENCE','Relatie moet binnen hetzelfde project liggen.');
  if(f.projectId)ref(f.projectId,['project'],live);
  if(f.ownerId)ref(f.ownerId,['personLabel'],live);
  if(r.type==='project'&&f.categoryId!=null)ref(f.categoryId,['category'],live);
  if(r.type==='workItem'&&f.parentId){
    const p=ref(f.parentId,['workItem'],live);sameProject(p,f.projectId);
    requireThat(p.fields.kind!=='milestone'&&(f.kind==='milestone'||rank[p.fields.kind]<rank[f.kind]),'INVALID_HIERARCHY','Ongeldig hiërarchisch niveau.');
  }
  if(r.type==='dependency'){
    const enabled=live&&f.active;
    ref(f.predecessorId,['workItem'],enabled);ref(f.successorId,['workItem'],enabled);
  }
  if(r.type==='criterion')ref(f.targetId,['project','workItem'],live);
  if(['reference','risk','decision','action','change','finding'].includes(r.type)&&f.targetId)sameProject(ref(f.targetId,['project','workItem'],live),f.projectId);
  if(r.type==='action'&&f.relatedId){requireThat(f.relatedId!==r.id,'INVALID_REFERENCE','Actie verwijst naar zichzelf.');sameProject(ref(f.relatedId,['risk','decision','workItem','finding','change','action']),f.projectId);}
  if(r.type==='change'&&f.decisionId)sameProject(ref(f.decisionId,['decision']),f.projectId);
  if(r.type==='change'&&f.baselineId)sameProject(ref(f.baselineId,['baseline']),f.projectId);
  if(r.type==='finding'&&f.actionId)sameProject(ref(f.actionId,['action']),f.projectId);
}
export function assertState(state){assertStateFrom(state,null);}
// `valid` is an earlier private state that passed this check. Records are never
// edited, so the very same record needs no second check of its own fields. All
// relations between records are always checked again.
function assertStateFrom(state,valid){
  requireThat(state instanceof Map,'INVALID_STATE','Ongeldige projectie.');
  const templateEdges=[];
  const decisionEdges=[];
  const work=new Set(), hierarchy=[], dependencies=[], edgeKeys=new Set(), childCount=new Map(), decisionNumbers=new Set();
  for(const [id,r] of state){
    if(!valid||valid.get(id)!==r){
      requireThat(uuid(id)&&r.id===id,'INVALID_STATE','Entiteit-ID is ongeldig.');
      assertEntity(r.type,r.fields);
    }
    const f=r.fields,live=active(r);
    if(registrations.has(r.type)){assertRegistration(state,id,r);continue;}
    assertRelations(state,r);
    if(r.type==='projectTemplate'){
      assertTemplateVersion(id,f,state);
      if(f.supersedes!==null)templateEdges.push([f.supersedes,id]);
    }
    if(r.type==='workItem'){
      work.add(id);
      if(f.parentId){
        hierarchy.push([f.parentId,id]);
        if(live)childCount.set(f.parentId,(childCount.get(f.parentId)||0)+1);
      }
    }
    if(r.type==='dependency'&&live&&f.active){
      const key=f.predecessorId+':'+f.successorId;requireThat(!edgeKeys.has(key),'DUPLICATE_EDGE','Dubbele actieve afhankelijkheid.');edgeKeys.add(key);dependencies.push([f.predecessorId,f.successorId]);
    }
    if(r.type==='decision'){
      if(live){const key=f.projectId+':'+f.number;requireThat(!decisionNumbers.has(key),'DUPLICATE_DECISION_NUMBER','Dubbel besluitnummer.');decisionNumbers.add(key);}
      if(f.supersedes){
        requireThat(f.supersedes!==id,'INVALID_SUPERSEDES','Besluit verwijst naar zichzelf.');
        const previous=state.get(f.supersedes);
        requireThat(previous?.type==='decision','INVALID_REFERENCE','Verwijzing naar ontbrekende of onjuiste entiteit.');
        requireThat(projectOf(previous)===f.projectId,'CROSS_PROJECT_REFERENCE','Relatie moet binnen hetzelfde project liggen.');
        decisionEdges.push([f.supersedes,id]);
      }
    }
  }
  for(const id of work){
    const r=state.get(id),f=r.fields;if(!active(r))continue;
    if(childCount.get(id))requireThat(f.progressMode==='derived'&&f.progress===null,'DOUBLE_COUNT','Ouderitem met actieve kinderen moet afgeleide voortgang hebben.');
    else requireThat(f.progressMode!=='derived','EMPTY_DERIVED','Blad kan geen afgeleide voortgang hebben.');
  }
  acyclic(templateEdges,'TEMPLATE_VERSION_CYCLE');
  acyclic(decisionEdges,'DECISION_SUPERSEDES_CYCLE');
  acyclic(hierarchy,'HIERARCHY_CYCLE');acyclic(dependencies,'DEPENDENCY_CYCLE');
}
// Only these fields are absent from EVERY relational invariant in assertState;
// assertEntity still checks how they combine within the record itself.
// Anything else uses full validation. Review this list when an invariant changes.
const localFields={
  project:new Set(['title','description','status','priority','portfolioWeight','scopeUnitLabel','calendar','plannedStart','plannedFinish','actualStart','actualFinish']),
  workItem:new Set(['title','description','status','blockedReason','priority','weight','progress','orderKey','required','acceptanceRequired','scopeUnits','duration','plannedStart','plannedFinish','actualStart','actualFinish'])
};
// Most values are plain text and numbers, which need no copy of their own.
const detached=values=>Object.values(values).some(x=>x!==null&&typeof x==='object')?structuredClone(values):{...values};
const isLocalPatch=effect=>effect?.action==='patch'&&Object.hasOwn(localFields,effect.entityType)&&!!effect.values&&
  Object.keys(effect.values).every(key=>localFields[effect.entityType].has(key));
function transition(state,effects,validatedPrivateState=false){
  requireThat(state instanceof Map&&Array.isArray(effects)&&effects.length>0,'INVALID_COMMAND','Ongeldig commando.');
  const next=new Map(state),seen=new Set();
  let localOnly=validatedPrivateState;
  for(const effect of effects){
    assertEffect(effect);const {entityId:id,entityType:type,action,values}=effect;
    requireThat(!seen.has(id),'DUPLICATE_EFFECT','Meerdere effecten voor dezelfde entiteit.');seen.add(id);
    localOnly=localOnly&&(isLocalPatch(effect)||action==='create'&&registrations.has(type));
    const old=next.get(id);
    if(action==='create'){
      requireThat(!old,'ENTITY_ID_COLLISION','Entiteit-ID is reeds gebruikt.');
      // A correction must observe an earlier immutable registration.
      // Forward references within a command remain legal for ordinary
      // structure, but cannot manufacture the history being corrected.
      if(type==='projectTemplate')assertTemplateVersion(id,values,state);
      if(['timeEntry','costEntry'].includes(type)&&values.correctionOf){
        const previous=state.get(values.correctionOf);
        requireThat(previous?.type===type,'INVALID_CORRECTION','Correctie vereist een eerder geobserveerde registratie.');
      }
      next.set(id,{id,type,fields:detached(values)});
    }else{
      requireThat(old?.type===type,'UNKNOWN_ENTITY','Onbekende of onjuiste entiteit.');
      if(action==='patch')requireThat(active(old),'ARCHIVED_ENTITY','Heropen de entiteit vóór bewerking.');
      if(action==='archive')requireThat(active(old),'ALREADY_ARCHIVED','Entiteit is al gearchiveerd.');
      if(action==='restore')requireThat(old.fields.archived===true,'NOT_ARCHIVED','Entiteit is niet gearchiveerd.');
      const fields=action==='patch'?{...old.fields,...detached(values)}:{...old.fields,archived:action==='archive'};
      next.set(id,{id,type,fields});
    }
  }
  // Validate only after all effects: an intermediate invalid tree is never exposed.
  if(localOnly){for(const id of seen){const r=next.get(id);assertEntity(r.type,r.fields);if(registrations.has(r.type))assertRegistration(next,id,r);}}
  else assertStateFrom(next,validatedPrivateState?state:null);
  return next;
}
export function applyEffects(state,effects){
  return detachState(transition(state,effects));
}
// Only for a validated state: every record is exactly an ID, a type and fields.
function detachState(state){
  return new Map([...state].map(([id,{type,fields}])=>[id,{id,type,fields:detached(fields)}]));
}
// A private replay never exposes the shared records of intermediate states.
// Every transition preserves all invariants, either by full validation or
// by validation of changed records on a proven non-relational patch.
// The private map is never exposed. For proven local patches, stage
// every changed record and validate it before writing ANY record. This
// avoids copying the full Map per event without relaxing atomicity.
function applyPrivateLocalPatches(state,effects){
  if(!Array.isArray(effects)||!effects.length||!effects.every(isLocalPatch))return false;
  const staged=new Map();
  for(const effect of effects){
    assertEffect(effect);
    const {entityId:id,entityType:type,values}=effect;
    requireThat(!staged.has(id),'DUPLICATE_EFFECT','Meerdere effecten voor dezelfde entiteit.');
    const old=state.get(id);
    requireThat(old?.type===type,'UNKNOWN_ENTITY','Onbekende of onjuiste entiteit.');
    requireThat(active(old),'ARCHIVED_ENTITY','Heropen de entiteit vóór bewerking.');
    const fields={...old.fields,...detached(values)};
    assertEntity(type,fields);
    staged.set(id,{id,type,fields});
  }
  for(const [id,record] of staged)state.set(id,record);
  return true;
}
// Most commands only add records. Nothing in a valid state refers to a record
// that does not exist yet, so only the new records and their parents can break
// a rule; a parent has a lower rank than its child, so a tree has no cycle.
// Dependencies, decisions and templates also have rules between records of the
// same kind and always get the full validation. False is never a verdict: the
// caller then uses the full route, which alone decides on a refusal.
const addable=new Set(['category','personLabel','project','workItem','criterion','reference','risk','action','change','finding',...registrations]);
const progressKeys=new Set(['progressMode','progress']);
const becomesParent=({entityType,action,values})=>entityType==='workItem'&&action==='patch'&&values?.progressMode==='derived'&&
  Object.keys(values).every(key=>progressKeys.has(key)||localFields.workItem.has(key));
function applyPrivateAdditions(state,effects){
  if(!Array.isArray(effects)||!effects.length||
    !effects.every(e=>e?.action==='create'?addable.has(e.entityType):isLocalPatch(e)||becomesParent(e)))return false;
  const staged=new Map(),next={get:id=>staged.get(id)??state.get(id)},parents=new Set();
  try{
    for(const effect of effects){
      assertEffect(effect);
      const {entityId:id,entityType:type,action,values}=effect,old=state.get(id);
      if(staged.has(id))return false;
      if(action==='create'){
        if(old||['timeEntry','costEntry'].includes(type)&&values.correctionOf&&state.get(values.correctionOf)?.type!==type)return false;
        staged.set(id,{id,type,fields:detached(values)});
        if(type==='workItem'&&values.parentId)parents.add(values.parentId);
      }else{
        if(old?.type!==type||!active(old))return false;
        staged.set(id,{id,type,fields:{...old.fields,...detached(values)}});
      }
    }
    for(const effect of effects){
      const r=staged.get(effect.entityId);assertEntity(r.type,r.fields);
      if(registrations.has(r.type))assertRegistration(next,r.id,r);
      else if(effect.action==='create')assertRelations(next,r);
      if((effect.action==='create'&&r.type==='workItem'||becomesParent(effect))&&(r.fields.progressMode==='derived')!==parents.has(r.id))return false;
    }
    for(const id of parents)if(next.get(id).fields.progressMode!=='derived'||next.get(id).fields.progress!==null)return false;
  }catch(error){if(error instanceof HistoryError)return false;throw error;}
  for(const [id,record] of staged)state.set(id,record);
  return true;
}
export function createReplay(initial=emptyState()){
  const state=new Map([...initial].map(([id,r])=>[id,structuredClone(r)]));
  assertState(state);
  return privateReplay(state);
}
// Records are replaced, never edited, so a fork can share them with its origin.
function privateReplay(current){
  return Object.freeze({
    fork(){return privateReplay(new Map(current));},
    apply(effects){if(!applyPrivateLocalPatches(current,effects)&&!applyPrivateAdditions(current,effects))current=transition(current,effects,true);},
    read(id){return structuredClone(current.get(id));},
    // Internal and read only: the shared records themselves, for comparison.
    records(){return [...current.values()];},
    snapshot(){return detachState(current);}
  });
}
