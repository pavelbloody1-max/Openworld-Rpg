import test from 'node:test';
import assert from 'node:assert/strict';
import {createCampaign} from './game/session.js';
import {ensureFamily} from './game/households.js';
import {configureSuccession} from './game/succession.js';
import {emptyArchive,partitionNPCs} from './game/npc-archive.js';
import {prepareLabResidentDeath} from './lifecycle-outcomes.js';
async function sample({family=true,assets=false}={}){
 const {state}=await createCampaign({genre:'fantasy',seed:42,generations:true,character:{name:'Ана'}});
 if(family)ensureFamily(state);
 const n=state.npcs.find(n=>n.alive&&n.id!==state.hero.id);
 if(!assets)Object.assign(n,{money:0,inventory:{}});
 return {snapshot:{state,archive:emptyArchive(),receipts:[]},command:{operationId:'death-lab',npcId:n.id,expectedRevision:0,cause:'old-age'}};
}
test('real lifecycle execution produces a candidate only after verified family and no liabilities',async()=>{
 const {snapshot,command}=await sample();
 const before=structuredClone(snapshot);
 const result=prepareLabResidentDeath(snapshot,command);
 assert.deepEqual(snapshot,before);
 assert.equal(result.prepared.receipt.status,'prepared');
 assert.deepEqual(result.completion.outcomes,{family:'complete',household:'complete',estate:'complete',obligations:'complete',succession:'not-applicable'});
 assert.equal(result.completion.deathEventId,result.prepared.receipt.deathEventId);
 assert.equal(partitionNPCs(result.prepared.snapshot.state,result.prepared.snapshot.archive).archive.records.length,0);
});
test('retained estate or missing family evidence remains pending',async()=>{
 const withAssets=await sample({assets:true});
 const pending=prepareLabResidentDeath(withAssets.snapshot,withAssets.command).completion;
 assert.equal(pending.outcomes.estate,'pending');
 const without=await sample({family:false});
 const absent=prepareLabResidentDeath(without.snapshot,without.command).completion;
 assert.equal(absent.outcomes.family,'pending');
 assert.equal(absent.outcomes.household,'pending');
});
test('the designated heir is not treated as an ordinary succession-free death',async()=>{
 const {snapshot,command}=await sample();
 const changed=configureSuccession(snapshot.state,{designated:command.npcId});
 const result=prepareLabResidentDeath({...snapshot,state:changed.state},{...command,expectedRevision:changed.state.revision});
 assert.equal(result.completion.outcomes.succession,'pending');
});
