// One-death, no-import lifecycle laboratory. Dependencies are bound by the QA
// host to a separate store; never share this store with player saves.
import {emptyArchive,historicalNPC,partitionNPCs,restoreNPCs} from './game/npc-archive.js';
import {validateState} from './game/validation.js';
import {verifyCommittedDeathReceipt} from './game/world-simulation-lifecycle.js';
import {prepareLabResidentDeath} from './lifecycle-outcomes.js';
import {legacyArchivePolicy,refreshHistoricalProjection} from './game/world-simulation-adapter.js';
import {familyContextFor} from './game/family-context.js';
import {playTurn} from './game/session.js';
const part=(name,segments)=>({name,version:1,segments});
const seedId='lifecycle-lab-initial';
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function check(ok,text){if(!ok)throw Error(text);}
async function rows(store,record,name){
 check(record.manifest.components.find(c=>c.name===name)?.version===1,'unexpected lifecycle component version');
 const out=[];for await(const item of store.readComponent(record,name))out.push(item);return out;
}
async function only(store,record,name){
 const out=await rows(store,record,name);check(out.length===1,'unexpected lifecycle component count');return out[0];
}
function derive(state,command){
 return prepareLabResidentDeath({state,archive:emptyArchive(),receipts:[]},command);
}

export function createLifecycleLab(store){
 async function origin(id){
  const seed=await store.lookup(id,seedId);
  check(seed?.manifest.revision===0&&seed.manifest.components.length===1,'missing initial lab head');
  const state=await only(store,seed,'world');
  check(state.id===id&&state.revision===0&&validateState(state)===true,'invalid original lab world');
  return {seed,state};
 }
 async function openVerified(id){
   const head=await store.checkpoint(id);
   check(head?.manifest.revision===1&&head.manifest.components.length===4,'committed death missing');
   const {manifest:m}=head;
   const durable=await store.lookup(id,m.transactionId);
   check(durable?.sha256===head.sha256,'unconfirmed lifecycle head');
   const [state,events,receipt,completion,original]=await Promise.all([
    only(store,durable,'world'),rows(store,durable,'events'),only(store,durable,'death'),only(store,durable,'completion'),origin(id)]);
   check(receipt.operationId===m.transactionId&&receipt.campaignId===id&&receipt.revision===m.revision&&
     receipt.expectedRevision===m.expectedRevision,'lifecycle receipt mismatch');
   const command={operationId:receipt.operationId,npcId:receipt.npcId,expectedRevision:receipt.expectedRevision,cause:receipt.cause};
   const expected=derive(original.state,command);
   check(equal(expected.prepared.snapshot.state,state)&&equal(expected.prepared.events,events)&&
     equal(expected.prepared.receipt,receipt)&&equal(expected.completion,completion),'unverified lifecycle outcome');
   const tx={campaignId:id,operationId:m.transactionId,revision:m.revision,status:'committed',eventIds:events.map(e=>e.id)};
   const journal=new Map(events.map(event=>[event.id,{campaignId:id,revision:m.revision,event}]));
   const authority={
    readCommittedTransaction:(c,o)=>c===id&&o===m.transactionId?tx:null,
    readEvent:(c,e)=>c===id?journal.get(e):null,
    readDeathEvents:(c,n)=>c===id&&n===receipt.npcId?[journal.get(receipt.deathEventId)]:[],
    readCompletion:(c,n)=>c===id&&n===receipt.npcId?completion:null
   };
   verifyCommittedDeathReceipt(receipt,authority);
   return {authority,state,completion,partition:partitionNPCs(state,emptyArchive(),{authority})};
  }
 return Object.freeze({
  async seedFixture(state){
   check(state.revision===0&&validateState(state)===true,'invalid initial lab world');
   return store.save({campaignId:state.id,transactionId:seedId,
     expectedRevision:null,revision:0,components:[part('world',[state])]});
  },
  async commitDeath(id,command){
   const {seed,state}=await origin(id);
   const head=await store.checkpoint(id);
   check(head?.sha256===seed.sha256,'missing initial lab head');
   const {prepared,completion}=derive(state,command);
   return store.save({campaignId:id,transactionId:prepared.receipt.operationId,expectedRevision:0,revision:1,components:[
     part('world',[prepared.snapshot.state]),part('events',prepared.events),
     part('death',[prepared.receipt]),part('completion',[completion])]});
  },
  async openDeath(id){
   const {state,completion,partition}=await openVerified(id);
   return {state,completion,partition};
  },
  async compareArchiveTurn(id,relativeId){
   const {authority,state,completion,partition:{active,archive}}=await openVerified(id);
   const historical=historicalNPC(archive,completion.npcId);
   check(historical&&!historical.alive,'expected confirmed archive record');
   const restored={...state,npcs:restoreNPCs(active,archive)};
   check(equal(restored,state),'roundtrip changed full world or NPC order');
   const options={authority},policy=legacyArchivePolicy(archive,options);
   const rejectPolicy=(testPolicy,testState)=>{
    try{testPolicy.populationBudget(testState,100);return false;}catch{return true;}
   };
   const foreignRejected=rejectPolicy(policy,{...restored,id:'separate-world'});
   const unverifiedRejected=rejectPolicy(legacyArchivePolicy(archive),restored);
   check(foreignRejected&&unverifiedRejected,'archive proof escaped its authority');
   // Both paths make the very same rules turn. Nothing is written by the comparison.
   const [full,projected]=await Promise.all([
    playTurn(state,'Жду'),playTurn(restored,'Жду',{worldSimulation:policy})
   ]);
   check(equal(full,projected),'rules turn diverged from full-world control');
   const updated=refreshHistoricalProjection(projected.state,archive,options);
   check(historicalNPC(updated,completion.npcId)?.id===historical.id,'lost historical lookup');
   const kin=familyContextFor(projected.state,relativeId);
   const relative=[kin?.mother,kin?.father].find(npc=>npc?.id===historical.id);
   check(relative&&!relative.alive,'lost deceased parent relation');
   return {revision:projected.state.revision,relative,foreignRejected,unverifiedRejected,turn:projected};
  }
 });
}
