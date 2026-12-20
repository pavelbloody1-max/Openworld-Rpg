import test from 'node:test';
import assert from 'node:assert/strict';
import {createCampaign} from './game/session.js';
import {ensureFamily} from './game/households.js';
import {createSegmentStore} from './game/persistence-storage.js';
import {createLifecycleLab} from './lifecycle-db.js';
function memory(){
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
  if(fail){fail=false;throw Error('commit failed');}
  head={current:next,previous:head?.current};receipts.set(m.campaignId+':'+m.transactionId,next);return next;
 }
 };
}
async function fixture(retain){
 const {state}=await createCampaign({genre:'fantasy',seed:42,generations:true,character:{name:'Ана'}});
 ensureFamily(state);const npc=state.npcs[0];
 if(!retain)Object.assign(npc,{inventory:{},money:0});
 return {state,command:{npcId:npc.id,operationId:'lab-death',expectedRevision:0,cause:'old-age'}};
}
for(const retain of [false,true])test('reopened committed world retains exact authority and estate status '+retain,async()=>{
 const db=memory(), store=createSegmentStore(db), lab=createLifecycleLab(store), {state,command}=await fixture(retain);
 await lab.seedFixture(state);
 db.failNext();
 await assert.rejects(lab.commitDeath(state.id,command),/commit failed/);
 await assert.rejects(lab.openDeath(state.id),/committed death missing/);
 assert.equal((await store.checkpoint(state.id)).manifest.revision,0);
 await lab.commitDeath(state.id,command);
 const view=await createLifecycleLab(createSegmentStore(db)).openDeath(state.id);
 assert.equal(view.partition.archive.records.length,retain?0:1);
 assert.equal(view.state.npcs.find(n=>n.id===command.npcId).alive,false);
 assert.equal(view.completion.outcomes.estate,retain?'pending':'complete');
 await assert.rejects(lab.commitDeath(state.id,command),/initial lab head/);
});
