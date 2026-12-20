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
async function fixture(retain,related=false){
 const {state}=await createCampaign({genre:'fantasy',seed:42,generations:true,character:{name:'Ана'}});
 const kin=ensureFamily(state);const npc=state.npcs[0];
 if(related){
  npc.age=66; state.npcs[1].age=28;
  kin.people[state.npcs[1].id][kin.people[npc.id].profile.parentRole]=npc.id;
 }
 if(!retain)Object.assign(npc,{inventory:{},money:related?17:0});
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

test('verified archive roundtrip feeds a real turn and preserves a deceased parent',async()=>{
 const store=createSegmentStore(memory()),lab=createLifecycleLab(store),{state,command}=await fixture(false,true);
 await lab.seedFixture(state);await lab.commitDeath(state.id,command);
 const witness=await lab.compareArchiveTurn(state.id,state.npcs[1].id);
 assert.equal(witness.revision,2);
 assert.equal(witness.relative.id,command.npcId);
 assert.equal(witness.relative.alive,false);
 assert.equal(witness.foreignRejected,true);
 assert.equal(witness.unverifiedRejected,true);
 const heir=state.npcs[1];
 const dead=await lab.openDeath(state.id);
 assert.equal(dead.state.npcs.find(n=>n.id===heir.id).money,heir.money+17);
 assert.equal(witness.turn.state.npcs.find(n=>n.id===heir.id).money,heir.money+17);
 assert.equal(witness.turn.entry.events.some(e=>e.type==='inheritance'),false);
 assert.equal((await store.checkpoint(state.id)).manifest.revision,1);
});
