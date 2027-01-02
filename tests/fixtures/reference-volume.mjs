import {emptyDomain} from '../../js/data/schema.js';
import {indexEvents} from '../../js/history/causality.js';
const id=(n,p='a')=>p+'0000000-0000-4000-8000-'+n.toString(16).padStart(12,'0');
const A=id(1,'b'),B=id(2,'b');
const project={title:'Project',description:'',status:'active',priority:3,archived:false};
const work=(projectId,more={})=>({projectId,parentId:null,kind:'task',title:'Work',status:'todo',archived:false,required:true,acceptanceRequired:true,weight:1,progressMode:'manual',progress:0,orderKey:0,...more});
const create=(entityType,entityId,values)=>({entityType,entityId,action:'create',values});
const patch=(entityType,entityId,values)=>({entityType,entityId,action:'patch',values});
// Append without validating, so the fixture itself never defines what is valid.
function log(events=[]){
 const seq=new Map(events.map(e=>[e.actorId,e.actorSeq])),out=[...events];let tip=events.length?indexEvents(events).frontier:[];
 return {events:out,get tip(){return tip;},get data(){return {...emptyDomain(),events:out};},
  add(eventId,actorId,effects){const actorSeq=(seq.get(actorId)||0)+1;out.push({eventId,actorId,actorSeq,parentEventIds:[...tip],eventVersion:1,recordedAt:1000,type:'command',effects});seq.set(actorId,actorSeq);tip=[eventId];}};
}
function reference(){
 const l=log();let n=0;const next=effects=>l.add(id(++n),A,effects);
 for(let i=0;i<10;i++)next([create('project',id(i,'c'),project)]);
 for(let i=0;i<1000;i++)next([create('workItem',id(i,'d'),work(id(i%10,'c')))]);
 for(let i=0;i<100;i++)next([create('baseline',id(i,'f'),{projectId:id(i%10,'c'),title:'Plan',reason:'Synthetic',recordedAt:1000,observedFrontier:[...l.tip],supersedes:i<10?null:id(i-10,'f')})]);
 for(const [type,prefix,result] of [['acceptanceAttempt','1','accepted'],['testRecord','2','passed']])for(let i=0;i<1000;i++)
  next([create(type,id(i,prefix),{targetId:id(i,'d'),criterionIds:[],scopeRevision:id(n+1),criterionRevisionRefs:[],evidenceIds:[],evidenceRevisionRefs:[],observedFrontier:[...l.tip],recordedAt:1000,result,reviewerLabel:null,candidateRef:null,supersedes:null,reason:'Synthetic'})]);
 while(n<10000)next([patch('workItem',id(n%1000,'d'),n%2?{title:'Revision '+n}:{status:'doing',progress:0.5})]);
 return l;
}

export {id,A,B,project,work,create,patch,log,reference};
