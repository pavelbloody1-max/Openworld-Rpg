import {switchHero} from './game/succession.js';
import {createCampaign,playTurn} from './game/session.js';
import {openLibrary,encodeSave,encodeSaveFile} from './game/save.js';
import {openPersistenceIndexedDB,createSegmentStore} from './game/persistence-storage.js';
import {seedSegmentedSaveCopy} from './segmented-import.js';

const same=(a,b,label)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error(label);};
const rejects=async(operation,expected)=>{try{await operation();}catch(e){if(expected.test(e.message))return;throw e;}throw Error('Operation succeeded unexpectedly');};
const encode=({state,history})=>encodeSave(state,history);
const digest=async file=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('');

globalThis.runWitness=async expected=>{
 const ordinaryName='iw-qa-legacy-isolated';
 const ordinary=await openLibrary(ordinaryName);
 const backend=await openPersistenceIndexedDB('iw-segments-experiment-qa');
 const batches=[];
 const store=createSegmentStore({...backend,async putChunks(id,items,stage){
   batches.push(items.length);
   await backend.putChunks(id,items,stage);
 }},{batchStages:true});
 const bind=campaignId=>openLibrary(ordinaryName,{segmentedCopy:{store,campaignId}});
 try {
  if(expected){
   same(await encode(await ordinary.load(expected.sourceId)),expected.source,'legacy changed after restart');
   same((await ordinary.list()).map(row=>row.id),[expected.sourceId],'copy in ordinary database');
   for(const {id,save,manualSave} of expected.copies){
    const lib=await bind(id);
    same(await encode(await lib.load(id)),save,'copy changed after restart');
    same(await encode(await lib.load(id,true)),manualSave,'manual checkpoint changed after restart');
    same((await store.checkpoint(id)).manifest.revision,1,'unexpected cold physical revision');
   }
   await rejects(async()=> (await bind('absent-copy')).load('absent-copy'),/Перенесённая кампания не найдена/u);
   const first=expected.copies[0],sourcePin=await (await bind(first.id)).load(first.id,true);
   const fork=await ordinary.importCopy(sourcePin);
   if(fork.state.id===first.id||fork.state.id===expected.sourceId)throw Error('manual restore reused an ID');
   same(await encode(await ordinary.load(fork.state.id)),await encode(fork),'manual copy not durable');
   same({...fork.state,id:first.id},sourcePin.state,'manual fork world changed');
   same(fork.history.map(r=>({...r,campaignId:first.id})),sourcePin.history,'manual fork journal changed');
   same(await encode(await ordinary.load(expected.sourceId)),expected.source,'legacy changed on manual fork');
   const succession=await bind(expected.successor.id);
   same(await encode(await succession.load(expected.successor.id)),expected.successor.current,'successor head changed after restart');
   const predecessor=await succession.load(expected.successor.id,'succession');
   same(await encode(predecessor),expected.successor.previous,'pre-switch pin changed after restart');
   const oldHeroCopy=await ordinary.importCopy(predecessor);
   if(oldHeroCopy.state.id===expected.successor.id||oldHeroCopy.state.id===expected.sourceId)throw Error('pre-switch ID reused');
   same((await ordinary.load(oldHeroCopy.state.id)).state.hero.id,predecessor.state.hero.id,'wrong restored hero');
   return {successionRestore:true,cold:true,exactCopies:expected.copies.length,ordinaryUnchanged:true,missingTargetRejected:true,manualRestore:true};
  }
  const created=await createCampaign({genre:'fantasy',seed:42,authoredStart:true,description:'Тихий день.'});
  await ordinary.append(created.state,created.entry,null);
  const move=await playTurn(created.state,'Жду',{history:[created.entry]});
  await ordinary.append(move.state,move.entry,0);
  const sourceId=move.state.id, base=await ordinary.load(sourceId), source=await encode(base);
  const copies=[];
  let integrityRollback=false;
  const long={state:{...created.state,revision:4096},history:Array.from({length:4097},(_,revision)=>({...created.entry,revision}))};
  for(const [format,fixture,file] of [
   ['JSON',base,new Blob([source])],
   ['GZIP',base,await encodeSaveFile(base.state,base.history,{compressed:true})],
   ['GZIP-4097',long,await encodeSaveFile(long.state,long.history,{compressed:true})]
  ]){
   const fileSha=await digest(file);
   const start=batches.length;
   const {campaignId:id}=await seedSegmentedSaveCopy(store,file);
   const seedBatches=batches.slice(start);
   if(id===sourceId||copies.some(copy=>copy.id===id))throw Error('copy id reused');
   const lib=await bind(id), loaded=await lib.load(id);
   same({...loaded.state,id:sourceId},fixture.state,'world fork mismatch');
   same(loaded.history.map(entry=>({...entry,campaignId:sourceId})),fixture.history,'journal fork mismatch');
   await rejects(()=>lib.load(id,true),/Ручной снимок не найден/u);
   await lib.checkpoint(id,loaded.state.revision);
   const manualSave=await encode(await lib.load(id,true));
   const first=await store.checkpoint(id);
   same(first.manifest.revision,0,'unexpected initial revision');
   const blocks=first.manifest.components.find(c=>c.name==='history');
   same([blocks.version,blocks.segments.length], [2,Math.ceil(fixture.history.length/128)],'journal layout not packed');
   if(format==='GZIP-4097'){
    same(seedBatches,[8,8,8,8,3],'unexpected batch transaction count');
    const stable=blocks.segments[0].sha256;
    const novel=new Uint8Array([5,4,3,2,1]);
    const novelSha=await digest(new Blob([novel]));
    const token=await backend.beginStage(id,'expected-rejection');
    try{
     await rejects(()=>backend.putChunks(id,[{sha:novelSha,bytes:novel},{sha:stable,bytes:new Uint8Array([0])}],token),/existing chunk integrity/u);
     same(await backend.getChunk(id,novelSha),undefined,'failed batch leaked first chunk');
     same((await store.checkpoint(id)).manifest.revision,0,'failed batch changed head');
     integrityRollback=true;
    }finally{await backend.finishStage(id,token);}
   }
   const next=await playTurn(loaded.state,'Жду',{history:loaded.history});
   const contender=await bind(id);
   const results=await Promise.allSettled([lib.append(next.state,next.entry,loaded.state.revision),contender.append(next.state,next.entry,loaded.state.revision)]);
   same(results.filter(item=>item.status==='fulfilled').length,1,'CAS allowed two concurrent writers or no writer');
   if(!/Кампания изменилась/u.test(results.find(item=>item.status==='rejected').reason.message))throw Error('unexpected CAS rejection');
   await rejects(()=>backend.pinHead(id,'manual',first),/revision conflict/u);
   await rejects(()=>lib.checkpoint(id,loaded.state.revision),/Кампания изменилась/u);
   same(await encode(await lib.load(id,true)),manualSave,'append advanced manual checkpoint');
   same(await digest(file),fileSha,'input bytes changed');
   same(await encode(await ordinary.load(sourceId)),source,'legacy changed during append');
   const save=await encode(await lib.load(id));
   same(save,await encode({state:next.state,history:[...loaded.history,next.entry]}),'wrong saved copy');
   copies.push({format,id,fileSha,save,manualSave,turns:fixture.history.length+1,blocks:blocks.segments.length,seedBatches});
  }
  if(!integrityRollback)throw Error('missing failed-batch witness');
  const heirWorld=await createCampaign({genre:'fantasy',seed:42,generations:true,character:{name:'Ана'}});
  const packet=await encodeSaveFile(heirWorld.state,[heirWorld.entry],{compressed:true});
  const {campaignId:id}=await seedSegmentedSaveCopy(store,packet);
  const family=await bind(id),prior=await family.load(id);
  const heir=prior.state.npcs.find(npc=>npc.alive);
  const switchTurn=switchHero(prior.state,{targetId:heir.id,reason:'choice',confirmed:true});
  const oldHead=await store.checkpoint(id);
  const wrongPredecessor='0'.repeat(64);
  await rejects(()=>store.save({campaignId:id,transactionId:'wrong-predecessor',expectedRevision:0,revision:1,preSwitch:wrongPredecessor,
    components:[{name:'world',version:1,segments:[switchTurn.state]}]}),/predecessor mismatch/u);
  same((await store.checkpoint(id)).sha256,oldHead.sha256,'bad predecessor changed current head');
  same(await store.readPin(id,'pre-switch'),null,'bad predecessor changed pin');
  await family.append(switchTurn.state,switchTurn.entry,prior.state.revision,{checkpoint:true});
  await rejects(()=>family.append(switchTurn.state,switchTurn.entry,prior.state.revision,{checkpoint:true}),/Кампания изменилась/u);
  same((await family.load(id)).state.hero.id,heir.id,'switch did not persist the heir');
  const current=await encode(await family.load(id)),previous=await encode(await family.load(id,'succession'));
  same(previous,await encode(prior),'wrong predecessor snapshot');
  return {sourceId,source,copies,integrityRollback,successor:{id,current,previous}};
 } finally {backend.close();}
};
document.documentElement.dataset.ready='true';
