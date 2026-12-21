import {createCampaign} from './game/session.js';
import {ensureFamily} from './game/households.js';
import {createSegmentStore,openPersistenceIndexedDB} from './game/persistence-storage.js';
import {openLibrary,encodeSaveFile,decodeSaveFile} from './game/save.js';
import {familyContextFor} from './game/family-context.js';
import {emptyArchive} from './game/npc-archive.js';
import {prepareLabResidentDeath} from './lifecycle-outcomes.js';
import {createLifecycleLab} from './lifecycle-db.js';
const requireThat=(p,m)=>{if(!p)throw Error(m);};
async function fixture(retain){
 const {state,entry}=await createCampaign({genre:'fantasy',seed:42,generations:true,character:{name:'Ана'}});
 const kin=ensureFamily(state);const npc=state.npcs[0],child=state.npcs[1];
 if(!retain){
  npc.age=66;child.age=28;
  kin.people[child.id][kin.people[npc.id].profile.parentRole]=npc.id;
 }
 if(!retain)Object.assign(npc,{inventory:{},money:17});
 return {state,entry,relativeId:child.id,command:{npcId:npc.id,operationId:'lab-death',expectedRevision:0,cause:'old-age'}};
}
const dbName='iw-standard-lifecycle-turn-qa';
const exact=async loaded=>{
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify({
   state:loaded.state,history:loaded.history
 })));
 return [...new Uint8Array(hash)].map(b=>b.toString(16).padStart(2,'0')).join('');
};
async function persistTurn(lab,source,winner){
 const {state,entry,relativeId}=source;
 const npcId=winner.npcId;
 const {prepared}=prepareLabResidentDeath({state,archive:emptyArchive(),receipts:[]},winner);
 const verified=await lab.openDeath(state.id);
 requireThat(JSON.stringify(prepared.snapshot.state)===JSON.stringify(verified.state),'standard copy does not match verified death');
 const revisionOne={...entry,revision:1,time:verified.state.time,action:'',title:'Жизненный цикл',
   story:'',events:prepared.events,results:[],suggestions:[],engine:'rules'};
 const child=world=>world.npcs.find(n=>n.id===relativeId);
 requireThat(child(verified.state).money===child(state).money+17,'fixture must distribute real nonzero estate once');
 const comparison=await lab.compareArchiveTurn(state.id,relativeId);
 const library=await openLibrary(dbName);
 await library.append(state,entry,null);
 await library.append(verified.state,revisionOne,0);
 await library.append(comparison.turn.state,comparison.turn.entry,1);
 const expected={state:comparison.turn.state,history:[entry,revisionOne,comparison.turn.entry]};
 const loaded=await library.load(state.id);
 requireThat(!loaded.recovered&&await exact(loaded)===await exact(expected),'normal store changed turn');
 return {digest:await exact(expected),balance:child(verified.state).money,npcId,relativeId};
}
async function verifyPersistedTurn(id,witness){
 const library=await openLibrary(dbName);
 const loaded=await library.load(id);
 requireThat(!loaded.recovered&&loaded.state.revision===2&&loaded.history.length===3&&
   await exact(loaded)===witness.digest,'cold normal store lost exact turn');
 const {npcId,relativeId}=witness;
 const kin=familyContextFor(loaded.state,relativeId);
 const parent=[kin?.mother,kin?.father].find(npc=>npc?.id===npcId);
 requireThat(parent?.alive===false&&loaded.state.npcs.find(n=>n.id===npcId)?.alive===false,'deceased parent lost or reactivated');
 const transfers=loaded.history.flatMap(e=>e.events).filter(e=>e.type==='inheritance'&&e.actors[0]===npcId);
 requireThat(transfers.length===1&&transfers[0].actors.includes(relativeId)&&
   loaded.state.npcs.find(n=>n.id===relativeId)?.money===witness.balance,'estate distributed again or heir changed');
 const archive=await encodeSaveFile(loaded.state,loaded.history,{compressed:true,persistenceMode:'strict'});
 const decoded=await decodeSaveFile(archive);
 requireThat(await exact(decoded)===witness.digest,'strict export changed committed family world');
 requireThat(await exact(await library.load(id))===witness.digest,'export changed original IndexedDB world');
 return true;
}
globalThis.runWitness=async expected=>{
 const backend=await openPersistenceIndexedDB('iw-segments-experiment-lifecycle-authority');
 try{
  const store=createSegmentStore(backend),lab=createLifecycleLab(store);
  if(!expected){
   const worlds=[];
   for(const retain of [false,true]){
    const source=await fixture(retain),{state,command,relativeId}=source,id=state.id;
    await lab.seedFixture(state);
    const rival={...command,operationId:'lab-rival'};
    const candidates=[command,rival];
    const results=await Promise.allSettled(candidates.map(c=>lab.commitDeath(id,c)));
    requireThat(results.filter(r=>r.status==='fulfilled').length===1,'lifecycle CAS accepted wrong writer count');
    const rejected=results.findIndex(r=>r.status==='rejected');
    requireThat(/revision conflict|initial lab head/u.test(results[rejected].reason.message),'unexpected lifecycle rejection');
    requireThat(await store.lookup(id,candidates[rejected].operationId)===null,'uncommitted proof leaked');
    const head=await store.checkpoint(id);
    const persisted=retain?null:await persistTurn(lab,source,candidates[1-rejected]);
    requireThat((await store.checkpoint(id)).sha256===head.sha256,'source lab modified by normal store');
    worlds.push({id,retain,relativeId,npcId:command.npcId,head:head.sha256,persisted});
   }
   return {worlds};
  }
  let familyTurn=false,coldAppendedTurn=false;
  for(const {id,retain,relativeId,npcId,head,persisted} of expected.worlds){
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
    coldAppendedTurn=await verifyPersistedTurn(id,persisted);
    familyTurn=true;
   }
  }
  return {cold:true,exactHeads:2,familyTurn,coldAppendedTurn,strictArchiveRoundtrip:coldAppendedTurn,completedCandidate:true,retainedEstateDeferred:true,uncommittedProofRejected:true};
 }finally{backend.close();}
};
document.documentElement.dataset.ready='true';
