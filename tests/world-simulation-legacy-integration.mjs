// Run only on a temporary checkout with WORLD_SIMULATION_INTEGRATION.patch applied.
import assert from 'node:assert/strict';
import {worldState} from '../dist/game/world.js';
import {createNPC} from '../dist/game/npc.js';
import {initialSuccession} from '../dist/game/avatars.js';
import {ensureFamily} from '../dist/game/households.js';
import {partitionNPCs,emptyArchive,restoreNPCs} from '../dist/game/npc-archive.js';
import {legacyArchivePolicy,refreshHistoricalProjection} from '../dist/game/world-simulation-adapter.js';
import {advanceLifecycle,recordDeath} from '../dist/game/lifecycle.js';
import {simulateWorld,eventSink} from '../dist/game/events.js';
import {validateState,validateTransition,validateEntry,validateHistory} from '../dist/game/validation.js';
import {playTurn} from '../dist/game/session.js';
import {switchHero} from '../dist/game/succession.js';
import {encodeSave,decodeSave} from '../dist/game/save.js';
const first=['Ина','Рута','Ника','Ян','Савва','Лея','Лада','Элви','Мирта','Кай','Вель','Риан'];
const last=['Лин','Вейл','Долин','Рун','Ольм','Восс','Грай','Рэй','Лар','Соль','Лист','Корн'];
const names=last.flatMap(s=>first.map(f=>f+' '+s));
function fixture(historical=120,mode=true,occupyNames=false){
  const state=worldState({genre:'fantasy',name:'World test',seed:42,difficulty:'story',character:{name:'Elin'}});
  state.id='integration-world';state.time=88*1440;state.revision=7;
  if(mode)state.succession=initialSuccession(state);
  const rows=new Map(),proofs=new Map(),txs=new Map();
  for(let i=0;i<historical;i++){
    const npc=createNPC('warden',i+3,state,{name:occupyNames?names[i%144]:`Historical ${i}`});
    Object.assign(npc,{alive:false,hp:0,age:82,money:0,inventory:{}});state.npcs.push(npc);
    if(mode)state.succession.deaths[npc.id]={day:1,cause:'old-age'};
    const eventId='death-'+npc.id,operationId='op-'+npc.id;
    const event={id:eventId,type:'death',text:'Recorded historical death',location:npc.location,actors:[npc.id],time:0,cause:'old-age'};
    rows.set(eventId,{campaignId:state.id,revision:7,event});
    proofs.set(npc.id,{campaignId:state.id,npcId:npc.id,operationId,expectedRevision:6,revision:7,time:0,cause:'old-age',eventIds:[eventId],outcomes:{family:'complete',household:'complete',estate:'complete',obligations:'complete',succession:'not-applicable'}});
    txs.set(operationId,{campaignId:state.id,operationId,revision:7,status:'committed',eventIds:[eventId]});
  }
  ensureFamily(state);
  const authority={readDeathEvents:(c,n)=>c===state.id&&rows.has('death-'+n)?[rows.get('death-'+n)]:[],readCompletion:(c,n)=>c===state.id?proofs.get(n):null,readCommittedTransaction:(c,o)=>c===state.id?txs.get(o):null,readEvent:(c,e)=>c===state.id?rows.get(e):null};
  const part=partitionNPCs(state,emptyArchive(),{authority});assert.equal(part.archive.records.length,historical);
  state.npcs=restoreNPCs(part.active,part.archive);
  const policy=legacyArchivePolicy(part.archive,{authority});
  return {state,archive:part.archive,policy,authority,rows};
}
function attempt(world,policy){const s=structuredClone(world);s.time=89*1440;s.revision++;const events=[],diagnostics=[];advanceLifecycle(s,90,eventSink(s,events),{worldSimulation:policy,onBirthDiagnostic:x=>diagnostics.push(x)});return [s,events,diagnostics];}
export async function runIntegration(){
  const results=[];
  for(const mode of [false,true]){
    const {state,archive,policy,authority,rows}=fixture(120,mode);
    assert.throws(()=>validateState(state),/список NPC/);assert.throws(()=>validateState(state,{populationBudget:()=>true}),/Недоверенная/);
    assert.equal(validateState(state,policy),true);
    const [legacy,legacyEvents]=attempt(state,undefined);assert.equal(legacy.npcs.length,123);assert.equal(legacyEvents.filter(e=>e.type==='birth').length,0);
    const [next,events]=attempt(state,policy);assert.equal(next.npcs.length,124);assert.equal(events.filter(e=>e.type==='birth').length,1);assert.equal(next.npcs.at(-1).id,'resident-90');assert.equal(next.npcs.at(-1).age,0);assert.ok(Object.hasOwn(next.family.people,'resident-90'));assert.equal(validateTransition(state,next,policy),true);
    assert.deepEqual(attempt(state,policy),attempt(state,policy));
    for(const mode of ['supply','shelter','living','adults','tension','recent-birth','settlement']){
      const s=structuredClone(state);
      if(mode==='supply')for(const p of s.locations)p.supply=3;
      if(mode==='shelter')for(const p of s.locations)p.shelter=false;
      if(mode==='adults')for(const n of s.npcs.filter(x=>x.alive))n.age=17;
      if(mode==='tension')for(const p of s.locations)p.tension=5;
      if(mode==='living'||mode==='settlement'){
        const count=mode==='living'?17:12;
        for(let i=0;i<count;i++){const n=createNPC('warden',123+i,s,{name:`Live ${i}`});n.age=30;if(mode==='settlement')n.location=s.locations[i%3].id;s.npcs.push(n);}ensureFamily(s);
      }
      if(mode==='recent-birth')for(let i=0;i<3;i++){const n=s.npcs[i];n.birth={day:89,location:s.locations[i].id};n.age=0;}
      const [n,e,d]=attempt(s,policy);assert.equal(n.npcs.length,s.npcs.length,mode);assert.equal(e.filter(x=>x.type==='birth').length,0,mode);assert.equal(d.length,1);
    }
    const forward=structuredClone(state);forward.time=89*1440;forward.revision++;const emitted=[];simulateWorld(forward,state.time,emitted,{worldSimulation:policy});assert.ok(emitted.some(e=>e.type==='birth'));assert.equal(validateTransition(state,forward,policy),true);
    const diagnostics=[];const turn=await playTurn(state,'Жду 24 часа',{worldSimulation:policy,onBirthDiagnostic:d=>diagnostics.push(d)});assert.equal(turn.state.revision,8);assert.ok(diagnostics.length>=1);assert.equal(validateState(turn.state,policy),true);assert.equal(validateEntry(turn.entry),true);
    // Synthetic but structurally valid legacy journal; not an original 0.6.0 save.
    const entry=(revision,time,events=[])=>({campaignId:state.id,revision,time,actorId:state.hero.id,action:'',title:'Fixture',story:'',flavor:'',notice:'',engine:'rules',results:[],events,suggestions:[]});
    const history=Array.from({length:8},(_,revision)=>entry(revision,revision===7?state.time:0,revision===7?[...rows.values()].map(x=>x.event):[]));
    assert.equal(validateHistory(state,history),undefined);const raw=await encodeSave(state,history,{worldSimulation:policy});await assert.rejects(decodeSave(raw),/список NPC/);const restored=await decodeSave(raw,{policyFor:()=>policy});assert.deepEqual(restored,{state,history});
    if(mode){const switched=switchHero(state,{targetId:state.npcs[0].id,reason:'choice',confirmed:true},policy);assert.equal(switched.state.hero.id,state.npcs[0].id);assert.equal(validateState(switched.state,policy),true);const refreshed=refreshHistoricalProjection(switched.state,archive,{authority});assert.equal(refreshed.records.length,120);assert.ok(refreshed.records.every((e,i)=>e.npc.id===archive.records[i].npc.id&&e.npc.age===archive.records[i].npc.age));}
    results.push({mode:mode?'generation':'ordinary',historical:120,legacyBirths:0,patchedBirths:1,session:true,serialization:true});
  }
  // 143/144/>144 occupied names; overlapping names never determine identity.
  for(const count of [143,144,150]){
    const {state,policy}=fixture(count,false,true);const [next,events]=attempt(state,policy),child=next.npcs.at(-1);assert.equal(child.id,'resident-90');assert.equal(child.age,0);assert.ok(first.includes(child.name.split(' ')[0]));assert.equal(events.filter(e=>e.type==='birth').length,1);assert.equal(new Set(next.npcs.map(n=>n.id)).size,next.npcs.length);assert.deepEqual(attempt(state,policy),attempt(state,policy));assert.equal(JSON.parse(JSON.stringify(child)).id,child.id);results.push({occupied:count,name:child.name,id:child.id});
  }
  // Typed death event in both modes, no forced change to ordinary campaign settings.
  for(const mode of [false,true]){const {state,policy}=fixture(0,mode),events=[],target=state.npcs[0];assert.equal(recordDeath(state,target.id,89,'accident',eventSink(state,events)),true);assert.equal(events.find(e=>e.type==='death').cause,'accident');assert.equal(state.succession===undefined,!mode);assert.equal(recordDeath(state,target.id,89,'accident',eventSink(state,events)),false);assert.equal(events.filter(e=>e.type==='death').length,1);assert.equal(validateState(state,policy),true);}
  return results;
}
export const integrationRun=runIntegration();
integrationRun.then(results=>console.log(JSON.stringify(results)));
