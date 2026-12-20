import {createCampaign} from './game/session.js';
import {ensureFamily} from './game/households.js';
import {createSegmentStore,openPersistenceIndexedDB} from './game/persistence-storage.js';
import {createLifecycleLab} from './lifecycle-db.js';
const requireThat=(p,m)=>{if(!p)throw Error(m);};
async function fixture(retain){
 const {state}=await createCampaign({genre:'fantasy',seed:42,generations:true,character:{name:'Ана'}});
 const kin=ensureFamily(state);const npc=state.npcs[0],child=state.npcs[1];
 if(!retain){
  npc.age=66;child.age=28;
  kin.people[child.id][kin.people[npc.id].profile.parentRole]=npc.id;
 }
 if(!retain)Object.assign(npc,{inventory:{},money:0});
 return {state,relativeId:child.id,command:{npcId:npc.id,operationId:'lab-death',expectedRevision:0,cause:'old-age'}};
}
globalThis.runWitness=async expected=>{
 const backend=await openPersistenceIndexedDB('iw-segments-experiment-lifecycle-authority');
 try{
  const store=createSegmentStore(backend),lab=createLifecycleLab(store);
  if(!expected){
   const worlds=[];
   for(const retain of [false,true]){
    const {state,command,relativeId}=await fixture(retain),id=state.id;
    await lab.seedFixture(state);
    const rival={...command,operationId:'lab-rival'};
    const candidates=[command,rival];
    const results=await Promise.allSettled(candidates.map(c=>lab.commitDeath(id,c)));
    requireThat(results.filter(r=>r.status==='fulfilled').length===1,'lifecycle CAS accepted wrong writer count');
    const rejected=results.findIndex(r=>r.status==='rejected');
    requireThat(/revision conflict|initial lab head/u.test(results[rejected].reason.message),'unexpected lifecycle rejection');
    requireThat(await store.lookup(id,candidates[rejected].operationId)===null,'uncommitted proof leaked');
    const head=await store.checkpoint(id);
    worlds.push({id,retain,relativeId,npcId:command.npcId,head:head.sha256});
   }
   return {worlds};
  }
  let familyTurn=false;
  for(const {id,retain,relativeId,npcId,head} of expected.worlds){
   requireThat((await store.checkpoint(id)).sha256===head,'head changed on cold reopen');
   const {state,completion,partition}=await lab.openDeath(id);
   requireThat(state.npcs.find(n=>n.id===npcId).alive===false,'committed death lost');
   requireThat(completion.outcomes.estate===(retain?'pending':'complete'),'estate status changed');
   requireThat(retain?partition.archive.records.length===0&&partition.deferred.includes(npcId):
    partition.archive.records.length===1&&partition.archive.records[0].npc.id===npcId,'wrong archive eligibility');
   if(!retain){
    const comparison=await lab.compareArchiveTurn(id,relativeId);
    requireThat(comparison.revision===2&&comparison.relative.id===npcId&&!comparison.relative.alive&&
      comparison.foreignRejected&&comparison.unverifiedRejected,'archive turn evidence incomplete');
    requireThat((await store.checkpoint(id)).sha256===head,'comparison unexpectedly wrote a head');
    familyTurn=true;
   }
  }
  return {cold:true,exactHeads:2,familyTurn,completedCandidate:true,retainedEstateDeferred:true,uncommittedProofRejected:true};
 }finally{backend.close();}
};
document.documentElement.dataset.ready='true';
