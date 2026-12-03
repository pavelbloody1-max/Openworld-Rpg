// World Simulation contract v2. A lossless cold-storage partition of legacy NPC records.
// This module does not mutate the engine or register identities. The caller owns commit/validation.
import {inspectCompletion,retainedEstate,hasRetainedEstate,deathCauses} from './world-simulation-history.js';
const requireThat=(ok,message)=>{if(!ok)throw Error(message);};
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
const id=x=>typeof x==='string'&&/^[a-z0-9-]{1,80}$/i.test(x);
const int=x=>Number.isSafeInteger(x)&&x>=0;
const death=x=>object(x)&&int(x.day)&&x.day>=1&&(x.cause===null||deathCauses.includes(x.cause));
const dead=x=>object(x)&&id(x.id)&&x.alive===false&&x.hp===0&&int(x.age);
const own=(o,k)=>o&&Object.hasOwn(o,k)?o[k]:undefined;
function jsonData(x,seen=new Set()){
  if(x===null||typeof x==='string'||typeof x==='boolean'||(typeof x==='number'&&Number.isFinite(x)))return true;
  if(typeof x!=='object'||seen.has(x)||(!Array.isArray(x)&&!object(x)))return false;
  seen.add(x);
  const valid=Array.isArray(x)?Object.keys(x).length===x.length&&Array.from(x).every(v=>jsonData(v,seen)):Object.values(x).every(v=>jsonData(v,seen));
  seen.delete(x);return valid;
}
const same=(a,b)=>Object.is(a,b)||(a!==null&&b!==null&&typeof a==='object'&&typeof b==='object'&&Array.isArray(a)===Array.isArray(b)&&Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&same(a[k],b[k])));
const clearAssets=n=>n.money===0&&object(n.inventory)&&Object.keys(n.inventory).length===0&&(n.equipment===undefined||Array.isArray(n.equipment)&&n.equipment.length===0);
export const emptyArchive=()=>({version:2,records:[],order:[]});
export function validateArchive(a){
  requireThat(object(a)&&[1,2].includes(a.version)&&Array.isArray(a.records)&&Array.isArray(a.order)&&jsonData(a),'invalid archive');
  const ids=new Set(), order=new Set(a.order);
  requireThat(order.size===a.order.length&&a.order.every(id),'invalid archive order');
  for(const entry of a.records){
    requireThat(object(entry)&&dead(entry.npc)&&clearAssets(entry.npc)&&death(entry.death)&&int(entry.revision)&&order.has(entry.npc.id),'invalid historical record');
    requireThat(!entry.npc.birth||int(entry.npc.birth.day)&&entry.npc.birth.day>=1&&entry.npc.birth.day<=entry.death.day,'invalid birth chronology');
    requireThat(!ids.has(entry.npc.id),'archive identifier collision');ids.add(entry.npc.id);
    if(a.version===2){
      const p=entry.proof;
      requireThat(object(p)&&id(p.campaignId)&&id(p.operationId)&&p.npcId===entry.npc.id&&int(p.time)&&Math.floor(p.time/1440)+1===entry.death.day&&p.cause===entry.death.cause&&int(p.expectedRevision)&&p.revision===p.expectedRevision+1&&p.revision<=entry.revision&&Array.isArray(p.eventIds)&&p.eventIds.length>0&&p.eventIds.every(id)&&new Set(p.eventIds).size===p.eventIds.length,'invalid historical proof');
    }else requireThat(entry.death.cause!==null,'invalid v1 death cause');
  }
  return true;
}
function activeIds(active,archive){
  requireThat(Array.isArray(active),'invalid active population');
  const ids=new Set(archive.records.map(e=>e.npc.id));
  const positions=new Map(archive.order.map((key,i)=>[key,i]));
  let last=-1, appended=false;
  for(const n of active){
    requireThat(object(n)&&id(n.id)&&typeof n.alive==='boolean'&&!ids.has(n.id),'NPC identifier collision');ids.add(n.id);
    const pos=positions.get(n.id);
    if(pos===undefined)appended=true;
    else{requireThat(!appended&&pos>last,'active NPC order changed');last=pos;}
  }
  requireThat(archive.order.every(i=>ids.has(i)),'missing known NPC');
  return ids;
}
function eligible(state,n){
  const f=state.family;
  if(!dead(n)||n.id===state.hero?.id||n.id===state.succession?.designated||n.id===state.activeContact)return 'protected identity';
  if(!object(f?.people)||!object(f.households)||!Array.isArray(f.unions)||!own(f.people,n.id)||!Array.isArray(state.obligations))return 'family/obligation data missing';
  if(f.unions.some(u=>u.end===null&&(u.a===n.id||u.b===n.id))||Object.values(f.people).some(p=>p.guardian===n.id)||f.people[n.id].guardian!==null||Object.values(f.households).some(h=>h.members.includes(n.id)))return 'unfinished family operation';
  if(Object.values(f.households).some(h=>h.members.length===0&&Object.values(h.resources??{}).some(v=>v!==0)))return 'unresolved empty household stock';
  if(!clearAssets(n)||hasRetainedEstate(retainedEstate(state,n)))return 'unallocated estate or obligation';
  return null;
}
export function verifyHistoricalRecord(state,entry,authority){
  const review=inspectCompletion(state,entry.npc,authority);
  return review.status==='COMPLETE'&&eligible(state,entry.npc)===null&&review.fact.day===entry.death.day&&review.fact.cause===entry.death.cause&&same(review.completion,entry.proof);
}
// Restoring v1 preserves all legacy information; no v1 record may be exempted from the budget before re-verification.
export function partitionNPCs(state,archive=emptyArchive(),{authority}={}){
  requireThat(object(state)&&int(state.time)&&int(state.revision)&&id(state.id),'invalid world state');validateArchive(archive);
  activeIds(state.npcs,archive);
  requireThat(archive.version===2||archive.records.length===0,'v1 archive requires full-view migration');
  requireThat(archive.records.every(e=>verifyHistoricalRecord(state,e,authority)),'historical proof no longer verified');
  const result={version:2,records:structuredClone(archive.records),order:[...archive.order]}, known=new Set(result.order), active=[], deferred=[], reviews=[];
  for(const n of state.npcs){
    if(!known.has(n.id)){known.add(n.id);result.order.push(n.id);}
    if(n.alive){active.push(structuredClone(n));continue;}
    const review=inspectCompletion(state,n,authority), reason=eligible(state,n);
    const status=review.status==='CONFLICT'?'CONFLICT':reason?'PENDING':review.status;
    reviews.push({npcId:n.id,status,detail:review.status==='CONFLICT'?review.detail:reason??review.detail,fact:review.fact});
    if(status==='COMPLETE'){
      requireThat(jsonData(n),'invalid NPC JSON');
      result.records.push({npc:structuredClone(n),death:{day:review.fact.day,cause:review.fact.cause},revision:state.revision,proof:review.completion});
    }else{active.push(structuredClone(n));deferred.push(n.id);}
  }
  validateArchive(result);return {active,archive:result,deferred,reviews};
}
export function restoreNPCs(active,archive){
  validateArchive(archive);activeIds(active,archive);
  const all=new Map([...archive.records.map(e=>[e.npc.id,e.npc]),...active.map(n=>[n.id,n])]);
  const order=[...archive.order],known=new Set(order);
  for(const n of active)if(!known.has(n.id))order.push(n.id);
  return order.map(i=>structuredClone(all.get(i)));
}
export function historicalNPC(archive,npcId){
  validateArchive(archive);const entry=archive.records.find(e=>e.npc.id===npcId);return entry?structuredClone(entry.npc):null;
}
// Without authoritative re-verification, archived records still count toward the budget.
export function birthCapacity(active,archive,npcId,reserved=0,{state,authority}={}){
  validateArchive(archive);const ids=activeIds(active,archive);
  requireThat(id(npcId)&&[0,1].includes(reserved),'invalid birth request');
  const verified=archive.version===2&&state?archive.records.filter(e=>verifyHistoricalRecord(state,e,authority)).length:0;
  const count=active.length+archive.records.length-verified;
  return active.filter(n=>n.alive).length<20&&count+reserved<100&&!ids.has(npcId);
}
// Migration operates on an authoritative full state; v1 snapshots are restored, never silently trusted.
export function migrateHistoricalNPCs(state,archive=emptyArchive(),{authority,validateWorld}={}){
  requireThat(typeof validateWorld==='function','missing trusted world validator');
  requireThat(archive.version!==2||archive.records.every(e=>e.proof?.campaignId===state.id),'foreign archive');
  const full={...structuredClone(state),npcs:restoreNPCs(state.npcs,archive)};
  requireThat(archive.version!==2||archive.records.every(e=>verifyHistoricalRecord(full,e,authority)),'historical proof no longer verified');
  requireThat(validateWorld(full)===true,'invalid full world');
  const next=partitionNPCs(full,emptyArchive(),{authority});
  requireThat(validateWorld({...full,npcs:restoreNPCs(next.active,next.archive)})===true,'invalid restored world');
  return {...next,state:{...full,npcs:next.active}};
}
