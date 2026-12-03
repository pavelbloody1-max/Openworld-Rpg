// World Simulation contract v1. A lossless cold-storage partition of legacy NPC records.
// This module does not mutate the engine or register identities. The caller owns commit/validation.
const requireThat=(ok,message)=>{if(!ok)throw Error(message);};
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
const id=x=>typeof x==='string'&&/^[a-z0-9-]{1,80}$/i.test(x);
const int=x=>Number.isSafeInteger(x)&&x>=0;
const death=x=>object(x)&&int(x.day)&&x.day>=1&&typeof x.cause==='string'&&x.cause.length>0;
const dead=x=>object(x)&&id(x.id)&&x.alive===false&&x.hp===0&&int(x.age);
const own=(o,k)=>o&&Object.hasOwn(o,k)?o[k]:undefined;
function jsonData(x,seen=new Set()){
  if(x===null||typeof x==='string'||typeof x==='boolean'||(typeof x==='number'&&Number.isFinite(x)))return true;
  if(typeof x!=='object'||seen.has(x)||(!Array.isArray(x)&&!object(x)))return false;
  seen.add(x);
  const valid=Array.isArray(x)?Object.keys(x).length===x.length&&Array.from(x).every(v=>jsonData(v,seen)):Object.values(x).every(v=>jsonData(v,seen));
  seen.delete(x);return valid;
}
const clearAssets=n=>n.money===0&&object(n.inventory)&&Object.keys(n.inventory).length===0&&(n.equipment===undefined||Array.isArray(n.equipment)&&n.equipment.length===0);
export const emptyArchive=()=>({version:1,records:[],order:[]});
export function validateArchive(a){
  requireThat(object(a)&&a.version===1&&Array.isArray(a.records)&&Array.isArray(a.order)&&jsonData(a),'invalid archive');
  const ids=new Set(), order=new Set(a.order);
  requireThat(order.size===a.order.length&&a.order.every(id),'invalid archive order');
  for(const entry of a.records){
    requireThat(object(entry)&&dead(entry.npc)&&clearAssets(entry.npc)&&death(entry.death)&&int(entry.revision)&&order.has(entry.npc.id),'invalid historical record');
    requireThat(!entry.npc.birth||int(entry.npc.birth.day)&&entry.npc.birth.day<=entry.death.day,'invalid birth chronology');
    requireThat(!ids.has(entry.npc.id),'archive identifier collision');ids.add(entry.npc.id);
  }
  return true;
}
function activeIds(active,archive){
  requireThat(Array.isArray(active),'invalid active population');
  const ids=new Set(archive.records.map(e=>e.npc.id));
  for(const n of active){requireThat(object(n)&&id(n.id)&&typeof n.alive==='boolean'&&!ids.has(n.id),'NPC identifier collision');ids.add(n.id);}
  requireThat(archive.order.every(i=>ids.has(i)),'missing known NPC');
  return ids;
}
function canMove(state,n,finalized){
  const d=own(state.succession?.deaths,n.id), f=state.family;
  if(!dead(n)||n.id===state.hero?.id||n.id===state.succession?.designated||n.id===state.activeContact||!death(d)||d.day>Math.floor(state.time/1440)+1||!clearAssets(n))return false;
  if(!object(f?.people)||!object(f.households)||!Array.isArray(f.unions)||!own(f.people,n.id)||!Array.isArray(state.obligations))return false;
  if(f.unions.some(u=>u.end===null&&(u.a===n.id||u.b===n.id))||Object.values(f.people).some(p=>p.guardian===n.id)||f.people[n.id].guardian!==null||Object.values(f.households).some(h=>h.members.includes(n.id))||state.obligations.some(o=>o.status==='open'&&(o.actorId??'hero')===n.id))return false;
  // Residual empty-household assets and completion of settlement/succession require an authoritative receipt.
  return typeof finalized==='function'&&finalized(n.id,structuredClone(d),state.revision)===true;
}
export function partitionNPCs(state,archive=emptyArchive(),{isFinalized}={}){
  requireThat(object(state)&&int(state.time)&&int(state.revision),'invalid world state');validateArchive(archive);
  activeIds(state.npcs,archive);
  const result=structuredClone(archive), known=new Set(result.order), active=[], deferred=[];
  for(const n of state.npcs){
    if(!known.has(n.id)){known.add(n.id);result.order.push(n.id);}
    if(canMove(state,n,isFinalized)){
      requireThat(jsonData(n),'invalid NPC JSON');
      result.records.push({npc:structuredClone(n),death:structuredClone(state.succession.deaths[n.id]),revision:state.revision});
    }else{active.push(structuredClone(n));if(!n.alive)deferred.push(n.id);}
  }
  validateArchive(result);return {active,archive:result,deferred};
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
// Preserves the original 20-living limit and 100 non-archived record budget. Other birth rules remain in lifecycle.js.
export function birthCapacity(active,archive,npcId,reserved=0){
  validateArchive(archive);const ids=activeIds(active,archive);
  requireThat(id(npcId)&&[0,1].includes(reserved),'invalid birth request');
  return active.filter(n=>n.alive).length<20&&active.length+reserved<100&&!ids.has(npcId);
}
