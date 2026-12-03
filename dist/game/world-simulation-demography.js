// Pure diagnostics used by the proposed legacy birth patch. No RNG or journal mutation.
import {isLegacyArchivePolicy} from './world-simulation-adapter.js';
const check=(ok,message)=>{if(!ok)throw Error(message);};
export function diagnoseBirth(state,day,{policy,hasShelter,isAdult,daysInYear=365,interval=90,livingLimit=20,settlementLimit=5,recordLimit=100}={}){
  check(Number.isSafeInteger(day)&&day>=1&&Array.isArray(state?.npcs)&&Array.isArray(state.locations)&&typeof hasShelter==='function'&&typeof isAdult==='function','invalid birth diagnostic input');
  check(policy===undefined||isLegacyArchivePolicy(policy),'untrusted population policy');
  const npcId='resident-'+day,living=state.npcs.filter(n=>n.alive),founder=state.succession?.anchorId;
  const reserved=founder&&!state.npcs.some(n=>n.id===founder)?1:0;
  const reasons=[];
  if(day%interval!==0)reasons.push('interval');
  if(living.length>=livingLimit)reasons.push('living-limit');
  if(state.npcs.some(n=>n.id===npcId))reasons.push('identifier-conflict');
  // Match the old short-circuit: do not call the external policy unless the global gate is otherwise open.
  if(!reasons.length){
    const budget=policy?policy.canBirth(state,npcId,reserved):state.npcs.length+reserved<recordLimit;
    if(!budget)reasons.push('record-budget');
  }
  if(reasons.length)return {npcId,reasons,settlements:[],eligibleLocations:[]};
  const settlements=state.locations.map(place=>{
    const denied=[];
    if(place.supply<4)denied.push('resources');
    if(place.tension>4)denied.push('tension');
    if(!hasShelter(state,place))denied.push('shelter');
    const here=living.filter(n=>n.location===place.id);
    if(here.length>=settlementLimit)denied.push('settlement-limit');
    if(!here.some(isAdult))denied.push('no-adult');
    if(state.npcs.some(n=>n.birth?.location===place.id&&day-n.birth.day<daysInYear))denied.push('settlement-birth-interval');
    return {locationId:place.id,reasons:denied};
  });
  const ids=new Set(settlements.filter(x=>!x.reasons.length).map(x=>x.locationId));
  return {npcId,reasons:ids.size?[]:['no-eligible-settlement'],settlements,eligibleLocations:state.locations.filter(p=>ids.has(p.id))};
}
