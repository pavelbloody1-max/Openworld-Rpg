// Staged resident death transaction. The host must atomically publish the returned snapshot and events.
// This module never writes external state, allocates identities, or transfers property itself.
import {partitionNPCs,restoreNPCs,validateArchive} from './npc-archive.js';
import {legacyArchivePolicy} from './world-simulation-adapter.js';
const check=(ok,message)=>{if(!ok)throw Error(message);};
const id=x=>typeof x==='string'&&/^[a-z0-9-]{1,80}$/i.test(x);
const int=x=>Number.isSafeInteger(x)&&x>=0;
const causes=['old-age','combat','survival','illness','accident'];
const sameCommand=(r,c)=>['operationId','npcId','expectedRevision','cause'].every(k=>r[k]===c[k]);
function validateCommand(c){check(c&&id(c.operationId)&&id(c.npcId)&&int(c.expectedRevision)&&causes.includes(c.cause),'invalid death command');}
export function validateDeathReceipts(snapshot){
  const {state,archive,receipts}=snapshot??{};
  check(state&&id(state.id)&&int(state.revision)&&int(state.time)&&Array.isArray(state.npcs)&&Array.isArray(receipts),'invalid death snapshot');
  validateArchive(archive);
  const full=restoreNPCs(state.npcs,archive), people=new Map(full.map(n=>[n.id,n]));
  const archived=new Set(archive.records.map(e=>e.npc.id));
  const ops=new Set(), dead=new Set(), emitted=new Set();let revision=0;
  for(const r of receipts){
    validateCommand(r);
    check(r.campaignId===state.id&&r.revision===r.expectedRevision+1&&r.revision>revision&&r.revision<=state.revision&&int(r.day)&&r.day>=1&&r.day<=Math.floor(state.time/1440)+1&&typeof r.archived==='boolean'&&Array.isArray(r.eventIds)&&r.eventIds.length>0&&r.eventIds.every(id)&&new Set(r.eventIds).size===r.eventIds.length,'invalid death receipt');
    check(!ops.has(r.operationId)&&!dead.has(r.npcId)&&r.eventIds.every(e=>!emitted.has(e)),'duplicate death receipt');
    const n=people.get(r.npcId),d=state.succession?.deaths?.[r.npcId];
    check(n?.alive===false&&d?.day===r.day&&d.cause===r.cause&&(!r.archived||archived.has(r.npcId)),'death receipt contradicts world');
    ops.add(r.operationId);dead.add(r.npcId);r.eventIds.forEach(e=>emitted.add(e));revision=r.revision;
  }
  return true;
}
export function stageResidentDeath(snapshot,command,dependencies){
  validateCommand(command);validateDeathReceipts(snapshot);
  const {state,archive,receipts}=snapshot;
  const existing=receipts.find(r=>r.operationId===command.operationId);
  if(existing){check(sameCommand(existing,command),'death operation conflict');return {snapshot:structuredClone(snapshot),receipt:structuredClone(existing),events:[],replayed:true};}
  check(state.revision===command.expectedRevision&&state.revision<Number.MAX_SAFE_INTEGER,'stale death revision');
  check(state.succession&&state.succession.deaths&&command.npcId!==state.hero?.id,'resident death unavailable');
  check(state.npcs.some(n=>n.id===command.npcId&&n.alive)&&!Object.hasOwn(state.succession.deaths,command.npcId),'resident is not living');
  const deps=dependencies??{};check(['validateState','validateTransition','recordDeath','eventSink'].every(k=>typeof deps[k]==='function'),'missing death dependencies');
  const before=structuredClone(state);before.npcs=restoreNPCs(state.npcs,archive);
  const policy=legacyArchivePolicy(archive);
  check(deps.validateState(before,policy)===true,'invalid before state');
  const draft=structuredClone(before);draft.revision++;
  const day=Math.floor(draft.time/1440)+1, events=[];
  const emit=deps.eventSink(draft,events);
  check(typeof emit==='function'&&deps.recordDeath(draft,command.npcId,day,command.cause,emit)===true,'death not completed');
  const d=draft.succession.deaths[command.npcId];
  check(d?.day===day&&d.cause===command.cause&&draft.npcs.find(n=>n.id===command.npcId)?.alive===false,'missing confirmed death');
  check(events.filter(e=>e.type==='death'&&e.actors?.length===1&&e.actors[0]===command.npcId&&e.time===draft.time).length===1&&events.every(e=>id(e.id))&&new Set(events.map(e=>e.id)).size===events.length,'missing or duplicate death event');
  check(deps.validateTransition(before,draft,policy)===true&&policy.populationBudget(draft,Number.MAX_SAFE_INTEGER),'invalid death transition');
  const cold=new Set(archive.records.map(e=>e.npc.id));
  const part=partitionNPCs({...draft,npcs:draft.npcs.filter(n=>!cold.has(n.id))},archive,{isFinalized:(who,loss,rev)=>who===command.npcId&&loss.day===day&&loss.cause===command.cause&&rev===draft.revision});
  const receipt={operationId:command.operationId,npcId:command.npcId,expectedRevision:command.expectedRevision,cause:command.cause,campaignId:state.id,revision:draft.revision,day,archived:part.archive.records.some(e=>e.npc.id===command.npcId),eventIds:events.map(e=>e.id)};
  const next={state:{...draft,npcs:part.active},archive:part.archive,receipts:[...structuredClone(receipts),receipt]};
  validateDeathReceipts(next);
  const view={...next.state,npcs:restoreNPCs(next.state.npcs,next.archive)};
  check(deps.validateState(view,legacyArchivePolicy(next.archive))===true,'invalid archived view');
  return {snapshot:next,receipt:structuredClone(receipt),events:structuredClone(events),replayed:false};
}
