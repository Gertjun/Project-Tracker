// Explicit immutable observations: the event identity binds the reviewed
// scope to its causal frontier. Derived views are not a second source of truth.
import {canonical,equal,requireThat} from '../data/schema.js';
import {indexEvents} from '../history/causality.js';
import {projectHistory} from '../history/resolution.js';
import {leafScope,captureLeafScope,compareLeafRevision,activeScope} from './acceptance-scope.js';
const live=r=>r&&!r.fields.archived&&r.fields.status!=='cancelled';
const sortIds=a=>a.sort((x,y)=>x.id<y.id?-1:x.id>y.id?1:0);
const observed=(events,frontier)=>{
  const index=indexEvents(events),history=index.closure(frontier),p=projectHistory(history);
  requireThat(p.status==='known'&&equal(p.frontier,frontier),'UNKNOWN_RECORD_SCOPE','Geen verifieerbare waarneming.');
  return {history,state:p.state};
};
function revisionRefs(history,ids){
  return ids.map(id=>({id,eventIds:history.filter(e=>e.effects.some(x=>x.entityId===id)).map(e=>e.eventId).sort()}));
}
function checkEvidence(state,targetId,ids){
  const target=state.get(targetId);
  for(const id of ids){const r=state.get(id);
    requireThat(r?.type==='reference'&&live(r)&&r.fields.projectId===target.fields.projectId&&(!r.fields.targetId||r.fields.targetId===targetId),
      'INVALID_EVIDENCE','Bewijs behoort niet bij de geobserveerde scope.');
  }
}
function tips(state,type,targetId){
  const key=type==='baseline'?'projectId':'targetId';
  const rows=[...state.values()].filter(r=>r.type===type&&r.fields[key]===targetId);
  const old=new Set(rows.flatMap(r=>r.fields.supersedesAll||[r.fields.supersedes]).filter(Boolean));
  return sortIds(rows.filter(r=>!old.has(r.id)));
}
function predecessorFields(previous,supersedes,supersedesAll,reason,code){
  if(supersedesAll!==undefined){
    requireThat(supersedes===null&&previous.length>=2&&equal(supersedesAll,previous.map(r=>r.id))&&typeof reason==='string'&&reason.trim().length>0,
      'INVALID_SUPERSEDES','Resolutie vereist alle actuele geobserveerde voorgangers en expliciete motivering.');
    return {supersedes:null,supersedesAll:[...supersedesAll]};
  }
  requireThat(previous.length<=1,code,'Gelijktijdige registraties vereisen expliciete afhandeling.');
  requireThat((previous[0]?.id||null)===supersedes,'INVALID_SUPERSEDES','Verwijs naar de actuele geobserveerde registratie.');
  return {supersedes};
}
export function attemptFields(events,input,type='acceptanceAttempt'){
  const {frontier}=indexEvents(events),{history,state}=observed(events,frontier);
  return expectedAttempt({frontier,state,revisions:ids=>revisionRefs(history,ids)},input,type);
}
// One rule for creating and for checking. The caller supplies what was observed.
function expectedAttempt({frontier,state,revisions},{eventId,targetId,recordedAt,result,evidenceIds=[],reviewerLabel=null,candidateRef=null,supersedes=null,supersedesAll,reason=''},type){
  const scope=leafScope(state,targetId);
  requireThat(type==='testRecord'||scope.content.acceptanceRequired===true,'NOT_APPLICABLE','Geen formele acceptatiescope.');
  const criterionIds=scope.criteria.map(r=>r.id),ev=[...evidenceIds].sort();
  checkEvidence(state,targetId,ev);
  if(reviewerLabel!==null)requireThat(state.get(reviewerLabel)?.type==='personLabel'&&live(state.get(reviewerLabel)),'INVALID_REVIEWER','Onbekend beoordelaarlabel.');
  const previous=tips(state,type,targetId);
  const predecessors=predecessorFields(previous,supersedes,supersedesAll,reason,'AMBIGUOUS_ATTEMPTS');
  if(result==='reopened')requireThat(previous.length===1&&previous[0].fields.result==='accepted','INVALID_REOPEN','Alleen een geaccepteerde poging kan worden heropend.');
  if(type==='acceptanceAttempt'&&result==='accepted')requireThat(ev.length>0||reason.trim().length>0,'MISSING_ACCEPTANCE_BASIS','Leg bewijs of expliciete motivering vast.');
  return {targetId,criterionIds,scopeRevision:eventId,criterionRevisionRefs:revisions(criterionIds),
    evidenceIds:ev,evidenceRevisionRefs:revisions(ev),observedFrontier:frontier,recordedAt,result,reviewerLabel,candidateRef,...predecessors,reason};
}
function baselineProject(state,projectId){
  const project=state.get(projectId);
  requireThat(project?.type==='project'&&live(project),'INVALID_BASELINE_SCOPE','Actief project vereist.');
  return project;
}
export function baselineSnapshot(events,projectId,frontier=indexEvents(events).frontier){
  const {state}=observed(events,frontier),project=baselineProject(state,projectId);
  const calendar=project.fields.calendar||{timeZone:'Europe/Amsterdam',mode:'weekdays',holidays:[]};
  const items=sortIds([...state.values()].filter(r=>r.type==='workItem'&&r.fields.projectId===projectId&&activeScope(state,r.id)).map(r=>({
    id:r.id,parentId:r.fields.parentId,kind:r.fields.kind,title:r.fields.title,weight:r.fields.weight,
    scopeUnits:r.fields.scopeUnits??1,required:r.fields.required,acceptanceRequired:r.fields.acceptanceRequired,
    plannedStart:r.fields.plannedStart??null,plannedFinish:r.fields.plannedFinish??null,duration:r.fields.duration??null
  })));
  const itemIds=new Set(items.map(x=>x.id));
  const dependencies=sortIds([...state.values()].filter(r=>r.type==='dependency'&&r.fields.active&&!r.fields.archived&&
    (itemIds.has(r.fields.predecessorId)||itemIds.has(r.fields.successorId))).map(r=>({id:r.id,...r.fields})));
  return canonical({projectId,frontier:[...frontier],calendar,scopeUnitLabel:project.fields.scopeUnitLabel??null,items,dependencies});
}
export function baselineFields(events,input){
  const {frontier}=indexEvents(events),{state}=observed(events,frontier);
  return expectedBaseline({frontier,state},input);
}
function expectedBaseline({frontier,state},{projectId,title,reason,recordedAt,supersedes=null,supersedesAll}){
  baselineProject(state,projectId);
  const predecessors=predecessorFields(tips(state,'baseline',projectId),supersedes,supersedesAll,reason,'AMBIGUOUS_BASELINES');
  return {projectId,title,reason,recordedAt,observedFrontier:frontier,...predecessors};
}
const historical=new Set(['acceptanceAttempt','testRecord','baseline']);
// What a registration may depend on, read from the writes it observed instead of
// replaying the whole history for each one. Every record is folded from its own
// writes in topological order. This is only a VIEW: whether the observed history
// is conflict-free is decided by projectHistory/inspectConflicts, which every
// admission path also runs on all events.
function createObservedView(index){
  let leftOut=null;
  const writes=new Map(),children=new Map(),criteria=new Map(),records=new Map(),resolutions=[],suppressedFor=new Map();
  const add=(map,key,id)=>{if(key==null)return;if(!map.has(key))map.set(key,new Set());map.get(key).add(id);};
  for(const event of index.order){
    if(event.type==='resolution')resolutions.push(event);
    for(const effect of event.effects){
      const {entityId:id,entityType:type,values}=effect;
      if(!writes.has(id))writes.set(id,[]);
      writes.get(id).push({event,effect});
      if(type==='workItem')add(children,values?.parentId,id);
      if(type==='criterion')add(criteria,values?.targetId,id);
      if(historical.has(type))add(records,type+':'+(values.targetId??values.projectId),id);
    }
  }
  // A choice between a decision and work that missed it names both. It settles
  // that work and leaves the decision itself in force.
  const decisionIds=new Set(resolutions.map(e=>e.eventId));
  const late=e=>e.resolves.some(id=>decisionIds.has(id))&&e.resolves.some(id=>!decisionIds.has(id));
  const appliesLate=e=>late(e)&&!e.selectedEventIds.some(id=>decisionIds.has(id));
  // Commands that an observed decision did not select. A review can itself
  // reject an earlier decision; then that decision no longer rejects anything.
  function suppressedBy(eventId){
    const seen=resolutions.filter(e=>index.happensBefore(e.eventId,eventId)),key=seen.map(e=>e.eventId).join();
    if(!suppressedFor.has(key)){
      const suppressed=new Set();
      for(const e of seen.reverse())if(e.selectedEventIds&&!suppressed.has(e.eventId))
        for(const id of e.resolves)if(late(e)?!decisionIds.has(id):!e.selectedEventIds.includes(id))suppressed.add(id);
      suppressedFor.set(key,suppressed);
    }
    return suppressedFor.get(key);
  }
  return function observedBy(event){
    leftOut??=leftOutBy(index);
    const suppressed=leftOut(event)||suppressedBy(event.eventId),cache=new Map();
    const seen=id=>(writes.get(id)||[]).filter(w=>index.happensBefore(w.event.eventId,event.eventId));
    function record(id){
      if(cache.has(id))return cache.get(id);
      let out;
      for(const {event:source,effect} of seen(id)){
        // A selection repeats the commands it keeps; those already count themselves.
        // A choice about late work is the exception: it applies them at that point.
        if(suppressed.has(source.eventId)||source.selectedEventIds&&!appliesLate(source))continue;
        const {action,entityType:type,values}=effect;
        if(action==='create')out={id,type,fields:{...values}};
        else if(out)out={...out,fields:action==='patch'?{...out.fields,...values}:{...out.fields,archived:action==='archive'}};
      }
      cache.set(id,out);return out;
    }
    // Only the records the rules below look at; candidates are filtered there
    // on their observed fields, so an extra candidate is harmless.
    function state(type,fields){
      const key=fields.targetId??fields.projectId,rows=new Map();
      const include=id=>{const r=id==null?undefined:record(id);if(r)rows.set(id,r);return r;};
      let item=include(key);
      if(item?.type==='workItem'){
        include(item.fields.projectId);
        while(item?.fields.parentId&&!rows.has(item.fields.parentId))item=include(item.fields.parentId);
        for(const id of children.get(key)||[])include(id);
        for(const id of criteria.get(key)||[])include(id);
      }
      for(const id of fields.evidenceIds||[])include(id);
      include(fields.reviewerLabel);
      for(const id of records.get(type+':'+key)||[])include(id);
      return rows;
    }
    const revisions=ids=>ids.map(id=>({id,eventIds:seen(id).map(w=>w.event.eventId).sort()}));
    return {state,revisions};
  };
}
// Rivals that observed different work can leave out commands that the chosen
// one never saw. Only the full analysis knows which; everything else is read
// from the decisions themselves.
function leftOutBy(index){
  const reviews=index.order.filter(e=>e.type==='resolution').filter(e=>{
    const rivals=e.resolves.map(id=>index.byId.get(id));
    return rivals.every(r=>r?.type==='resolution')&&rivals.some(r=>!equal(r.parentEventIds,rivals[0].parentEventIds));
  });
  if(!reviews.length)return ()=>null;
  const decided=new Map();projectHistory(index.order,{decided});
  return event=>{
    if(!reviews.some(r=>index.happensBefore(r.eventId,event.eventId)))return null;
    const own=index.order.findLast(r=>r.type==='resolution'&&index.happensBefore(r.eventId,event.eventId));
    return new Set([...decided.get(own.eventId).voided].filter(id=>index.byId.get(id).type==='command'||decided.get(own.eventId).rejected.has(id)));
  };
}
export function assertHistoricalRecords(events){
  const index=indexEvents(events);let view=null;
  for(const event of index.order){
    const records=event.effects.filter(e=>historical.has(e.entityType));
    if(!records.length)continue;
    requireThat(event.type==='command'&&records.length===event.effects.length,'MIXED_RECORD_COMMAND','Beoordeling/baseline moet afzonderlijk van inhoudswijzigingen worden vastgelegd.');
    const frontier=event.parentEventIds,targets=new Set();
    requireThat(frontier.every(a=>frontier.every(b=>!index.happensBefore(a,b))),'UNKNOWN_RECORD_SCOPE','Geen verifieerbare waarneming.');
    view??=createObservedView(index);
    const observedView=view(event);
    for(const effect of records){
      const f=effect.values,type=effect.entityType,key=type+':'+(f.targetId||f.projectId);
      requireThat(effect.action==='create'&&!targets.has(key)&&f.recordedAt===event.recordedAt&&equal(f.observedFrontier,frontier),
        'INVALID_RECORD_OBSERVATION','Historische registratie wijkt af van commandogrens.');
      targets.add(key);
      const source={frontier,state:observedView.state(type,f),revisions:observedView.revisions};
      const expected=type==='baseline'?expectedBaseline(source,f):expectedAttempt(source,{...f,eventId:event.eventId},type);
      requireThat(equal(expected,f),'INVALID_RECORD_REVISIONS','Registratie verwijst niet naar exacte geobserveerde revisies.');
    }
  }
}
export function readBaseline(events,baselineId){
  assertHistoricalRecords(events);
  const p=projectHistory(events);
  requireThat(p.status==='known','UNKNOWN_BASELINE','Geen betrouwbare actuele baseline-index.');
  const r=p.state.get(baselineId);
  requireThat(r?.type==='baseline','UNKNOWN_BASELINE','Onbekende baseline.');
  return baselineSnapshot(events,r.fields.projectId,r.fields.observedFrontier);
}
export function acceptanceStatus(events,targetId){
  assertHistoricalRecords(events);
  const p=projectHistory(events);
  if(p.status!=='known')return {status:'unknown',reason:'CONFLICT'};
  const r=p.state.get(targetId);
  if(r?.type!=='workItem'||!activeScope(p.state,targetId)||!r.fields.acceptanceRequired)return {status:'notApplicable'};
  if([...p.state.values()].some(x=>x.type==='workItem'&&x.fields.parentId===targetId&&live(x)))return {status:'unknown',reason:'GROUP_SCOPE'};
  const current=tips(p.state,'acceptanceAttempt',targetId);
  if(!current.length)return {status:'notAccepted'};
  if(current.length!==1)return {status:'unknown',reason:'CONCURRENT_ATTEMPTS'};
  const record=current[0],f=record.fields;
  if(f.result!=='accepted')return {status:'notAccepted',attemptId:record.id};
  const snapshot=captureLeafScope(events,targetId,f.observedFrontier);
  const comparison=compareLeafRevision(events,snapshot);
  if(comparison.status==='unknown')return comparison;
  if(comparison.status==='changed')return {status:'notAccepted',reason:'SCOPE_CHANGED',attemptId:record.id};
  const index=indexEvents(events),refs=revisionRefs(index.order,f.evidenceIds);
  if(!equal(refs,f.evidenceRevisionRefs))return {status:'notAccepted',reason:'EVIDENCE_CHANGED',attemptId:record.id};
  return {status:'accepted',attemptId:record.id,scopeRevision:f.scopeRevision};
}

export function currentBaselineStatus(events,projectId){
  assertHistoricalRecords(events);
  const p=projectHistory(events);
  if(p.status!=='known')return {status:'unknown',reason:'CONFLICT'};
  const heads=tips(p.state,'baseline',projectId);
  if(heads.length===0)return {status:'none'};
  if(heads.length!==1)return {status:'unknown',reason:'CONCURRENT_BASELINES',baselineIds:heads.map(r=>r.id)};
  return {status:'known',baselineId:heads[0].id};
}
