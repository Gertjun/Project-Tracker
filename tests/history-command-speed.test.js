// WP2.2 step 4: the short routes give exactly the result of the full routes.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createReplay,applyEffects,emptyState} from '../js/domain/state.js';
import {emptyDomain,equal,same,canonicalString} from '../js/data/schema.js';
import {createIndexedVaultAppContext} from '../js/core/indexeddb-app-context.js';
import {validateWorkspace,withProven} from '../js/data/workspace.js';
import {openWorkspaceCommands} from '../js/domain/workspace-context.js';
const id=(n,p='1')=>p+'0000000-0000-4000-8000-'+n.toString(16).padStart(12,'0');
// Small deterministic generator, so a failure can be repeated.
function random(seed){return n=>{seed=Math.imul(seed^seed>>>15,seed|1);seed^=seed+Math.imul(seed^seed>>>7,seed|61);return ((seed^seed>>>14)>>>0)%n;};}
const kinds=['phase','package','task','subtask','milestone'];
const outcome=f=>{try{return {value:f()};}catch(error){assert.equal(error.name,'HistoryError',error.stack);return {code:error.code};}};

function generator(pick){
 let serial=0;
 const some=(state,type)=>{const rows=[...state.values()].filter(r=>!type||r.type===type);return rows.length&&pick(25)?rows[pick(rows.length)]:null;};
 const idOf=(state,type,fresh)=>fresh.length&&!pick(3)?fresh[pick(fresh.length)]:some(state,type)?.id??id(999999);
 function create(state,fresh){
  const entityId=pick(40)?id(++serial):some(state)?.id??id(++serial),type=['project','workItem','workItem','workItem','workItem','personLabel','category','criterion','reference','risk','decision','action','change','finding','dependency','timeEntry','costEntry'][pick(17)];
  const projectId=idOf(state,'project',fresh),maybe=t=>pick(3)?null:idOf(state,t,fresh);
  const base={projectId,title:'T'+serial,archived:false},parent=type==='workItem'&&pick(2)?some(state,'workItem'):null;
  const values={
   project:()=>({title:'P',description:'',status:'active',priority:3,archived:false,categoryId:maybe('category'),ownerId:maybe('personLabel')}),
   workItem:()=>({...base,projectId:parent&&pick(12)?parent.fields.projectId:projectId,parentId:parent?.id??(pick(4)?null:idOf(state,'workItem',fresh)),kind:kinds[parent&&pick(6)?Math.min(kinds.indexOf(parent.fields.kind)+1,4):pick(5)],status:'todo',required:true,acceptanceRequired:false,weight:1,...(pick(5)?{progressMode:'manual',progress:0}:{progressMode:'derived',progress:null}),orderKey:0}),
   personLabel:()=>({name:'N',archived:false}),category:()=>({name:'C',archived:false}),
   criterion:()=>({targetId:idOf(state,'workItem',fresh),text:'C',required:true,archived:false}),
   reference:()=>({...base,url:'https://example.test/x',kind:'document',targetId:maybe('workItem')}),
   risk:()=>({...base,likelihood:2,impact:2,status:'open',targetId:maybe('workItem'),ownerId:maybe('personLabel')}),
   decision:()=>({...base,number:'D'+pick(12),status:'proposed',supersedes:maybe('decision')}),
   action:()=>({...base,status:'open',relatedId:maybe('risk')}),
   change:()=>({...base,status:'proposed',decisionId:maybe('decision')}),
   finding:()=>({...base,severity:'low',status:'open',actionId:maybe('action')}),
   dependency:()=>({predecessorId:idOf(state,'workItem',fresh),successorId:idOf(state,'workItem',fresh),type:'FS',lagDays:0,active:true,archived:false}),
   timeEntry:()=>({projectId,date:'2026-12-28',minutes:5,workItemId:maybe('workItem'),correctionOf:maybe('timeEntry')}),
   costEntry:()=>({projectId,date:'2026-12-28',minorUnits:5,currency:pick(6)?'EUR':'USD',workItemId:maybe('workItem'),correctionOf:maybe('costEntry')})
  }[type]();
  fresh.push(entityId);
  return {entityType:type,entityId,action:'create',values};
 }
 function change(state,fresh){
  const r=some(state,pick(3)?'workItem':null);if(!r)return create(state,fresh);
  const effect={entityType:r.type,entityId:r.id},way=pick(8);
  if(way<2)return {...effect,action:way?'archive':'restore'};
  if(r.type!=='workItem')return {...effect,action:'patch',values:r.fields.title?{title:'Nieuw'}:{name:'Nieuw'}};
  return {...effect,action:'patch',values:[{title:'Nieuw'},{status:'blocked'},{progressMode:'derived',progress:null},{progressMode:'manual',progress:0.5},{parentId:pick(2)?null:some(state,'workItem')?.id??null},{plannedStart:'2026-12-02',plannedFinish:'2026-12-0'+(1+pick(4))}][way-2]};
 }
 return state=>{
  const fresh=[],effects=[];
  // A first child together with the change of its parent, as a screen offers it.
  const leaf=!pick(5)&&some(state,'workItem');
  if(leaf&&kinds.indexOf(leaf.fields.kind)<3){
   effects.push({entityType:'workItem',entityId:leaf.id,action:'patch',values:{progressMode:'derived',progress:null}});
   if(pick(8))effects.push({entityType:'workItem',entityId:id(++serial),action:'create',values:{...leaf.fields,parentId:leaf.id,kind:kinds[kinds.indexOf(leaf.fields.kind)+1],archived:false,progressMode:'manual',progress:0}});
   if(!pick(2))effects.reverse();
  }else for(let n=1+(pick(3)?0:pick(4));n>0;n--)effects.push(pick(5)<3?create(state,fresh):change(state,fresh));
  return effects;
 };
}
test('a private replay accepts, refuses and orders exactly like the full validation',t=>{
 const seen=new Map();let accepted=0;
 for(let seed=1;seed<=12;seed++){
  const next=generator(random(seed*7919)),replay=createReplay();let state=emptyState();
  for(let n=0;n<400;n++){
   const effects=next(state),copy=structuredClone(effects);
   const full=outcome(()=>applyEffects(state,effects)),short=outcome(()=>{replay.apply(effects);return replay.snapshot();});
   // With several faults in one command, which one is named first may differ.
   if(effects.length===1)assert.equal(short.code,full.code,JSON.stringify(effects));
   assert.equal(!!short.code,!!full.code,JSON.stringify(effects));
   assert.deepEqual(effects,copy);
   if(full.value){state=full.value;accepted++;assert.deepEqual([...short.value],[...state]);}
   else{seen.set(full.code,(seen.get(full.code)||0)+1);assert.deepEqual([...replay.snapshot()],[...state]);}
  }
 }
 t.diagnostic(JSON.stringify({accepted,refused:Object.fromEntries(seen)}));
 assert.ok(accepted>1500);
 for(const code of ['INVALID_REFERENCE','ARCHIVED_REFERENCE','CROSS_PROJECT_REFERENCE','INVALID_HIERARCHY','DOUBLE_COUNT','EMPTY_DERIVED','ENTITY_ID_COLLISION','INVALID_CORRECTION'])assert.ok(seen.get(code)>0,code);
});

test('the quick comparison never calls different content equal',()=>{
 const pick=random(42),leaf=()=>[null,0,-0,1,'','a',true,false,[],{}][pick(10)];
 const value=depth=>!depth||!pick(3)?leaf():pick(2)?Array.from({length:pick(4)},()=>value(depth-1)):Object.fromEntries(Array.from({length:pick(4)},()=>['abc'[pick(3)],value(depth-1)]));
 let alike=0;
 for(let n=0;n<20000;n++){
  const a=value(3),b=pick(3)?value(3):structuredClone(a),expected=canonicalString(a)===canonicalString(b);
  if(same(a,b)){alike++;assert.ok(expected);}
  assert.equal(equal(a,b),expected);
 }
 assert.ok(alike>5000);
 assert.equal(equal({a:1,b:2},{b:2,a:1}),true);assert.equal(equal({a:undefined},{a:null}),false);assert.equal(equal([1],{0:1}),false);
});

// The real Core queue; the session only counts and keeps data in memory.
test('a write in the queue is based on what is stored then, not on the first preparation',async()=>{
 let data=emptyDomain(),settings={};
 const session={getStorageStatus:()=>({pending:false}),getData:()=>structuredClone(data),getDeviceSettings:()=>structuredClone(settings),
  updateDeviceSettings:fn=>settings=fn(settings),beginDataUpdate:()=>({data:structuredClone(data)}),commitDataUpdate:(_,next)=>{data=next;},cancelDataUpdate(){}};
 const host=createIndexedVaultAppContext({session,canAccess:()=>true});host.activate();
 const api=await openWorkspaceCommands(host.ctx);
 const project=n=>({kind:'command',input:{actorId:api.actorId,eventId:id(n,'2'),recordedAt:1000,effects:[{entityType:'project',entityId:id(n),action:'create',values:{title:'P'+n,description:'',status:'active',priority:3,archived:false}}]}});
 assert.deepEqual(await Promise.all([1,2,3].map(n=>api.submit(project(n)))),Array(3).fill({status:'committed'}));
 assert.deepEqual(data.events.map(e=>[e.eventId,e.actorSeq,e.parentEventIds]),[[id(1,'2'),1,[]],[id(2,'2'),2,[id(1,'2')]],[id(3,'2'),3,[id(2,'2')]]]);
});

test('proven content skips a second replay only while the write runs, and only for exactly that content',async()=>{
 const event=n=>({eventId:id(n,'2'),actorId:id(1,'3'),actorSeq:n,parentEventIds:n===1?[]:[id(n-1,'2')],eventVersion:1,recordedAt:1000,type:'command',effects:[{entityType:'project',entityId:id(n),action:'create',values:{title:'P',description:'',status:'active',priority:3,archived:false}}]});
 const data={...emptyDomain(),events:[event(1),event(2)]},broken=structuredClone(data);broken.events[1].effects[0].values.priority=9;
 const run=()=>[validateWorkspace(structuredClone(data)),validateWorkspace(structuredClone(broken))];
 assert.deepEqual(run(),[true,false]);
 await withProven(async prove=>{prove(data);await null;assert.deepEqual(run(),[true,false]);});
 // Deliberately wrong evidence shows how long it counts: not after the write.
 await withProven(async prove=>{prove(broken);assert.deepEqual(run(),[true,true]);});
 assert.deepEqual(run(),[true,false]);
 await assert.rejects(withProven(async prove=>{prove(broken);throw new Error('failed write');}),/failed write/);
 assert.deepEqual(run(),[true,false]);
});
