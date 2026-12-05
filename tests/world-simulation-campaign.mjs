// Native opt-in campaign harness. Run only on a temporary patched checkout.
// This is a test coordinator, not the production Persistence implementation.
import assert from 'node:assert/strict';
import {writeFileSync,readFileSync,readdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {parseArgs} from 'node:util';
import {execFileSync} from 'node:child_process';
import {runWorldScale} from './world-simulation-scale.mjs';
import {openCampaignJournal,readJournal,digestText} from './world-simulation-checkpoint-io.mjs';
import {validateState,validateHistory} from '../dist/game/validation.js';
import {restoreNPCs,validateArchive} from '../dist/game/npc-archive.js';
import {pendingEstateReferences} from '../dist/game/world-simulation-estate.js';
import {inspectCompletion,retainedEstate,hasRetainedEstate} from '../dist/game/world-simulation-history.js';
const {values}=parseArgs({options:{dir:{type:'string'},years:{type:'string',default:'500'},'stop-after':{type:'string'},resume:{type:'string'},generations:{type:'boolean',default:false}}});
assert.ok(values.dir,'--dir is required');
const dir=resolve(values.dir),years=Number(values.years),resumeYear=values.resume===undefined?null:Number(values.resume),stopAfter=values['stop-after']===undefined?null:Number(values['stop-after']);
assert.ok(Number.isInteger(years)&&years>=1&&years<=500,'horizon must be 1..500');
assert.ok(resumeYear===null||Number.isInteger(resumeYear)&&resumeYear>=1&&resumeYear<years,'invalid resume year');
assert.ok(stopAfter===null||Number.isInteger(stopAfter)&&stopAfter>=1&&stopAfter<years&&(resumeYear===null||stopAfter>resumeYear),'invalid stop year');
// Bind checkpoint to actual source bytes, including the temporary patched engine.
const relevant=[...readdirSync('dist/game').filter(p=>p.endsWith('.js')).sort().map(p=>'dist/game/'+p),'package.json','tests/world-simulation-scale.mjs','tests/world-simulation-campaign.mjs','tests/world-simulation-checkpoint-io.mjs'];
const gitHead=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
const config={campaignId:'world-simulation-scale',seed:42,years,generations:values.generations,step:6,node:process.version,gitHead,sourceSHA256:Object.fromEntries(relevant.map(p=>[p,digestText(readFileSync(p))])),patchSHA256:digestText(readFileSync('docs/WORLD_SIMULATION_INTEGRATION.patch'))};
const io=openCampaignJournal(dir,{resumeYear,config});
const authority=data=>({readDeathEvents:(id,n)=>data.deaths[n]??[],readEvent:(id,e)=>data.events[e],readCompletion:(id,n)=>data.proofs[n],readCommittedTransaction:(id,op)=>data.transactions[op],readEstateCase:(id,n)=>data.cases[n]});
function audit({state,archive,data,policy,history}){
  const h=history??readJournal(dir).history;
  assert.equal(validateState(state,policy),true);validateHistory(state,h);validateArchive(archive);
  const cold=new Set(archive.records.map(x=>x.npc.id));
  assert.deepEqual(restoreNPCs(state.npcs.filter(n=>!cold.has(n.id)),archive),state.npcs,'archive changed confirmed data');
  const ids=new Map(state.npcs.map(n=>[n.id,n]));assert.equal(ids.size,state.npcs.length,'duplicate NPC ID');
  const auth=authority(data),pending=pendingEstateReferences(state,auth);
  for(const record of archive.records){assert.equal(inspectCompletion(state,ids.get(record.npc.id),auth).status,'COMPLETE');assert.equal(hasRetainedEstate(retainedEstate(state,record.npc)),false,'cold record contains retained assets');}
  for(const ref of pending){assert.equal(ref.assetOwnerId,ref.npcId);assert.equal(ids.get(ref.npcId)?.alive,false);assert.ok(!cold.has(ref.npcId),'pending estate duplicated in archive');}
  // Check every test authority event against the actual durable journal, not itself.
  for(const [eventId,e] of Object.entries(data.events)){
    assert.equal(e.campaignId,state.id);assert.equal(e.event.id,eventId);
    const matching=h[e.revision]?.events.filter(x=>x.id===eventId)??[];
    assert.equal(matching.length,1,'missing or duplicate authoritative event');assert.deepEqual(matching[0],e.event);
  }
  for(const [id,tx] of Object.entries(data.transactions)){
    assert.equal(tx.operationId,id);assert.equal(tx.campaignId,state.id);assert.equal(tx.status,'committed');
    assert.deepEqual(h[tx.revision]?.events.map(e=>e.id),tx.eventIds,'transaction journal mismatch');
  }
  for(const [id,rows] of Object.entries(data.deaths)){
    assert.equal(rows.length,1);const row=rows[0];assert.equal(row.event.type,'death');assert.deepEqual(row.event.actors,[id]);assert.deepEqual(data.events[row.event.id],row);
  }
}
function assets(state){
  // NPC shadow for the current hero is validated by the engine; do not double count.
  // Equipment is an equipped subset of inventory, not additional owned items.
  const tally={money:0};const add=(k,n)=>{assert.ok(Number.isSafeInteger(n)&&n>=0,`invalid holding ${k}`);tally[k]=(tally[k]??0)+n;assert.ok(Number.isSafeInteger(tally[k]));};
  for(const a of [state.hero,...state.npcs.filter(n=>n.id!==state.hero.id)]){
    add('money',a.money);for(const [k,n] of Object.entries(a.inventory??{}))add(k,n);
    for(const k of a.equipment??[])assert.ok((a.inventory?.[k]??0)>0,'equipped item missing from inventory');
  }
  for(const h of Object.values(state.family?.households??{}))for(const [k,n] of Object.entries(h.resources??{}))add(k,n);
  return Object.fromEntries(Object.entries(tally).filter(([,n])=>n!==0).sort(([a],[b])=>a.localeCompare(b)));
}
function auditSwitch(before,after,entry){
  assert.equal(before.time,after.time);assert.equal(after.revision,before.revision+1);
  assert.equal(entry.revision,after.revision);assert.deepEqual(assets(before),assets(after),'asset imbalance in hero switch');
}
const started=Date.now();
try{
  const result=await runWorldScale({years,full:true,generations:values.generations,stopAfter,extraCheckpoints:[...new Set([resumeYear,stopAfter].filter(x=>x!==null))],durable:{...io,config,audit,auditSwitch}});
  const output={...result,config,pid:process.pid,wallMs:Date.now()-started,peakRSSBytes:process.resourceUsage().maxRSS*1024,checkpointStop:stopAfter!==null&&!result.stopped&&result.results.at(-1)?.year===stopAfter&&result.results.at(-1).days===stopAfter*365};
  const filename=resumeYear===null?(output.checkpointStop?'result-before-restart.json':'result.json'):'result.json';
  writeFileSync(join(dir,filename),JSON.stringify(output,null,2)+'\n',{flag:'wx'});
  console.log(JSON.stringify({file:join(dir,filename),pid:output.pid,wallMs:output.wallMs,peakRSSBytes:output.peakRSSBytes,results:result.results.map(({year,days,turns,stateSha256,journalSha256})=>({year,days,turns,stateSha256,journalSha256}))},null,2));
}finally{io.close();}
