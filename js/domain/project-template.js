// PT-D16: isolated schema-2 definition. No import, creation of a project,
// actual dates, or mutable "latest" pointer. Keys are local to one definition.
import {exact,uuid,title,text,boolean,nonnegative,positiveInt,nonnegativeInt,requireThat,LIMITS} from '../data/schema.js';
export const TEMPLATE_VERSION=1;
export const TEMPLATE_LIMITS=Object.freeze({records:LIMITS.effects,key:10000,days:36500,textUnits:65536});
const key=x=>positiveInt(x)&&x<=TEMPLATE_LIMITS.key;
const days=x=>nonnegativeInt(x)&&x<=TEMPLATE_LIMITS.days;
const rank={phase:0,package:1,task:2,subtask:3};
const kind=x=>typeof x==='string'&&(Object.hasOwn(rank,x)||x==='milestone');
function dag(nodes,edges){
 const ids=[...nodes],outgoing=new Map(ids.map(x=>[x,[]])), counts=new Map(ids.map(x=>[x,0]));
 for(const [a,b] of edges){outgoing.get(a).push(b);counts.set(b,counts.get(b)+1);}
 const ready=ids.filter(x=>counts.get(x)===0);let visited=0;
 while(ready.length){const a=ready.pop();visited++;for(const b of outgoing.get(a)){const n=counts.get(b)-1;counts.set(b,n);if(!n)ready.push(b);}}
 return visited===ids.length;
}
export function validTemplateFields(f){
 if(!exact(f,['formatVersion','templateId','supersedes','title','items','criteria','dependencies'],['description'])||
   f.formatVersion!==TEMPLATE_VERSION||!uuid(f.templateId)||!(f.supersedes===null||uuid(f.supersedes))||
   !title(f.title)||(Object.hasOwn(f,'description')&&!text(f.description))||
   ![f.items,f.criteria,f.dependencies].every(a=>Array.isArray(a)&&a.length<=TEMPLATE_LIMITS.records)||
   f.items.length+f.criteria.length+f.dependencies.length>TEMPLATE_LIMITS.records)return false;
 const seen=new Set(),items=new Map(),edges=[],parents=[],pairs=new Set();
 let textUnits=f.title.length+(f.description?.length??0);
 const unique=k=>{if(!key(k)||seen.has(k))return false;seen.add(k);return true;};
 for(const item of f.items){
  if(!exact(item,['key','parentKey','kind','title','orderKey'],['description','weight','required','acceptanceRequired','schedule'])||
    !unique(item.key)||!(item.parentKey===null||key(item.parentKey))||!kind(item.kind)||!title(item.title)||
    !nonnegativeInt(item.orderKey)||(Object.hasOwn(item,'description')&&!text(item.description))||
    (Object.hasOwn(item,'weight')&&!nonnegative(item.weight))||
    (Object.hasOwn(item,'required')&&!boolean(item.required))||
    (Object.hasOwn(item,'acceptanceRequired')&&!boolean(item.acceptanceRequired)))return false;
  if(Object.hasOwn(item,'schedule')){
   const s=item.schedule;
   if(!exact(s,['startOffset','duration'])||!days(s.startOffset)||!days(s.duration)||
     s.startOffset+s.duration>TEMPLATE_LIMITS.days||(item.kind==='milestone'?s.duration!==0:s.duration===0))return false;
  }
  textUnits+=item.title.length+(item.description?.length??0);
  items.set(item.key,item);
 }
 for(const item of items.values())if(item.parentKey!==null){
  const p=items.get(item.parentKey);
  if(!p||p.kind==='milestone'||!(item.kind==='milestone'||rank[p.kind]<rank[item.kind]))return false;
  parents.push([p.key,item.key]);
 }
 for(const c of f.criteria){
  if(!exact(c,['key','targetKey','text','required'])||!unique(c.key)||
    !(c.targetKey===null||items.has(c.targetKey))||!title(c.text)||!boolean(c.required))return false;
  textUnits+=c.text.length;
 }
 for(const e of f.dependencies){
  if(!exact(e,['key','predecessorKey','successorKey','type','lagDays'])||!unique(e.key)||
    !items.has(e.predecessorKey)||!items.has(e.successorKey)||e.predecessorKey===e.successorKey||
    e.type!=='FS'||!days(e.lagDays))return false;
  const pair=e.predecessorKey+':'+e.successorKey;if(pairs.has(pair))return false;pairs.add(pair);
  edges.push([e.predecessorKey,e.successorKey]);
 }
 return textUnits<=TEMPLATE_LIMITS.textUnits&&dag(items.keys(),parents)&&dag(items.keys(),edges);
}
// Version chains are immutable. The root ID doubles as family identity;
// a successor must refer to a previously observed version of that family.
export function assertTemplateVersion(id,fields,state){
 requireThat(fields.supersedes===null?fields.templateId===id:
   fields.templateId!==id&&fields.supersedes!==id&&state.get(fields.supersedes)?.type==='projectTemplate'&&
   state.get(fields.supersedes).fields.templateId===fields.templateId,
   'INVALID_TEMPLATE_VERSION','Ongeldige of niet-geobserveerde sjabloonvoorganger.');
}
