import test from 'node:test';
import assert from 'node:assert/strict';
import {createCampaign,playTurn} from './game/session.js';
import {encodeSave,encodeSaveFile} from './game/save.js';
import {createSegmentStore} from './game/persistence-storage.js';
import {withSegmentedCopy} from './game/save-copy-bridge.js';
import {seedSegmentedSaveCopy} from './segmented-import.js';
import {historyBlocks,readHistoryBlock} from './game/history-blocks.js';

function testStore(){
 const blobs=new Map(),heads=new Map(),receipts=new Map();
 return createSegmentStore({
   async putChunk(id,sha,bytes){blobs.set(id+':'+sha,bytes.slice());},
   async getChunk(id,sha){return blobs.get(id+':'+sha)?.slice();},
   async getHead(id){return heads.get(id);},
   async lookup(id,tx){return receipts.get(id+':'+tx);},
   async commit(r){
     const {campaignId:id,transactionId:tx,expectedRevision}=r.manifest;
     const prior=heads.get(id)?.current;
     if((prior?.manifest.revision??null)!==expectedRevision)throw Error('revision conflict');
     heads.set(id,{current:r,previous:prior});receipts.set(id+':'+tx,r);return r;
   }
 });
}
async function fixture(rows){
 const {state,entry}=await createCampaign({genre:'fantasy',seed:42,authoredStart:true,description:'Тихий день.'});
 return {state:{...state,revision:rows-1},history:Array.from({length:rows},(_,revision)=>({...entry,revision}))};
}
const bind=(store,id)=>withSegmentedCopy({load(){throw Error('unexpected legacy fallback');}},{campaignId:id,store});
const part=(name,version,segments)=>({name,version,segments});
test('bounds blocks by actual UTF-8 bytes and count, preserving order',()=>{
 const rows=Array.from({length:129},(_,i)=>({i,text:'снег ❄'}));
 assert.deepEqual([...historyBlocks(rows)].map(x=>x.rows.length),[128,1]);
 assert.deepEqual([...historyBlocks(rows)].flatMap(readHistoryBlock),rows);
 const big={text:'я'.repeat(300000)};
 assert.equal([...historyBlocks([big,big])].length,2);
 assert.throws(()=>[...historyBlocks([{text:'я'.repeat(600000)}])],/history row exceeds block limit/);
 assert.throws(()=>readHistoryBlock({rows:[]}),/invalid history block/);
 assert.throws(()=>readHistoryBlock({rows,extra:true}),/invalid history block/);
});
test('copies 4097 legacy turns below 2048 physical segments, appends, rejects stale write',async()=>{
 const source=await fixture(4097),original=await encodeSave(source.state,source.history);
 const file=await encodeSaveFile(source.state,source.history,{compressed:true});
 const store=testStore(),{campaignId,transactionId}=await seedSegmentedSaveCopy(store,file,{makeId:()=> 'long-copy'});
 const first=await store.lookup(campaignId,transactionId);
 const hist=r=>r.manifest.components.find(c=>c.name==='history');
 assert.equal(hist(first).version,2);
 assert.equal(hist(first).segments.length,33);
 const lib=bind(store,campaignId),loaded=await lib.load(campaignId);
 assert.deepEqual(loaded.history.map(row=>({...row,campaignId:source.state.id})),source.history);
 const next=await playTurn(loaded.state,'Жду',{history:loaded.history});
 await lib.append(next.state,next.entry,loaded.state.revision);
 await assert.rejects(lib.append(next.state,next.entry,loaded.state.revision),/Кампания изменилась/u);
 const after=await store.checkpoint(campaignId);
 assert.deepEqual(hist(after).segments.slice(0,-1),hist(first).segments.slice(0,-1));
 assert.equal((await bind(store,campaignId).load(campaignId)).history.length,4098);
 assert.equal(await encodeSave(source.state,source.history),original);
});
test('reads existing v1 before append upgrades only the committed new head',async()=>{
 const {state,history}=await fixture(2),campaignId=state.id,store=testStore();
 const proof={kind:'whole-campaign-copy',version:2,sourceCampaignId:'different-id',targetCampaignId:campaignId,physicalRevision:0,gameRevision:state.revision};
 await store.save({campaignId,transactionId:'old-seed',revision:0,expectedRevision:null,components:[
  part('world',1,[state]),part('history',1,history),part('legacy-fork-receipt',2,[proof])
 ]});
 const lib=bind(store,campaignId),loaded=await lib.load(campaignId);
 assert.deepEqual(loaded.history,history);
 const next=await playTurn(loaded.state,'Жду',{history:loaded.history});
 await lib.append(next.state,next.entry,state.revision);
 const version=r=>r.manifest.components.find(c=>c.name==='history').version;
 assert.equal(version(await store.checkpoint(campaignId)),2);
 assert.equal(version(await store.checkpoint(campaignId,{previous:true})),1);
 assert.deepEqual((await lib.load(campaignId)).history,[...history,next.entry]);
});
