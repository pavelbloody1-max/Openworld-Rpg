import test from 'node:test';
import assert from 'node:assert/strict';
import {createCampaign,playTurn} from './game/session.js';
import {switchHero} from './game/succession.js';
import {encodeSaveFile} from './game/save.js';
import {createSegmentStore} from './game/persistence-storage.js';
import {withSegmentedCopy} from './game/save-copy-bridge.js';
import {seedSegmentedSaveCopy} from './segmented-import.js';
function backend(){
 const chunks=new Map(),receipts=new Map(),pins=new Map();
 let head=null,fail=false;
 return {
 supportsPreSwitch:true,failNext(){fail=true;},
 async putChunk(id,sha,bytes){chunks.set(id+sha,bytes);},
 async getChunk(id,sha){return chunks.get(id+sha);},
 async getHead(){return head;},async lookup(id,tx){return receipts.get(id+tx);},
 async readPin(id,label){return pins.get(label);},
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
test('real succession pins the exact predecessor only alongside a successful new head',async()=>{
 const db=backend(),store=createSegmentStore(db);
 const {state,entry}=await createCampaign({genre:'fantasy',seed:42,generations:true,character:{name:'Ана'}});
 const file=await encodeSaveFile(state,[entry],{compressed:true});
 const {campaignId:id}=await seedSegmentedSaveCopy(store,file,{makeId:()=> 'lab-copy'});
 const lib=withSegmentedCopy({list:async()=>[]},{store,campaignId:id});
 const atStart=await lib.load(id);
 const wait=await playTurn(atStart.state,'Жду',{history:atStart.history});
 await assert.rejects(lib.append(wait.state,wait.entry,0,{checkpoint:true}),/Контрольная точка требует смены героя/u);
 const target=atStart.state.npcs.find(npc=>npc.alive);
 const move=switchHero(atStart.state,{targetId:target.id,reason:'choice',confirmed:true});
 db.failNext();
 await assert.rejects(lib.append(move.state,move.entry,0,{checkpoint:true}),/controlled commit failure/);
 assert.equal(await store.readPin(id,'pre-switch'),null);
 assert.deepEqual(await lib.load(id),atStart);
 await lib.append(move.state,move.entry,0,{checkpoint:true});
 assert.equal((await lib.list())[0].preSwitch,0);
 assert.deepEqual(await lib.load(id,'succession'),atStart);
 assert.equal((await lib.load(id)).state.hero.id,target.id);
 await assert.rejects(lib.append(move.state,move.entry,0,{checkpoint:true}),/Кампания изменилась/u);
 assert.deepEqual(await lib.load(id,'succession'),atStart);
});
