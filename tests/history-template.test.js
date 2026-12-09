import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyDomain} from '../js/data/schema.js';
import {validTemplateFields,TEMPLATE_LIMITS} from '../js/domain/project-template.js';
import {assertEntity,assertEffect} from '../js/domain/entities.js';
import {applyEffects,emptyState,createReplay} from '../js/domain/state.js';
import {appendCommand} from '../js/domain/commands.js';
import {assertCandidate,validateCandidate,unionCandidate} from '../js/data/candidate.js';
const id=n=>'10000000-0000-4000-8000-'+n.toString(16).padStart(12,'0');
const root=id(1),a=id(2),b=id(3);
const definition=()=>({formatVersion:1,templateId:root,supersedes:null,title:'Synthetic template',items:[
 {key:1,parentKey:null,kind:'phase',title:'Phase',orderKey:0},
 {key:2,parentKey:1,kind:'task',title:'Work',orderKey:0,weight:1,required:true,acceptanceRequired:true,schedule:{startOffset:0,duration:3}},
 {key:3,parentKey:1,kind:'milestone',title:'Gate',orderKey:1,schedule:{startOffset:3,duration:0}}
],criteria:[{key:4,targetKey:2,text:'Synthetic criterion',required:true},{key:5,targetKey:null,text:'Project criterion',required:false}],dependencies:[{key:6,predecessorKey:2,successorKey:3,type:'FS',lagDays:0}]});
const create=(entityId,values=definition())=>({entityType:'projectTemplate',entityId,action:'create',values});
const rev=(previous,title='Updated')=>({...definition(),supersedes:previous,title});
const code=(fn,c)=>assert.throws(fn,e=>e.code===c);
const cmd=(data,n,actor,effects)=>appendCommand(data,{eventId:id(n),actorId:id(actor),recordedAt:1000-n,effects});
test('PT-D16 typed definition and local references, no actuals or external fields',()=>{
 const f=definition();assert.ok(validTemplateFields(f));assertEntity('projectTemplate',f);
 const mutations=[
  x=>x.formatVersion=2,x=>x.unknown={},x=>x.items[0].ownerId=id(20),x=>x.items[1].actualStart='2026-01-01',
  x=>x.items[1].progress=0,x=>x.items[1].status='done',x=>x.items[1].schedule.startOffset=-1,
  x=>x.items[1].schedule.duration=0,x=>x.items[2].schedule.duration=1,x=>x.items[1].schedule.duration=36501,
  x=>x.items[1].weight=Infinity,x=>x.items[1].parentKey=99,x=>x.items[0].parentKey=2,
  x=>x.items[1].key=1,x=>x.criteria[0].targetKey=99,x=>x.criteria[0].key=1,
  x=>x.dependencies[0].successorKey=2,x=>x.dependencies[0].predecessorKey=99,
  x=>x.dependencies.push({...x.dependencies[0],key:7}),
  x=>x.dependencies.push({key:7,predecessorKey:3,successorKey:2,type:'FS',lagDays:0}),
  x=>x.dependencies[0].type='SS',x=>delete x.items[1],x=>x.items[1].kind='constructor',x=>x.items[1].kind=['task'],x=>x.items[1].kind={toString:'task'},
  x=>x.items[1].key=TEMPLATE_LIMITS.key+1,x=>x.items.push(...Array(257).fill(x.items[1])),
  x=>{x.items=Array.from({length:10},(_,i)=>({key:i+1,parentKey:null,kind:'task',title:'Task',orderKey:i,description:'x'.repeat(8192)}));x.criteria=[];x.dependencies=[];}
 ];
 for(const mutate of mutations){const x=definition();mutate(x);assert.equal(validTemplateFields(x),false);code(()=>assertEntity('projectTemplate',x),'INVALID_ENTITY');}
 const empty={...f,items:[],criteria:[],dependencies:[]};assert.ok(validTemplateFields(empty));
 const full={...empty,items:Array.from({length:256},(_,i)=>({key:i+1,parentKey:null,kind:'task',title:'Task',orderKey:i}))};
 assert.ok(validTemplateFields(full));full.items.push({key:257,parentKey:null,kind:'task',title:'Task',orderKey:257});assert.equal(validTemplateFields(full),false);
 const boundary=definition();boundary.items[1].schedule={startOffset:36499,duration:1};assert.ok(validTemplateFields(boundary));boundary.items[1].schedule.duration=2;assert.equal(validTemplateFields(boundary),false);
});
test('PT-D16 immutable versions and causally observed predecessor, atomic refusal',()=>{
 const s=applyEffects(emptyState(),[create(root)]),replay=createReplay(s);
 const next=applyEffects(s,[create(a,rev(root))]);
 assert.deepEqual(next.get(root),s.get(root));assert.equal(next.get(a).fields.title,'Updated');
 for(const effects of [[create(b,rev(a))],[create(a,rev(root)),create(b,rev(a))],[create(a,rev(a))],[create(a,{...definition(),templateId:id(99),supersedes:root})],[create(a)]]){
  code(()=>applyEffects(s,effects),'INVALID_TEMPLATE_VERSION');code(()=>replay.apply(effects),'INVALID_TEMPLATE_VERSION');assert.deepEqual(replay.snapshot(),s);
 }
 for(const action of ['patch','archive','restore'])code(()=>assertEffect({entityType:'projectTemplate',entityId:root,action,...(action==='patch'?{values:{title:'No'}}:{})}),'IMMUTABLE_ENTITY');
 next.get(root).fields.title='Detached';assert.equal(s.get(root).fields.title,'Synthetic template');
});
test('PT-D16 branches retain competing versions, union order independent, invalid unobserved reference rejected',()=>{
 const initial=cmd(emptyDomain(),100,500,[create(root)]).data;
 const left=cmd(initial,101,501,[create(a,rev(root,'Left'))]).data;
 const right=cmd(initial,102,502,[create(b,rev(root,'Right'))]).data;
 const merged=unionCandidate(left,right),reverse=unionCandidate(right,left);
 assert.equal(merged.projection.status,'known');assert.deepEqual(merged.data,reverse.data);
 assert.equal(assertCandidate(merged.data).state.size,3);assert.equal(merged.projection.state.get(a).fields.title,'Left');assert.equal(merged.projection.state.get(b).fields.title,'Right');
 const invalid=structuredClone(right);invalid.events[1].effects=[create(b,rev(a))];
 const unobserved={...merged.data,events:[...left.events,invalid.events[1]]};
 assert.equal(validateCandidate(unobserved),false);
 const cyclic=new Map(merged.projection.state);cyclic.set(a,{...cyclic.get(a),fields:rev(b)});cyclic.set(b,{...cyclic.get(b),fields:rev(a)});
 code(()=>createReplay(cyclic),'TEMPLATE_VERSION_CYCLE');
});

test('PT-D16 exact combined collection, local key, text and schedule limits',()=>{
 const empty=()=>({...definition(),title:'A',items:[],criteria:[],dependencies:[]});
 const item=key=>({key,parentKey:null,kind:'task',title:'A',orderKey:0});
 let f=empty();
 f.items=Array.from({length:255},(_,i)=>item(i+1));
 f.criteria=[{key:256,targetKey:null,text:'C',required:true}];
 assert.equal(validTemplateFields(f),true);
 f.criteria.push({key:257,targetKey:null,text:'C',required:true});
 assert.equal(validTemplateFields(f),false);
 f=empty();f.items=[item(10000)];assert.equal(validTemplateFields(f),true);
 f.items[0].key=10001;assert.equal(validTemplateFields(f),false);
 f=empty();f.items=[item(1),item(2)];
 f.criteria=[{key:2,targetKey:1,text:'C',required:true}];assert.equal(validTemplateFields(f),false);
 f=empty();f.items=[item(1)];f.items[0].schedule={startOffset:36499,duration:1};
 assert.equal(validTemplateFields(f),true);f.items[0].schedule.duration=2;assert.equal(validTemplateFields(f),false);
 f.items=[{...item(1),kind:'milestone',schedule:{startOffset:36500,duration:0}}];assert.equal(validTemplateFields(f),true);
 f=empty();f.items=Array.from({length:8},(_,i)=>({...item(i+1),description:'x'.repeat(i===7?8183:8192)}));
 assert.equal(validTemplateFields(f),true);f.items[7].description+='x';assert.equal(validTemplateFields(f),false);
 f=empty();f.items=[item(1),item(2)];f.dependencies=[{key:3,predecessorKey:1,successorKey:2,type:'FS',lagDays:36500}];
 assert.equal(validTemplateFields(f),true);f.dependencies[0].lagDays=36501;assert.equal(validTemplateFields(f),false);
 f=empty();f.items=[item(1)];f.items[0].kind=['task'];assert.equal(validTemplateFields(f),false);
});
