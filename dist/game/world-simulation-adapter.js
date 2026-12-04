// Compatibility projection. The authoritative archive proof is re-read from host dependencies.
import {validateArchive,verifyHistoricalRecord} from './npc-archive.js';
import {pendingEstateReference} from './world-simulation-estate.js';
const policies=new WeakSet();
export const isLegacyArchivePolicy=value=>value!==null&&typeof value==='object'&&policies.has(value);
const check=(ok,message)=>{if(!ok)throw Error(message);};
const identifier=x=>typeof x==='string'&&/^[a-z0-9-]{1,80}$/i.test(x);
const same=(a,b)=>Object.is(a,b)||(a!==null&&b!==null&&typeof a==='object'&&typeof b==='object'&&Array.isArray(a)===Array.isArray(b)&&Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&same(a[k],b[k])));
// Legacy succession may change these display/relationship projections, not objective history.
function immutable(n){
  const {relation,met,emotion,reputation,...facts}=n;
  const {hero,family,...other}=reputation??{};
  return {...facts,reputation:other};
}
function projectionValid(n){
  return (n.relation===undefined||Number.isInteger(n.relation)&&Math.abs(n.relation)<=100)&&(n.met===undefined||typeof n.met==='boolean')&&(n.emotion===undefined||typeof n.emotion==='string')&&(n.reputation===undefined||n.reputation.hero===n.relation&&(n.reputation.family===undefined||Number.isInteger(n.reputation.family)&&Math.abs(n.reputation.family)<=12));
}
export function legacyArchivePolicy(archive,{authority,allowDeferredEstates=false}={}){
  validateArchive(archive);
  // Capture the structural archive snapshot; subsequent caller mutation must not change policy.
  const {version,order,records:entries}=structuredClone(archive);
  const records=new Map(entries.map(e=>[e.npc.id,e]));
  function population(state){
    check(Array.isArray(state?.npcs),'invalid legacy population');
    check(order.every((id,i)=>state.npcs[i]?.id===id),'legacy NPC order changed');
    const ids=new Set(),cases=new Set();let active=0,living=0,matched=0,pending=0;
    for(const n of state.npcs){
      check(identifier(n?.id)&&typeof n.alive==='boolean'&&!ids.has(n.id),'legacy NPC identifier collision');ids.add(n.id);
      if(n.alive)living++;
      const archived=records.get(n.id);
      if(!archived){
        const ref=allowDeferredEstates&&!n.alive?pendingEstateReference(state,n,authority):null;
        if(ref){check(!cases.has(ref.caseId),'duplicate estate case identity');cases.add(ref.caseId);pending++;}else active++;
        continue;
      }
      check(same(immutable(n),immutable(archived.npc))&&projectionValid(n),'historical record changed');
      if(version===1){active++;matched++;continue;}
      check(verifyHistoricalRecord(state,{...archived,npc:n},authority),'historical death or proof changed');matched++;
    }
    check(matched===records.size,'missing historical identity');return {ids,active,living,pending};
  }
  const policy=Object.freeze({
    populationCounts(state){const {active,living,pending}=population(state);return {active,living,pending,archived:version===2?records.size:0};},
    canBirth(state,npcId,reserved=0){
      check(identifier(npcId)&&[0,1].includes(reserved),'invalid birth request');
      const {ids,active,living}=population(state);return living<20&&active+reserved<100&&!ids.has(npcId);
    },
    populationBudget(state,max){
      check(Number.isSafeInteger(max)&&max>=0,'invalid record budget');return population(state).active<=max;
    }
  });
  policies.add(policy);return policy;
}
// Preserve legitimate changes to derived legacy fields when splitting a full view again.
export function refreshHistoricalProjection(state,archive,options){
  legacyArchivePolicy(archive,options).populationBudget(state,Number.MAX_SAFE_INTEGER);
  const byId=new Map(state.npcs.map(n=>[n.id,n]));
  return {...structuredClone(archive),records:archive.records.map(e=>({...structuredClone(e),npc:structuredClone(byId.get(e.npc.id))}))};
}
