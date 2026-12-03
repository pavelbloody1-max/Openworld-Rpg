import {test} from 'node:test';
import assert from 'node:assert/strict';
import {diagnoseBirth} from '../dist/game/world-simulation-demography.js';
import {emptyArchive} from '../dist/game/npc-archive.js';
import {legacyArchivePolicy} from '../dist/game/world-simulation-adapter.js';
import {npc,world} from './world-simulation-fixture.mjs';
const deps={hasShelter:(s,p)=>p.shelter,isAdult:n=>n.age>=18};
function fixture(){const s=world([npc('a',true)],false);s.npcs[0].location='p';s.locations=[{id:'p',supply:7,tension:0,shelter:true}];return s;}
const diagnose=(s,day=90,options={})=>diagnoseBirth(s,day,{...deps,...options});
test('eligible settlement and no mutation or RNG change',()=>{const s=fixture();s.rng=123;const before=structuredClone(s),r=diagnose(s);assert.deepEqual(r.reasons,[]);assert.deepEqual(r.eligibleLocations.map(x=>x.id),['p']);assert.deepEqual(s,before);});
for(const [name,mutate,reason] of [['resources',s=>s.locations[0].supply=3,'resources'],['tension',s=>s.locations[0].tension=5,'tension'],['shelter',s=>s.locations[0].shelter=false,'shelter'],['adult',s=>s.npcs[0].age=17,'no-adult'],['settlement cap',s=>s.npcs.push(...Array.from({length:4},(_,i)=>npc('n-'+i,true,{location:'p'}))),'settlement-limit'],['recent dead birth',s=>s.npcs.push(npc('old',false,{birth:{day:89,location:'p'}})),'settlement-birth-interval']])test('diagnostic settlement '+name,()=>{const s=fixture();mutate(s);const r=diagnose(s);assert.deepEqual(r.reasons,['no-eligible-settlement']);assert.ok(r.settlements[0].reasons.includes(reason));assert.equal(r.eligibleLocations.length,0);});
test('scheduled day, living limit, ID conflict and unresolved record budget',()=>{const s=fixture();assert.ok(diagnose(s,89).reasons.includes('interval'));s.npcs.push(...Array.from({length:19},(_,i)=>npc('n-'+i,true)));assert.ok(diagnose(s).reasons.includes('living-limit'));const t=fixture();t.npcs.push(npc('resident-90'));assert.ok(diagnose(t).reasons.includes('identifier-conflict'));const q=fixture();q.npcs.push(...Array.from({length:99},(_,i)=>npc('old-'+i)));assert.ok(diagnose(q).reasons.includes('record-budget'));assert.ok(diagnose(q,90,{policy:legacyArchivePolicy(emptyArchive())}).reasons.includes('record-budget'));});
test('untrusted injected policy refused',()=>assert.throws(()=>diagnose(fixture(),90,{policy:{canBirth:()=>true}}),/untrusted/));
