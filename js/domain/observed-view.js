// Read-only view of what one event observed, folded from the original writes.
// Shared by the checks on registrations and on acceptance revisions.
import {equal} from '../data/schema.js';
import {projectHistory} from '../history/resolution.js';
export const historical=new Set(['acceptanceAttempt','testRecord','baseline']);
// What a registration may depend on, read from the writes it observed instead of
// replaying the whole history for each one. Every record is folded from its own
// writes in topological order. This is only a VIEW: whether the observed history
// is conflict-free is decided by projectHistory/inspectConflicts, which every
// admission path also runs on all events.
export function createObservedView(index){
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
  function suppressedBy(sees){
    const seen=resolutions.filter(e=>sees(e.eventId)),key=seen.map(e=>e.eventId).join();
    if(!suppressedFor.has(key)){
      const suppressed=new Set();
      for(const e of seen.reverse())if(e.selectedEventIds&&!suppressed.has(e.eventId))
        for(const id of e.resolves)if(late(e)?!decisionIds.has(id):!e.selectedEventIds.includes(id))suppressed.add(id);
      suppressedFor.set(key,suppressed);
    }
    return suppressedFor.get(key);
  }
  // What an event observed, or with `after` what it left behind itself.
  return function observedBy(event,{after=false}={}){
    leftOut??=leftOutBy(index);
    const sees=id=>index.happensBefore(id,event.eventId)||after&&id===event.eventId;
    const suppressed=leftOut(sees)||suppressedBy(sees),cache=new Map();
    const seen=id=>(writes.get(id)||[]).filter(w=>sees(w.event.eventId));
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
    return {state,revisions,record,suppressed};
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
  return sees=>{
    if(!reviews.some(r=>sees(r.eventId)))return null;
    const own=index.order.findLast(r=>r.type==='resolution'&&sees(r.eventId));
    return new Set([...decided.get(own.eventId).voided].filter(id=>index.byId.get(id).type==='command'||decided.get(own.eventId).rejected.has(id)));
  };
}
