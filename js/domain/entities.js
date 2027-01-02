// Field schemas for phase 2. Later UI features use these typed contracts.
// No untyped free-form metadata, deletion flags, or executable content.
import {exact,plain,uuid,title,text,dateOnly,timestamp,positiveInt,nonnegativeInt,nonnegative,fraction,boolean,nullable,oneOf,sortedUniqueIds,requireThat} from '../data/schema.js';
import {validTemplateFields} from './project-template.js';
const ref=nullable(uuid), day=nullable(dateOnly), str=nullable(text);
const small=x=>Number.isSafeInteger(x)&&x>=1&&x<=5;
const color=x=>typeof x==='string'&&/^#[0-9a-fA-F]{6}$/.test(x);
const weight=nonnegative;
const units=x=>nonnegative(x)&&x>0;
const order=x=>Number.isSafeInteger(x)&&x>=0;
const safeUrl=x=>typeof x==='string'&&x.length<=2048&&(()=>{try{const u=new URL(x);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password;}catch{return false;}})();
const dates={plannedStart:day,plannedFinish:day,actualStart:day,actualFinish:day};
// A stored vault must be equally valid on every device. Which zones Intl knows
// differs per browser, so the stored form is checked by shape only (a name, no
// UTC offset). assertLocalTimeZones checks a NEW command on the own device.
const zoneName=x=>typeof x==='string'&&x.length<=100&&/^[A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+){0,2}$/.test(x);
const knownZone=x=>{try{new Intl.DateTimeFormat('en',{timeZone:x});return true;}catch{return false;}};
// Calendar model is frozen by a baseline's causal observation.
const calendar=x=>exact(x,['timeZone','mode','holidays'])&&zoneName(x.timeZone)&&
  ['weekdays','calendarDays'].includes(x.mode)&&Array.isArray(x.holidays)&&x.holidays.length<=3660&&
  Array.from(x.holidays).every((d,i)=>dateOnly(d)&&(i===0||x.holidays[i-1]<d));
const revisions=x=>Array.isArray(x)&&x.length<=256&&Array.from(x).every((r,i)=>
  exact(r,['id','eventIds'])&&uuid(r.id)&&sortedUniqueIds(r.eventIds,10000)&&r.eventIds.length>0&&(i===0||x[i-1].id<r.id));
const observation={observedFrontier:sortedUniqueIds,recordedAt:timestamp};
const attempt={targetId:uuid,criterionIds:x=>sortedUniqueIds(x,256),scopeRevision:uuid,
  criterionRevisionRefs:revisions,evidenceIds:x=>sortedUniqueIds(x,256),evidenceRevisionRefs:revisions,...observation};
const multiPredecessors=x=>sortedUniqueIds(x,256)&&x.length>=2;
const attemptOptions={reviewerLabel:ref,candidateRef:str,supersedes:ref,supersedesAll:multiPredecessors,reason:text};

const immutable=new Set(['acceptanceAttempt','testRecord','baseline','timeEntry','costEntry','projectTemplate']);
const spec=(required,optional={})=>({required,optional});
const fieldSpecs={
  projectTemplate:spec({}), // validated as one exact nested definition below
  category:spec({name:title,archived:boolean},{color:nullable(color)}),
  personLabel:spec({name:title,archived:boolean}),
  project:spec({title,description:text,status:oneOf('draft','planned','active','paused','completed','cancelled'),priority:small,archived:boolean},{categoryId:ref,ownerId:ref,portfolioWeight:nullable(weight),scopeUnitLabel:nullable(title),calendar:nullable(calendar),...dates}),
  workItem:spec({projectId:uuid,parentId:ref,kind:oneOf('phase','package','task','subtask','milestone'),title,status:oneOf('todo','doing','blocked','done','cancelled'),archived:boolean,required:boolean,acceptanceRequired:boolean,weight,progressMode:oneOf('manual','checklist','derived'),progress:nullable(fraction),orderKey:order},{description:text,ownerId:ref,priority:nullable(small),blockedReason:str,scopeUnits:nullable(units),duration:nullable(nonnegativeInt),...dates}),
  dependency:spec({predecessorId:uuid,successorId:uuid,type:oneOf('FS'),lagDays:nonnegativeInt,active:boolean,archived:boolean}),
  criterion:spec({targetId:uuid,text:title,required:boolean,archived:boolean}),
  reference:spec({projectId:uuid,title,url:safeUrl,kind:oneOf('document','issue','pullRequest','workflow','other'),archived:boolean},{targetId:ref}),
  risk:spec({projectId:uuid,title,likelihood:small,impact:small,status:oneOf('open','mitigating','closed'),archived:boolean},{targetId:ref,ownerId:ref,description:text,mitigation:text,residualLikelihood:nullable(small),residualImpact:nullable(small)}),
  decision:spec({projectId:uuid,title,number:title,status:oneOf('proposed','accepted','superseded','rejected'),archived:boolean},{targetId:ref,description:text,rationale:text,decisionDate:day,supersedes:ref}),
  action:spec({projectId:uuid,title,status:oneOf('open','doing','done','cancelled'),archived:boolean},{targetId:ref,ownerId:ref,dueDate:day,description:text,relatedId:ref}),
  change:spec({projectId:uuid,title,status:oneOf('proposed','accepted','rejected','implemented'),archived:boolean},{targetId:ref,description:text,scopeImpact:text,scheduleImpact:text,budgetImpact:text,decisionId:ref,baselineId:ref}),
  finding:spec({projectId:uuid,title,severity:oneOf('low','medium','high','critical'),status:oneOf('open','doing','verified','closed'),archived:boolean},{targetId:ref,ownerId:ref,description:text,source:text,actionId:ref}),
  acceptanceAttempt:spec({...attempt,result:oneOf('accepted','rejected','notApplicable','reopened')},attemptOptions),
  testRecord:spec({...attempt,result:oneOf('passed','failed','notApplicable')},attemptOptions),
  baseline:spec({projectId:uuid,title,reason:title,...observation},{supersedes:ref,supersedesAll:multiPredecessors}),
  timeEntry:spec({projectId:uuid,date:dateOnly,minutes:positiveInt},{workItemId:ref,correctionOf:ref}),
  costEntry:spec({projectId:uuid,date:dateOnly,minorUnits:nonnegativeInt,currency:x=>typeof x==='string'&&/^[A-Z]{3}$/.test(x)},{workItemId:ref,correctionOf:ref}),
};
// Baseline/template exact snapshots require planning and portability contracts.
// Do not accept opaque content for unsupported record kinds.
export const ENTITY_TYPES=Object.freeze(Object.keys(fieldSpecs));
export const isImmutable=type=>immutable.has(type);
const hasType=type=>typeof type==='string'&&Object.hasOwn(fieldSpecs,type);
export function validFields(type,fields,{partial=false}={}) {
  if(!hasType(type)||!plain(fields))return false;
  if(type==='projectTemplate')return !partial&&validTemplateFields(fields);
  const {required,optional}=fieldSpecs[type];
  if(!partial&&!Object.keys(required).every(k=>Object.hasOwn(fields,k)))return false;
  return Object.entries(fields).every(([k,v])=>{
    const validator=Object.hasOwn(required,k)?required[k]:Object.hasOwn(optional,k)?optional[k]:null;
    return !!validator&&validator(v);
  });
}
export function assertEntity(type,fields) {
  requireThat(validFields(type,fields),'INVALID_ENTITY','Ongeldige entiteitvelden.');
  for(const [a,b] of [['plannedStart','plannedFinish'],['actualStart','actualFinish']]){
    requireThat(!fields[a]||!fields[b]||fields[a]<=fields[b],'INVALID_DATES','Einddatum ligt vóór startdatum.');
  }
  if(type==='workItem'){
    requireThat(fields.kind!=='milestone'||(fields.duration==null||fields.duration===0),'INVALID_MILESTONE','Mijlpaal moet nulduur hebben.');
    requireThat(fields.kind==='milestone'||fields.duration!==0,'INVALID_DURATION','Nulduur alleen voor mijlpalen.');
    requireThat(fields.progressMode!=='derived'||fields.progress===null,'INVALID_PROGRESS','Afgeleide voortgang is niet handmatig.');
    requireThat(fields.status!=='blocked'||!!fields.blockedReason?.trim(),'INVALID_STATUS','Blokkadereden ontbreekt.');
  }
  if(type==='dependency')requireThat(fields.predecessorId!==fields.successorId,'SELF_EDGE','Afhankelijkheid naar zichzelf.');
  if(['acceptanceAttempt','testRecord','baseline'].includes(type)&&Object.hasOwn(fields,'supersedesAll'))requireThat(fields.supersedes===null&&!!fields.reason?.trim(),'INVALID_SUPERSEDES','Expliciete multi-voorganger vereist motivatie.');
  if(type==='acceptanceAttempt'||type==='testRecord'){
    requireThat(fields.criterionIds.length===fields.criterionRevisionRefs.length&&fields.criterionIds.every((id,i)=>id===fields.criterionRevisionRefs[i].id)&&fields.evidenceIds.length===fields.evidenceRevisionRefs.length&&fields.evidenceIds.every((id,i)=>id===fields.evidenceRevisionRefs[i].id),'INVALID_CRITERION_REVISIONS','Criteria en revisies zijn niet volledig.');
    requireThat(!['notApplicable','reopened'].includes(fields.result)||!!fields.reason?.trim(),'MISSING_REASON','Reden voor niet van toepassing ontbreekt.');
  }
}
export function assertLocalTimeZones(effects){
  for(const {values} of effects)if(values?.calendar)requireThat(knownZone(values.calendar.timeZone),
    'UNKNOWN_TIME_ZONE','Dit apparaat kent de gekozen tijdzone niet.');
}
export function assertEffect(effect) {
  requireThat(exact(effect,['entityType','entityId','action'],['values'])&&hasType(effect.entityType)&&uuid(effect.entityId)&&
    ['create','patch','archive','restore'].includes(effect.action),'INVALID_EFFECT','Ongeldig commando-effect.');
  const {entityType,action,values}=effect;
  if(action==='create'){
    requireThat(Object.hasOwn(effect,'values'),'INVALID_EFFECT','Entiteitwaarden ontbreken.');
    assertEntity(entityType,values);
    if(Object.hasOwn(values,'archived'))requireThat(values.archived===false,'INVALID_EFFECT','Nieuwe entiteit moet actief zijn.');
  }else{
    requireThat(!isImmutable(entityType),'IMMUTABLE_ENTITY','Historische registratie is onveranderlijk.');
    if(action==='patch') requireThat(Object.hasOwn(effect,'values')&&validFields(entityType,values,{partial:true})&&
      Object.keys(values).length>0&&!Object.hasOwn(values,'archived')&&!Object.hasOwn(values,'projectId'),
      'INVALID_PATCH','Ongeldige wijzigingsvelden; archivering of projectverplaatsing vereist expliciet commando.');
    else requireThat(!Object.hasOwn(effect,'values'),'INVALID_EFFECT','Archivering/heropening heeft geen vrije waarden.');
  }
}
