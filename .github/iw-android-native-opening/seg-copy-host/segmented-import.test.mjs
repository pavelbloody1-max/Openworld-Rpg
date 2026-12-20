import test from 'node:test';
import assert from 'node:assert/strict';
import {createCampaign,playTurn} from './game/session.js';
import {encodeSave,encodeSaveFile} from './game/save.js';
import {withSegmentedCopy} from './game/save-copy-bridge.js';
import {seedSegmentedSaveCopy} from './segmented-import.js';

async function fixture(){
 const initial=await createCampaign({genre:'fantasy',seed:42,authoredStart:true,description:'Тихий день.'});
 const advanced=await playTurn(initial.state,'Жду',{history:[initial.entry]});
 return {state:advanced.state,history:[initial.entry,advanced.entry]};
}
function storeMock(){
 let snapshot=null,components=null; const calls=[];
 return {calls,
  async save(tx){
   calls.push(structuredClone(tx));
   assert.equal(tx.expectedRevision,snapshot?.manifest.revision??null);
   components=structuredClone(tx.components);
   snapshot={manifest:{revision:tx.revision,components:components.map(({name,version})=>({name,version}))}};
   return snapshot;
  },
  async checkpoint(){return snapshot;},
  async *readComponent(_head,name){yield* structuredClone(components.find(c=>c.name===name).segments);}
 };
}
test('legacy JSON and GZIP start a separate compliant head, preserving source and ordinary routing',async()=>{
 const source=await fixture(), exact=await encodeSave(source.state,source.history);
 for(const file of [new Blob([exact]),await encodeSaveFile(source.state,source.history,{compressed:true})]){
  const store=storeMock();
  const result=await seedSegmentedSaveCopy(store,file,{makeId:()=> 'fresh-copy'});
  assert.equal(result.campaignId,'fresh-copy');
  assert.equal(await encodeSave(source.state,source.history),exact);
  assert.equal(store.calls.length,1);
  const [tx]=store.calls;
  assert.equal(tx.expectedRevision,null);assert.equal(tx.revision,0);
  assert.equal(tx.components[2].segments[0].sourceCampaignId,source.state.id);
  const fallback={load:id=>({ordinary:id}),list:()=>[]};
  const lib=withSegmentedCopy(fallback,{store,campaignId:result.campaignId});
  assert.deepEqual(await lib.load(source.state.id),{ordinary:source.state.id});
  const read=await lib.load(result.campaignId);
  assert.deepEqual({...read.state,id:source.state.id},source.state);
  assert.deepEqual(read.history.map(e=>({...e,campaignId:source.state.id})),source.history);
  const turn=await playTurn(read.state,'Жду',{history:read.history});
  await lib.append(turn.state,turn.entry,read.state.revision);
  await assert.rejects(lib.append(turn.state,turn.entry,read.state.revision),/Кампания изменилась/u);
  assert.equal((await lib.load(result.campaignId)).state.revision,source.state.revision+1);
 }
});
test('damaged saves and source-ID aliases never stage or write',async()=>{
 const source=await fixture(), exact=await encodeSave(source.state,source.history);
 for(const [file,makeId] of [[new Blob([exact.replace('Тихий день','Чужая правка')]),()=> 'fresh-copy'],
   [new Blob([exact]),()=>source.state.id]]){
  const store=storeMock();
  await assert.rejects(seedSegmentedSaveCopy(store,file,{makeId}));
  assert.deepEqual(store.calls,[]);
 }
});
