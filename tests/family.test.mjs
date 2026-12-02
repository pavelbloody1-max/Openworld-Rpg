import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eventSink } from '../dist/game/events.js';
import { canSeeEvent } from '../dist/game/family-context.js';
import { createUnion, endUnion, onFamilyDeath } from '../dist/game/family.js';
import { adoptChild, assignGuardian, ensureFamily, householdOf, moveHousehold, registerBirth } from '../dist/game/households.js';
import { areCloseKin, familyOf, pairKey, validateFamily } from '../dist/game/kinship.js';
import { npcRecordLimit } from '../dist/game/lifecycle.js';
import { createNPC } from '../dist/game/npc.js';
import { decodeSave, encodeSave, MAX_SAVE_BYTES } from '../dist/game/save.js';
import { createCampaign, playTurn } from '../dist/game/session.js';
import { dayOf, daysInYear } from '../dist/game/time.js';
import { validateHistory, validateState, validateTransition } from '../dist/game/validation.js';

const minutesPerDay=1440;
const daysPerTurn=6;
const wait=Array(daysPerTurn).fill('Жду 24 часа').join('. ');
const make=(extra={})=>createCampaign({
  genre:'fantasy', name:'Долина семей', seed:42, difficulty:'story', character:{name:'Элин'}, ...extra
});
const setDay=(state,day)=>{state.time=(day-1)*minutesPerDay;};

function eventsFor(state) {
  const events=[];
  return {events,emit:eventSink(state,events)};
}

function addPerson(state, name, age, location='place-0', birthDay) {
  const index=state.npcs.length;
  const npc=createNPC(birthDay===undefined?'scout':'resident',index,state,{name});
  npc.age=age;
  npc.location=location;
  if(birthDay!==undefined){
    npc.id='resident-'+birthDay;
    npc.birth={day:birthDay,location};
    npc.money=0;
    npc.inventory={};
  }
  state.npcs.push(npc);
  return npc;
}

async function coLocated(extra) {
  const opening=await make(extra);
  const {state}=opening;
  for(const [index,npc] of state.npcs.entries()){
    npc.age=28+index;
    npc.location='place-0';
  }
  const family=ensureFamily(state);
  for(const [index,npc] of state.npcs.entries()){
    const profile=family.people[npc.id].profile;
    profile.parentRole=index===0?'mother':'father';
    profile.romance=true;
  }
  return opening;
}

const sorted=items=>[...items].sort();
const totalResources=state=>Object.values(state.family.households).reduce((total,home)=>({
  food:total.food+home.resources.food,money:total.money+home.resources.money
}),{food:0,money:0});

test('брак, развод, повторный брак и вдовство сохраняют хронологию супругов',async()=>{
  const {state}=await coLocated({rules:'Договорный брак разрешён. Политический брак разрешён.'});
  const [a,b,c]=state.npcs.map(npc=>npc.id);
  const {events,emit}=eventsFor(state);
  const first=createUnion(state,a,b,'love',1,emit);
  assert.ok(first);
  assert.equal(first.kind,'love');
  assert.equal(familyOf(state,a).spouse,b);
  assert.equal(familyOf(state,b).spouse,a);
  assert.equal(familyOf(state,a).maritalStatus,'married');
  assert.equal(householdOf(state,a).id,householdOf(state,b).id);
  assert.equal(state.family.bonds[pairKey(a,b)].stage,'couple');
  householdOf(state,a).resources={food:11,money:17};
  const resources=totalResources(state);
  const married=structuredClone(state.family);
  assert.equal(createUnion(state,a,c,'love',1,emit),null);
  assert.deepEqual(state.family,married);

  setDay(state,2);
  assert.equal(endUnion(state,b,a,'divorce',2,emit),true);
  assert.equal(endUnion(state,a,b,'divorce',2,emit),false);
  assert.equal(first.end,2);
  assert.equal(first.cause,'divorce');
  assert.equal(familyOf(state,a).spouse,null);
  assert.equal(familyOf(state,a).maritalStatus,'divorced');
  assert.deepEqual(familyOf(state,a).formerSpouses,[b]);
  assert.equal(state.family.bonds[pairKey(a,b)].stage,'former');
  assert.notEqual(householdOf(state,a).id,householdOf(state,b).id);
  assert.deepEqual(totalResources(state),resources);

  setDay(state,3);
  const second=createUnion(state,a,c,'arranged',3,emit);
  assert.ok(second);
  assert.equal(second.kind,'arranged');
  assert.notEqual(first.id,second.id);
  assert.equal(familyOf(state,a).spouse,c);
  assert.deepEqual(familyOf(state,a).formerSpouses,[b]);
  setDay(state,4);
  state.npcs[2].alive=false;
  state.npcs[2].hp=0;
  onFamilyDeath(state,c,4,emit);
  assert.equal(second.end,4);
  assert.equal(second.cause,'death');
  assert.equal(familyOf(state,a).maritalStatus,'widowed');
  assert.equal(familyOf(state,c).maritalStatus,'death-closed');
  assert.equal(familyOf(state,a).spouse,null);
  assert.equal(householdOf(state,c),null);
  assert.deepEqual(events.filter(event=>['marriage','divorce','widowhood'].includes(event.type)).map(event=>event.type),
    ['marriage','divorce','marriage','widowhood']);
  assert.equal(validateState(state),true);

  setDay(state,5);
  assert.equal(createUnion(state,a,b,'political',5,emit)?.kind,'political');
  assert.equal(familyOf(state,a).spouse,b);
  assert.deepEqual(totalResources(state),resources);
  assert.equal(validateState(state),true);
});

test('рождение связывает ребёнка с родителями и сохраняет запись в общем доме',async()=>{
  const {state}=await coLocated({rules:'Фамилия ребёнка наследуется от матери.'});
  const [mother,father]=state.npcs.map(npc=>npc.id);
  const {emit}=eventsFor(state);
  assert.ok(createUnion(state,mother,father,'love',1,emit));
  setDay(state,90);
  const child=addPerson(state,'Новорождённая',0,'place-0',90);
  registerBirth(state,child,90,emit);
  const kin=familyOf(state,child.id);
  assert.equal(kin.mother,mother);
  assert.equal(kin.father,father);
  assert.deepEqual(familyOf(state,mother).children,[child.id]);
  assert.deepEqual(familyOf(state,father).children,[child.id]);
  assert.equal(householdOf(state,child.id).id,householdOf(state,mother).id);
  assert.deepEqual(child.birth,{day:90,location:'place-0'});
  assert.equal(state.family.people[child.id].profile.surname,state.family.people[mother].profile.surname);
  const registered=structuredClone(state.family);
  registerBirth(state,child,90,emit);
  assert.deepEqual(state.family,registered);
  assert.equal(validateState(state),true);
});

test('запреты мира имеют приоритет над жанровыми нормами брака',async()=>{
  const variants=[['medieval','arranged','Запрещены договорные браки.'],
    ['state','political','Политические браки строго запрещены.']];
  for(const [genre,kind,rules] of variants){
    const {state}=await coLocated({genre,rules});
    const [a,b]=state.npcs.map(npc=>npc.id);
    assert.equal(createUnion(state,a,b,kind,1),null);
    assert.ok(createUnion(state,a,b,'love',1));
  }
});

test('родословная включает полнородных и неполнородных детей и три поколения родни',async()=>{
  const {state}=await make();
  const people=[
    ['Ада',75,'mother'],['Лев',77,'father'],['Лада',48,'mother','Ада','Лев'],['Дан',50,'father','Ада','Лев'],
    ['Савелий',50,'father'],['Вадим',52,'father'],['Лея',47,'mother'],['Нина',24,'mother'],
    ['Миша',23,'father','Лада','Савелий'],['Алина',22,'mother','Лада','Савелий'],
    ['Ян',20,'father','Лада','Вадим'],['Оля',20,'mother','Лея','Дан'],['Мира',4,'mother','Нина','Миша']
  ];
  const ids=new Map(people.map(([name,age])=>[name,addPerson(state,name,age).id]));
  const {people:registry}=ensureFamily(state);
  for(const [name,,role,mother,father] of people){
    const person=registry[ids.get(name)];
    person.profile.parentRole=role;
    person.mother=ids.get(mother)??null;
    person.father=ids.get(father)??null;
  }
  const misha=familyOf(state,ids.get('Миша'));
  assert.deepEqual(new Map(misha.siblings.map(item=>[item.id,item.kind])),
    new Map([[ids.get('Алина'),'full'],[ids.get('Ян'),'half']]));
  assert.deepEqual(sorted(misha.grandparents),sorted(['Ада','Лев'].map(name=>ids.get(name))));
  assert.deepEqual(misha.auntsUncles,[ids.get('Дан')]);
  assert.deepEqual(misha.cousins,[ids.get('Оля')]);
  assert.deepEqual(misha.children,[ids.get('Мира')]);
  assert.deepEqual(familyOf(state,ids.get('Алина')).niecesNephews,[ids.get('Мира')]);
  assert.deepEqual(sorted(familyOf(state,ids.get('Ада')).grandchildren),
    sorted(['Миша','Алина','Ян','Оля'].map(name=>ids.get(name))));
  assert.equal(areCloseKin(state,ids.get('Миша'),ids.get('Оля')),true);
  assert.equal(validateState(state),true);
});

test('опека и усыновление дополняют происхождение и не создают повторных записей',async()=>{
  const {state}=await coLocated();
  const [adopter,guardian,parent]=state.npcs.map(npc=>npc.id);
  const day=12*daysInYear+1;
  setDay(state,day);
  const child=addPerson(state,'Приёмная дочь',6,'place-0',day-6*daysInYear);
  const ward=addPerson(state,'Подопечный',8,'place-0',day-8*daysInYear);
  const sibling=addPerson(state,'Родной сын усыновителя',4,'place-0',day-4*daysInYear);
  const family=ensureFamily(state);
  family.people[child.id].father=parent;
  family.people[sibling.id].mother=adopter;
  const {events,emit}=eventsFor(state);
  assert.equal(adoptChild(state,adopter,child.id,day,emit),true);
  assert.equal(assignGuardian(state,guardian,ward.id,day,emit),true);
  assert.equal(familyOf(state,child.id).father,parent);
  assert.deepEqual(familyOf(state,child.id).adoptiveParents,[adopter]);
  assert.deepEqual(familyOf(state,adopter).adoptiveChildren,[child.id]);
  assert.deepEqual(familyOf(state,child.id).siblings,[{id:sibling.id,kind:'adoptive'}]);
  assert.equal(familyOf(state,ward.id).guardian,guardian);
  assert.deepEqual(familyOf(state,guardian).wards,[ward.id]);
  assert.equal(householdOf(state,child.id).id,householdOf(state,adopter).id);
  assert.equal(householdOf(state,ward.id).id,householdOf(state,guardian).id);
  const before=structuredClone(state.family);
  const eventCount=events.length;
  adoptChild(state,adopter,child.id,day,emit);
  assignGuardian(state,guardian,ward.id,day,emit);
  assert.equal(adoptChild(state,ward.id,child.id,day,emit),false);
  assert.equal(assignGuardian(state,guardian,adopter,day,emit),false);
  assert.deepEqual(state.family,before);
  assert.equal(events.length,eventCount);
  assert.equal(validateState(state),true);
});

test('после смерти опекуна ребёнок получает нового взрослого в своём поселении',async()=>{
  const {state}=await coLocated();
  const [guardian]=state.npcs;
  const day=6*daysInYear+1;
  setDay(state,day);
  const child=addPerson(state,'Подопечная',6,'place-0',1);
  const {events,emit}=eventsFor(state);
  assert.equal(assignGuardian(state,guardian.id,child.id,day,emit),true);
  guardian.alive=false;
  guardian.hp=0;
  onFamilyDeath(state,guardian.id,day,emit);
  const successorId=familyOf(state,child.id).guardian;
  const successor=state.npcs.find(npc=>npc.id===successorId);
  assert.ok(successor?.alive);
  assert.equal(successor.location,child.location);
  assert.equal(householdOf(state,child.id).id,householdOf(state,successorId).id);
  assert.ok(events.some(event=>event.type==='family-loss'&&event.actors.includes(child.id)));
  assert.equal(validateState(state),true);
});

test('брак отклоняется для близкой родни, несовершеннолетних и неизвестных жителей',async()=>{
  const {state}=await coLocated({genre:'medieval',rules:'Договорный брак запрещён.'});
  const [a,b,parent]=state.npcs;
  parent.age=64;
  const family=state.family;
  family.people[a.id].father=parent.id;
  family.people[b.id].father=parent.id;
  const {events,emit}=eventsFor(state);
  assert.equal(areCloseKin(state,a.id,b.id),true);
  assert.equal(createUnion(state,a.id,b.id,'love',1,emit),null);
  family.people[b.id].father=null;
  b.age=17;
  assert.equal(createUnion(state,a.id,b.id,'love',1,emit),null);
  assert.equal(createUnion(state,a.id,a.id,'love',1,emit),null);
  assert.equal(createUnion(state,a.id,'npc-missing','love',1,emit),null);
  b.age=29;
  assert.equal(createUnion(state,a.id,b.id,'arranged',1,emit),null);
  assert.deepEqual(family.unions,[]);
  assert.deepEqual(events,[]);
  assert.equal(validateState(state),true);
});

test('семейный переезд требует подходящего соседнего места и сохраняет общие ресурсы',async()=>{
  const {state}=await coLocated();
  const [a,b]=state.npcs.map(npc=>npc.id);
  const {events,emit}=eventsFor(state);
  assert.ok(createUnion(state,a,b,'love',1,emit));
  setDay(state,90);
  const child=addPerson(state,'Младший житель',0,'place-0',90);
  registerBirth(state,child,90,emit);
  const home=householdOf(state,a);
  home.resources={food:11,money:17};
  const members=sorted(home.members);
  assert.ok(members.includes(child.id));
  const resources=totalResources(state);
  const old=structuredClone(state);
  const eventCount=events.length;
  assert.equal(moveHousehold(state,home.id,'place-1',90,emit),null);
  assert.equal(moveHousehold(state,home.id,'place-missing',90,emit),null);
  assert.deepEqual(state,old);
  assert.equal(events.length,eventCount);

  const destination=state.locations[2];
  destination.shelter=true;
  destination.supply=7;
  destination.tension=0;
  const moved=moveHousehold(state,home.id,destination.id,90,emit);
  assert.ok(moved);
  assert.equal(moved.location,destination.id);
  assert.deepEqual(sorted(moved.members),members);
  for(const id of members)assert.equal(state.npcs.find(npc=>npc.id===id).location,destination.id);
  assert.equal(child.birth.location,'place-0');
  assert.deepEqual(totalResources(state),resources);
  assert.equal(validateState(state),true);
});

test('проверка семьи отклоняет отсутствующие и повторные ссылки и циклы происхождения',async()=>{
  const {state}=await coLocated();
  const [a,b,c]=state.npcs.map(npc=>npc.id);
  assert.ok(createUnion(state,a,b,'love',1));
  assert.equal(validateFamily(state),true);
  const corruptions=[
    ['отсутствующий родитель',/родителях/i,copy=>{copy.family.people[c].mother='npc-missing';}],
    ['отсутствующая запись жителя',/семейный реестр/i,copy=>{delete copy.family.people[c];}],
    ['цикл происхождения',/цикл/i,copy=>{copy.family.people[a].father=b;copy.family.people[b].mother=a;}],
    ['повторное усыновление',/усыновлении/i,copy=>{copy.family.people[c].adoptive=[a,a];}],
    ['повторный житель в доме',/состав домохозяйства/i,copy=>{householdOf(copy,a).members.push(a);}],
    ['отсутствующий житель в доме',/состав домохозяйства/i,copy=>{householdOf(copy,a).members.push('npc-missing');}],
    ['повторный брак',/одновременные браки/i,copy=>{copy.family.unions.push({...copy.family.unions[0],id:'union-2'});}],
    ['несуществующий участник отношений',/отношениях жителей/i,copy=>{copy.family.bonds[pairKey(a,b)].a='npc-missing';}]
  ];
  for(const [label,error,corrupt] of corruptions){
    const copy=structuredClone(state);
    corrupt(copy);
    assert.throws(()=>validateState(copy),error,label);
  }
});

test('новый ход не добавляет брак и не завершает его задним числом',async()=>{
  const {state}=await coLocated();
  const [a,b]=state.npcs.map(npc=>npc.id);
  setDay(state,60);
  const forged=structuredClone(state);
  forged.revision++;
  assert.ok(createUnion(forged,a,b,'love',1));
  assert.throws(()=>validateTransition(state,forged),/задним числом/i);
  assert.ok(createUnion(state,a,b,'love',30));
  const edited=structuredClone(state);
  edited.revision++;
  assert.equal(endUnion(edited,a,b,'divorce',31),true);
  assert.throws(()=>validateTransition(state,edited),/история браков/i);
});

test('контекст модели для диалога исключает закрытые эпизоды даже для участника',async()=>{
  const {state,entry}=await coLocated();
  const [speaker,relative]=state.npcs;
  const {events,emit}=eventsFor(state);
  emit('family-conflict','СЕКРЕТНАЯ ПЕРЕПИСКА',speaker.location,[speaker.id,relative.id],'private');
  emit('family-loss','ИЗВЕСТНАЯ НОВОСТЬ',speaker.location,[speaker.id,relative.id],'local');
  entry.events.push(...events);
  const action='Спрашиваю «'+speaker.name+'» о семье';
  let context;
  const ai={
    interpret:async()=>({intents:[{type:'talk',target:speaker.name,text:action}]}),
    narrate:async payload=>{
      context=payload.speaker;
      return {atmosphere:'За околицей тихо.',dialogue:context.family.recent.map(event=>event.text).join('. '),facts:['r0']};
    }
  };
  const {entry:response}=await playTurn(state,action,{history:[entry],ai});
  assert.equal(response.engine,'model');
  assert.equal(response.results[0].npc,speaker.id);
  assert.equal(context.id,speaker.id);
  assert.deepEqual(context.family.recent.map(event=>event.type),['family-loss']);
  assert.match(response.flavor,/ИЗВЕСТНАЯ НОВОСТЬ/);
  assert.doesNotMatch(response.flavor,/СЕКРЕТНАЯ ПЕРЕПИСКА/);

  const invented=await playTurn(state,action,{history:[entry],ai:{...ai,
    narrate:async()=>({atmosphere:'Ветер тронул ставни.',dialogue:'Мой сын Алексей учится в столице.',facts:['r0']})
  }});
  assert.doesNotMatch(invented.entry.flavor,/Алексей/);
  assert.deepEqual(invented.state.family,state.family);

  const repeated=await playTurn(state,action,{history:[entry],ai:{...ai,
    narrate:async({results})=>({atmosphere:'Ветер тронул ставни.',dialogue:results[0].text.match(/«([^»]+)»/u)?.[1],facts:['r0']})
  }});
  assert.equal(repeated.entry.flavor,'Ветер тронул ставни.');
});

test('восстановление датируется завершением отдыха',async()=>{
  const {state}=await make();
  setDay(state,60);
  state.hero.health.conditions.injury={since:state.time-60,remaining:30};
  const next=await playTurn(state,'Отдыхаю 1 час');
  const recovery=next.entry.events.find(event=>event.type==='recovery');
  assert.ok(recovery);
  assert.equal(recovery.time,next.state.time);
});

const checksum=payload=>createHash('sha256').update(JSON.stringify(payload)).digest('hex');

test('архивы 0.1–0.4 принимаются с контрольной суммой и продолжают симуляцию семьи',async()=>{
  const {state,entry}=await make();
  setDay(state,29);
  entry.time=state.time;
  delete state.family;
  const payload={state,history:[entry]};
  let firstTurn;
  for(let version=1;version<=5;version++){
    const wrapper={format:'infinite-worlds',version,sha256:checksum(payload),payload};
    const legacy=await decodeSave(JSON.stringify(wrapper));
    assert.equal(legacy.state.id,state.id);
    assert.deepEqual(legacy.history,[entry]);
    const next=await playTurn(legacy.state,wait,{history:legacy.history});
    assert.deepEqual(sorted(Object.keys(next.state.family.people)),sorted(next.state.npcs.map(npc=>npc.id)));
    firstTurn??=next;
    assert.deepEqual(next,firstTurn);
    const packed=await encodeSave(next.state,[...legacy.history,next.entry]);
    assert.equal(JSON.parse(packed).version,6);
    assert.deepEqual((await decodeSave(packed)).state,next.state);
    await assert.rejects(decodeSave(JSON.stringify({...wrapper,sha256:'0'.repeat(64)})),/целостност/i);
  }

  const wrapper=JSON.parse(await encodeSave(firstTurn.state,[entry,firstTurn.entry]));
  const person=Object.values(wrapper.payload.state.family.people)[0];
  person.profile.surname+='а';
  await assert.rejects(decodeSave(JSON.stringify(wrapper)),/целостност/i);
  person.mother='npc-missing';
  wrapper.sha256=checksum(wrapper.payload);
  await assert.rejects(decodeSave(JSON.stringify(wrapper)),/родителях/i);
});

test('офлайн-рождение в другом поселении попадает в журнал и сохраняет родство',async()=>{
  const opening=await coLocated({mechanics:{economy:false}});
  const {state,entry}=opening;
  const [mother,father]=state.npcs.map(npc=>npc.id);
  state.hero.location='place-1';
  state.hero.visited=['place-1'];
  state.locations[2].shelter=false;
  state.time=(90-1)*minutesPerDay-60;
  entry.time=state.time;
  const {events,emit}=eventsFor(state);
  assert.ok(createUnion(state,mother,father,'love',89,emit));
  entry.events.push(...events);
  assert.equal(canSeeEvent(state,events.find(event=>event.type==='marriage')),false);
  const next=await playTurn(state,'Жду 1 час',{history:[entry]});
  const birth=next.entry.events.find(event=>event.type==='birth');
  assert.ok(birth);
  assert.equal(next.entry.engine,'rules');
  assert.equal(dayOf(birth.time),90);
  assert.equal(birth.location,'place-0');
  assert.notEqual(birth.location,next.state.hero.location);
  assert.equal(canSeeEvent(next.state,birth),true);
  const child=next.state.npcs.find(npc=>npc.id===birth.actors[0]);
  assert.ok(child?.birth);
  assert.equal(familyOf(next.state,child.id).mother,mother);
  assert.equal(familyOf(next.state,child.id).father,father);

  const history=[entry,next.entry];
  const restored=await decodeSave(await encodeSave(next.state,history));
  assert.deepEqual(restored,{state:next.state,history});
  const missing=structuredClone(history);
  missing[1].events=missing[1].events.filter(event=>event.type!=='birth');
  await assert.rejects(encodeSave(next.state,missing),/рожд/i);
  const duplicated=structuredClone(history);
  duplicated[1].events.push(birth);
  await assert.rejects(encodeSave(next.state,duplicated),/рожд|событи/i);
});

async function simulate(opening,turns,expectedHistory) {
  let state=opening.state;
  let peakLiving=state.npcs.filter(npc=>npc.alive).length;
  let peakRecords=state.npcs.length;
  const history=[opening.entry];
  for(let i=1;i<=turns;i++){
    const previous=state;
    const next=await playTurn(previous,wait,{history});
    state=next.state;
    assert.equal(state.time-previous.time,daysPerTurn*minutesPerDay);
    assert.equal(next.entry.results.length,daysPerTurn);
    if(expectedHistory)assert.deepEqual(next.entry,expectedHistory[i],`ход ${i}`);
    history.push(next.entry);
    peakLiving=Math.max(peakLiving,state.npcs.filter(npc=>npc.alive).length);
    peakRecords=Math.max(peakRecords,state.npcs.length);
  }
  return {state,history,peakLiving,peakRecords};
}

function depthOf(state,id,visited=new Set()) {
  assert.ok(!visited.has(id),`цикл родословной ${id}`);
  const person=state.family.people[id];
  assert.ok(person,`отсутствует житель ${id}`);
  const parents=[person.mother,person.father].filter(Boolean);
  const older=new Set([...visited,id]);
  return 1+Math.max(0,...parents.map(parent=>depthOf(state,parent,older)));
}

test('сто игровых лет в обычной кампании дают повторяемую родословную и читаемый архив',async(t)=>{
  const opening=await make();
  const turns=Math.ceil(100*daysInYear/daysPerTurn);
  const {state,history,peakLiving,peakRecords}=await simulate(opening,turns);
  assert.equal(validateState(state),true);
  validateHistory(state,history);
  const generations=Math.max(...state.npcs.map(npc=>depthOf(state,npc.id)));
  const eventCounts={};
  for(const {events} of history){
    for(const {type} of events)eventCounts[type]=(eventCounts[type]??0)+1;
  }
  const archive=await encodeSave(state,history);
  const bytes=Buffer.byteLength(archive);
  t.diagnostic(JSON.stringify({turns,days:(state.time-opening.state.time)/minutesPerDay,
    peakLiving,peakRecords,generations,births:eventCounts.birth??0,marriages:eventCounts.marriage??0,bytes,
    familyBytes:Buffer.byteLength(JSON.stringify(state.family))}));
  assert.ok(generations>=3,`поколений за 100 лет: ${generations}`);
  assert.ok(eventCounts.birth>0);
  assert.ok(eventCounts.marriage>0);
  assert.ok(peakRecords<=npcRecordLimit);
  assert.ok(bytes<MAX_SAVE_BYTES);
  const restored=await decodeSave(archive);
  assert.deepEqual(restored,{state,history});
  const repeat=await simulate(opening,turns,history);
  assert.deepEqual(repeat.state,state);
  assert.equal(repeat.peakLiving,peakLiving);
  assert.equal(repeat.peakRecords,peakRecords);
  assert.equal(await encodeSave(repeat.state,repeat.history),archive);
});

test('большая популяция около предела NPC продолжает игру и сохраняет все записи',async(t)=>{
  const opening=await coLocated({mechanics:{economy:false}});
  const {state:initial,entry}=opening;
  setDay(initial,89);
  entry.time=initial.time;
  initial.locations[2].shelter=false;
  while(initial.npcs.length<npcRecordLimit-1){
    const index=initial.npcs.length;
    const alive=index<19;
    const npc=addPerson(initial,'Житель '+index,alive?22+index%12:80,'place-'+(1+index%2));
    npc.alive=alive;
    if(!alive)npc.hp=0;
  }
  ensureFamily(initial);
  const [a,b]=initial.npcs.map(npc=>npc.id);
  assert.ok(createUnion(initial,a,b,'love',89,eventSink(initial,entry.events)));
  assert.equal(validateState(initial),true);
  const turns=Math.ceil(3*daysInYear/daysPerTurn);
  const {state,history,peakLiving,peakRecords}=await simulate(opening,turns);
  assert.equal(validateState(state),true);
  validateHistory(state,history);
  assert.equal(peakLiving,20);
  assert.equal(peakRecords,npcRecordLimit);
  assert.ok(initial.npcs.every(npc=>state.npcs.some(current=>current.id===npc.id)));
  const archive=await encodeSave(state,history);
  const bytes=Buffer.byteLength(archive);
  assert.ok(bytes<MAX_SAVE_BYTES);
  assert.deepEqual(await decodeSave(archive),{state,history});
  t.diagnostic(JSON.stringify({turns,days:(state.time-initial.time)/minutesPerDay,peakLiving,peakRecords,bytes,
    familyBytes:Buffer.byteLength(JSON.stringify(state.family))}));
});
