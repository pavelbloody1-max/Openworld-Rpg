import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eventSink } from '../dist/game/events.js';
import { createUnion } from '../dist/game/family.js';
import { ensureFamily, householdOf } from '../dist/game/households.js';
import { advanceLifecycle, npcRecordLimit, recordDeath } from '../dist/game/lifecycle.js';
import { ageStage, lifespanFor } from '../dist/game/lifespan.js';
import { createNPC } from '../dist/game/npc.js';
import { createCampaign } from '../dist/game/session.js';
import { daysInYear } from '../dist/game/time.js';

const campaign=async input=>(await createCampaign({genre:'fantasy',seed:42,difficulty:'story',...input})).state;

function advanceDay(state,day,events=[]) {
  state.time=(day-1)*1440;
  advanceLifecycle(state,day,eventSink(state,events));
  return events;
}

function addResident(state,birthday,age) {
  const resident=createNPC('resident',state.npcs.length,state,{name:'Мира'});
  Object.assign(resident,{id:'resident-'+birthday,age,birth:{day:birthday,location:resident.location}});
  state.npcs.push(resident);
  return resident;
}

test('death by old age uses the active resident’s own birthday and closes the family union',async()=>{
  const state=await campaign();
  const birthday=17;
  const resident=addResident(state,birthday,119);
  const spouse=state.npcs[0];
  spouse.location=resident.location;
  const family=ensureFamily(state);
  family.people[resident.id].profile.race='Человек';
  family.people[resident.id].profile.romance=true;
  family.people[spouse.id].profile.romance=true;
  const day=birthday+120*daysInYear;
  state.time=(day-2)*1440;
  const union=createUnion(state,resident.id,spouse.id,'love',day-1);
  assert.ok(union);
  state.hero={...state.hero,id:resident.id,name:resident.name,age:119,location:resident.location};
  state.succession={};
  const events=advanceDay(state,day-1);
  assert.equal(state.hero.alive,true);
  assert.equal(state.hero.age,119);
  advanceDay(state,day,events);
  assert.deepEqual([state.hero.age,state.hero.hp,state.hero.alive],[120,0,false]);
  assert.deepEqual([resident.age,resident.hp,resident.alive],[120,0,false]);
  assert.equal(union.end,day);
  assert.equal(householdOf(state,resident.id),null);
  assert.deepEqual(events.filter(event=>event.type==='death').map(event=>[event.actors,event.time]),
    [[[resident.id],(day-1)*1440]]);
  assert.deepEqual(state.succession.deaths[resident.id],{day,cause:'old-age'});
  advanceDay(state,day+daysInYear,events);
  assert.equal(events.filter(event=>event.type==='death').length,1);
});

test('the same age is terminal for a human and still below old age for a forest resident',async()=>{
  const state=await campaign();
  const [human,forest]=state.npcs;
  human.age=forest.age=119;
  const family=ensureFamily(state);
  family.people[human.id].profile.race='Человек';
  family.people[forest.id].profile.race='Лесной народ';
  state.succession={};
  const events=advanceDay(state,daysInYear);
  assert.equal(human.alive,false);
  assert.equal(forest.alive,true);
  assert.deepEqual(events.filter(event=>event.type==='death').map(event=>event.actors),[[human.id]]);
});

test('world lore grants natural immortality to its named race without affecting other residents',async()=>{
  const state=await campaign({rules:'По законам мира авиры не стареют. Люди смертны.'});
  const [human,avira]=state.npcs;
  human.age=avira.age=900;
  const family=ensureFamily(state);
  family.people[human.id].profile.race='Человек';
  family.people[avira.id].profile.race='Авиры';
  state.succession={};
  advanceDay(state,daysInYear);
  assert.equal(human.alive,false);
  assert.equal(avira.alive,true);
  assert.equal(avira.age,901);
  recordDeath(state,avira.id,daysInYear,'combat',eventSink(state,[]));
  advanceDay(state,2*daysInYear);
  assert.equal(avira.alive,false);
  assert.equal(avira.age,901);
});

test('an ancient mortal hero with a personal lifespan retains a finite old age',async()=>{
  const state=await campaign({character:{name:'Ана',biography:'Она живёт до 1400 лет. Её наставник бессмертен.'}});
  state.hero.age=1399;
  state.succession={};
  const events=advanceDay(state,daysInYear);
  assert.equal(state.hero.alive,false);
  assert.deepEqual(events.filter(event=>event.type==='death').map(event=>event.actors),[['hero']]);
});

test('a combat death can be recorded after health reaches zero and emits only once',async()=>{
  const state=await campaign();
  const [shadow]=state.npcs;
  Object.assign(shadow,{money:0,inventory:{}});
  Object.assign(state.hero,{id:shadow.id,location:'place-2',hp:0,alive:false});
  state.succession={};
  const resources=structuredClone([state.hero.money,state.hero.inventory]);
  const events=[];
  const emit=eventSink(state,events);
  assert.equal(recordDeath(state,shadow.id,1,'combat',emit,'Последствия боя.'),true);
  assert.equal(recordDeath(state,shadow.id,2,'survival',emit),false);
  assert.deepEqual([shadow.alive,shadow.hp,shadow.location],[false,0,'place-2']);
  assert.deepEqual([shadow.money,shadow.inventory],[0,{}]);
  assert.deepEqual([state.hero.money,state.hero.inventory],resources);
  assert.deepEqual(state.succession.deaths,{[shadow.id]:{day:1,cause:'combat'}});
  assert.deepEqual(events.map(event=>[event.actors,event.text]),[[[shadow.id],'Последствия боя.']]);
});

test('a pending founder retains the last NPC record slot',async()=>{
  const state=await campaign();
  for(let index=state.npcs.length;index<npcRecordLimit-1;index++){
    state.npcs.push({...createNPC('scout',index,state),alive:false,hp:0});
  }
  state.succession={anchorId:'hero'};
  advanceDay(state,90);
  assert.equal(state.npcs.length,npcRecordLimit-1);
  state.npcs[0].id='hero';
  const events=advanceDay(state,180);
  assert.equal(state.npcs.length,npcRecordLimit);
  assert.ok(events.some(event=>event.type==='birth'));
});

test('later stages use race thresholds in enhanced campaigns and keep legacy stage labels',async()=>{
  const state=await campaign();
  const [human,forest]=state.npcs;
  human.age=forest.age=85;
  const family=ensureFamily(state);
  family.people[human.id].profile.race='Человек';
  family.people[forest.id].profile.race='Лесной народ';
  delete state.succession;
  assert.equal(ageStage(state,human),'adult');
  state.succession={};
  assert.equal(ageStage(state,human),'old');
  assert.equal(ageStage(state,forest),'mature');
});

test('a retired character retains lifespan facts from the complete saved profile',async()=>{
  const state=await campaign();
  const [retired]=state.npcs;
  const biography=('Раньше жила за морем. '.repeat(16))+'Она не стареет.';
  retired.biography=biography.slice(0,320);
  retired.age=900;
  state.avatars={[retired.id]:{profile:{name:retired.name,biography}}};
  state.succession={};
  advanceDay(state,daysInYear);
  assert.equal(retired.alive,true);
  assert.equal(ageStage(state,retired),'mature');
});

test('configured lifespans recognize aliases of the same race',async()=>{
  const state=await campaign({character:{biography:'Я эльф.'}});
  state.succession={lifespans:{elves:{maturity:100,old:200,limit:300}}};
  assert.deepEqual(lifespanFor(state,state.hero),{race:'Эльф',maturity:100,old:200,limit:300,immortal:false});
});
