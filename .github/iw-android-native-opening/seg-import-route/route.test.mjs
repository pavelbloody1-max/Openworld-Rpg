import test from 'node:test';
import assert from 'node:assert/strict';
import {createCampaign} from './game/session.js';
import {withImportPilot,pilotId} from './import-pilot.js';
const campaignId='copy-route-only';
test('valid import creates one separate copy; invalid input or failed commit never falls back',async()=>{
 const {state,entry}=await createCampaign({genre:'fantasy',seed:42});
 const input={state,history:[entry]}, original=JSON.stringify(input);
 let head=null,parts,fail=false,other=0,commits=0;
 const store={checkpoint:async()=>head,async save(tx){
  if(fail)throw Error('controlled failure');
  assert.equal(tx.expectedRevision,null);
  assert.equal(head,null);
  commits++; parts=tx.components.map(c=>({...c,segments:structuredClone([...c.segments])}));
  head={manifest:{revision:tx.revision,components:parts}};
 },async *readComponent(_head,name){yield* parts.find(c=>c.name===name).segments;}};
 const ordinary={list:async()=>[{id:'old'}],importCopy:async()=>{other++; return 'ordinary';}};
 const lib=withImportPilot(ordinary,{store,campaignId});
 assert.deepEqual(await lib.list(),[{id:'old'}]);
 await assert.rejects(lib.importCopy({state,history:[]}));
 fail=true;
 await assert.rejects(lib.importCopy(input),/controlled failure/u);
 assert.equal(other,0);
 assert.equal(commits,0);
 fail=false;
 const copy=await lib.importCopy(input);
 assert.equal(copy.state.id,campaignId);
 assert.equal(copy.history[0].campaignId,campaignId);
 assert.equal(JSON.stringify(input),original);
 assert.equal(commits,1);
 const cold=withImportPilot(ordinary,{store,campaignId});
 assert.ok((await cold.list()).some(row=>row.id===campaignId));
 assert.deepEqual(await cold.load(campaignId),{...copy,recovered:false});
 assert.equal(await cold.importCopy(input),'ordinary');
 assert.equal(commits,1);
});

test('the actual QA copy ID can be exported through the unchanged Android save port',async()=>{
 const {createSaveClient}=await import('./ui/android-save-port.js');
 const packets=[];
 const port={postMessage(text){
  const packet=JSON.parse(text); packets.push(packet);
  this.onmessage({data:JSON.stringify({v:1,id:packet.id,seq:packet.seq,status:packet.op==='commit'?'saved':'next'})});
 }};
 assert.equal(await createSaveClient(port)(`infinite-worlds-${pilotId.slice(0,8)}-turn-0.json.gz`,new Blob(['QA archive'])),true);
 assert.deepEqual(packets.map(p=>p.op),['begin','chunk','commit']);
});
