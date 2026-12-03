// Death preparation is not finalization. The host atomically commits the state, events and receipt.
import {restoreNPCs,validateArchive} from './npc-archive.js';
import {legacyArchivePolicy,refreshHistoricalProjection} from './world-simulation-adapter.js';
import {deathCauses} from './world-simulation-history.js';
const check=(ok,message)=>{if(!ok)throw Error(message);};
const id=x=>typeof x==='string'&&/^[a-z0-9-]{1,80}$/i.test(x);
const int=x=>Number.isSafeInteger(x)&&x>=0;
const sameIds=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((x,i)=>x===b[i]);
const sameCommand=(r,c)=>['operationId','npcId','expectedRevision','cause'].every(k=>r[k]===c[k]);
function validateCommand(c){check(c&&id(c.operationId)&&id(c.npcId)&&int(c.expectedRevision)&&deathCauses.includes(c.cause),'invalid death command');}
function receiptShape(r){
  validateCommand(r);
  check(id(r.campaignId)&&r.revision===r.expectedRevision+1&&int(r.revision)&&int(r.time)&&r.day===Math.floor(r.time/1440)+1&&r.status==='prepared'&&r.archived===false&&id(r.deathEventId)&&Array.isArray(r.eventIds)&&r.eventIds.includes(r.deathEventId)&&r.eventIds.every(id)&&new Set(r.eventIds).size===r.eventIds.length,'invalid death receipt');
}
// Structural validation deliberately does not assert durability. The caller must separately authenticate.
export function validateDeathReceipts(snapshot){
  const {state,archive,receipts}=snapshot??{};
  check(state&&id(state.id)&&int(state.revision)&&int(state.time)&&Array.isArray(state.npcs)&&Array.isArray(receipts),'invalid death snapshot');
  validateArchive(archive);
  const full=restoreNPCs(state.npcs,archive), people=new Map(full.map(n=>[n.id,n]));
  const archived=new Map(archive.records.map(e=>[e.npc.id,e]));
  const ops=new Set(), dead=new Set(), emitted=new Set();let revision=0;
  for(const r of receipts){
    receiptShape(r);
    check(r.campaignId===state.id&&r.revision>revision&&r.revision<=state.revision&&r.time<=state.time,'invalid death receipt');
    check(!ops.has(r.operationId)&&!dead.has(r.npcId)&&r.eventIds.every(e=>!emitted.has(e)),'duplicate death receipt');
    const n=people.get(r.npcId),d=state.succession?.deaths?.[r.npcId],cold=archived.get(r.npcId);
    check(n?.alive===false&&(!state.succession||(d?.day===r.day&&d.cause===r.cause))&&(!cold||(cold.death.day===r.day&&cold.death.cause===r.cause&&(!cold.proof||((cold.proof.deathOperationId??cold.proof.operationId)===r.operationId&&(cold.proof.deathRevision??cold.proof.revision)===r.revision&&(cold.proof.deathEventId??r.deathEventId)===r.deathEventId)))),'death receipt contradicts world');
    ops.add(r.operationId);dead.add(r.npcId);r.eventIds.forEach(e=>emitted.add(e));revision=r.revision;
  }
  return true;
}
export function verifyCommittedDeathReceipt(receipt,authority){
  receiptShape(receipt);
  const r=receipt,tx=authority?.readCommittedTransaction?.(r.campaignId,r.operationId);
  check(tx?.status==='committed'&&tx.campaignId===r.campaignId&&tx.operationId===r.operationId&&tx.revision===r.revision&&sameIds(tx.eventIds,r.eventIds),'death transaction not durably confirmed');
  for(const eventId of r.eventIds){
    const row=authority?.readEvent?.(r.campaignId,eventId),e=row?.event;
    check(row?.campaignId===r.campaignId&&row.revision===r.revision&&e?.id===eventId&&int(e.time)&&e.time<=r.time,'death journal event missing');
    if(eventId===r.deathEventId)check(e.type==='death'&&sameIds(e.actors,[r.npcId])&&e.time===r.time&&e.cause===r.cause,'death journal event contradicts receipt');
  }
  return true;
}
export function stageResidentDeath(snapshot,command,dependencies){
  validateCommand(command);validateDeathReceipts(snapshot);
  const {state,archive,receipts}=snapshot, deps=dependencies??{};
  for(const receipt of receipts)verifyCommittedDeathReceipt(receipt,deps.authority);
  const existing=receipts.find(r=>r.operationId===command.operationId);
  if(existing){check(sameCommand(existing,command),'death operation conflict');return {snapshot:structuredClone(snapshot),receipt:structuredClone(existing),events:[],replayed:true};}
  check(state.revision===command.expectedRevision&&state.revision<Number.MAX_SAFE_INTEGER,'stale death revision');
  check(command.npcId!==state.hero?.id,'resident death unavailable');
  check(state.npcs.some(n=>n.id===command.npcId&&n.alive)&&!(state.succession?.deaths&&Object.hasOwn(state.succession.deaths,command.npcId)),'resident is not living');
  check(['validateState','validateTransition','recordDeath','eventSink'].every(k=>typeof deps[k]==='function'),'missing death dependencies');
  const before=structuredClone(state);before.npcs=restoreNPCs(state.npcs,archive);
  const options={authority:deps.authority,allowDeferredEstates:deps.allowDeferredEstates===true},policy=legacyArchivePolicy(archive,options);
  check(deps.validateState(before,policy)===true,'invalid before state');
  const draft=structuredClone(before);draft.revision++;
  const day=Math.floor(draft.time/1440)+1, events=[];
  const emit=deps.eventSink(draft,events);
  check(typeof emit==='function'&&deps.recordDeath(draft,command.npcId,day,command.cause,emit)===true,'death not completed');
  const d=draft.succession?.deaths?.[command.npcId];
  check((!draft.succession||d?.day===day&&d.cause===command.cause)&&draft.npcs.find(n=>n.id===command.npcId)?.alive===false,'missing confirmed death');
  const deaths=events.filter(e=>e.type==='death'&&sameIds(e.actors,[command.npcId])&&e.time===draft.time);
  check(deaths.length===1&&events.filter(e=>e.type==='death').length===1&&events.every(e=>id(e.id)&&typeof e.type==='string'&&int(e.time)&&e.time<=draft.time&&Array.isArray(e.actors)&&e.actors.every(id))&&new Set(events.map(e=>e.id)).size===events.length,'missing or duplicate death event');
  check(deaths[0].cause===undefined||deaths[0].cause===command.cause,'conflicting emitted death cause');
  deaths[0].cause=command.cause;
  check(deps.validateTransition(before,draft,policy)===true&&policy.populationBudget(draft,Number.MAX_SAFE_INTEGER),'invalid death transition');
  const cold=new Set(archive.records.map(e=>e.npc.id));
  const updatedArchive=refreshHistoricalProjection(draft,archive,options);
  const receipt={operationId:command.operationId,npcId:command.npcId,expectedRevision:command.expectedRevision,cause:command.cause,campaignId:state.id,revision:draft.revision,time:draft.time,day,status:'prepared',archived:false,deathEventId:deaths[0].id,eventIds:events.map(e=>e.id)};
  const next={state:{...draft,npcs:draft.npcs.filter(n=>!cold.has(n.id))},archive:updatedArchive,receipts:[...structuredClone(receipts),receipt]};
  validateDeathReceipts(next);
  check(deps.validateState(draft,legacyArchivePolicy(updatedArchive,options))===true,'invalid prepared view');
  // No archive move here. Even a successful engine return is not a committed completion receipt.
  return {snapshot:next,receipt:structuredClone(receipt),events:structuredClone(events),replayed:false};
}
