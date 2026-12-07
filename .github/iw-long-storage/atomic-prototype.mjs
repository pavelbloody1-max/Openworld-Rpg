// Isolated test coordinator. Only synthetic World fixtures, no UI or production wiring.

const assert={
  ok(value,message='Expected truthy value'){if(!value)throw Error(message);},
  equal(a,b,message='Unequal values'){if(!Object.is(a,b))throw Error(message);},
  deepEqual(a,b,message='Structurally unequal JSON values'){
    if(a===b)return;
    const sort=(k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(key=>[key,v[key]])):v;
    const canon=x=>JSON.stringify(x,sort);
    if(canon(a)!==canon(b))throw Error(message);
  }
};
import {createSegmentStore} from './dist/game/persistence-storage.js';
import {packHistoryPages,readPagedHistory} from './dist/game/save-history-pages.js';
import {validateState,validateHistory,validateTransition} from './dist/game/validation.js';
import {restoreNPCs,validateArchive} from './dist/game/npc-archive.js';
import {pendingEstateReferences} from './dist/game/world-simulation-estate.js';
import {inspectCompletion,retainedEstate,hasRetainedEstate} from './dist/game/world-simulation-history.js';
import {legacyArchivePolicy} from './dist/game/world-simulation-adapter.js';
import {playTurn} from './dist/game/session.js';

export const versions=Object.freeze({world:[1],history:[2],'npc-archive':[1],'archive-authority':[1]});
const piece=(name,version,segments)=>({name,version,segments});
const authority=data=>({readDeathEvents:(id,n)=>data.deaths[n]??[],readEvent:(id,e)=>data.events[e],
  readCompletion:(id,n)=>data.proofs[n],readCommittedTransaction:(id,op)=>data.transactions[op],
  readEstateCase:(id,n)=>data.cases[n]});
const bind=(state,value)=>({campaignId:state.id,revision:state.revision,value});
function content(record,state){
  assert.equal(record.campaignId,state.id,'unbound campaign');
  assert.equal(record.revision,state.revision,'unbound archive revision');
  return record.value;
}

// Mirrors the pinned World harness's important replay checks, using actual loaded history.
function checkSnapshot({state,history,archive,data}){
  assert.ok(state&&history&&archive&&data,'incomplete game snapshot');
  const auth=authority(data),policy=legacyArchivePolicy(archive,{authority:auth,allowDeferredEstates:true});
  assert.equal(validateState(state,policy),true);validateHistory(state,history);validateArchive(archive);
  const npcs=new Map(state.npcs.map(x=>[x.id,x]));
  assert.equal(npcs.size,state.npcs.length);
  const cold=new Set(archive.records.map(x=>x.npc.id));
  assert.deepEqual(restoreNPCs(state.npcs.filter(x=>!cold.has(x.id)),archive),state.npcs);
  for(const record of archive.records){
    assert.equal(inspectCompletion(state,npcs.get(record.npc.id),auth).status,'COMPLETE');
    assert.equal(hasRetainedEstate(retainedEstate(state,record.npc)),false);
  }
  for(const ref of pendingEstateReferences(state,auth)){
    assert.equal(ref.assetOwnerId,ref.npcId);
    assert.equal(npcs.get(ref.npcId)?.alive,false);assert.ok(!cold.has(ref.npcId));
  }
  for(const [id,e] of Object.entries(data.events)){
    assert.equal(e.campaignId,state.id);assert.equal(e.event.id,id);
    const matches=history[e.revision]?.events.filter(x=>x.id===id)??[];
    assert.equal(matches.length,1,'authority event not in confirmed journal');
    assert.deepEqual(matches[0],e.event);
  }
  for(const [op,tx] of Object.entries(data.transactions)){
    assert.equal(tx.campaignId,state.id);assert.equal(tx.operationId,op);
    assert.equal(tx.status,'committed');
    assert.deepEqual(history[tx.revision]?.events.map(e=>e.id),tx.eventIds,'authority transaction mismatch');
  }
  for(const [id,rows] of Object.entries(data.deaths)){
    assert.equal(rows.length,1);const row=rows[0];assert.equal(row.event.type,'death');
    assert.deepEqual(row.event.actors,[id]);assert.deepEqual(row,data.events[row.event.id]);
  }
  for(const [id,proof] of Object.entries(data.proofs)){
    const tx=data.transactions[proof.operationId];
    assert.equal(proof.campaignId,state.id);assert.equal(proof.npcId,id);
    assert.ok(npcs.has(id));assert.equal(npcs.get(id).alive,false);
    assert.ok(tx,'completion proof missing confirmed transaction');
    assert.equal(proof.revision,tx.revision);assert.equal(proof.expectedRevision,tx.revision-1);
    assert.deepEqual(proof.eventIds,tx.eventIds);
  }
  for(const [id,c] of Object.entries(data.cases)){
    assert.equal(c.campaignId,state.id);assert.equal(c.npcId,id);assert.equal(c.assetOwnerId,id);
    const death=data.transactions[c.deathOperationId];
    assert.equal(death?.revision,data.deaths[id]?.[0].revision);
    assert.ok(c.revision>=death.revision&&c.revision<=state.revision);
  }
  return policy;
}

export function archiveTrial(backend){
  const store=createSegmentStore(backend,{requiredComponents:Object.keys(versions),componentVersions:versions});
  const readOne=async(head,key)=>{
    const rows=[];
    for await(const row of store.readComponent(head,key))rows.push(row);
    assert.equal(rows.length,1,'snapshot component cardinality: '+key);
    return rows[0];
  };
  async function load(id,options){
    const head=await store.checkpoint(id,options);assert.ok(head,'no committed game snapshot');
    assert.deepEqual(head.manifest.components.map(c=>[c.name,c.version]),
      Object.entries(versions).map(([k,[v]])=>[k,v]));
    const [state,{history},wrappedArchive,wrappedData]=await Promise.all([
      readOne(head,'world'),readPagedHistory(store,head,2,id),
      readOne(head,'npc-archive'),readOne(head,'archive-authority')]);
    assert.equal(state.id,id);assert.equal(history.at(-1)?.revision,state.revision);
    const snap={state,history,archive:content(wrappedArchive,state),data:content(wrappedData,state)};
    return {snapshot:snap,head,policy:checkSnapshot(snap)};
  }
  async function commit(snapshot,{expectedPhysicalRevision,transactionId}){
    checkSnapshot(snapshot);
    const {state,history,archive,data}=snapshot;
    return store.save({campaignId:state.id,expectedRevision:expectedPhysicalRevision,
      revision:expectedPhysicalRevision===null?0:expectedPhysicalRevision+1,transactionId,
      components:[piece('world',1,[state]),piece('history',2,packHistoryPages(history,state.id)),
        piece('npc-archive',1,[bind(state,archive)]),piece('archive-authority',1,[bind(state,data)])]});
  }
  async function playQuiet(loaded,action='Я осматриваюсь'){
    const {state,history,archive,data}=loaded.snapshot;
    const turn=await playTurn(state,action,{worldSimulation:loaded.policy,history});
    // Native harness updates authority only on death or hero switch. This test
    // deliberately refuses either path and does not claim coverage of it.
    assert.equal(turn.state.hero.id,state.hero.id);
    assert.ok(turn.state.hero.alive);
    assert.ok(!turn.entry.events.some(e=>e.type==='death'),'archive mutation not in this test');
    assert.deepEqual(turn.state.npcs.map(n=>[n.id,n.alive]),state.npcs.map(n=>[n.id,n.alive]));
    assert.equal(turn.state.revision,state.revision+1);
    assert.equal(turn.entry.revision,turn.state.revision);assert.equal(turn.entry.campaignId,state.id);
    validateTransition(state,turn.state,loaded.policy);
    const next={state:turn.state,history:[...history,turn.entry],archive,data};
    checkSnapshot(next);
    return next;
  }
  return {store,load,commit,playQuiet};
}
