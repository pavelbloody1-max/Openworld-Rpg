import test from 'node:test';
import assert from 'node:assert/strict';
import {createSegmentStore} from './game/persistence-storage.js';
const part=segments=>({campaignId:'qa',transactionId:'seed',expectedRevision:null,revision:0,components:[{name:'history',version:2,segments}]});
const fixture=()=>Array.from({length:35},(_,i)=>({rows:[{i}]}));
function backend(){
 let chunks=[],batches=[],heads=[],cleanups=0,broken=false;
 return {
  chunks,batches,heads,breakNext(){broken=true;},cleanups:()=>cleanups,
  async beginStage(){return 'stage';},async finishStage(){cleanups++;},
  async putChunk(id,sha,bytes,stage){chunks.push({id,sha,bytes,stage});},
  async putChunks(id,items,stage){
   batches.push(items.length);
   if(broken)throw Error('existing chunk integrity');
   for(const {sha,bytes} of items)await this.putChunk(id,sha,bytes,stage);
  },
  async commit(r){heads.push(r);return r;},async getHead(){return null;},async getChunk(){return null;},async lookup(){return null;}
 };
}
test('batch staging preserves exact manifest and chunk bytes but reduces stage transactions',async()=>{
 const slow=backend(),fast=backend();
 const a=await createSegmentStore(slow).save(part(fixture()));
 const b=await createSegmentStore(fast,{batchStages:true}).save(part(fixture()));
 assert.deepEqual(b,a);assert.deepEqual(fast.chunks,slow.chunks);
 assert.deepEqual(slow.batches,[]);
 assert.deepEqual(fast.batches,[8,8,8,8,3]);
});
test('batch staging limits aggregate bytes and never commits when staging rejects',async()=>{
 const db=backend(),store=createSegmentStore(db,{batchStages:true});
 await store.save(part(Array.from({length:5},()=>({text:'я'.repeat(650000)}))));
 assert.deepEqual(db.batches,[3,2]);
 db.breakNext();
 await assert.rejects(store.save(part(fixture())),/existing chunk integrity/);
 assert.equal(db.heads.length,1);assert.equal(db.cleanups(),2);
});
