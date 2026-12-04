// Field schemas for phase 2. Later UI features use these typed contracts.
// No untyped free-form metadata, deletion flags, or executable content.
import {exact,plain,uuid,title,text,dateOnly,timestamp,positiveInt,nonnegativeInt,nonnegative,fraction,boolean,nullable,oneOf,sortedUniqueIds,requireThat} from '../data/schema.js';
const ref=nullable(uuid), day=nullable(dateOnly), str=nullable(text);
const small=x=>Number.isSafeInteger(x)&&x>=1&&x<=5;
const color=x=>typeof x==='string'&&/^#[0-9a-fA-F]{6}$/.test(x);
const weight=nonnegative;
const units=x=>nonnegative(x)&&x>0;
const order=x=>Number.isSafeInteger(x)&&x>=0;
const safeUrl=x=>typeof x==='string'&&x.length<=2048&&(()=>{try{const u=new URL(x);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password;}catch{return false;}})();
const dates={plannedStart:day,plannedFinish:day,actualStart:day,actualFinish:day};
const common={archived:boolean};
const immutable=new Set(['acceptanceAttempt','testRecord','baseline','timeEntry','costEntry']);
const spec=(required,optional={})=>({required,optional});
const fieldSpecs={
  category:spec({name:title,archived:boolean},{color}),
  personLabel:spec({name:title,archived:boolean}),
  project:spec({title,description:text,status:oneOf('draft','planned','active','paused','completed','cancelled'),priority:small,archived:boolean},{categoryId:ref,ownerId:ref,portfolioWeight:weight,scopeUnitLabel:nullable(title),...dates}),
  workItem:spec({projectId:uuid,parentId:ref,kind:oneOf('phase','package','task','subtask','milestone'),title,status:oneOf('todo','doing','blocked','done','cancelled'),archived:boolean,required:boolean,acceptanceRequired:boolean,weight,progressMode:oneOf('manual','checklist','derived'),progress:nullable(fraction),orderKey:order},{description:text,ownerId:ref,priority:small,blockedReason:str,scopeUnits:units,duration:nonnegativeInt,...dates}),
  dependency:spec({predecessorId:uuid,successorId:uuid,type:oneOf('FS'),lagDays:nonnegativeInt,active:boolean,archived:boolean}),
  criterion:spec({targetId:uuid,text:title,required:boolean,archived:boolean}),
  reference:spec({projectId:uuid,title,url:safeUrl,kind:oneOf('document','issue','pullRequest','workflow','other'),archived:boolean},{targetId:ref}),
  risk:spec({projectId:uuid,title,likelihood:small,impact:small,status:oneOf('open','mitigating','closed'),archived:boolean},{targetId:ref,ownerId:ref,description:text,mitigation:text,residualLikelihood:small,residualImpact:small}),
  decision:spec({projectId:uuid,title,number:title,status:oneOf('proposed','accepted','superseded','rejected'),archived:boolean},{targetId:ref,description:text,rationale:text,decisionDate:day,supersedes:ref}),
  action:spec({projectId:uuid,title,status:oneOf('open','doing','done','cancelled'),archived:boolean},{targetId:ref,ownerId:ref,dueDate:day,description:text,relatedId:ref}),
  change:spec({projectId:uuid,title,status:oneOf('proposed','accepted','rejected','implemented'),archived:boolean},{targetId:ref,description:text,scopeImpact:text,scheduleImpact:text,budgetImpact:text,decisionId:ref,baselineId:ref}),
  finding:spec({projectId:uuid,title,severity:oneOf('low','medium','high','critical'),status:oneOf('open','doing','verified','closed'),archived:boolean},{targetId:ref,ownerId:ref,description:text,source:text,actionId:ref}),
  acceptanceAttempt:spec({targetId:uuid,criterionIds:x=>sortedUniqueIds(x,256),scopeRevision:uuid,criterionRevisionRefs:x=>sortedUniqueIds(x,256),recordedAt:timestamp,result:oneOf('accepted','rejected','notApplicable'),evidenceIds:x=>sortedUniqueIds(x,256)},{reviewerLabel:ref,candidateRef:str,supersedes:ref,reason:text}),
  testRecord:spec({targetId:uuid,criterionIds:x=>sortedUniqueIds(x,256),scopeRevision:uuid,criterionRevisionRefs:x=>sortedUniqueIds(x,256),recordedAt:timestamp,result:oneOf('passed','failed','notApplicable'),evidenceIds:x=>sortedUniqueIds(x,256)},{reviewerLabel:ref,candidateRef:str,supersedes:ref,reason:text}),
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
    requireThat(fields.kind!=='milestone'||(fields.duration===undefined||fields.duration===0),'INVALID_MILESTONE','Mijlpaal moet nulduur hebben.');
    requireThat(fields.kind==='milestone'||fields.duration!==0,'INVALID_DURATION','Nulduur alleen voor mijlpalen.');
    requireThat(fields.progressMode!=='derived'||fields.progress===null,'INVALID_PROGRESS','Afgeleide voortgang is niet handmatig.');
    requireThat(fields.status!=='blocked'||!!fields.blockedReason?.trim(),'INVALID_STATUS','Blokkadereden ontbreekt.');
  }
  if(type==='dependency')requireThat(fields.predecessorId!==fields.successorId,'SELF_EDGE','Afhankelijkheid naar zichzelf.');
  if(type==='acceptanceAttempt'||type==='testRecord'){
    requireThat(fields.criterionIds.length===fields.criterionRevisionRefs.length,'INVALID_CRITERION_REVISIONS','Criteria en revisies zijn niet volledig.');
    requireThat(fields.result!=='notApplicable'||!!fields.reason?.trim(),'MISSING_REASON','Reden voor niet van toepassing ontbreekt.');
  }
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
