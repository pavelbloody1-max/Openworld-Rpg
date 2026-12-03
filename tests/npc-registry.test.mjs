import test from 'node:test';
import assert from 'node:assert/strict';
import {createNPCRegistry,baselineNPCSnapshot} from '../dist/game/npc-registry.js';
const reason=(kind='event')=>({kind,eventId:'event-1'});
const deps=(overrides={})=>({validate:()=>true,isReserved:()=>false,...overrides});
const make=(overrides={})=>createNPCRegistry(deps(overrides));
const input=(operationId='op-1',profile={name:'Мира'},extra={})=>({operationId,profile,reason:reason(),...extra});
const update=(id,patch,extra={})=>({operationId:'edit-1',id,expectedRevision:0,patch,reason:reason(),...extra});
const code=(f,c)=>assert.throws(f,e=>e.code===c);
const seeded=(profile={name:'Мира'},overrides={})=>{const r=make(overrides);const {id}=r.register(input('op-1',profile));return {r,id};};
const external=[{id:'npc-0',profile:{name:'Ивар Ветреный',surname:'Ветреный',occupation:'merchant',race:'Человек'},locationId:'place-0',age:26}];
test('01 empty registry',()=>{const r=make();assert.deepEqual(r.serialize(),{version:1,next:1,records:[],operations:[]});assert.equal(r.validate(),true);});
test('02 register and keep unknown fields absent',()=>{const {r,id}=seeded();assert.equal(id,'registry-1');assert.deepEqual(r.get(id).profile,{name:'Мира'});});
test('03 malformed profile and unknown foreign fields',()=>{const r=make();for(const p of [{},{name:'Мира',hp:50},{name:'Мира',nameExtra:'x'}])assert.throws(()=>r.register(input('x',p)));assert.equal(r.serialize().records.length,0);});
test('04 invalid types, nulls and sparse lists',()=>{const r=make();for(const p of [{name:3},{name:'Мира',goals:[null]},{name:'Мира',aliases:Array(1)},{name:'Мира',race:null}])assert.throws(()=>r.register(input('x',p)));assert.throws(()=>r.register(input('x',{name:'Мира'},{significance:null})));});
test('05 invalid operation IDs and invalid requested ID',()=>{const r=make();for(const id of ['','../x','x y','a'.repeat(81)])code(()=>r.register(input(id)),'INVALID_OPERATION_ID');assert.throws(()=>r.register({...input(),id:'hero'}));});
test('06 lookup, exists, defensive copies',()=>{const {r,id}=seeded();assert.equal(r.has(id),true);assert.equal(r.get('missing'),null);r.get(id).profile.name='X';assert.equal(r.get(id).profile.name,'Мира');});
test('07 search name',()=>{const {r,id}=seeded();assert.equal(r.searchAdmin({name:'  МИРА '})[0].id,id);});
test('08 surname and full name',()=>{const {r,id}=seeded({name:'Мира',surname:'Рун'});assert.equal(r.searchAdmin({surname:'рун',name:'Мира Рун'})[0].id,id);});
test('09 nickname and alias',()=>{const {r,id}=seeded({name:'Мира',nicknames:['Лис'],aliases:['Ночной ветер']});assert.equal(r.searchAdmin({nickname:'лис'})[0].id,id);assert.equal(r.searchAdmin({alias:'ночной ветер'})[0].id,id);});
test('10 Cyrillic and Unicode normalization',()=>{const {r,id}=seeded({name:'Ёлка',aliases:['Café','Ａｌｆａ']});assert.equal(r.searchAdmin({name:'ЁЛКА'})[0].id,id);assert.equal(r.searchAdmin({alias:'Cafe\u0301'})[0].id,id);assert.equal(r.searchAdmin({alias:'alfa'})[0].id,id);});
test('11 homonyms require review and retain separate IDs',()=>{const {r,id}=seeded();code(()=>r.register(input('op-2')),'DUPLICATE_REVIEW');const other=r.register(input('op-2',{name:'Мира'},{distinctFrom:[id]}));assert.notEqual(other.id,id);assert.equal(r.searchAdmin({name:'Мира'}).length,2);});
test('12 duplicate reasons: stable role, location and social identity',()=>{const r=make();const p={name:'Ивар',occupation:'Трактирщик',roleKey:'inn-1',factionId:'guild'};const {id}=r.register(input('op-1',p,{locationId:'place-0'}));const found=r.findDuplicates({profile:{...p,name:'Иван'},locationId:'place-0'});assert.deepEqual(found,[{id,reasons:['factionId','occupation-location','role'],kind:'possible'}]);assert.equal(r.findDuplicates({id})[0].kind,'exact');});
test('13 candidate decisions cannot be stale or invented',()=>{const {r,id}=seeded();const b=r.serialize();code(()=>r.register(input('op-2',{name:'Мира'},{distinctFrom:[id,'unknown']})),'DUPLICATE_REVIEW');assert.deepEqual(r.serialize(),b);});
test('14 idempotent canonical registration and immutable receipt',()=>{const r=make();const a=r.register(input('op-1',{name:'Мира',race:'Лиса'}));r.update(update(a.id,{name:'Лира'}));assert.deepEqual(r.register(input('op-1',{race:'Лиса',name:'Мира'})),a);assert.equal(r.serialize().records.length,1);});
test('15 conflict across content and operation types',()=>{const {r,id}=seeded();code(()=>r.register(input('op-1',{name:'Лира'})),'OPERATION_CONFLICT');code(()=>r.update(update(id,{name:'Лира'},{operationId:'op-1'})),'OPERATION_CONFLICT');});
test('16 rename retains ID and replaces index',()=>{const {r,id}=seeded();r.update(update(id,{name:'Лира'}));assert.equal(r.get(id).profile.name,'Лира');assert.equal(r.searchAdmin({name:'Мира'}).length,0);assert.equal(r.searchAdmin({name:'Лира'})[0].id,id);});
test('17 occupation change retains ID',()=>{const {r,id}=seeded({name:'Мира',occupation:'Кузнец'});r.update(update(id,{occupation:'Купец'},{reason:reason('profession')}));assert.equal(r.searchAdmin({occupation:'Купец'})[0].id,id);});
test('18 current location from world, not duplicate profile state',()=>{let loc='place-0';const {r,id}=seeded({name:'Мира'},{getContext:()=>({locationId:loc})});loc='place-1';r.refresh();assert.equal(r.searchAdmin({locationId:'place-1'})[0].id,id);assert.equal(r.searchAdmin({locationId:'place-0'}).length,0);assert.equal(r.serialize().records[0].profile.locationId,undefined);});
test('19 significance promotion',()=>{const {r,id}=seeded();assert.deepEqual(r.update(update(id,{}, {significance:3})),{id,revision:1});assert.equal(r.searchAdmin({significance:3})[0].id,id);});
test('20 promotion and demotion preserve biography and goals',()=>{const {r,id}=seeded({name:'Мира',biography:'Родилась в лесу',goals:['Стать лекарем']});const p=r.get(id).profile;r.update(update(id,{}, {significance:3}));r.update(update(id,{}, {operationId:'edit-2',expectedRevision:1,significance:1}));assert.deepEqual(r.get(id).profile,p);});
test('21 discovery fills unknown but does not overwrite known fields',()=>{const {r,id}=seeded();r.update(update(id,{race:'Лиса'},{reason:reason('discovery')}));code(()=>r.update(update(id,{name:'Лира'},{operationId:'edit-2',expectedRevision:1,reason:reason('discovery')})),'KNOWN_FIELD');});
test('22 identity protection and documented correction',()=>{const {r,id}=seeded({name:'Мира',race:'Лиса'});code(()=>r.update(update(id,{race:'Человек'})),'IMMUTABLE_FIELD');r.update(update(id,{race:'Человек'},{reason:reason('correction')}));assert.equal(r.get(id).profile.race,'Человек');});
test('23 stale revision and update retry',()=>{const {r,id}=seeded();const p=update(id,{name:'Лира'});assert.deepEqual(r.update(p),r.update(p));code(()=>r.update(update(id,{name:'Тая'},{operationId:'edit-2'})),'STALE_REVISION');});
test('24 personality change requires external evidence validation',()=>{const {r,id}=seeded({name:'Мира',traits:['Осторожность']},{validate:({kind,input})=>kind!=='update'||input.reason.kind==='personality'});code(()=>r.update(update(id,{traits:['Решимость']})),'WORLD_REJECTED');r.update(update(id,{traits:['Решимость']},{reason:reason('personality')}));assert.deepEqual(r.get(id).profile.traits,['Решимость']);});
test('25 goals evolve',()=>{const {r,id}=seeded({name:'Мира',goals:['Учиться']});r.update(update(id,{goals:['Открыть школу']}));assert.deepEqual(r.get(id).profile.goals,['Открыть школу']);});
test('26 biography facts append, no silent rewrite',()=>{const {r,id}=seeded({name:'Мира',biography:'Старый факт',biographyFacts:['А']});code(()=>r.update(update(id,{biography:'Новый факт'})),'BIOGRAPHY_REWRITE');code(()=>r.update(update(id,{biographyFacts:['Б']})),'BIOGRAPHY_REWRITE');r.update(update(id,{biographyFacts:['А','Б']}));assert.deepEqual(r.get(id).profile.biographyFacts,['А','Б']);});
test('27 deny by default, no secret search side channel in results',()=>{const {r,id}=seeded({name:'Мира',race:'Лиса',occupation:'Шпион'});assert.equal(r.getVisible(id),null);assert.deepEqual(r.search({occupation:'Шпион'}),[]);});
test('28 field-level visibility and protected filtering',()=>{const {r,id}=seeded({name:'Мира',occupation:'Шпион',aliases:['Сова']},{canRead:({field,context})=>['id','name'].includes(field)||context==='authorized'});assert.deepEqual(r.getVisible(id),{id,profile:{name:'Мира'}});assert.deepEqual(r.search({occupation:'Шпион'}),[]);assert.deepEqual(r.search({alias:'Сова'}),[]);assert.equal(r.search({occupation:'Шпион'},{context:'authorized'})[0].id,id);});
test('29 attach existing character without storing source profile',()=>{const r=make({listExisting:()=>external});assert.equal(r.get('npc-0').profile.name,'Ивар Ветреный');assert.equal(r.searchAdmin({name:'Ивар'})[0].id,'npc-0');r.attach({operationId:'attach-1',id:'npc-0',reason:reason()});assert.deepEqual(r.serialize().records[0].profile,{});r.update(update('npc-0',{nicknames:['Ветер']}));assert.equal(r.get('npc-0').profile.name,'Ивар Ветреный');assert.equal(r.searchAdmin({nickname:'Ветер'})[0].id,'npc-0');});
test('30 preserve baseline IDs, skip reserved native IDs',()=>{const r=make({listExisting:()=>[...external,{id:'hero',profile:{name:'Герой'}},{id:'resident-90',profile:{name:'Ребёнок'}}],isReserved:id=>id==='registry-1'});assert.equal(r.register(input()).id,'registry-2');for(const id of ['hero','resident-90','npc-0'])assert.equal(r.has(id),true);assert.equal(r.validate(),true);});
test('31 missing dependency fails closed',()=>{const r=createNPCRegistry();code(()=>r.register(input()),'MISSING_DEPENDENCY');const s=createNPCRegistry({validate:()=>true});code(()=>s.register(input()),'MISSING_DEPENDENCY');});
test('32 errors are atomic incl reference validation',()=>{const r=make({validate:()=>false});const b=r.serialize();code(()=>r.register(input('op-1',{name:'Мира',factionId:'missing'})),'WORLD_REJECTED');assert.deepEqual(r.serialize(),b);});
test('33 JSON serialization and isolated snapshots',()=>{const {r,id}=seeded();const s=JSON.parse(JSON.stringify(r.serialize()));s.records[0].profile.name='X';assert.equal(r.get(id).profile.name,'Мира');});
test('34 restore and repeated restoration',()=>{const {r,id}=seeded();r.update(update(id,{eyes:'Синие'}));const s=r.serialize();const restored=createNPCRegistry(deps(),JSON.parse(JSON.stringify(s)));assert.deepEqual(restored.serialize(),s);assert.deepEqual(createNPCRegistry(deps(),restored.serialize()).serialize(),s);});
test('35 idempotence survives restore',()=>{const {r,id}=seeded();const p=update(id,{eyes:'Синие'});const receipt=r.update(p);const restored=createNPCRegistry(deps(),r.serialize());assert.deepEqual(restored.register(input()),{id,revision:0});assert.deepEqual(restored.update(p),receipt);});
test('36 corrupt snapshots, duplicated receipt, conflicting IDs',()=>{const {r}=seeded();for(const mutate of [s=>s.records[0].profile.name='X',s=>s.next=99,s=>s.operations.push(s.operations[0]),s=>s.records.push(s.records[0]),s=>s.operations[0].result.revision=99,s=>s.version=2]){const s=r.serialize();mutate(s);assert.throws(()=>createNPCRegistry(deps(),s));}code(()=>createNPCRegistry(deps({isReserved:()=>true}),r.serialize()),'ID_RESERVED');});
test('37 rebuilt indexes and no stale aliases',()=>{const {r,id}=seeded({name:'Мира',aliases:['Лиса']});r.update(update(id,{aliases:['Ветер']}));const restored=createNPCRegistry(deps(),r.serialize());assert.equal(restored.searchAdmin({alias:'Лиса'}).length,0);assert.equal(restored.searchAdmin({alias:'Ветер'})[0].id,id);});
test('38 byte-identical deterministic operations',()=>{const run=()=>{const r=make();for(let i=0;i<30;i++)r.register(input('op-'+i,{name:'Персонаж '+i}));return JSON.stringify(r.serialize());};assert.equal(run(),run());});
test('39 stable sorted and limited results',()=>{const r=make();for(let i=0;i<15;i++)r.register(input('op-'+i,{name:'NPC '+i,occupation:'Мастер'}));const ids=r.searchAdmin({occupation:'Мастер'},{limit:5}).map(x=>x.id);assert.deepEqual(ids,['registry-1','registry-10','registry-11','registry-12','registry-13']);assert.throws(()=>r.searchAdmin({occupation:'Мастер'},{limit:101}));});
for(const n of [100,1000,10000])test('load '+n+' NPC',()=>{const r=make();for(let i=0;i<n;i++)r.register(input('op-'+i,{name:'NPC '+i}));assert.equal(r.serialize().records.length,n);assert.equal(r.searchAdmin({name:'NPC '+(n-1)})[0].id,'registry-'+n);assert.equal(r.validate(),true);});
test('43 baseline shape: family, hero shadow, lineage and child',()=>{const state={npcs:[{id:'npc-0',name:'Ивар Ветреный',role:'merchant',location:'place-0',age:26},{id:'resident-90',name:'Ребёнок',birth:{day:90},age:0},{id:'hero',name:'Герой',age:27}],hero:{id:'hero',name:'Герой',age:28,occupation:'Маг'},family:{people:{'npc-0':{profile:{surname:'Ветреный',race:'Человек',appearance:'Шрам'}}}},lineage:[{profile:{id:'heir-1',name:'Прошлый герой',age:50}}]};const before=JSON.stringify(state);const snap=baselineNPCSnapshot(state);assert.equal(snap.length,4);assert.equal(snap.find(x=>x.id==='hero').age,28);assert.equal(snap.find(x=>x.id==='resident-90').birthDay,90);assert.equal(snap.find(x=>x.id==='npc-0').profile.race,'Человек');assert.equal(JSON.stringify(state),before);});
test('44 external owned field cannot be rewritten; refresh reads authority',()=>{let source=external;const r=make({listExisting:()=>source});r.attach({operationId:'attach-1',id:'npc-0',reason:reason()});code(()=>r.update(update('npc-0',{name:'X'})),'EXTERNAL_FIELD');source=[{...source[0],profile:{...source[0].profile,name:'Ивар Новый'},locationId:'place-1',age:27}];r.refresh();assert.equal(r.get('npc-0').age,27);assert.equal(r.searchAdmin({locationId:'place-1'})[0].id,'npc-0');assert.deepEqual(r.serialize().records[0].profile,{});});
test('45 refresh is atomic on external collision or unavailable attachment',()=>{let source=external;const r=make({listExisting:()=>source});r.attach({operationId:'a',id:'npc-0',reason:reason()});source=[];code(()=>r.refresh(),'EXTERNAL_UNAVAILABLE');assert.equal(r.has('npc-0'),true);source=[...external,...external];code(()=>r.refresh(),'EXTERNAL_ID_CONFLICT');assert.equal(r.has('npc-0'),true);});
test('46 native/external ownership collision is rejected',()=>{let source=[];const {r,id}=seeded({name:'Мира'},{listExisting:()=>source});source=[{id,profile:{name:'Other'}}];code(()=>r.refresh(),'OWNERSHIP_CONFLICT');assert.equal(r.get(id).profile.name,'Мира');});
test('47 untrusted dependency result and reserved ID exhaustion',()=>{const r=make({isReserved:()=>undefined});code(()=>r.register(input()),'INVALID_DEPENDENCY_RESULT');assert.equal(r.serialize().next,1);const blocked=make({isReserved:()=>true});code(()=>blocked.register(input()),'ID_EXHAUSTED');assert.equal(blocked.serialize().next,1);});
test('48 attached supplemental fields survive restore and not copied source',()=>{const d=deps({listExisting:()=>external});const r=createNPCRegistry(d);r.attach({operationId:'a',id:'npc-0',reason:reason()});r.update(update('npc-0',{aliases:['Ветер']}));const s=r.serialize();const restored=createNPCRegistry(d,s);assert.equal(restored.searchAdmin({alias:'Ветер'})[0].id,'npc-0');assert.deepEqual(restored.serialize(),s);});
test('49 initial age stays a proposal only, actual age owned by lifecycle',()=>{const r=make();const {id}=r.register(input('a',{name:'Мира'},{initialAge:25}));assert.equal(r.get(id).age,undefined);assert.equal(r.serialize().operations[0].input.initialAge,25);assert.throws(()=>r.update(update(id,{age:26})));});
test('50 secret surname cannot be inferred by query combining public name',()=>{const {r}=seeded({name:'Мира',surname:'Рун'},{canRead:({field})=>['id','name'].includes(field)});assert.deepEqual(r.search({name:'Мира Рун'}),[]);assert.deepEqual(r.search({surname:'Рун'}),[]);assert.equal(r.search({name:'Мира'}).length,1);});
test('51 native dynamic age and birth day are not serialized',()=>{let age=25;const {r,id}=seeded({name:'Мира'},{getContext:()=>({age,birthDay:100,locationId:'place-0'})});assert.equal(r.get(id).age,25);age=26;r.refresh();assert.equal(r.get(id).age,26);assert.equal(r.get(id).birthDay,100);assert.equal(r.serialize().records[0].age,undefined);});
test('52 external IDs and reference IDs are exact, not normalized names',()=>{const r=make({listExisting:()=>[{id:'NPC-A',profile:{name:'Мира',factionId:'Guild'}},{id:'npc-a',profile:{name:'Лира',factionId:'guild'}}]});assert.equal(r.searchAdmin({id:'NPC-A'}).length,1);assert.equal(r.findDuplicates({id:'NPC-A'})[0].id,'NPC-A');assert.equal(r.searchAdmin({factionId:'Guild'})[0].id,'NPC-A');});
test('53 failed native context refresh is atomic',()=>{let loc='place-0';const {r,id}=seeded({name:'Мира'},{getContext:()=>({locationId:loc})});loc='invalid location';code(()=>r.refresh(),'INVALID_LOCATION');assert.equal(r.get(id).locationId,'place-0');});
test('54 birth date stays visible through active hero shadow',()=>{const s=baselineNPCSnapshot({npcs:[{id:'resident-90',name:'Мира',birth:{day:90},age:20}],hero:{id:'resident-90',name:'Мира',age:20}});assert.equal(s[0].birthDay,90);});
test('55 common-name review supports pagination and explicit distinct identities',()=>{const r=make({listExisting:()=>Array.from({length:105},(_,i)=>({id:'npc-'+i,profile:{name:'Мира'}}))});let e;try{r.register(input());}catch(error){e=error;}assert.equal(e.code,'DUPLICATE_REVIEW');assert.equal(e.totalCandidates,105);assert.equal(e.candidates.length,100);const rest=r.findDuplicates({profile:{name:'Мира'}},{afterId:e.nextAfterId});assert.equal(rest.length,5);const ids=[...e.candidates,...rest].map(x=>x.id);assert.equal(r.register(input('op-1',{name:'Мира'},{distinctFrom:ids})).id,'registry-1');assert.equal(r.searchAdmin({name:'Мира'},{afterId:'npc-99'}).at(-1).id,'registry-1');});
test('56 canonical field order yields byte-identical persisted operations',()=>{const a=make(),b=make();a.register(input('op-1',{name:'Мира',race:'Лиса',eyes:'Синие'}));b.register(input('op-1',{eyes:'Синие',race:'Лиса',name:'Мира'},{reason:{eventId:'event-1',kind:'event'}}));a.update(update('registry-1',{hair:'Белые',title:'Маркиза'}));b.update(update('registry-1',{title:'Маркиза',hair:'Белые'},{reason:{eventId:'event-1',kind:'event'}}));assert.equal(JSON.stringify(a.serialize()),JSON.stringify(b.serialize()));});
test('57 multiline biography is retained and Russian ё/е search is compatible',()=>{const {r,id}=seeded({name:'Ёлка',biography:'Первая строка\nВторая строка'});assert.equal(r.get(id).profile.biography,'Первая строка\nВторая строка');assert.equal(r.searchAdmin({name:'Елка'})[0].id,id);assert.throws(()=>r.register(input('op-2',{name:'Имя\nДругое'})));});
test('58 reputation remains external and hidden unless authorized',()=>{const r=make({listExisting:()=>[{...external[0],reputation:{hero:20}}],canRead:({field,context})=>field==='id'||context==='allowed'});r.attach({operationId:'a',id:'npc-0',reason:reason()});assert.equal(r.getVisible('npc-0').reputation,undefined);assert.deepEqual(r.getVisible('npc-0','allowed').reputation,{hero:20});assert.equal(r.serialize().records[0].reputation,undefined);assert.throws(()=>r.update(update('npc-0',{reputation:{hero:50}})));});
test('59 former avatar occupation and explicit race are not replaced by generic family defaults',()=>{const state={npcs:[{id:'npc-0',name:'Ивар',role:'merchant',age:60,reputation:{hero:10}}],avatars:{'npc-0':{profile:{id:'npc-0',name:'Ивар',occupation:'Маг',race:'Эльф'}}},family:{people:{'npc-0':{profile:{race:'Человек'}}}}};const s=baselineNPCSnapshot(state)[0];assert.equal(s.profile.occupation,'Маг');assert.equal(s.profile.race,'Эльф');assert.deepEqual(s.reputation,{hero:10});});

test('60 max-length Cyrillic and Unicode name/surname: register, search, duplicates, restore and replay',()=>{
  const d=deps({canRead:()=>true}), r=createNPCRegistry(d);
  const name='Ё'.repeat(398)+'🦊', surname='Ｆ'.repeat(398)+'éЖ';
  assert.equal(name.length,400);assert.equal(surname.length,400);
  const full=name+' '+surname;assert.equal(full.length,801);
  const p=input('long-name',{name,surname});const receipt=r.register(p), {id}=receipt;
  for(const q of [{name},{surname},{name:full},{name,surname},{name:'е'.repeat(398)+'🦊'+' '+'f'.repeat(398)+'Éж'}]){
    assert.equal(r.searchAdmin(q)[0].id,id);assert.equal(r.search(q)[0].id,id);
  }
  assert.ok(r.findDuplicates({profile:p.profile}).some(x=>x.id===id&&x.reasons.includes('full-name')));
  const before=JSON.stringify(r.serialize());code(()=>r.register({...p,operationId:'long-name-2'}),'DUPLICATE_REVIEW');assert.equal(JSON.stringify(r.serialize()),before);
  const restored=createNPCRegistry(d,JSON.parse(before));assert.equal(JSON.stringify(restored.serialize()),before);
  assert.deepEqual(restored.register(p),receipt);assert.equal(restored.searchAdmin({name:full})[0].id,id);
  code(()=>restored.register({...p,operationId:'long-name-2'}),'DUPLICATE_REVIEW');
  assert.notEqual(restored.register({...p,operationId:'long-name-2',distinctFrom:[id]}).id,id);
  assert.equal(restored.validate(),true);
});
test('61 full name bound is specific to name queries; profile and other bounds unchanged',()=>{
  const r=make();for(const key of ['name','surname'])assert.throws(()=>r.register(input('bad',{name:'Мира',[key]:'Я'.repeat(401)})));
  assert.throws(()=>r.searchAdmin({name:'Я'.repeat(802)}));assert.throws(()=>r.search({surname:'Я'.repeat(401)}));
  assert.throws(()=>r.searchAdmin({occupation:'Я'.repeat(401)}));assert.equal(r.serialize().next,1);
});
test('62 long external full name and restricted surname search',()=>{
  const name='А'.repeat(400),surname='Б'.repeat(400),full=name+' '+surname;
  const r=make({listExisting:()=>[{id:'npc-0',profile:{name,surname}}],canRead:({field})=>['id','name'].includes(field)});
  assert.equal(r.searchAdmin({name:full})[0].id,'npc-0');assert.equal(r.search({name}).length,1);assert.deepEqual(r.search({name:full}),[]);
  assert.equal(r.findDuplicates({profile:{name,surname}})[0].id,'npc-0');
});
test('63 external reputation snapshot cannot be mutated outside refresh',()=>{
  const source=[{id:'npc-0',profile:{name:'Мира'},reputation:{hero:10}}];
  const r=make({listExisting:()=>source,canRead:()=>true});source[0].reputation.hero=90;
  r.attach({id:'npc-0',operationId:'attach',reason:reason()});assert.deepEqual(r.get('npc-0').reputation,{hero:10});
  r.refresh();assert.deepEqual(r.getVisible('npc-0').reputation,{hero:90});
});
test('64 same-operation reentrant write cannot overwrite receipt or leave an orphan',()=>{
  let r, nested=false;const d=deps({validate:()=>{if(!nested){nested=true;r.register(input('same',{name:'Внутренний'}));}return true;}});
  r=createNPCRegistry(d);const before=r.serialize();code(()=>r.register(input('same',{name:'Внешний'})),'REENTRANT_OPERATION');
  assert.deepEqual(r.serialize(),before);assert.equal(r.validate(),true);assert.equal(r.register(input('same',{name:'Внешний'})).id,'registry-1');
});
test('65 context callback cannot recursively install a colliding native ID',()=>{
  let r, nested=false;const d=deps({getContext:()=>{if(!nested){nested=true;r.register(input('inner',{name:'Внутренний'}));}return {};}});
  r=createNPCRegistry(d);const before=r.serialize();code(()=>r.register(input('outer',{name:'Внешний'})),'REENTRANT_OPERATION');
  assert.deepEqual(r.serialize(),before);assert.equal(r.register(input('outer',{name:'Внешний'})).id,'registry-1');assert.equal(r.validate(),true);
});
test('66 defensive callback inputs, returned views, receipts and snapshots',()=>{
  const r=make({validate:({input})=>{if(input.profile)input.profile.name='Подмена';return true;},canRead:({value})=>{if(Array.isArray(value))value.push('Подмена');return true;}});
  const p=input('op',{name:'Мира',aliases:['Сова']});const receipt=r.register(p);receipt.id='bad';p.profile.aliases.push('Лис');
  const id='registry-1';r.searchAdmin({name:'Мира'})[0].profile.aliases.push('Тая');r.getVisible(id).profile.aliases.push('Лира');r.serialize().records[0].profile.aliases.push('Ян');
  assert.deepEqual(r.get(id).profile,{aliases:['Сова'],name:'Мира'});assert.deepEqual(r.register(input('op',{name:'Мира',aliases:['Сова']})),{id,revision:0});assert.equal(r.validate(),true);
});
test('67 failed callback on update and refresh leaves records, receipts and indexes intact',()=>{
  let bad=false;const {r,id}=seeded({name:'Мира'},{getContext:()=>{if(bad)throw new Error('context failure');return {locationId:'place-0'};}});
  const before=JSON.stringify(r.serialize());bad=true;assert.throws(()=>r.update(update(id,{name:'Лира'})),/context failure/);assert.throws(()=>r.refresh(),/context failure/);
  assert.equal(JSON.stringify(r.serialize()),before);assert.equal(r.searchAdmin({name:'Мира'})[0].id,id);assert.deepEqual(r.searchAdmin({name:'Лира'}),[]);
  bad=false;assert.equal(r.update(update(id,{name:'Лира'})).revision,1);assert.equal(r.validate(),true);
});
test('68 restore rejects tampered IDs, receipts, next and external ownership',()=>{
  const {r,id}=seeded({name:'Мира'});r.update(update(id,{name:'Лира'}));const s=r.serialize();
  for(const mutate of [x=>x.next++,x=>x.records[0].id='registry-9',x=>x.operations[1].result.revision=7,x=>x.operations.push(x.operations[0]),x=>x.records[0].profile.name='Подмена']){
    const copy=structuredClone(s);mutate(copy);assert.throws(()=>createNPCRegistry(deps(),copy));
  }
  code(()=>createNPCRegistry(deps({isReserved:()=>true}),s),'ID_RESERVED');code(()=>createNPCRegistry(deps({listExisting:()=>[{id,profile:{name:'Другой'}}]}),s),'OWNERSHIP_CONFLICT');
  assert.deepEqual(createNPCRegistry(deps(),s).serialize(),s);
});
test('69 archived external identity remains stable across refresh, restore and reattach',()=>{
  let source=[{id:'heir-7',profile:{name:'Мира'},age:120}];const d=deps({listExisting:()=>source});const r=createNPCRegistry(d);
  const a={id:'heir-7',operationId:'attach',reason:reason()};r.attach(a);r.update(update(a.id,{aliases:['Сова']}));const snapshot=r.serialize();
  source=[];code(()=>r.refresh(),'EXTERNAL_UNAVAILABLE');assert.deepEqual(r.serialize(),snapshot);code(()=>createNPCRegistry(d,snapshot),'UNKNOWN_EXTERNAL');
  source=[{id:'heir-7',profile:{name:'Мира'},age:120}];const restored=createNPCRegistry(d,snapshot);assert.equal(restored.get(a.id).profile.aliases[0],'Сова');assert.deepEqual(restored.attach(a),{id:a.id,revision:0});
  assert.equal(restored.attach({...a,operationId:'attach-again'}).id,a.id);assert.equal(restored.serialize().records.length,1);
});
test('70 ownership conflicts on external supplemental fields fail without cache mutation',()=>{
  let source=[{id:'npc-0',profile:{name:'Мира'}}];const r=make({listExisting:()=>source});r.attach({id:'npc-0',operationId:'attach',reason:reason()});r.update(update('npc-0',{aliases:['Сова']}));
  const before=r.serialize();source=[{id:'npc-0',profile:{name:'Мира',aliases:['Лис']}}];code(()=>r.refresh(),'OWNERSHIP_CONFLICT');assert.deepEqual(r.serialize(),before);assert.equal(r.searchAdmin({alias:'Сова'})[0].id,'npc-0');assert.deepEqual(r.searchAdmin({alias:'Лис'}),[]);
});
test('71 reserved-ID callback cannot mutate registry or consume an ID',()=>{
  let r, nested=false;const d=deps({isReserved:()=>{if(!nested){nested=true;r.register(input('inner',{name:'Другой'}));}return false;}});
  r=createNPCRegistry(d);const before=r.serialize();code(()=>r.register(input()),'REENTRANT_OPERATION');assert.deepEqual(r.serialize(),before);assert.equal(r.register(input()).id,'registry-1');
});
test('72 access callback cannot update, refresh, or validate registry recursively',()=>{
  let r, action;const d=deps({canRead:()=>{if(action)action();return true;}});r=createNPCRegistry(d);const {id}=r.register(input());const before=r.serialize();
  for(const a of [()=>r.update(update(id,{name:'Лира'})),()=>r.refresh(),()=>r.validate()]){action=a;code(()=>r.search({name:'Мира'}),'REENTRANT_OPERATION');assert.deepEqual(r.serialize(),before);}
  action=null;assert.equal(r.search({name:'Мира'})[0].id,id);assert.equal(r.validate(),true);
});
test('73 external snapshot and integrity callbacks cannot mutate original registry',()=>{
  let r, action;const d=deps({listExisting:()=>{if(action)action();return [];}});r=createNPCRegistry(d);const {id}=r.register(input());const before=r.serialize();
  action=()=>r.update(update(id,{name:'Лира'}));code(()=>r.refresh(),'REENTRANT_OPERATION');code(()=>r.validate(),'REENTRANT_OPERATION');assert.deepEqual(r.serialize(),before);action=null;assert.equal(r.validate(),true);
});
