// Versioned wire primitives. No DOM, storage or clock dependencies.
export const APP_ID = 'project-tracker';
export const SCHEMA = 2;
export const EVENT_VERSION = 1;
export const PROJECTION_VERSION = 1;
// actors counts every installation that ever wrote, so reinstalling uses one up.
// It is a protection against corrupt input, not an expected number of devices.
// resolves bounds what ONE decision may name and apply: long offline work on one
// item, or a structural clash, can involve far more commands than one edit has.
export const LIMITS = Object.freeze({resolves:10_000, events:100_000, actors:256, parents:128, effects:256, checkpoints:10_000, text:8192, title:240});
export class HistoryError extends Error {
  constructor(code,message) { super(message); this.name='HistoryError'; this.code=code; }
}
export function requireThat(condition, code, message) { if(!condition) throw new HistoryError(code,message); }
export const plain = x => x !== null && typeof x === 'object' && !Array.isArray(x) &&
  (Object.getPrototypeOf(x)===Object.prototype || Object.getPrototypeOf(x)===null);
export const exact = (x,required,optional=[]) => plain(x) && required.every(k=>Object.hasOwn(x,k)) &&
  Object.keys(x).every(k=>required.includes(k)||optional.includes(k));
export const uuid = x => typeof x==='string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(x);
export const timestamp = x => Number.isSafeInteger(x)&&x>=0&&x<=8_640_000_000_000_000;
export const positiveInt = x => Number.isSafeInteger(x)&&x>0;
export const nonnegativeInt = x => Number.isSafeInteger(x)&&x>=0;
export const nonnegative = x => typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=1e12;
export const fraction = x => typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=1;
export const boolean = x => typeof x==='boolean';
export const text = x => typeof x==='string'&&x.length<=LIMITS.text;
export const title = x => typeof x==='string'&&x.trim().length>0&&x.length<=LIMITS.title;
export const nullable = check => x => x===null||check(x);
export const oneOf = (...choices) => x => choices.includes(x);
export function dateOnly(x) {
  if(typeof x!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(x)||x.startsWith('0000')) return false;
  const d=new Date(x+'T00:00:00Z');
  return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===x;
}
export function sortedUniqueIds(x, max=LIMITS.parents) {
  return Array.isArray(x)&&x.length<=max&&Array.from(x).every((id,i)=>uuid(id)&&(i===0||x[i-1]<id));
}
export function canonical(value) {
  if(Array.isArray(value)) return value.map(canonical);
  if(plain(value)) return Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])]));
  return value;
}
export const canonicalString = value => JSON.stringify(canonical(value));
// Quick answer for the usual case. False only means: not established here.
export function same(a,b) {
  if(a===b) return true;
  if(Array.isArray(a)) return Array.isArray(b)&&a.length===b.length&&a.every((x,i)=>same(x,b[i]));
  if(!plain(a)||!plain(b)) return false;
  const keys=Object.keys(a);
  return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&same(a[k],b[k]));
}
export const equal = (a,b) => same(a,b)||canonicalString(a)===canonicalString(b);
export function emptyDomain() { return {appId:APP_ID,schema:SCHEMA,stage:'domain',projectionVersion:PROJECTION_VERSION,events:[],checkpoints:[]}; }
// Device metadata is Core-owned. No domain deletion entries permitted.
export function validSync(state) {
  return exact(state,['version','devices','deletions'])&&state.version===1&&plain(state.devices)&&plain(state.deletions)&&
    Object.keys(state.deletions).length===0&&Object.entries(state.devices).every(([id,d])=>
      /^[a-zA-Z0-9_-]{1,128}$/.test(id)&&!['__proto__','constructor','prototype'].includes(id)&&
      exact(d,['createdAt','acknowledged'],['lastSeenAt','deactivatedAt'])&&timestamp(d.createdAt)&&
      (!Object.hasOwn(d,'lastSeenAt')||timestamp(d.lastSeenAt))&&
      (!Object.hasOwn(d,'deactivatedAt')||timestamp(d.deactivatedAt))&&
      plain(d.acknowledged)&&Object.keys(d.acknowledged).length===0);
}
export function assertDomainEnvelope(data) {
  requireThat(exact(data,['appId','schema','stage','projectionVersion','events','checkpoints'],['__pwaSync'])&&
    data.appId===APP_ID&&data.schema===SCHEMA&&data.stage==='domain'&&data.projectionVersion===PROJECTION_VERSION&&
    Array.isArray(data.events)&&data.events.length<=LIMITS.events&&Array.isArray(data.checkpoints)&&
    data.checkpoints.length<=LIMITS.checkpoints&&(!Object.hasOwn(data,'__pwaSync')||validSync(data.__pwaSync)),
    'INVALID_PAYLOAD','Onbekende of ongeldige Project Tracker-kluis.');
}
