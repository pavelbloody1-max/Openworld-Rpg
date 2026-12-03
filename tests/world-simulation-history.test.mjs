import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolveDeath,inspectCompletion,retainedEstate,hasRetainedEstate} from '../dist/game/world-simulation-history.js';
import {emptyArchive,partitionNPCs,migrateHistoricalNPCs,restoreNPCs,validateArchive,birthCapacity} from '../dist/game/npc-archive.js';
import {legacyArchivePolicy,refreshHistoricalProjection} from '../dist/game/world-simulation-adapter.js';
import {npc,world,evidence} from './world-simulation-fixture.mjs';
const validateWorld=s=>{const ids=new Set(s.npcs.map(n=>n.id));return Object.entries(s.family.people).every(([i,p])=>ids.has(i)&&[p.mother,p.father,p.guardian].filter(Boolean).every(x=>ids.has(x)));};
for(const mode of [false,true])test(`migration in ${mode?'generation':'ordinary'} mode is lossless and idempotent`,()=>{
  const s=world([npc('a'),npc('b',true),npc('c')],mode), before=structuredClone(s);
  s.family.people.b.father='a';before.family.people.b.father='a';
  const {authority}=evidence(s),options={authority,validateWorld};
  const p=migrateHistoricalNPCs(s,emptyArchive(),options);
  assert.deepEqual(s,before);assert.equal(p.archive.records.length,2);assert.equal(p.state.succession===undefined,!mode);
  assert.deepEqual(restoreNPCs(p.active,p.archive),s.npcs);assert.equal(p.state.family.people.b.father,'a');
  const q=migrateHistoricalNPCs(JSON.parse(JSON.stringify(p.state)),JSON.parse(JSON.stringify(p.archive)),options);
  assert.deepEqual(q.archive,p.archive);assert.deepEqual(q.state,p.state);
});
test('ordinary missing evidence never fabricates date or cause',()=>{const s=world([npc('a')],false),p=partitionNPCs(s);assert.deepEqual(p.active,s.npcs);assert.equal(p.reviews[0].status,'INSUFFICIENT');assert.equal(p.reviews[0].fact,null);});
test('legacy death register alone provides day but not exact minute',()=>{const s=world([npc('a')]);const r=resolveDeath(s,s.npcs[0]);assert.equal(r.status,'PARTIAL');assert.deepEqual(r.fact,{day:100,time:null,cause:'old-age',eventId:null,revision:null});assert.equal(partitionNPCs(s).archive.records.length,0);});
test('unknown cause remains null despite text, exact death minute from event',()=>{const s=world([npc('a')],false);const f=evidence(s,{unknownCause:true});f.rows.get('death-a').event.text='dies in battle';const r=resolveDeath(s,s.npcs[0],f.authority);assert.equal(r.status,'PARTIAL');assert.equal(r.fact.cause,null);assert.equal(r.fact.time,99*1440);const p=partitionNPCs(s,emptyArchive(),f);assert.equal(p.archive.records[0].death.cause,null);});
test('an arbitrary boolean predicator cannot authorize cold move',()=>{const s=world([npc('a')]);assert.equal(partitionNPCs(s,emptyArchive(),{isFinalized:()=>true}).archive.records.length,0);});
for(const [name,mutate,expected] of [
 ['foreign journal',f=>f.rows.get('death-a').campaignId='other','CONFLICT'],
 ['future journal',f=>f.rows.get('death-a').event.time=999999,'CONFLICT'],
 ['wrong participant',f=>f.rows.get('death-a').event.actors=['b'],'CONFLICT'],
 ['unknown enum',f=>f.rows.get('death-a').event.cause='unknown','CONFLICT'],
 ['conflicting succession date',f=>f.rows.get('death-a').event.time=98*1440,'CONFLICT'],
 ['conflicting succession cause',f=>f.rows.get('death-a').event.cause='combat','CONFLICT'],
 ['pending family',f=>f.proofs.get('a').outcomes.family='pending','PENDING'],
 ['pending estate',f=>f.proofs.get('a').outcomes.estate='pending','PENDING'],
 ['pending household',f=>f.proofs.get('a').outcomes.household='pending','PENDING'],
 ['pending obligation',f=>f.proofs.get('a').outcomes.obligations='pending','PENDING'],
 ['fake proof',f=>f.proofs.get('a').campaignId='other','CONFLICT'],
 ['lost transaction',f=>f.transactions.clear(),'INSUFFICIENT'],
 ['transaction prepared only',f=>f.transactions.get('op-a').status='prepared','INSUFFICIENT'],
 ['extra missing event',f=>{f.proofs.get('a').eventIds.push('missing');f.transactions.get('op-a').eventIds.push('missing');},'CONFLICT'],
 ['duplicate event ids',f=>f.proofs.get('a').eventIds.push('death-a'),'CONFLICT'],
 ['second death event',f=>{const r=f.rows.get('death-a');f.authority.readDeathEvents=()=>[r,{...r,event:{...r.event,id:'another'}}];},'CONFLICT']
])test(`fail closed: ${name}`,()=>{const s=world([npc('a')]);const f=evidence(s);mutate(f);assert.equal(inspectCompletion(s,s.npcs[0],f.authority).status,expected);assert.equal(partitionNPCs(s,emptyArchive(),f).archive.records.length,0);});
test('estate, equipment and obligations remain attached to original owner, no duplication',()=>{const s=world([npc('a',false,{money:21,inventory:{food:3,gear:1},equipment:['gear']})]);s.obligations.push({id:'o',npc:'a',actorId:'b',status:'open'});const before=structuredClone(s),f=evidence(s);const p=partitionNPCs(s,emptyArchive(),f);assert.equal(p.reviews[0].status,'PENDING');assert.deepEqual(p.active,s.npcs);assert.deepEqual(s,before);assert.deepEqual(retainedEstate(s,s.npcs[0]),{npcId:'a',money:21,inventory:{food:3,gear:1},equipment:['gear'],obligationIds:['o']});assert.equal(hasRetainedEstate(retainedEstate(s,s.npcs[0])),true);});
test('orphan household stock prevents transfer',()=>{const s=world([npc('a')]);s.family.households.h={members:[],resources:{food:3,money:0}};const p=partitionNPCs(s,emptyArchive(),evidence(s));assert.equal(p.archive.records.length,0);assert.equal(p.reviews[0].status,'PENDING');});
test('v1 history restores and migrates; no old proof bypass',()=>{const s=world([npc('a'),npc('b',true)]);const old={version:1,records:[{npc:s.npcs[0],death:{day:100,cause:'old-age'},revision:7}],order:['a','b']};const split={...s,npcs:[s.npcs[1]]};assert.equal(validateArchive(old),true);assert.deepEqual(restoreNPCs(split.npcs,old),s.npcs);const p=migrateHistoricalNPCs(split,old,{...evidence(s),validateWorld});assert.equal(p.archive.version,2);assert.equal(p.archive.records.length,1);const q=migrateHistoricalNPCs(split,old,{validateWorld});assert.deepEqual(q.active,s.npcs);});
test('reordered active identities cannot silently change restored order',()=>{const s=world([npc('a'),npc('b',true),npc('c',true)]);const p=partitionNPCs(s,emptyArchive(),evidence(s));assert.throws(()=>restoreNPCs([...p.active].reverse(),p.archive),/order/);assert.throws(()=>restoreNPCs([p.active[0]],p.archive),/missing/);assert.deepEqual(restoreNPCs([...p.active,npc('d',true)],p.archive).map(n=>n.id),['a','b','c','d']);});
test('migration rejects broken family reference and does not mutate',()=>{const s=world([npc('a'),npc('b',true)]);s.family.people.b.father='missing';const before=structuredClone(s);assert.throws(()=>migrateHistoricalNPCs(s,emptyArchive(),{...evidence(s),validateWorld}),/invalid full world/);assert.deepEqual(s,before);});
test('derived relationship updates allowed and retained, objective facts remain immutable',()=>{const s=world([npc('a',false,{relation:0,met:false,emotion:'sad',reputation:{hero:0}}),npc('b',true)]);const f=evidence(s),p=partitionNPCs(s,emptyArchive(),f),policy=legacyArchivePolicy(p.archive,f);s.npcs[0].relation=12;s.npcs[0].reputation={hero:12,family:1};s.npcs[0].met=true;s.npcs[0].emotion='calm';assert.equal(policy.canBirth(s,'new'),true);const a=refreshHistoricalProjection(s,p.archive,f);assert.deepEqual(a.records[0].npc,s.npcs[0]);s.npcs[0].age++;assert.throws(()=>policy.canBirth(s,'new'),/changed/);});
test('120 committed archived records do not block birth; absent proof still counts',()=>{const s=world([...Array.from({length:120},(_,i)=>npc('old-'+i)),npc('live',true)],false);const f=evidence(s),p=partitionNPCs(s,emptyArchive(),f);assert.equal(p.archive.records.length,120);assert.equal(birthCapacity(p.active,p.archive,'new',0,{state:s,...f}),true);assert.equal(birthCapacity(p.active,p.archive,'new'),false);assert.equal(legacyArchivePolicy(p.archive,f).canBirth(s,'new'),true);assert.throws(()=>legacyArchivePolicy(p.archive).canBirth(s,'new'),/proof/);assert.equal(legacyArchivePolicy(p.archive,f).canBirth(s,'old-3'),false);});
test('no stale proof accepted after archive on restored state',()=>{const s=world([npc('a'),npc('b',true)]);const f=evidence(s),p=partitionNPCs(s,emptyArchive(),f);f.transactions.clear();assert.throws(()=>partitionNPCs({...s,npcs:p.active},p.archive,f),/proof/);});
test('later estate completion can bind original death and a separate committed settlement',()=>{const s=world([npc('a')]),f=evidence(s);s.revision++;const p=f.proofs.get('a');Object.assign(p,{deathOperationId:'op-a',deathRevision:7,deathEventId:'death-a',operationId:'settle-a',expectedRevision:7,revision:8,eventIds:['inheritance-a']});f.transactions.set('settle-a',{campaignId:s.id,operationId:'settle-a',revision:8,status:'committed',eventIds:['inheritance-a']});f.rows.set('inheritance-a',{campaignId:s.id,revision:8,event:{id:'inheritance-a',type:'inheritance',time:s.time,actors:['a']}});assert.equal(inspectCompletion(s,s.npcs[0],f.authority).status,'COMPLETE');const r=partitionNPCs(s,emptyArchive(),f);assert.equal(r.archive.records.length,1);assert.equal(r.archive.records[0].proof.deathRevision,7);assert.equal(r.archive.records[0].proof.revision,8);f.transactions.delete('op-a');assert.equal(inspectCompletion(s,s.npcs[0],f.authority).status,'INSUFFICIENT');});
test('v2 migration with lost proof fails rather than silently dropping historical evidence',()=>{const s=world([npc('a')]),f=evidence(s),p=partitionNPCs(s,emptyArchive(),f);const before=structuredClone(p);f.transactions.clear();assert.throws(()=>migrateHistoricalNPCs({...s,npcs:p.active},p.archive,{...f,validateWorld}),/proof/);assert.deepEqual(p,before);});
