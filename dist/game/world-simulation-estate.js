// A pending estate is an index/reference to the existing authoritative owner, not a second asset store.
import {inspectCompletion,retainedEstate,hasRetainedEstate} from './world-simulation-history.js';
const id=x=>typeof x==='string'&&/^[a-z0-9-]{1,80}$/i.test(x);
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
export function familyClosed(state,npc){
  const f=state.family;
  if(npc.alive!==false||npc.hp!==0||npc.id===state.hero?.id||npc.id===state.succession?.designated||npc.id===state.activeContact||!obj(f?.people)||!obj(f.households)||!Array.isArray(f.unions)||!Object.hasOwn(f.people,npc.id)||!Array.isArray(state.obligations))return false;
  return f.people[npc.id].guardian===null&&!f.unions.some(u=>u.end===null&&(u.a===npc.id||u.b===npc.id))&&!Object.values(f.people).some(p=>p.guardian===npc.id)&&!Object.values(f.households).some(h=>h.members.includes(npc.id));
}
// Returns a verified reference only. The host owns case persistence and eventual settlement.
export function pendingEstateReference(state,npc,authority){
  if(!familyClosed(state,npc))return null;
  const review=inspectCompletion(state,npc,authority),p=review.completion;
  if(!p||!['COMPLETE','PENDING'].includes(review.status)||p.outcomes.family!=='complete'||p.outcomes.household!=='complete'||p.outcomes.succession==='pending')return null;
  const retained=retainedEstate(state,npc);
  if(!hasRetainedEstate(retained)&&p.outcomes.estate!=='pending'&&p.outcomes.obligations!=='pending')return null;
  const e=authority?.readEstateCase?.(state.id,npc.id);
  if(!obj(e)||!id(e.caseId)||e.campaignId!==state.id||e.npcId!==npc.id||e.deathOperationId!==(p.deathOperationId??p.operationId)||e.assetOwnerId!==npc.id||e.status!=='pending'||!Number.isSafeInteger(e.revision)||e.revision<p.revision||e.revision>state.revision)return null;
  // Empty households with residual stocks cannot be safely assigned to this estate by guessing.
  if(Object.values(state.family.households).some(h=>h.members.length===0&&Object.values(h.resources??{}).some(v=>v!==0)))return null;
  return {caseId:e.caseId,campaignId:state.id,npcId:npc.id,assetOwnerId:npc.id,deathOperationId:p.deathOperationId??p.operationId,deathEventId:review.fact.eventId,revision:e.revision};
}
// For diagnostics only: references and reasons, not stored copies of property or obligations.
export function pendingEstateReferences(state,authority){
  const refs=[],ids=new Set();
  for(const n of state.npcs){
    const ref=pendingEstateReference(state,n,authority);
    if(ref){if(ids.has(ref.caseId))throw Error('duplicate estate case identity');ids.add(ref.caseId);refs.push(ref);}
  }
  return refs;
}
