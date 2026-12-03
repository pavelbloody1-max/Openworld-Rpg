// Run only on a temporary full checkout after applying docs/WORLD_SIMULATION_INTEGRATION.patch.
import assert from 'node:assert/strict';
import {worldState} from '../dist/game/world.js';
import {createNPC} from '../dist/game/npc.js';
import {initialSuccession} from '../dist/game/avatars.js';
import {ensureFamily} from '../dist/game/households.js';
import {partitionNPCs,emptyArchive,restoreNPCs} from '../dist/game/npc-archive.js';
import {legacyArchivePolicy} from '../dist/game/world-simulation-adapter.js';
import {advanceLifecycle} from '../dist/game/lifecycle.js';
import {simulateWorld} from '../dist/game/events.js';
import {validateState,validateTransition} from '../dist/game/validation.js';
const state=worldState({genre:'fantasy',name:'World test',seed:42,difficulty:'story',character:{name:'Elin'}});
state.time=88*1440;
state.succession=initialSuccession(state);
for(let i=0;i<120;i++){
  const npc=createNPC('warden',i+3,state,{name:`Historical ${i}`});
  Object.assign(npc,{alive:false,hp:0,age:82,money:0,inventory:{}});
  state.npcs.push(npc);state.succession.deaths[npc.id]={day:1,cause:'old-age'};
}
ensureFamily(state);
// Controlled synthetic finalization receipt, not a production proof provider.
const part=partitionNPCs(state,emptyArchive(),{isFinalized:()=>true});
assert.equal(part.archive.records.length,120);
state.npcs=restoreNPCs(part.active,part.archive);
const policy=legacyArchivePolicy(part.archive);
assert.throws(()=>validateState(state),/список NPC/);
assert.equal(validateState(state,policy),true);
function attempt(world,options){
  const s=structuredClone(world);s.time=89*1440;s.revision++;
  const events=[];advanceLifecycle(s,90,(type,txt,loc,actors)=>events.push({type,txt,loc,actors}),options);
  return [s,events];
}
const [legacy,legacyEvents]=attempt(state,undefined);
assert.equal(legacy.npcs.length,123);assert.equal(legacyEvents.filter(e=>e.type==='birth').length,0);
const [next,events]=attempt(state,policy);
assert.equal(next.npcs.length,124);assert.equal(events.filter(e=>e.type==='birth').length,1);
assert.equal(next.npcs.at(-1).id,'resident-90');assert.equal(next.npcs.at(-1).age,0);
assert.ok(Object.hasOwn(next.family.people,'resident-90'));assert.equal(validateTransition(state,next,policy),true);
for(const mode of ['supply','shelter','living']){
  const s=structuredClone(state);
  if(mode==='supply')for(const p of s.locations)p.supply=3;
  if(mode==='shelter')for(const p of s.locations)p.shelter=false;
  if(mode==='living'){
    for(let i=0;i<17;i++){const n=createNPC('warden',123+i,s,{name:`Live ${i}`});n.age=30;s.npcs.push(n);}
    ensureFamily(s);
  }
  const [n,e]=attempt(s,policy);assert.equal(n.npcs.length,s.npcs.length);assert.equal(e.filter(x=>x.type==='birth').length,0);
}
assert.deepEqual(attempt(state,policy),[next,events]);
const forward=structuredClone(state);forward.time=89*1440;forward.revision++;
const emitted=[];simulateWorld(forward,state.time,emitted,policy);
assert.ok(emitted.some(e=>e.type==='birth'));assert.equal(validateTransition(state,forward,policy),true);
console.log('PASS: archive-aware birth, default limit, family, resources, housing, living cap, transition, deterministic repeat and daily event forwarding');
