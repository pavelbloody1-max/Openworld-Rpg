// Preliminary legacy-engine adapter: dependency injection only; no global schema mutation.
import {validateArchive} from './npc-archive.js';
const check=(ok,message)=>{if(!ok)throw Error(message);};
const identifier=x=>typeof x==='string'&&/^[a-z0-9-]{1,80}$/i.test(x);
const same=(a,b)=>Object.is(a,b)||(a!==null&&b!==null&&typeof a==='object'&&typeof b==='object'&&Array.isArray(a)===Array.isArray(b)&&Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&same(a[k],b[k])));
// The legacy engine still receives the full NPC view for genealogy, names, birth chronology and identity.
// This policy exempts ONLY verified, unchanged cold records from its record budget.
export function legacyArchivePolicy(archive){
  validateArchive(archive);
  const records=new Map(structuredClone(archive.records).map(e=>[e.npc.id,e]));
  function population(state){
    check(Array.isArray(state?.npcs),'invalid legacy population');
    const ids=new Set();let active=0,living=0,matched=0;
    for(const n of state.npcs){
      check(identifier(n?.id)&&typeof n.alive==='boolean'&&!ids.has(n.id),'legacy NPC identifier collision');ids.add(n.id);
      if(n.alive)living++;
      const archived=records.get(n.id);
      if(!archived){active++;continue;}
      check(same(n,archived.npc),'historical record changed');
      const deaths=state.succession?.deaths;
      check(deaths&&Object.hasOwn(deaths,n.id)&&same(deaths[n.id],archived.death),'historical death changed');matched++;
    }
    check(matched===records.size,'missing historical identity');return {ids,active,living};
  }
  return Object.freeze({
    canBirth(state,npcId,reserved=0){
      check(identifier(npcId)&&[0,1].includes(reserved),'invalid birth request');
      const {ids,active,living}=population(state);return living<20&&active+reserved<100&&!ids.has(npcId);
    },
    populationBudget(state,max){
      check(Number.isSafeInteger(max)&&max>=0,'invalid record budget');return population(state).active<=max;
    }
  });
}
