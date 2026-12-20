import test from 'node:test';
import assert from 'node:assert/strict';
import {createCampaign} from './game/session.js';
import {recordDeath} from './game/lifecycle.js';
import {eventSink} from './game/events.js';
import {validateState,validateTransition} from './game/validation.js';
import {emptyArchive,partitionNPCs} from './game/npc-archive.js';
import {stageResidentDeath,verifyCommittedDeathReceipt} from './game/world-simulation-lifecycle.js';
import {createSegmentStore} from './game/persistence-storage.js';

function backend(){
 let head=null,fail=false;
 const chunks=new Map(),receipts=new Map();
 return {
 failNext(){fail=true;},
 async putChunk(id,sha,bytes){chunks.set(id+':'+sha,bytes.slice());},
 async getChunk(id,sha){return chunks.get(id+':'+sha)?.slice();},
 async getHead(){return head;},async lookup(id,tx){return receipts.get(id+':'+tx);},
 async commit(next){
  const m=next.manifest;
  if((head?.current.manifest.revision??null)!==m.expectedRevision)throw Error('revision conflict');
  if(fail){fail=false;throw Error('controlled commit failure');}
  head={current:next,previous:head?.current};receipts.set(m.campaignId+':'+m.transactionId,next);return next;
 }
 };
}
const part=(name,segments)=>({name,version:1,segments});
async function openCommitted(store,id,txId){
 const head=await store.lookup(id,txId);
 if(!head)throw Error('committed death missing');
 const payload={};
 for(const c of head.manifest.components){
  const rows=[];for await(const item of store.readComponent(head,c.name))rows.push(item);
  payload[c.name]=rows;
 }
 const [receipt]=payload.receipts, events=payload.events;
 assert.equal(receipt.operationId,head.manifest.transactionId);
 assert.equal(receipt.revision,head.manifest.revision);
 assert.deepEqual(receipt.eventIds,events.map(e=>e.id));
 const tx={campaignId:id,operationId:txId,revision:head.manifest.revision,status:'committed',eventIds:events.map(e=>e.id)};
 const authority={readCommittedTransaction:(c,o)=>c===id&&o===txId?tx:null,
   readEvent:(c,e)=>c===id&&events.some(x=>x.id===e)?{campaignId:id,revision:tx.revision,event:events.find(x=>x.id===e)}:null};
 return {authority,receipt,state:payload.world[0],archive:payload.archive[0]};
}
test('real resident death is not confirmed or archived just because the engine prepared it',async()=>{
 const {state}=await createCampaign({genre:'fantasy',seed:42,generations:true,character:{name:'Ана'}});
 const id=state.id,npcId=state.npcs.find(n=>n.alive&&n.id!==state.hero.id).id,archive=emptyArchive();
 const command={operationId:'lab-death-1',npcId,expectedRevision:0,cause:'old-age'};
 const deps={recordDeath,eventSink,validateState,validateTransition};
 const db=backend(),store=createSegmentStore(db);
 await store.save({campaignId:id,transactionId:'initial',expectedRevision:null,revision:0,components:[part('world',[state]),part('archive',[archive])]});
 const draft=stageResidentDeath({state,archive,receipts:[]},command,deps);
 assert.equal(state.npcs.find(n=>n.id===npcId).alive,true);
 assert.equal(draft.snapshot.state.npcs.find(n=>n.id===npcId).alive,false);
 assert.equal(draft.snapshot.archive.records.length,0);
 assert.throws(()=>verifyCommittedDeathReceipt(draft.receipt,{}),/not durably confirmed/);
 const commit={campaignId:id,transactionId:command.operationId,expectedRevision:0,revision:1,components:[
  part('world',[draft.snapshot.state]),part('archive',[draft.snapshot.archive]),part('receipts',[draft.receipt]),part('events',draft.events)]};
 db.failNext();
 await assert.rejects(store.save(commit),/controlled commit failure/);
 await assert.rejects(openCommitted(store,id,command.operationId),/committed death missing/);
 assert.equal((await store.checkpoint(id)).manifest.revision,0);
 await store.save(commit);
 const reopened=await openCommitted(createSegmentStore(db),id,command.operationId);
 assert.equal(verifyCommittedDeathReceipt(reopened.receipt,reopened.authority),true);
 assert.equal(partitionNPCs(reopened.state,reopened.archive,{authority:reopened.authority}).archive.records.length,0);
 const replay=stageResidentDeath({state:reopened.state,archive:reopened.archive,receipts:[reopened.receipt]},command,{...deps,authority:reopened.authority});
 assert.equal(replay.replayed,true);assert.deepEqual(replay.events,[]);
 });
