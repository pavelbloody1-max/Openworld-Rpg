import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyArchive,partitionNPCs,restoreNPCs} from '../dist/game/npc-archive.js';
import {legacyArchivePolicy} from '../dist/game/world-simulation-adapter.js';
const resident=(id,alive=false)=>({id,name:id,alive,age:alive?30:80,hp:alive?50:0,location:'place-0',money:0,inventory:{}});
function fixture(historical=120,living=1){
  const npcs=[...Array.from({length:historical},(_,i)=>resident('old-'+i)),...Array.from({length:living},(_,i)=>resident('live-'+i,true))];
  const state={time:144000,revision:7,hero:{id:'hero'},npcs,succession:{anchorId:'hero',deaths:Object.fromEntries(npcs.filter(n=>!n.alive).map(n=>[n.id,{day:100,cause:'old-age'}]))},family:{people:Object.fromEntries(npcs.map(n=>[n.id,{guardian:null}])),unions:[],households:{},bonds:{}},obligations:[]};
  const part=partitionNPCs(state,emptyArchive(),{isFinalized:()=>true});
  return {state:{...state,npcs:restoreNPCs(part.active,part.archive)},archive:part.archive};
}
test('120 verified historical records exempt from budget, not from identity lookup',()=>{const {state,archive}=fixture();const p=legacyArchivePolicy(archive);assert.equal(p.populationBudget(state,100),true);assert.equal(p.canBirth(state,'resident-101',1),true);assert.equal(p.canBirth(state,'old-10',1),false);});
test('new active NPC counts immediately',()=>{const {state,archive}=fixture(120,19);const p=legacyArchivePolicy(archive);assert.equal(p.canBirth(state,'new',0),true);state.npcs.push(resident('new',true));assert.equal(p.canBirth(state,'another',0),false);});
test('unarchived dead records still occupy budget',()=>{const {state,archive}=fixture();const p=legacyArchivePolicy(archive);state.npcs.push(...Array.from({length:98},(_,i)=>resident('pending-'+i)));assert.equal(p.canBirth(state,'new',1),false);assert.equal(p.populationBudget(state,100),true);state.npcs.push(resident('extra'),resident('overflow'));assert.equal(p.populationBudget(state,100),false);});
for(const [name,mutate] of Object.entries({'missing':s=>s.npcs.shift(),'resurrected':s=>{s.npcs[0].alive=true;s.npcs[0].hp=50;},'asset change':s=>s.npcs[0].money=4,'changed death':s=>s.succession.deaths['old-0'].day=99,'duplicate':s=>s.npcs.push(s.npcs[0]),'age change':s=>s.npcs[0].age++}))test('reject '+name,()=>{const {state,archive}=fixture(2);const p=legacyArchivePolicy(archive);mutate(state);assert.throws(()=>p.canBirth(state,'new',0));});
test('policy does not share mutable archive references',()=>{const {state,archive}=fixture(2);const p=legacyArchivePolicy(archive);archive.records[0].npc.age=91;assert.equal(p.canBirth(state,'new',0),true);});
test('archive JSON restoration preserves decisions',()=>{const {state,archive}=fixture();const p=legacyArchivePolicy(JSON.parse(JSON.stringify(archive)));assert.equal(p.canBirth(state,'new',0),true);});
test('invalid limits and reservations are rejected',()=>{const {state,archive}=fixture(0);const p=legacyArchivePolicy(archive);assert.throws(()=>p.canBirth(state,'new',-1));assert.throws(()=>p.populationBudget(state,Infinity));});
