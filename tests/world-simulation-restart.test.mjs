// Native Node subprocess regression for isolated lifecycle/authority state. Not a game or database restart.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {npc,world} from './world-simulation-fixture.mjs';
import {emptyArchive,migrateHistoricalNPCs,restoreNPCs} from '../dist/game/npc-archive.js';
import {legacyArchivePolicy} from '../dist/game/world-simulation-adapter.js';
import {stageResidentDeath,validateDeathReceipts,verifyCommittedDeathReceipt} from '../dist/game/world-simulation-lifecycle.js';

const command=(id,revision)=>({operationId:'death-'+id+'-'+revision,npcId:id,expectedRevision:revision,cause:'accident'});
function authority(data){return {
  readDeathEvents:(c,n)=>Object.values(data.rows).filter(r=>r.campaignId===c&&r.event.type==='death'&&r.event.actors[0]===n),
  readEvent:(c,e)=>data.rows[e]?.campaignId===c?data.rows[e]:null,
  readCompletion:(c,n)=>data.proofs[n]?.campaignId===c?data.proofs[n]:null,
  readCommittedTransaction:(c,o)=>data.transactions[o]?.campaignId===c?data.transactions[o]:null,
  readEstateCase:(c,n)=>data.cases[n]?.campaignId===c?data.cases[n]:null
};}
const deps=data=>({authority:authority(data),allowDeferredEstates:true,validateState:()=>true,
  validateTransition:(a,b)=>a.id===b.id&&b.revision===a.revision+1,
  eventSink:(s,events)=>(type,text,location,actors)=>events.push({id:`event-${s.revision}-${events.length}`,type,text,location,actors,time:s.time}),
  recordDeath:(s,id,day,cause,emit)=>{const n=s.npcs.find(x=>x.id===id);n.alive=false;n.hp=0;emit('death','death',n.location,[id]);return true;}
});
function publish(data,r,pending){
  const p=r.receipt;
  for(const event of r.events)data.rows[event.id]={campaignId:p.campaignId,revision:p.revision,event};
  data.transactions[p.operationId]={campaignId:p.campaignId,operationId:p.operationId,revision:p.revision,status:'committed',eventIds:p.eventIds};
  data.proofs[p.npcId]={campaignId:p.campaignId,npcId:p.npcId,operationId:p.operationId,expectedRevision:p.expectedRevision,revision:p.revision,time:p.time,cause:p.cause,eventIds:p.eventIds,outcomes:{family:'complete',household:'complete',estate:pending?'pending':'complete',obligations:'complete',succession:'not-applicable'}};
  if(pending)data.cases[p.npcId]={caseId:'case-'+p.npcId,campaignId:p.campaignId,npcId:p.npcId,assetOwnerId:p.npcId,deathOperationId:p.operationId,status:'pending',revision:p.revision};
}
function migrate(snapshot,data){
  const p=migrateHistoricalNPCs(snapshot.state,snapshot.archive,{authority:authority(data),validateWorld:()=>true});
  return {...snapshot,state:p.state,archive:p.archive};
}
function prepare(){
  const state=world([npc('a',true),npc('b',true,{money:21,inventory:{food:3,gear:1},equipment:['gear']})],false);
  state.revision=2;state.time=1440;
  const data={rows:{},proofs:{},transactions:{},cases:{}};
  const r=stageResidentDeath({state,archive:emptyArchive(),receipts:[]},command('a',2),deps(data));
  publish(data,r,false);
  const snapshot=migrate(r.snapshot,data);
  assert.equal(snapshot.archive.records.length,1);
  assert.equal(snapshot.state.succession,undefined);
  return {snapshot,data};
}
function finish({snapshot,data}){
  const auth=authority(data);
  assert.equal(validateDeathReceipts(snapshot),true);
  assert.equal(verifyCommittedDeathReceipt(snapshot.receipts[0],auth),true);
  const replay=stageResidentDeath(snapshot,command('a',2),{authority:auth});
  assert.equal(replay.replayed,true);assert.deepEqual(replay.events,[]);assert.deepEqual(replay.snapshot,snapshot);
  const lost=structuredClone(data);delete lost.transactions['death-a-2'];
  assert.throws(()=>stageResidentDeath(snapshot,command('a',2),{authority:authority(lost)}),/durably/);
  const second=stageResidentDeath(snapshot,command('b',3),deps(data));
  publish(data,second,true);
  const result=migrate(second.snapshot,data);
  assert.equal(result.archive.records.length,1);assert.equal(result.state.npcs.length,1);
  const full=restoreNPCs(result.state.npcs,result.archive);
  assert.deepEqual(full.map(n=>n.id),['a','b']);
  assert.equal(full[1].money,21);assert.deepEqual(full[1].inventory,{food:3,gear:1});assert.deepEqual(full[1].equipment,['gear']);
  const pop=legacyArchivePolicy(result.archive,{authority:authority(data),allowDeferredEstates:true}).populationCounts({...result.state,npcs:full});
  assert.deepEqual(pop,{active:0,living:0,pending:1,archived:1});
  assert.equal(validateDeathReceipts(result),true);
  return {snapshot:result,data,pop};
}
const mode=process.argv[2];
if(mode==='produce')writeFileSync(process.argv[3],JSON.stringify(prepare()));
else if(mode==='resume')process.stdout.write(JSON.stringify(finish(JSON.parse(readFileSync(process.argv[3],'utf8')))));
else if(mode==='continuous')process.stdout.write(JSON.stringify(finish(prepare())));
else test('native process restart rebinds trusted test journal, preserves pending assets and suppresses duplicate death',()=>{
  const dir=mkdtempSync(join(tmpdir(),'iw-ws-restart-'));
  try{
    const path=join(dir,'checkpoint.json'),self=fileURLToPath(import.meta.url);
    function run(mode){const r=spawnSync(process.execPath,[self,mode,path],{encoding:'utf8'});assert.equal(r.status,0,r.stderr);return r.stdout;}
    run('produce');const resumed=JSON.parse(run('resume')),continuous=JSON.parse(run('continuous'));
    assert.deepEqual(resumed,continuous);
  }finally{rmSync(dir,{recursive:true,force:true});}
});
