import test from 'node:test';
import assert from 'node:assert/strict';
import {createCampaign,playTurn} from './game/session.js';
import {encodeSaveFile} from './game/save.js';
import {createSegmentStore} from './game/persistence-storage.js';
import {withSegmentedCopy} from './game/save-copy-bridge.js';
import {seedSegmentedSaveCopy} from './segmented-import.js';
function backend(){
 const chunks=new Map(),receipts=new Map();
 let head=null,pin=null;
 return {
 async putChunk(id,sha,bytes){chunks.set(id+sha,bytes);},
 async getChunk(id,sha){return chunks.get(id+sha);},
 async getHead(){return head;},async lookup(id,tx){return receipts.get(id+tx);},
 async commit(next){const m=next.manifest;head={current:next,previous:head?.current};receipts.set(m.campaignId+m.transactionId,next);return next;},
 async pinHead(id,label,expected){
  if(head?.current.sha256!==expected.sha256||head.current.manifest.campaignId!==id)throw Error('revision conflict');
  pin=receipts.get(id+expected.manifest.transactionId);return pin;
 },async readPin(){return pin;}
 };
}
test('manual copy snapshots preserve old rows across append and reject stale save',async()=>{
 const store=createSegmentStore(backend());
 const created=await createCampaign({genre:'fantasy',seed:42,authoredStart:true,description:'Тихий день.'});
 const source=await encodeSaveFile(created.state,[created.entry],{compressed:true});
 const {campaignId:id}=await seedSegmentedSaveCopy(store,source,{makeId:()=> 'lab-copy'});
 const lib=withSegmentedCopy({list:async()=>[]},{store,campaignId:id});
 const atStart=await lib.load(id);
 await assert.rejects(lib.load(id,true),/Ручной снимок не найден/u);
 await lib.checkpoint(id,0);
 const move=await playTurn(atStart.state,'Жду',{history:atStart.history});
 await lib.append(move.state,move.entry,0);
 assert.equal((await lib.list())[0].manual,0);
 assert.deepEqual(await lib.load(id,true),atStart);
 await assert.rejects(lib.checkpoint(id,0),/Кампания изменилась/u);
 assert.equal((await lib.load(id)).state.revision,1);
 await assert.rejects(lib.load(id,'succession'),/смена героя/u);
});
