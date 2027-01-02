// Fase 1: strictly empty, app-specific payload. No domain mutation until phase 2.
export const APP_ID = 'project-tracker';
export const SCHEMA = 1;
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value) &&
  (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
const only = (value, keys) => Object.keys(value).every(key => keys.includes(key));
const timestamp = value => Number.isSafeInteger(value) && value >= 0;
function validSync(state) {
  return object(state) && only(state, ['version','devices','deletions']) && state.version === 1 &&
    object(state.devices) && object(state.deletions) && Object.keys(state.deletions).length === 0 &&
    Object.entries(state.devices).every(([id,d]) => /^[a-zA-Z0-9_-]{1,128}$/.test(id) &&
      !['__proto__','constructor','prototype'].includes(id) && object(d) &&
      only(d,['createdAt','lastSeenAt','deactivatedAt','acknowledged']) &&
      timestamp(d.createdAt) && (!Object.hasOwn(d,'lastSeenAt') || timestamp(d.lastSeenAt)) &&
      (!Object.hasOwn(d,'deactivatedAt') || timestamp(d.deactivatedAt)) &&
      object(d.acknowledged) && Object.keys(d.acknowledged).length === 0);
}
export function initialData() { return { appId: APP_ID, schema: SCHEMA, stage: 'foundation' }; }
export function validatePayload(data) {
  return object(data) && data.appId === APP_ID && data.schema === SCHEMA &&
    data.stage === 'foundation' && only(data,['appId','schema','stage','__pwaSync']) &&
    (!Object.hasOwn(data,'__pwaSync') || validSync(data.__pwaSync));
}
function requireValid(data) {
  if (!validatePayload(data)) throw new Error('Ongeldige Project Tracker-kluis.');
}
export function migrate(data) { requireValid(data); return structuredClone(data); }
// Core merges and validates its own metadata after app reconciliation.
export function merge(local, remote) { requireValid(local); requireValid(remote); return initialData(); }
export function reconcilePayload(current,incoming,{operation}={}) {
  if (!['restore','download','force'].includes(operation)) throw new Error('Onbekende hersteloperatie.');
  return merge(current,incoming);
}
export function getMutationTimestamp(data) { requireValid(data); return null; }

// A backup only adds. The first line of every preview says so (PT-D23).
export const RESTORE_ADDS='Vult alleen aan. Wat je na de back-up hebt gewijzigd, blijft staan. Oude waarden komen niet terug.';
export const RESTORE_NOTHING_NEW='Deze back-up bevat niets nieuws. Je gegevens blijven zoals ze zijn. Oude waarden komen niet terug.';
// Foundation has no domain records. Never imply that unimplemented history is restored.
export function summarizeRestore(current,incoming,candidate){
  for(const payload of [current,incoming,candidate])requireValid(payload);
  return [{label:'Wat samenvoegen doet',value:RESTORE_ADDS},{label:'Projectgegevens in deze kluis',value:0},{label:'Projectgegevens in de back-up',value:0},{label:'Geschiedenis van wijzigingen',value:'Nog niet in gebruik in deze versie.'}];
}
