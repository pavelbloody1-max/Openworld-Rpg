import test from 'node:test';
import assert from 'node:assert/strict';
import {createCampaign,playTurn} from './game/session.js';
import {switchHero} from './game/succession.js';
import {encodeSaveFile} from './game/save.js';
import {createSegmentStore} from './game/persistence-storage.js';
import {withImportPilot} from './import-pilot.js';
import {decodeSaveFile} from './game/save.js';
function backend(){
 const chunks=new Map(),receipts=new Map(),pins=new Map();
 let head=null,fail=false;
 return {
 supportsPreSwitch:true,failNext(){fail=true;},
 async putChunk(id,sha,bytes){chunks.set(id+sha,bytes);},
 async getChunk(id,sha){return chunks.get(id+sha);},
 async getHead(){return head;},async lookup(id,tx){return receipts.get(id+tx);},
 async readPin(id,label){return pins.get(label);},
 async pinHead(id,label,expected){
  if(head?.current.sha256!==expected.sha256||head.current.manifest.campaignId!==id)throw Error('revision conflict');
  pins.set(label,head.current);
  return head.current;
 },
 async commit(next){
  const m=next.manifest,prior=head?.current;
  if((prior?.manifest.revision??null)!==m.expectedRevision)throw Error('revision conflict');
  if(m.preSwitch&&m.preSwitch!==prior?.sha256)throw Error('predecessor mismatch');
  if(fail){fail=false;throw Error('controlled commit failure');}
  head={current:next,previous:prior};
  receipts.set(m.campaignId+m.transactionId,next);
  if(m.preSwitch)pins.set('pre-switch',prior);
  return next;
 }
 };
}
test('ordinary import, manual snapshot and succession stay independent after reopening',async()=>{
 const db=backend(),store=createSegmentStore(db),campaignId='only-test-copy';
 const {state,entry}=await createCampaign({genre:'fantasy',seed:42,generations:true,character:{name:'Ана'}});
 const exact=JSON.stringify({state,entry});
 const ordinary={list:async()=>[{id:state.id}],load:async id=>{assert.equal(id,state.id);return {state,history:[entry]};}};
 let library=withImportPilot(ordinary,{store,campaignId});
 const legacy=await encodeSaveFile(state,[entry],{compressed:true});
 const copy=await library.importCopy(await decodeSaveFile(legacy,{persistenceMode:'strict'}));
 const original=await library.load(campaignId);
 assert.equal(copy.state.id,campaignId);
 await library.checkpoint(campaignId,0);
 const wait=await playTurn(original.state,'Жду',{history:original.history});
 await library.append(wait.state,wait.entry,0);
 const predecessor=await library.load(campaignId);
 const next=predecessor.state.npcs.find(npc=>npc.alive);
 const move=switchHero(predecessor.state,{targetId:next.id,reason:'choice',confirmed:true});
 db.failNext();
 await assert.rejects(library.append(move.state,move.entry,1,{checkpoint:true}),/controlled commit failure/u);
 assert.equal(await store.readPin(campaignId,'pre-switch'),null);
 assert.deepEqual(await library.load(campaignId),predecessor);
 await library.append(move.state,move.entry,1,{checkpoint:true});
 library=withImportPilot(ordinary,{store:createSegmentStore(db),campaignId});
 assert.equal((await library.load(campaignId)).state.hero.id,next.id);
 assert.deepEqual(await library.load(campaignId,true),original);
 assert.deepEqual(await library.load(campaignId,'succession'),predecessor);
 const old=await library.load(state.id);
 assert.equal(JSON.stringify({state:old.state,entry:old.history[0]}),exact);
});
