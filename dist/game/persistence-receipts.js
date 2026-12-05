import {canonicalPersistenceBytes} from './persistence-serializer.js';
const id=x=>typeof x==='string'&&/^[a-zA-Z0-9._-]{1,128}$/.test(x);
const rev=x=>Number.isSafeInteger(x)&&x>=0;
const hex=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');
const copy=x=>JSON.parse(new TextDecoder().decode(canonicalPersistenceBytes(x,{maxBytes:4*1024*1024,rejectCredentials:true})));
function sorted(x){if(Array.isArray(x))return x.map(sorted);if(x&&typeof x==='object')return Object.fromEntries(Object.keys(x).sort().map(k=>[k,sorted(x[k])]));return x;}
const fingerprint=x=>hex(canonicalPersistenceBytes(sorted(copy(x)),{maxBytes:4*1024*1024}));
const equal=(a,b)=>JSON.stringify(sorted(a))===JSON.stringify(sorted(b));
// A scope names the authoritative source snapshot and owner, not its contents.
// A different fingerprint within that scope is a conflict, never a new prefix.
const memoryId=x=>typeof x==='string'&&x.length>0&&[...x].length<=160&&/^[\p{L}\p{N}_.:@-]+$/u.test(x);
function freeze(x){if(x&&typeof x==='object'){for(const value of Object.values(x))freeze(value);Object.freeze(x);}return x;}
function captureMigration(campaignId,version,source,context){
  if(!id(campaignId)||!Number.isSafeInteger(version)||version<1)throw Error('invalid migration identity');
  // Capture and validate synchronously before any digest or caller callback awaits.
  const data=copy({source,context});const raw=data.source,ctx=data.context;
  if(!raw||!memoryId(raw.owner)||!Array.isArray(raw.memories)||!Array.isArray(raw.knowledge)||Object.keys(raw).some(k=>!['owner','memories','knowledge'].includes(k)))throw Error('invalid legacy source');
  if(!ctx||typeof ctx!=='object'||Array.isArray(ctx)||Object.keys(ctx).some(k=>!['sourceCampaignId','sourceSnapshotId','sourceRevision','asOf','actorMap'].includes(k))||!id(ctx.sourceCampaignId)||!id(ctx.sourceSnapshotId)||!rev(ctx.sourceRevision)||!rev(ctx.asOf)||!ctx.actorMap||typeof ctx.actorMap!=='object'||Array.isArray(ctx.actorMap))throw Error('invalid migration context');
  for(const [actor,target] of Object.entries(ctx.actorMap))if(!memoryId(actor)||(target!==null&&!memoryId(target)))throw Error('invalid actor mapping');
  for(const row of raw.memories){if(!row||typeof row!=='object'||Array.isArray(row))throw Error('invalid legacy memory');if(row.actorId!=null&&(!memoryId(row.actorId)||!Object.hasOwn(ctx.actorMap,row.actorId)))throw Error('missing actor mapping');}
  return freeze(data);
}
async function identifyMigration(campaignId,version,{source,context}){
  const {sourceCampaignId,sourceSnapshotId,sourceRevision,asOf,actorMap}=context;
  const scope={campaignId,sourceCampaignId,sourceSnapshotId,version,owner:source.owner};
  const scopeKey=await fingerprint(scope),sourceSha256=await fingerprint(source);
  const batchFingerprint=await fingerprint({scopeKey,sourceRevision,sourceSha256,asOf,actorMap});
  return freeze({...scope,sourceRevision,scopeKey,sourceSha256,asOf,actorMap,fingerprint:batchFingerprint,prefix:'memory-'+scopeKey,transactionId:'migration-scope-'+scopeKey});
}
export async function migrationIdentity(campaignId,version,source,context){
  return identifyMigration(campaignId,version,captureMigration(campaignId,version,source,context));
}
async function recordAt(store,campaignId,transactionId,name){
  const status=await store.lookupStatus(campaignId,transactionId);
  if(status.status==='pending')throw Error('operation outcome unknown');if(status.status==='absent')return null;
  const records=[];for await(const value of store.readComponent(status.receipt,name)){records.push(value);if(records.length>1)throw Error('ambiguous receipt');}
  if(records.length!==1)throw Error('missing receipt');return {record:records[0],manifest:status.receipt.manifest};
}
function bind(record,manifest){if(record.campaignId!==manifest.campaignId||record.transactionId!==manifest.transactionId||record.revision!==manifest.revision)throw Error('receipt binding mismatch');}
function checkedComponents(components,name){if(!Array.isArray(components)||!components.length||components.some(c=>c.name===name))throw Error('invalid component set');return components;}
// The coordinator supplies a trusted, complete detached state and an authoritative
// legacy reconciliation result. No prepare callback may mutate live gameplay state.
export async function saveMigrationBatch(store,{campaignId,version,source,context,expectedRevision,prepare,legacyStatus}){
  const captured=captureMigration(campaignId,version,source,context);
  const batch=await identifyMigration(campaignId,version,captured),name='migration-receipt';
  const lookup=async()=>{const prior=await recordAt(store,campaignId,batch.transactionId,name);if(!prior)return null;bind(prior.record,prior.manifest);if(prior.record.kind!=='memory-migration'||prior.record.version!==2||!Object.hasOwn(prior.record,'result'))throw Error('invalid migration receipt');if(!equal(prior.record.batch,batch))throw Error('migration scope conflict');return prior.record;};
  const previous=await lookup();if(previous)return previous;
  if(!rev(expectedRevision)||typeof prepare!=='function'||typeof legacyStatus!=='function')throw Error('trusted migration preparation and reconciliation required');
  // v1 receipt keyed by content only: exact old entries lack scope/asOf/actorMap.
  // They cannot be silently promoted to v2 or used to authorize another import.
  const oldKey=await fingerprint({version,sourceSha256:batch.sourceSha256});
  const old=await store.lookupStatus(campaignId,'migration-'+oldKey);
  if(old.status!=='absent'||await legacyStatus(batch)!=='absent')throw Error('legacy migration outcome unknown');
  const prepared=await prepare(batch,captured.source);const revision=expectedRevision+1;
  const record=copy({kind:'memory-migration',version:2,campaignId,transactionId:batch.transactionId,revision,batch,result:prepared.result});
  try{await store.save({campaignId,transactionId:batch.transactionId,expectedRevision,revision,components:[...checkedComponents(prepared.components,name),{name,version:2,segments:[record]}]});}
  catch(error){const recovered=await lookup();if(recovered)return recovered;throw error;}
  const confirmed=await lookup();if(!confirmed)throw Error('migration outcome unknown');return confirmed;
}
async function turnKey(turnId){if(typeof turnId!=='string'||!/^[a-zA-Z0-9_:-]{1,100}$/.test(turnId))throw Error('invalid turn id');return 'narrative-'+await fingerprint(turnId);}
function narrativeShape(entry){const {input,proposal,result}=entry??{};if(!input||!proposal||!result||!rev(input.revision)||proposal.version!==1||proposal.turnId!==input.turnId||proposal.revision!==input.revision||result.status!=='committed'||result.turnId!==input.turnId||result.revision!==input.revision+1||!Array.isArray(result.events)||!Array.isArray(proposal.operations))throw Error('incomplete narrative journal v2');}
// Validator must be owner-approved, pure, and return true. Missing/legacy evidence blocks replay.
export function createNarrativeJournal(store,campaignId,{validate,legacyStatus}={}){
  if(!id(campaignId)||typeof validate!=='function'||typeof legacyStatus!=='function')throw Error('trusted narrative dependencies required');
  const name='narrative-receipt';
  async function check(entry){narrativeShape(entry);if(await validate(entry)!==true)throw Error('narrative receipt rejected');}
  async function lookup(turnId){const transactionId=await turnKey(turnId),prior=await recordAt(store,campaignId,transactionId,name);if(!prior){if(await legacyStatus(turnId)!=='absent')throw Error('legacy narrative outcome unknown');return null;}
    const {record,manifest}=prior;bind(record,manifest);if(record.kind!=='narrative-v2'||record.version!==2||record.entry?.input?.turnId!==turnId||record.entry?.result?.revision!==manifest.revision)throw Error('narrative binding mismatch');await check(record.entry);return copy(record.entry);}
  return {lookup,async save(entry,components){entry=copy(entry);await check(entry);const turnId=entry.input.turnId,transactionId=await turnKey(turnId),prior=await lookup(turnId);if(prior){if(!equal(prior,entry))throw Error('conflicting narrative replay');return prior.result;}
    const revision=entry.result.revision,record={kind:'narrative-v2',version:2,campaignId,transactionId,revision,entry};
    try{await store.save({campaignId,transactionId,expectedRevision:entry.input.revision,revision,components:[...checkedComponents(components,name),{name,version:2,segments:[record]}]});}catch(error){const recovered=await lookup(turnId);if(!recovered)throw error;if(!equal(recovered,entry))throw Error('conflicting narrative replay');return recovered.result;}
    const confirmed=await lookup(turnId);if(!confirmed||!equal(confirmed,entry))throw Error('narrative outcome unknown');return confirmed.result;
  }};
}
