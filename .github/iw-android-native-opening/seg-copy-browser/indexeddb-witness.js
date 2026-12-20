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
 const store=createSegmentStore(backend);
 const bind=campaignId=>openLibrary(ordinaryName,{segmentedCopy:{store,campaignId}});
 try {
  if(expected){
   same(await encode(await ordinary.load(expected.sourceId)),expected.source,'legacy changed after restart');
   same((await ordinary.list()).map(row=>row.id),[expected.sourceId],'copy in ordinary database');
   for(const {id,save} of expected.copies){
    const lib=await bind(id);
    same(await encode(await lib.load(id)),save,'copy changed after restart');
    same((await store.checkpoint(id)).manifest.revision,1,'unexpected cold physical revision');
   }
   await rejects(async()=> (await bind('absent-copy')).load('absent-copy'),/Перенесённая кампания не найдена/u);
   return {cold:true,exactCopies:expected.copies.length,ordinaryUnchanged:true,missingTargetRejected:true};
  }
  const created=await createCampaign({genre:'fantasy',seed:42,authoredStart:true,description:'Тихий день.'});
  await ordinary.append(created.state,created.entry,null);
  const move=await playTurn(created.state,'Жду',{history:[created.entry]});
  await ordinary.append(move.state,move.entry,0);
  const sourceId=move.state.id, base=await ordinary.load(sourceId), source=await encode(base);
  const copies=[];
  const long={state:{...created.state,revision:4096},history:Array.from({length:4097},(_,revision)=>({...created.entry,revision}))};
  for(const [format,fixture,file] of [
   ['JSON',base,new Blob([source])],
   ['GZIP',base,await encodeSaveFile(base.state,base.history,{compressed:true})],
   ['GZIP-4097',long,await encodeSaveFile(long.state,long.history,{compressed:true})]
  ]){
   const fileSha=await digest(file);
   const {campaignId:id}=await seedSegmentedSaveCopy(store,file);
   if(id===sourceId||copies.some(copy=>copy.id===id))throw Error('copy id reused');
   const lib=await bind(id), loaded=await lib.load(id);
   same({...loaded.state,id:sourceId},fixture.state,'world fork mismatch');
   same(loaded.history.map(entry=>({...entry,campaignId:sourceId})),fixture.history,'journal fork mismatch');
   const first=await store.checkpoint(id);
   same(first.manifest.revision,0,'unexpected initial revision');
   const blocks=first.manifest.components.find(c=>c.name==='history');
   same([blocks.version,blocks.segments.length], [2,Math.ceil(fixture.history.length/128)],'journal layout not packed');
   const next=await playTurn(loaded.state,'Жду',{history:loaded.history});
   const contender=await bind(id);
   const results=await Promise.allSettled([lib.append(next.state,next.entry,loaded.state.revision),contender.append(next.state,next.entry,loaded.state.revision)]);
   same(results.filter(item=>item.status==='fulfilled').length,1,'CAS allowed two concurrent writers or no writer');
   if(!/Кампания изменилась/u.test(results.find(item=>item.status==='rejected').reason.message))throw Error('unexpected CAS rejection');
   same(await digest(file),fileSha,'input bytes changed');
   same(await encode(await ordinary.load(sourceId)),source,'legacy changed during append');
   const save=await encode(await lib.load(id));
   same(save,await encode({state:next.state,history:[...loaded.history,next.entry]}),'wrong saved copy');
   copies.push({format,id,fileSha,save,turns:fixture.history.length+1,blocks:blocks.segments.length});
  }
  return {sourceId,source,copies};
 } finally {backend.close();}
};
document.documentElement.dataset.ready='true';
