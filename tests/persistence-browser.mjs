// Central CI: run against existing served dist, with real Chromium IndexedDB.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{chromium}=require(process.env.IW_PLAYWRIGHT??'playwright');
const browser=await chromium.launch({executablePath:process.env.IW_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
try{
  const page=await browser.newPage({serviceWorkers:'block'});await page.goto(process.env.IW_TEST_URL??'http://127.0.0.1:3000');
  const checked=await page.evaluate(async()=>{
    const {openPersistenceIndexedDB,createSegmentStore}=await import('/game/persistence-storage.js');
    const name='iw-segments-experiment-'+crypto.randomUUID();let backend=await openPersistenceIndexedDB(name),store=createSegmentStore(backend);
    const input=(revision,transactionId)=>({campaignId:'world',transactionId,expectedRevision:revision===0?null:revision-1,revision,components:[{name:'registry',version:1,segments:[[{id:'npc-1',revision}]]},{name:'memory',version:1,segments:[[{id:'m-1',owner:'npc-1',private:true}]]}]});
    try{const first=await store.save(input(0,'first'));backend.close();backend=await openPersistenceIndexedDB(name);store=createSegmentStore(backend);
      const restored=await store.checkpoint('world'),replayed=await store.save(input(0,'first'));
      const competing=await Promise.allSettled([store.save(input(1,'second-a')),store.save(input(1,'second-b'))]);
      const successful=competing.find(x=>x.status==='fulfilled').value;
      const previous=await store.checkpoint('world',{previous:true}),receipt=await store.lookup('world',successful.manifest.transactionId);
      const current=await store.checkpoint('world');const fake=structuredClone(current);fake.manifest.expectedRevision=1;fake.manifest.revision=2;fake.manifest.transactionId='missing';fake.manifest.components[0].segments[0].sha256='0'.repeat(64);
      let failed=false;try{await backend.commit(fake);}catch{failed=true;}
      return {restored:restored.sha256===first.sha256,replayed:replayed.sha256===first.sha256,oneWinner:competing.filter(x=>x.status==='fulfilled').length===1,previous:previous.sha256===first.sha256,receipt:receipt.sha256===successful.sha256,verified:await store.verify(current),missingRejected:failed,unchanged:(await store.checkpoint('world')).sha256===current.sha256};
    }finally{backend.close();await new Promise((resolve,reject)=>{const r=indexedDB.deleteDatabase(name);r.onsuccess=resolve;r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('test database blocked'));});}
  });
  assert.deepEqual(checked,{restored:true,replayed:true,oneWinner:true,previous:true,receipt:true,verified:true,missingRejected:true,unchanged:true});console.log('PASS real IndexedDB checkpoint reopen, replay, conflict, failed transaction, previous checkpoint');
}finally{await browser.close();}
