// Laboratory candidate only. Nothing here publishes authoritative completion.
import {stageResidentDeath} from './game/world-simulation-lifecycle.js';
import {recordDeath} from './game/lifecycle.js';
import {eventSink} from './game/events.js';
import {validateState,validateTransition} from './game/validation.js';
import {retainedEstate} from './game/world-simulation-history.js';

const known=(object,key)=>object!=null&&Object.hasOwn(object,key);
const outcome=condition=>condition?'complete':'pending';

export function prepareLabResidentDeath(snapshot,command,{authority}={}){
 const prepared=stageResidentDeath(snapshot,command,{recordDeath,eventSink,validateState,validateTransition,authority});
 if(prepared.replayed)return {prepared,completion:null};
 const {receipt,snapshot:{state}}=prepared;
 const {npcId}=receipt, before=snapshot.state, family=state.family;
 const resident=state.npcs.find(n=>n.id===npcId);
 // Only a new, real staged engine transition can enter this branch. Existing
 // flags or exposed state snapshots cannot supply completion receipts.
 const familyKnown=known(before.family?.people,npcId)&&known(family?.people,npcId);
 const familyDone=familyKnown&&family.people[npcId].guardian===null&&
   !Object.values(family.people).some(p=>p.guardian===npcId)&&
   !family.unions.some(u=>u.end===null&&(u.a===npcId||u.b===npcId));
 const householdDone=familyKnown&&!Object.values(family.households).some(h=>
   h.members.includes(npcId)||(h.members.length===0&&Object.values(h.resources??{}).some(v=>v!==0)));
 const estate=retainedEstate(state,resident);
 // Conservatively require a verified succession context for estate processing.
 // Empty balances alone do not witness execution in non-succession worlds.
 const estateDone=!!before.succession&&!estate.money&&!Object.keys(estate.inventory).length&&!estate.equipment.length;
 const obligationsDone=!!before.succession&&estate.obligationIds.length===0;
 const successionNotApplicable=!!before.succession&&before.hero.id!==npcId&&state.hero.id===before.hero.id&&
   before.succession.designated!==npcId&&state.succession?.designated!==npcId;
 const {campaignId,operationId,expectedRevision,revision,time,cause,deathEventId,eventIds}=receipt;
 const completion={campaignId,operationId,npcId,expectedRevision,revision,time,cause,deathEventId,eventIds:[...eventIds],
   outcomes:{family:outcome(familyDone),household:outcome(householdDone),estate:outcome(estateDone),
     obligations:outcome(obligationsDone),succession:successionNotApplicable?'not-applicable':'pending'}};
 return {prepared,completion};
}
