import assert from 'node:assert/strict';
import {createCampaign,playTurn} from './game/session.js';
import {encodeSaveFile} from './game/save.js';
import {createSegmentStore} from './game/persistence-storage.js';
import {withSegmentedCopy} from './game/save-copy-bridge.js';
import {seedSegmentedSaveCopy} from './segmented-import.js';
const counts=()=>({gets:0,readBytes:0,puts:0,stagedBytes:0,duplicatePuts:0,duplicateBytes:0,newPuts:0,newBytes:0,receiptBytes:0});
function backend(){
 const chunks=new Map(),heads=new Map(),receipts=new Map();
 let metrics=counts();
 return {
  reset(){metrics=counts();},measure(){return {...metrics};},
  async putChunk(id,sha,bytes){
   const key=id+':'+sha,old=chunks.get(key);
   metrics.puts++; metrics.stagedBytes+=bytes.byteLength;
   if(old){assert.deepEqual(old,bytes);metrics.duplicatePuts++;metrics.duplicateBytes+=bytes.byteLength;}
   else{chunks.set(key,bytes.slice());metrics.newPuts++;metrics.newBytes+=bytes.byteLength;}
  },
  async getChunk(id,sha){const bytes=chunks.get(id+':'+sha);metrics.gets++;metrics.readBytes+=bytes?.byteLength??0;return bytes?.slice();},
  async getHead(id){return heads.get(id);},
  async lookup(id,tx){return receipts.get(id+':'+tx);},
  async commit(r){
   const m=r.manifest,prior=heads.get(m.campaignId)?.current;
   if((prior?.manifest.revision??null)!==m.expectedRevision)throw Error('revision conflict');
   heads.set(m.campaignId,{current:r,previous:prior});
   receipts.set(m.campaignId+':'+m.transactionId,r);
   metrics.receiptBytes+=Buffer.byteLength(JSON.stringify(r));return r;
  }
 };
}
for(const size of [4097,30419]){
 const initial=await createCampaign({genre:'fantasy',seed:42,authoredStart:true,description:'Тихий день.'});
 const source={...initial.state,revision:size-1};
 const journal=Array.from({length:size},(_,revision)=>({...initial.entry,revision}));
 const file=await encodeSaveFile(source,journal,{compressed:true});
 const db=backend(),store=createSegmentStore(db);
 const {campaignId}=await seedSegmentedSaveCopy(store,file,{makeId:()=> 'perf-copy'});
 const lib=withSegmentedCopy({},{campaignId,store});
 const loaded=await lib.load(campaignId);
 const next=await playTurn(loaded.state,'Жду',{history:loaded.history});
 db.reset();
 await lib.append(next.state,next.entry,loaded.state.revision);
 const m=db.measure();
 assert.equal(m.puts,Math.ceil(size/128)+2);
 assert.equal(m.duplicatePuts,m.puts-2);
 assert.equal(m.newPuts,2);
 const read=await lib.load(campaignId);
 assert.deepEqual(read.state,next.state);
 assert.deepEqual(read.history,[...loaded.history,next.entry]);
 console.log(JSON.stringify({fixtureRows:size,rowsAfter:read.history.length,backend:'instrumented memory; actual segment store and bridge',...m}));
}
