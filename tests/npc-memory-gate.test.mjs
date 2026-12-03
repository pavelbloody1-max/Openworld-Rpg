import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createNPCMemory,legacyMemoryProposals} from '../dist/game/npc-memory.js';
const ids=new Set(['a','b','c','historical','x'.repeat(80)]);
const deps={exists:x=>ids.has(x),now:()=>500*525600,authorize:op=>op.action==='record'||(op.from==='a'&&op.to==='b'&&op.record.scope==='family'&&op.received.source.ref==='grant')};
const base={opId:'opaque-1',owner:'a',kind:'episode',text:'Тайна 🦊',eventId:'e1',eventTime:1,learnedAt:2,source:{type:'observed',ref:'evidence'},participants:['a','b']};
const invalid=f=>assert.throws(f,/NPC_MEMORY_INVALID/);
const clone=x=>JSON.parse(JSON.stringify(x));
const roundtrip=m=>{const s=m.serialize(),r=createNPCMemory(deps,clone(s));assert.deepEqual(r.serialize(),s);assert.equal(r.check(),true);assert.equal(JSON.stringify(r.serialize()),JSON.stringify(s));return r;};
const sparse=()=>{const a=Array(3);a[2]='b';return a;};
test('participants: holes, undefined, null, unknown IDs rejected atomically; empty and duplicates roundtrip',()=>{
 const m=createNPCMemory(deps);m.register(base);const before=m.serialize(),rev=m.revision('a');
 for(const participants of [Array(1),sparse(),[undefined],[null],['unknown'],Object.assign(Array(1),{every:()=>true})]){invalid(()=>m.register({...base,opId:'bad',participants}));assert.deepEqual(m.serialize(),before);assert.equal(m.revision('a'),rev);}
 for(const [i,participants] of [[],['b','a','b'],['x'.repeat(80),'historical']].entries()){const mid=m.register({...base,opId:'valid'+i,participants});assert.deepEqual(m.bind('a').get(mid).participants,[...new Set(participants)].sort());roundtrip(m);}
});
test('sceneParticipants validation applies to all query methods',()=>{
 const m=createNPCMemory(deps);m.register(base);const v=m.bind('a'),before=m.serialize();
 for(const sceneParticipants of [Array(1),sparse(),[undefined],[null],Object.assign(Array(1),{every:()=>true})])for(const method of ['search','context','summary','recent','promises'])invalid(()=>v[method]({sceneParticipants}));
 assert.deepEqual(v.search({sceneParticipants:['b','b']}),v.search({sceneParticipants:['b']}));assert.deepEqual(m.serialize(),before);
});
test('legacy sparse arrays rejected before callbacks; exact frozen batch repeat and conflict',()=>{
 const options={asOf:100,prefix:'batch-1',resolveActor:x=>x==='old'?'historical':null};const old={owner:'a',memories:[{id:'m1',text:'История',time:4,actorId:'old'}],knowledge:[{id:'k1',text:'Знание'}]};
 for(const key of ['memories','knowledge'])for(const value of [Array(1),Object.assign(Array(2),{1:old[key][0]}),[undefined],[null]])invalid(()=>legacyMemoryProposals({...old,[key]:value},options));
 const m=createNPCMemory(deps),p=legacyMemoryProposals(old,options);for(const x of p)m.migrate(x);const before=m.serialize();
 const reordered={knowledge:old.knowledge.map(x=>Object.fromEntries(Object.entries(x).reverse())),memories:old.memories.map(x=>Object.fromEntries(Object.entries(x).reverse())),owner:'a'};for(const x of legacyMemoryProposals(reordered,options))m.migrate(x);assert.deepEqual(m.serialize(),before);
 invalid(()=>m.migrate({...p[0],text:'changed'}));assert.deepEqual(m.serialize(),before);const r=roundtrip(m);assert.equal(r.bind('a').get('nm:batch-1:memory:0').learnedAt,4);assert.deepEqual(r.bind('a').get('nm:batch-1:memory:0').participants,['historical']);assert.equal(r.bind('a').get('nm:batch-1:knowledge:0').learnedAtKnown,false);assert.equal(before.records[0].source.ref,'m1');assert.equal(before.records[1].source.ref,'k1');
});
test('corrupt snapshots including holes, noncanonical participants and text pool rejected',()=>{
 const m=createNPCMemory(deps);m.register(base);m.register({...base,opId:'opaque-2',text:'Second',related:'nm:opaque-1',relation:'confirms'});const s=m.serialize();
 for(const corrupt of [x=>delete x.records[0],x=>delete x.texts[0],x=>delete x.records[0].participants[0],x=>x.records[0].participants=[null],x=>x.records[0].participants=[undefined],x=>x.records[0].participants=['b','b'],x=>x.records[0].participants=['unknown'],x=>x.texts[1]=x.texts[0],x=>x.records[1].id=x.records[0].id,x=>x.records[1].related='nm:unknown',x=>x.records[1].learnedAt=0,x=>x.records[1].text=100]){const bad=structuredClone(s);corrupt(bad);invalid(()=>createNPCMemory(deps,bad));}roundtrip(m);
});
test('owner-only views, unauthorized transfer, summary revision and history after restore',()=>{
 const m=createNPCMemory(deps);const secret=m.register(base);const outsider=m.bind('c'),baseline=outsider.summary();const family=m.register({...base,opId:'opaque-2',scope:'family',text:'Семья'});const grant={opId:'opaque-3',from:'a',to:'b',memoryId:family,learnedAt:3,type:'family',ref:'grant'};const before=m.serialize();invalid(()=>m.transfer({...grant,memoryId:secret}));invalid(()=>m.transfer({...grant,to:'c'}));assert.deepEqual(m.serialize(),before);const delivered=m.transfer(grant);assert.equal(m.transfer(grant),delivered);const n=roundtrip(m);
 for(const db of [m,n]){const v=db.bind('c');assert.equal(v.get(secret),v.get('nm:missing'));assert.equal(v.canRead(secret),false);assert.deepEqual(v.search({eventId:'e1'}),[]);assert.deepEqual(v.context({keywords:'Тайна'}),[]);assert.deepEqual(v.summary(),baseline);assert.equal(db.bind('b').get(secret),null);const x=db.bind('b').get(delivered);assert.equal(x.source.ref,undefined);assert.equal(x.transferFrom,undefined);assert.equal(x.opId,undefined);assert.equal(x.text,'Семья');assert.equal(db.bind('b').get(delivered,2),null);}
});
test('fixed-seed valid and malformed writes preserve JSON invariant and revision',()=>{
 let seed=0x6d2b79f5;const rng=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed;};const m=createNPCMemory(deps);
 for(let i=0;i<250;i++){const participants=Array.from({length:rng()%7},()=>['a','b','c','historical'][rng()%4]);const raw={...base,opId:'g'+i,participants,learnedAt:i+2,confidence:(rng()%100)/100,significance:rng()%101,text:'Unicode 🦊 '+i};const snapshot=m.serialize();if(rng()%3===0){raw.participants=Array(1);invalid(()=>m.register(raw));assert.deepEqual(m.serialize(),snapshot);}else{const rev=m.revision('a'),mid=m.register(raw,rev);assert.equal(m.register(raw,rev),mid);assert.equal(m.revision('a'),rev+1);}roundtrip(m);}
});
test('canonical zero and caller array iterator do not poison a valid snapshot',()=>{
 const m=createNPCMemory(deps),participants=['b'];participants[Symbol.iterator]=function*(){yield undefined;};const mid=m.register({...base,participants,eventTime:-0,learnedAt:-0,confidence:-0,significance:-0});const r=m.bind('a').get(mid);assert.deepEqual(r.participants,['b']);assert.equal(Object.is(r.learnedAt,-0),false);assert.equal(Object.is(r.confidence,-0),false);roundtrip(m);
});
test('correction timestamps out of insertion order, ties and historical cutoffs survive restore',()=>{
 const m=createNPCMemory(deps),mid=m.register({...base,subject:'subject'}),v=m.bind('a');
 const update=(opId,learnedAt,relation)=>m.register({...base,opId,learnedAt,subject:'subject',related:mid,relation});
 update('later',100,'confirms');update('earlier',10,'refutes');update('same-time',100,'supersedes');update('middle',50,'clarifies');
 for(const db of [m,roundtrip(m)])for(const [at,status] of [[2,'active'],[10,'refuted'],[49,'refuted'],[50,'clarified'],[99,'clarified'],[100,'outdated']])assert.equal(db.bind('a').get(mid,at).effectiveStatus,status);
});
test('legacy batch identity is an external lease: reordered conflicting batch and new-prefix duplicate risk',()=>{
 const m=createNPCMemory(deps),old={owner:'a',memories:[{id:'m1',text:'Первое',time:4},{id:'m2',text:'Второе',time:5}]},opts={asOf:100,prefix:'stable-batch',resolveActor:()=>null};const proposals=legacyMemoryProposals(old,opts);for(const p of proposals)m.migrate(p);const before=m.serialize();const reversed=legacyMemoryProposals({...old,memories:[...old.memories].reverse()},opts);invalid(()=>m.migrate(reversed[0]));assert.deepEqual(m.serialize(),before);for(const p of legacyMemoryProposals(old,{...opts,prefix:'different-batch'}))m.migrate(p);assert.equal(m.revision('a'),4); // the orchestrator must forbid a second receipt for the same source snapshot
 const authored=m.migrate({opId:'explicit-author',owner:'a',author:'historical',learnedAt:100,learnedAtKnown:false,text:'Запись',sourceRef:'original'});assert.equal(roundtrip(m).bind('a').get(authored).author,'historical');
});
test('registry identifiers remain references independent of mutable profile and active state',()=>{
 const active=new Map([['registry-1',{name:'Old',place:'A'}],['registry-2',{name:'Child',place:'A'}]]),historic=new Map(),d={...deps,exists:id=>active.has(id)||historic.has(id)};const m=createNPCMemory(d),mid=m.register({...base,owner:'registry-1',author:'registry-1',participants:['registry-2'],source:{type:'observed',actor:'registry-1'}});active.set('registry-1',{name:'New',place:'B',age:90});historic.set('registry-1',active.get('registry-1'));active.delete('registry-1');const n=createNPCMemory(d,clone(m.serialize()));assert.equal(n.bind('registry-1').get(mid).author,'registry-1');assert.equal(n.bind('registry-2').get(mid),null);assert.deepEqual(n.bind('registry-2').search(),[]);assert.equal(n.check(),true);
});
