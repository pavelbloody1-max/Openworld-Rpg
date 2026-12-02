import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCampaign, playTurn, generateCharacter } from '../dist/game/session.js';
import { validateState, validateTransition } from '../dist/game/validation.js';
import { recall, contextForNPC } from '../dist/game/memory.js';
import { encodeSave, decodeSave } from '../dist/game/save.js';
import { createAI } from '../dist/game/ai.js';
import { genres } from '../dist/game/catalog.js';

const make = (extra = {}) => createCampaign({
  genre: 'fantasy', name: 'Испытательная долина', seed: 42, difficulty: 'story',
  character: { name: 'Элин', occupation: 'Следопыт', skills: { insight: 4, charm: 4, craft: 4, might: 4 } }, ...extra
});
const step = (state, input, history = [], ai = null) => playTurn(state, input, { history, ai });

test('разные жанры, произвольный мир, персонажи и механики', async () => {
  const a = await make(), b = await make({genre:'space'}), c = await make({
    genre:'custom', name:'Океан облаков', description:'Три плавучих острова без электричества.',
    location:'Верфь над облаками', rules:'Огонь запрещён', character:{name:'Рин', age:33, biography:'Смотритель парусов'}
  });
  assert.notEqual(a.state.locations[0].name,b.state.locations[0].name);
  assert.notDeepEqual(a.state.rules.enabled,b.state.rules.enabled);
  assert.equal(c.state.locations[0].name,'Верфь над облаками');
  assert.match(c.state.world.description,/электричества/);
  assert.equal(c.state.hero.biography,'Смотритель парусов');
  assert.equal(c.state.world.laws,'Огонь запрещён');
  assert.notEqual(a.state.id,b.state.id);
  assert.notDeepEqual(await generateCharacter('fantasy',12),await generateCharacter('space',12));
  assert.equal(validateState(c.state),true);
});

test('осмотр, невозможная телепортация, необычное действие, составной ход', async () => {
  const {state} = await make();
  const view = await step(state,'Присматриваюсь к следам на дороге');
  assert.equal(view.entry.results[0].type,'inspect');
  const impossible = await step(view.state,'Я телепортируюсь на Луну');
  assert.equal(impossible.entry.results[0].ok,false);
  assert.equal(impossible.state.time,view.state.time);
  const bizarre = await step(impossible.state,'Рисую карту тумана на обратной стороне письма');
  assert.equal(bizarre.entry.results[0].type,'creative');
  const multi = await step(bizarre.state,'Я осматриваюсь, отдыхаю и пью воду');
  assert.deepEqual(multi.entry.results.map(x=>x.type),['inspect','rest','consume']);
  assert.equal(multi.state.hero.inventory.water,1);
});

test('разговор меняет отношения, торговля обменивает ресурсы и сохраняет запас', async () => {
  const {state} = await make();
  const merchant = state.npcs.find(x=>x.role==='merchant');
  const result = await step(state,'Подхожу к торговцу, внимательно рассматриваю его товары и предлагаю обменять меч на продовольствие');
  assert.deepEqual(result.entry.results.map(x=>x.type),['approach','inspect','trade']);
  assert.equal(result.entry.results[2].ok,true);
  assert.equal(result.state.hero.inventory.tool,undefined);
  assert.equal(result.state.hero.inventory.food,3);
  assert.equal(result.state.npcs.find(x=>x.id===merchant.id).inventory.tool,1);
  const talk = await step(result.state,'Говорю с торговцем о пропавших путниках');
  assert.ok(talk.state.npcs.find(x=>x.id===merchant.id).relation > merchant.relation);
  assert.ok(talk.state.npcs.find(x=>x.id===merchant.id).memories.length);
  const poor = structuredClone(talk.state); poor.hero.money=0;
  const buy = await step(poor,'Покупаю воду у торговца');
  assert.equal(buy.entry.results[0].ok,false);
  assert.equal(buy.state.hero.inventory.water,poor.hero.inventory.water);
});

test('NPC знает собственные наблюдения, и память извлекает старый эпизод', async () => {
  const {state,entry} = await make();
  const a=await step(state,'Рассказываю торговцу про алый метеорит');
  const b=await step(a.state,'Исследую окрестности');
  const merchant=a.state.npcs.find(x=>x.role==='merchant');
  const other=a.state.npcs.find(x=>x.role!=='merchant');
  assert.match(JSON.stringify(contextForNPC(merchant)),/алый метеорит/);
  assert.doesNotMatch(JSON.stringify(contextForNPC(other)),/алый метеорит/);
  assert.ok(recall([entry,a.entry,b.entry],'метеорит',1).some(x=>x.revision===a.entry.revision));
});

test('экспорт, повреждённый архив, восстановление и непрерывность времени', async () => {
  const {state,entry} = await make();
  const a=await step(state,'Отдыхаю');
  const file=await encodeSave(a.state,[entry,a.entry]);
  const loaded=await decodeSave(file);
  assert.deepEqual(loaded.state,a.state);
  assert.deepEqual(loaded.history,[entry,a.entry]);
  await assert.rejects(decodeSave(file.replace('Элин','Элн')),/целостност/);
  const altered=structuredClone(a.state); altered.time=state.time-1;
  assert.throws(()=>validateTransition(state,altered),/время/i);
  const broken=structuredClone(a.state); broken.hero.inventory.ghost=1;
  assert.throws(()=>validateState(broken),/инвентар/i);
  const resurrect=structuredClone(state); resurrect.npcs[0].alive=false; resurrect.npcs[0].hp=0;
  assert.throws(()=>validateTransition(resurrect,a.state),/воскрес|воскреш/i);
  const next=await step(loaded.state,'Осматриваюсь',loaded.history);
  assert.equal(next.state.revision,2);
});

test('120 ходов, внешние события, сезоны, повторяемость симуляции', async () => {
  const {state,entry} = await make();
  let current=state;
  const history=[entry];
  for(let n=0;n<120;n++){
    const result=await step(current,'Жду до утра',history);
    history.push(result.entry);
    current=result.state;
    assert.equal(validateState(current),true);
  }
  assert.equal(current.revision,120);
  assert.ok(current.time-state.time >= 60*24*60);
  assert.ok(history.flatMap(x=>x.events).some(x=>x.location && x.location!==state.hero.location));
  assert.notEqual(current.weather,state.weather);
  const repeat=await step(state,'Жду до утра');
  assert.deepEqual(repeat.state,(await step(state,'Жду до утра')).state);
  const restored=await decodeSave(await encodeSave(current,history));
  assert.equal(restored.history.length,121);
});

test('ошибка, неподдерживаемые намерения и противоречивый текст модели', async () => {
  const {state}=await make();
  const down={interpret:async()=>{throw Error('offline')},narrate:async()=>{throw Error('offline')}};
  const fallback=await step(state,'Отдыхаю',[],down);
  assert.equal(fallback.entry.results[0].type,'rest');
  assert.equal(fallback.entry.engine,'fallback');
  const fake={interpret:async()=>({intents:[{type:'grant',amount:999999}]}),narrate:async()=>({atmosphere:'Вы получили 999999 монет.',facts:['invented']})};
  const bad=await step(state,'Осматриваюсь',[],fake);
  assert.equal(bad.state.hero.money,state.hero.money);
  assert.equal(bad.entry.flavor,'');
  assert.match(bad.entry.notice,/модел/i);
});

test('транспорт Ollama и облачного API, ошибки конфигурации и HTTP', async () => {
  const requests=[];
  const fetcher=async(url,options)=>{
    requests.push({url,headers:options.headers,body:JSON.parse(options.body)});
    return {ok:true,json:async()=>({message:{content:'{"intents":[{"type":"rest"}]}'},choices:[{message:{content:'{"intents":[{"type":"rest"}]}'}}]})};
  };
  assert.deepEqual(await createAI({mode:'ollama',model:'qwen3:4b'},fetcher).interpret({}),{intents:[{type:'rest'}]});
  assert.equal(requests[0].url,'http://127.0.0.1:11434/api/chat');
  assert.equal(requests[0].body.think,false);
  await createAI({mode:'llama'},fetcher).interpret({scene:{people:[{id:'npc-0'}],routes:[{id:'place-1'}]}});
  assert.deepEqual(requests.at(-1).body.response_format.schema.properties.intents.items.properties.target.enum,['npc-0','place-1',null]);
  await createAI({mode:'cloud',url:'https://example.test/v1',key:'test',model:'open'},fetcher).interpret({});
  assert.equal(requests.at(-1).url,'https://example.test/v1/chat/completions');
  assert.equal(requests.at(-1).headers.Authorization,'Bearer test');
  assert.throws(()=>createAI({mode:'cloud',url:'http://example.test/v1',model:'open'}),/HTTPS/);
  await assert.rejects(createAI({mode:'ollama'},async()=>({ok:false,status:503})).interpret({}),/503/);
});

test('законы мира, неизвестные NPC, экипировка и защита от повторной улики', async () => {
  const {state}=await make({rules:'Торговля запрещена.'});
  const ban=await step(state,'Покупаю воду у торговца');
  assert.match(ban.entry.results[0].text,/законом мира/);
  const nobody=await step(state,'Говорю с Наполеоном о торговом пути');
  assert.equal(nobody.entry.results[0].ok,false);
  const a=await step(state,'Осматриваюсь');
  const b=await step(a.state,'Осматриваюсь');
  assert.equal(b.state.quests[0].progress,1);
  assert.throws(()=>{
    const broken=structuredClone(b.state);broken.hero.equipment.push('gear');
    validateState(broken);
  },/инвентар/i);
  const gear=structuredClone(b.state);gear.hero.inventory.gear=1;
  assert.ok((await step(gear,'Надеваю защитное снаряжение')).state.hero.equipment.includes('gear'));
});

test('адаптер llama.cpp запрашивает схему и AI-профиль не выдаёт имущество', async () => {
  let payload;
  const connection=createAI({mode:'llama',model:'qwen'},async(url,request)=>{
    assert.equal(url,'http://127.0.0.1:8081/v1/chat/completions');
    payload=JSON.parse(request.body);
    return {ok:true,json:async()=>({choices:[{message:{content:'{"name":"Ида","age":32,"inventory":{"food":20},"goals":["Починить маяк"]}'}}]})};
  });
  const result=await generateCharacter('sci',23,'Инженер',connection);
  assert.equal(result.name,'Ида');
  assert.equal(result.inventory,undefined);
  assert.equal(payload.response_format.schema.type,'object');
  assert.equal(payload.chat_template_kwargs.enable_thinking,false);
});

test('генерация мира и повествования через контракт модели с ограниченным контекстом NPC', async () => {
  const mock={
    world:async()=>({name:'Долина маяков',description:'Цепь островов',opening:'В бухте погас маяк. У берега появился д',
      places:[{name:'Бухта'},{name:'Маяк'},{name:'Пирс'}],
      npcs:[{name:'Ида'},{name:'Лев'},{name:'Ада'}],money:999999}),
    interpret:async()=>({intents:[{type:'talk',target:'npc-0',text:'Говорю с Идой'}]}),
    narrate:async payload=>{
      assert.equal(payload.speaker.name,'Ида');
      assert.equal(payload.memory,undefined);
      return {atmosphere:'В бухте пахнет солью и смолой.',dialogue:'Ида: «Я надеюсь наладить поставки.»',facts:['r0'],suggestions:[]};
    }
  };
  const entry=await createCampaign({genre:'custom',seed:42,difficulty:'story'},mock);
  assert.equal(entry.entry.engine,'model');
  assert.equal(entry.state.world.name,'Долина маяков');
  assert.equal(entry.state.world.opening,'В бухте погас маяк.');
  assert.equal(entry.state.hero.money,16);
  const a=await step(entry.state,'Говорю с Идой',[entry.entry],mock);
  assert.equal(a.entry.engine,'model');
  assert.match(a.entry.flavor,/пахнет солью/);
  assert.match(a.entry.flavor,/Ида добавляет: «Я надеюсь наладить поставки\.»/);
  assert.equal(a.state.hero.money,16);
});

test('ответ модели не подменяет явный отдых сбором ресурсов', async () => {
  const {state}=await make();
  const model={
    interpret:async()=>({intents:[{type:'collect',item:'ore'}]}),
    narrate:async()=>({atmosphere:'В укрытии слышен тихий шум листвы.',dialogue:'',facts:['r0'],suggestions:[]})
  };
  const advanced=await step(state,'Я отдыхаю',[],model);
  assert.equal(advanced.entry.results[0].type,'rest');
  assert.equal(advanced.state.hero.inventory.ore,undefined);
  assert.match(advanced.entry.flavor,/шум листвы/);
});

test('все жанры и успешный экспорт кампании после 1000 ходов', async () => {
  for(const genre of Object.keys(genres)){
    const {state,entry}=await make({genre});
    const result=await step(state,'Осматриваюсь',[entry]);
    assert.equal(result.entry.results[0].type,'inspect');
  }
  const {state,entry}=await make();
  const actions=['Жду до утра','Исследую окрестности','Отдыхаю','Осматриваюсь'];
  const history=[entry];
  let current=state;
  for(let turn=0;turn<1000;turn++){
    const advanced=await step(current,actions[turn%actions.length],history);
    current=advanced.state;
    history.push(advanced.entry);
  }
  const restored=await decodeSave(await encodeSave(current,history));
  assert.equal(restored.history.length,1001);
  assert.deepEqual(restored.state,current);
});

test('смерть, наследование, сохранение мира и повторная смена героя', async () => {
  const {succeedHero}=await import('../dist/game/succession.js');
  const first=await make({difficulty:'hard'});
  const journal=[first.entry];
  let state=first.state;
  for(const action of ['Дарю воду торговцу','Обещаю торговцу принести письмо','Записываю имя поручителя']){
    const next=await step(state,action,journal);
    state=next.state;
    journal.push(next.entry);
  }
  assert.equal(state.obligations.length,1);
  assert.ok(state.npcs[0].relation>0);
  assert.equal(state.hero.notes.length,1);
  assert.throws(()=>succeedHero(state,{name:'Ника'}),/жив/);
  let fall;
  while(state.hero.alive&&journal.length<30){
    fall=await step(state,'Жду до утра',journal);
    state=fall.state;
    journal.push(fall.entry);
  }
  assert.equal(state.hero.alive,false);
  assert.deepEqual(fall.entry.events.find(x=>x.type==='death').actors,['hero']);
  await assert.rejects(step(state,'Отдыхаю'),/погиб/);
  assert.throws(()=>succeedHero(state,{name:' '}),/имя/);

  const next=succeedHero(state,{name:'Ника',occupation:'Картограф',age:31});
  assert.equal(next.state.id,state.id);
  assert.equal(next.state.time,state.time);
  assert.equal(next.state.revision,state.revision+1);
  assert.deepEqual(next.state.world,state.world);
  assert.deepEqual(next.state.locations,state.locations);
  assert.deepEqual(next.state.quests,state.quests);
  assert.equal(next.state.hero.name,'Ника');
  assert.equal(next.state.hero.occupation,'Картограф');
  assert.equal(next.state.hero.age,31);
  assert.notEqual(next.state.hero.id,state.hero.id);
  assert.equal(next.state.hero.location,state.hero.location);
  for(const field of ['inventory','equipment','money'])assert.deepEqual(next.state.hero[field],state.hero[field]);
  assert.equal(next.state.hero.xp,0);
  assert.deepEqual(next.state.hero.notes,[]);
  assert.equal(next.state.lineage[0].profile.notes.length,1);
  assert.deepEqual(next.state.lineage[0].profile,state.hero);
  assert.equal(next.state.lineage[0].relations['npc-0'],state.npcs[0].relation);
  assert.equal(next.state.npcs[0].relation,0);
  assert.deepEqual(next.state.npcs[0].memories,state.npcs[0].memories);
  assert.match(JSON.stringify(contextForNPC(next.state.npcs[0],next.state)),/Элин/);
  assert.equal(next.entry.actorId,next.state.hero.id);
  assert.equal(next.entry.events[0].type,'succession');
  assert.throws(()=>{
    const altered=structuredClone(next.state);
    altered.hero.money++;
    validateTransition(state,altered);
  },/наследств/);

  journal.push(next.entry);
  const oldPromise=await step(next.state,'Выполняю обещание торговцу',journal);
  assert.equal(oldPromise.entry.results[0].ok,false);
  assert.equal(oldPromise.state.obligations[0].status,'open');
  state=oldPromise.state;
  journal.push(oldPromise.entry);
  while(state.hero.alive&&journal.length<60){
    fall=await step(state,'Жду до утра',journal);
    state=fall.state;
    journal.push(fall.entry);
  }
  assert.equal(state.hero.alive,false);
  assert.deepEqual(fall.entry.events.find(x=>x.type==='death').actors,[next.state.hero.id]);
  const third=succeedHero(state,{name:'Глеб'});
  assert.deepEqual(third.state.lineage.map(x=>x.profile.name),['Элин','Ника']);
  const loaded=await decodeSave(await encodeSave(third.state,[...journal,third.entry]));
  assert.deepEqual(loaded.state,third.state);
  const badJournal=structuredClone(loaded.history);
  badJournal.at(-1).actorId='hero';
  await assert.rejects(encodeSave(loaded.state,badJournal),/герой журнала/i);
});

test('архив 0.1.0 сохраняет авторство записей при первой смене героя', async () => {
  const {succeedHero}=await import('../dist/game/succession.js');
  const first=await make();
  const promise=await step(first.state,'Обещаю торговцу вернуться',[first.entry]);
  const state=structuredClone(promise.state);
  state.hero.alive=false;
  state.hero.hp=0;
  delete state.lineage;
  for(const item of state.obligations)delete item.actorId;
  for(const npc of state.npcs)for(const item of npc.memories)delete item.actorId;
  const history=structuredClone([first.entry,promise.entry]);
  for(const entry of history)delete entry.actorId;
  const payload={state,history};
  const json=JSON.stringify(payload);
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(json));
  const sha256=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
  const loaded=await decodeSave(JSON.stringify({format:'infinite-worlds',version:1,sha256,payload}));
  const next=succeedHero(loaded.state,{name:'Мира'});
  assert.equal(next.state.lineage[0].id,'hero');
  assert.equal((await step(next.state,'Выполняю обещание торговцу')).entry.results[0].ok,false);
  assert.match(JSON.stringify(contextForNPC(next.state.npcs[0],next.state)),/Элин/);
  assert.equal(JSON.parse(await encodeSave(next.state,[...loaded.history,next.entry])).version,6);
});

test('после гибели модель не возвращает предложения для погибшего героя', async () => {
  const {state}=await make({difficulty:'hard'});
  state.hero.hp=1;
  state.hero.thirst=100;
  const model={
    interpret:async()=>({intents:[{type:'wait',text:'Жду до утра'}]}),
    narrate:async()=>({atmosphere:'На рассвете ветер стихает.',dialogue:'',facts:['r0'],suggestions:['Осматриваюсь']})
  };
  const last=await step(state,'Жду до утра',[],model);
  assert.equal(last.state.hero.alive,false);
  assert.deepEqual(last.entry.suggestions,[]);
});

test('сильный ответный удар оставляет травму, которая переживает сохранение и лечится', async () => {
  const opening=await make({difficulty:'hard',character:{name:'Рин',skills:{might:0},inventory:{kit:1}}});
  const state=opening.state;
  state.rng=1000;
  const first=await step(state,'Нападаю на торговца',[opening.entry]);
  assert.equal(first.entry.results[0].ok,false);
  assert.ok(first.entry.events.some(event=>event.type==='condition'&&event.text.includes('Травма')));
  assert.equal(first.state.hero.health.conditions.injury.remaining,960);
  const loaded=await decodeSave(await encodeSave(first.state,[opening.entry,first.entry]));
  assert.deepEqual(loaded.state.hero.health,first.state.hero.health);

  const walked=await step(loaded.state,'Иду в «Старый тракт»');
  assert.equal(walked.entry.results[0].minutes,71);
  assert.equal(walked.state.hero.energy,first.state.hero.energy-14);
  assert.equal(walked.state.hero.health.conditions.injury.remaining,960);
  const exposedRest=await step(walked.state,'Отдыхаю 2 часа');
  assert.equal(exposedRest.entry.results[0].minutes,120);
  assert.equal(exposedRest.state.hero.health.conditions.injury.remaining,960);

  const treated=await step(exposedRest.state,'Использую аптечку');
  assert.equal(treated.entry.results[0].ok,true);
  assert.equal(treated.state.hero.inventory.kit,undefined);
  assert.equal(treated.state.hero.health.conditions.injury.remaining,480);
  const refused=await step(treated.state,'Использую аптечку');
  assert.equal(refused.entry.results[0].ok,false);
  assert.equal(refused.state.time,treated.state.time);
  assert.deepEqual(refused.state.hero.health,treated.state.hero.health);
  const home=await step(refused.state,'Иду в «Туманная застава»');
  const rested=await step(home.state,'Отдыхаю 8 часов');
  assert.equal(rested.state.hero.health.conditions.injury,undefined);
  assert.ok(rested.entry.events.some(event=>event.type==='recovery'));
});

test('лихорадка зависит от накопленного воздействия и отдыха в укрытии', async () => {
  const {state}=await make({difficulty:'balanced',character:{name:'Рин',inventory:{kit:1}}});
  state.weather='Мелкий дождь';
  state.locations[0].shelter=false;
  const one=await step(state,'Жду 2 часа');
  assert.equal(one.state.hero.health.exposure,120);
  assert.deepEqual(one.state.hero.health.conditions,{});
  const two=await step(one.state,'Жду 1 час');
  assert.equal(two.state.hero.health.conditions.fever.remaining,1440);
  assert.ok(two.entry.events.some(event=>event.type==='condition'));
  assert.ok(two.entry.suggestions.includes('Использую аптечку'));
  assert.ok(two.entry.suggestions.includes('Иду в «Мшистый перевал»'));

  const treated=await step(two.state,'Лечу лихорадку аптечкой');
  assert.equal(treated.state.hero.health.conditions.fever.remaining,720);
  const sheltered=await step(treated.state,'Иду в «Мшистый перевал»');
  const recovered=await step(sheltered.state,'Отдыхаю 12 часов');
  assert.deepEqual(recovered.state.hero.health.conditions,{});
  assert.ok(recovered.entry.events.some(event=>event.type==='recovery'));

  const protectedState=structuredClone(state);
  protectedState.locations[0].shelter=true;
  const protectedTurn=await step(protectedState,'Жду 4 часа');
  assert.deepEqual(protectedTurn.state.hero.health.conditions,{});
  assert.equal(protectedTurn.state.hero.health.exposure,0);
  const storyState=structuredClone(state);
  storyState.rules.difficulty='story';
  assert.deepEqual((await step(storyState,'Жду 4 часа')).state.hero.health.conditions,{});
});

test('состояния здоровья проверяются, и преемник начинает без болезней предшественника', async () => {
  const {succeedHero}=await import('../dist/game/succession.js');
  const {state}=await make();
  state.hero.health={exposure:0,conditions:{injury:{since:state.time,remaining:300}}};
  assert.equal(validateState(state),true);
  const invalid=structuredClone(state);
  invalid.hero.health.conditions.injury.since++;
  assert.throws(()=>validateState(invalid),/здоров/i);
  const unrelated=structuredClone(state);
  unrelated.hero.health.conditions.unknown={since:state.time,remaining:60};
  assert.throws(()=>validateState(unrelated),/здоров/i);
  const deceased=structuredClone(state);
  deceased.hero.alive=false;
  deceased.hero.hp=0;
  const next=succeedHero(deceased,{name:'Ника'});
  assert.deepEqual(next.state.hero.health,{exposure:0,conditions:{}});
  assert.equal(next.state.lineage[0].profile.health.conditions.injury.remaining,300);
});

test('лихорадка ухудшает проверки, замедляет восстановление сил и проходит за зачтённые минуты', async () => {
  const opening=await make({difficulty:'balanced',character:{name:'Ника',skills:{charm:1}}});
  const healthy=opening.state;
  healthy.hero.energy=40;
  const sick=structuredClone(healthy);
  sick.hero.health.conditions.fever={since:sick.time,remaining:30};
  const normalTalk=await step(healthy,'Говорю с торговцем о погоде');
  const sickTalk=await step(sick,'Говорю с торговцем о погоде');
  assert.equal(sickTalk.entry.results[0].roll.chance,normalTalk.entry.results[0].roll.chance-10);
  assert.equal(sickTalk.state.hero.health.conditions.fever.remaining,30);
  const rest=await step(sick,'Отдыхаю 1 час');
  assert.equal(rest.entry.results[0].minutes,60);
  assert.equal(rest.state.hero.energy,60);
  assert.deepEqual(rest.state.hero.health.conditions,{});
});

test('аптечка не тратится на отсутствующее состояние и модель не может подменить лечение', async () => {
  const {state}=await make({character:{name:'Ника',inventory:{kit:1}}});
  state.hero.hp=55;
  const model={
    interpret:async()=>({intents:[{type:'rest',text:'Отдыхаю'}]}),
    narrate:async()=>({atmosphere:'Ветер стихает у заставы.',dialogue:'',facts:['r0'],suggestions:[]})
  };
  const invalid=await step(state,'Лечу лихорадку аптечкой',[],model);
  assert.equal(invalid.entry.results[0].ok,false);
  assert.equal(invalid.state.hero.inventory.kit,1);
  assert.equal(invalid.state.hero.hp,55);
  assert.equal(invalid.state.time,state.time);
  const generic=await step(invalid.state,'Использую аптечку',[],model);
  assert.equal(generic.entry.results[0].type,'consume');
  assert.equal(generic.state.hero.inventory.kit,undefined);
  assert.equal(generic.state.hero.hp,81);
});

test('эпизод здоровья не может подменить подпись и описание из каталога', async () => {
  const {activeConditions}=await import('../dist/game/health.js');
  const {state,entry}=await make();
  state.hero.health.conditions.injury={since:state.time,remaining:180,label:'Подмена',detail:'Чужое описание'};
  assert.equal(activeConditions(state.hero)[0].label,'Травма');
  assert.match(activeConditions(state.hero)[0].detail,/силовые/);
  assert.throws(()=>validateState(state),/здоров/i);
  await assert.rejects(encodeSave(state,[entry]),/здоров/i);
});

test('этапы отдыха и лечения сохраняют длительность и цель, когда модель сокращает фразы', async () => {
  const {state}=await make({character:{name:'Ника',inventory:{kit:1}}});
  state.hero.health.conditions={
    injury:{since:state.time,remaining:960},fever:{since:state.time,remaining:1440}
  };
  const narrate=async()=>({atmosphere:'За дверью слышны шаги.',dialogue:'',facts:['r0'],suggestions:[]});
  const treatment=await step(state,'Лечу лихорадку аптечкой',[],{
    interpret:async()=>({intents:[{type:'consume',item:'kit',text:'аптечкой'}]}),narrate
  });
  assert.equal(treatment.state.hero.health.conditions.fever.remaining,720);
  assert.equal(treatment.state.hero.health.conditions.injury.remaining,960);
  const rest=await step(treatment.state,'Отдыхаю 8 часов',[],{
    interpret:async()=>({intents:[{type:'rest',text:'Отдыхаю'}]}),narrate
  });
  assert.equal(rest.entry.results[0].minutes,480);
  assert.equal(rest.state.hero.health.conditions.injury.remaining,480);
});

test('отрицание и осмотр не расходуют аптечку и не засчитывают отдых', async () => {
  const {state}=await make({character:{name:'Ника',inventory:{kit:1}}});
  state.hero.health.conditions.injury={since:state.time,remaining:960};
  const narrate=async()=>({atmosphere:'С улицы доносится ветер.',dialogue:'',facts:['r0'],suggestions:[]});
  const medicalModel={interpret:async()=>({intents:[{type:'consume',item:'kit'}]}),narrate};
  const a=await step(state,'Не перевязываю рану',[],medicalModel);
  assert.equal(a.state.time,state.time);
  assert.equal(a.state.hero.inventory.kit,1);
  const b=await step(a.state,'Не отдыхаю',[],{interpret:async()=>({intents:[{type:'rest'}]}),narrate});
  assert.equal(b.state.time,a.state.time);
  assert.equal(b.state.hero.health.conditions.injury.remaining,960);
  const c=await step(b.state,'Осматриваю аптечку');
  assert.equal(c.entry.results[0].type,'inspect');
  assert.equal(c.state.hero.inventory.kit,1);
});

test('отдых требует фактического укрытия, включая достроенный проект игрока', async () => {
  const {state}=await make({character:{name:'Рин',inventory:{ore:3}}});
  state.locations[0].shelter=false;
  state.hero.health.conditions.injury={since:state.time,remaining:240};
  const outside=await step(state,'Отдыхаю 2 часа в укрытии');
  assert.equal(outside.state.hero.health.conditions.injury.remaining,240);
  const built=await step(outside.state,'Строю полевое убежище');
  assert.equal(built.state.projects[0].status,'building');
  const waited=await step(built.state,'Жду 24 часа');
  assert.equal(waited.state.projects[0].status,'ready');
  assert.equal(waited.state.hero.health.conditions.injury.remaining,240);
  const inside=await step(waited.state,'Отдыхаю 4 часа');
  assert.deepEqual(inside.state.hero.health.conditions,{});
});

test('модель не вытесняет подсказки для лечения и укрытия', async () => {
  const {state}=await make({character:{name:'Рин',inventory:{kit:1}}});
  state.hero.health.conditions.fever={since:state.time,remaining:1440};
  state.hero.hunger=48;
  state.hero.thirst=48;
  const model={
    interpret:async()=>({intents:[{type:'inspect',text:'Осматриваюсь'}]}),
    narrate:async()=>({
      atmosphere:'За дверью шепчет ветер.',dialogue:'',facts:['r0'],
      suggestions:['Жду 2 часа','Собираю сырьё']
    })
  };
  const advanced=await step(state,'Осматриваюсь',[],model);
  assert.equal(advanced.entry.engine,'model');
  assert.ok(advanced.entry.suggestions.includes('Использую аптечку'));
  assert.ok(advanced.entry.suggestions.includes('Отдыхаю 2 часа в укрытии'));
});

const minuteOfDay = day => (day-1)*1440;

async function worldBeforeBirth(extra={}) {
  const opening=await make(extra);
  opening.state.time=minuteOfDay(90)-60;
  opening.entry.time=opening.state.time;
  opening.state.hero.location='place-1';
  opening.state.hero.visited.push('place-1');
  opening.state.locations[2].shelter=false;
  return opening;
}

test('житель рождается за пределами текущей локации и сохраняется с неизменной датой рождения', async () => {
  const opening=await worldBeforeBirth();
  const previous=opening.state;
  const born=await step(previous,'Жду 1 час',[opening.entry]);
  const child=born.state.npcs.find(npc=>npc.birth);
  assert.ok(child);
  assert.equal(child.age,0);
  assert.equal(child.role,'resident');
  assert.equal(child.location,'place-0');
  assert.equal(child.birth.day,90);
  assert.equal(child.birth.location,'place-0');
  assert.equal(child.money,0);
  assert.deepEqual(child.inventory,{});
  assert.notEqual(child.location,born.state.hero.location);
  assert.equal(previous.npcs.length,3);
  assert.ok(born.entry.events.some(event=>event.type==='birth'&&event.actors[0]===child.id&&event.location===child.location));
  const loaded=await decodeSave(await encodeSave(born.state,[opening.entry,born.entry]));
  assert.deepEqual(loaded.state,born.state);

  const changed=structuredClone(born.state);
  changed.revision++;
  changed.npcs.at(-1).birth.day--;
  assert.throws(()=>validateTransition(born.state,changed),/рожд/i);
  const missing=structuredClone(born.entry);
  missing.events=missing.events.filter(event=>event.type!=='birth');
  await assert.rejects(encodeSave(born.state,[opening.entry,missing]),/рожд/i);
});

test('без подходящего укрытия или взрослого жителя рождение пропускается', async () => {
  const noShelter=await worldBeforeBirth();
  noShelter.state.locations[0].shelter=false;
  const withoutShelter=await step(noShelter.state,'Жду 1 час');
  assert.equal(withoutShelter.state.npcs.length,3);
  const noAdult=await worldBeforeBirth();
  for(const npc of noAdult.state.npcs)npc.age=15;
  const withoutAdult=await step(noAdult.state,'Жду 1 час');
  assert.equal(withoutAdult.state.npcs.length,3);
  assert.ok(!withoutAdult.entry.events.some(event=>event.type==='birth'));
});

test('взросление считается от дня рождения и открывает обычное поведение взрослых', async () => {
  const opening=await worldBeforeBirth();
  const born=await step(opening.state,'Жду 1 час');
  const child=born.state.npcs.find(npc=>npc.birth);
  assert.ok(child);
  const childName=child.name;
  born.state.hero.location=child.location;
  const beforeTalk=await step(born.state,'Говорю с «'+childName+'»');
  assert.equal(beforeTalk.entry.results[0].ok,false);
  assert.match(beforeTalk.entry.results[0].text,/мал|разговор/i);
  const beforeAttack=await step(born.state,'Нападаю на «'+childName+'»');
  assert.equal(beforeAttack.entry.results[0].ok,false);
  assert.equal(beforeAttack.state.npcs.find(x=>x.id===child.id).hp,child.hp);

  const adulthood=structuredClone(born.state);
  adulthood.time=minuteOfDay(child.birth.day+18*365)-60;
  adulthood.npcs.find(x=>x.id===child.id).age=17;
  const next=await step(adulthood,'Жду 1 час');
  const adult=next.state.npcs.find(x=>x.id===child.id);
  assert.equal(adult.age,18);
  assert.deepEqual(adult.birth,child.birth);
  assert.equal(adult.name,childName);
  assert.ok(next.entry.events.some(event=>event.type==='coming-of-age'&&event.actors[0]===child.id));
  const talk=await step(next.state,'Говорю с «'+childName+'»');
  assert.equal(talk.entry.results[0].npc,child.id);
  assert.equal(talk.entry.results[0].minutes,15);
});

test('непрерывный 18-летний прогон сохраняет взросление и историю популяции', async () => {
  const opening=await worldBeforeBirth();
  let state=opening.state;
  const history=[opening.entry];
  const birth=await step(state,'Жду 1 час',history);
  state=birth.state;
  history.push(birth.entry);
  const resident=state.npcs.find(npc=>npc.birth);
  assert.ok(resident);
  const lastDay=resident.birth.day+18*365;
  const daysPerTurn=6;
  const wait=Array(daysPerTurn).fill('Жду 24 часа').join('. ');
  while(state.time<minuteOfDay(lastDay)){
    const turn=await step(state,wait,history);
    state=turn.state;
    history.push(turn.entry);
  }
  assert.equal(state.npcs.find(npc=>npc.id===resident.id).age,18);
  const milestones=history.flatMap(entry=>entry.events).filter(event=>
    event.actors.includes(resident.id)&&['birth','growth','coming-of-age'].includes(event.type));
  assert.deepEqual(milestones.map(event=>event.type),['birth','growth','growth','coming-of-age']);
  assert.deepEqual(milestones.map(event=>Math.floor(event.time/1440)+1),[0,6,12,18].map(year=>resident.birth.day+year*365));
  const loaded=await decodeSave(await encodeSave(state,history));
  assert.deepEqual(loaded.state,state);
  assert.equal(loaded.history.length,history.length);
});

test('достроенное к суточной проверке укрытие учитывается независимо от деления ожидания', async () => {
  const opening=await worldBeforeBirth();
  const state=opening.state;
  state.locations[0].shelter=false;
  state.projects.push({
    id:'shelter-place-0',title:'Полевое убежище',location:'place-0',ready:state.time+30,status:'building'
  });
  const hour=await step(state,'Жду 1 час');
  const firstHalf=await step(state,'Жду');
  const secondHalf=await step(firstHalf.state,'Жду');
  assert.equal(hour.state.time,secondHalf.state.time);
  assert.equal(hour.state.projects[0].status,'ready');
  assert.ok(hour.entry.events.some(event=>event.type==='birth'));
  assert.deepEqual(hour.state.npcs.find(npc=>npc.birth),secondHalf.state.npcs.find(npc=>npc.birth));
});

test('точное имя новорождённого имеет приоритет над похожим именем взрослого', async () => {
  const opening=await worldBeforeBirth({genre:'medieval',seed:50});
  const born=await step(opening.state,'Жду 1 час');
  const resident=born.state.npcs.find(npc=>npc.birth);
  assert.equal(resident.name,'Мирта Корн');
  assert.equal(born.state.npcs[0].name,'Мира Корн');
  born.state.hero.location=resident.location;
  for(const action of ['Нападаю на «Мирта Корн»','Нападаю на Мирта Корн']){
    const result=await step(born.state,action);
    assert.equal(result.entry.results[0].ok,false);
    assert.match(result.entry.results[0].text,/взрослыми/);
    assert.equal(result.state.npcs[0].hp,born.state.npcs[0].hp);
  }
  const nobody=await step(born.state,'Нападаю на «Неизвестный житель»',[],{
    interpret:async()=>({intents:[{type:'attack',target:'npc-0'}]}),
    narrate:async()=>({atmosphere:'В переулке тихо.',dialogue:'',facts:['r0'],suggestions:[]})
  });
  assert.equal(nobody.entry.results[0].ok,false);
  assert.equal(nobody.state.time,born.state.time);
  assert.equal(nobody.state.npcs[0].hp,born.state.npcs[0].hp);
});

test('точная цель защищена со свободным порядком слов, а кавычки вокруг товара сохраняют бартер', async () => {
  const opening=await worldBeforeBirth({genre:'medieval',seed:50});
  const born=await step(opening.state,'Жду 1 час');
  born.state.hero.location='place-0';
  const action='Я резко нападаю на «Мирта Корн»';
  const protectedTarget=await step(born.state,action,[],{
    interpret:async()=>({intents:[{type:'attack',target:'npc-0',text:action}]}),
    narrate:async()=>({atmosphere:'В переулке тихо.',dialogue:'',facts:['r0'],suggestions:[]})
  });
  assert.equal(protectedTarget.entry.results[0].ok,false);
  assert.match(protectedTarget.entry.results[0].text,/взрослыми/);
  assert.equal(protectedTarget.state.npcs[0].hp,born.state.npcs[0].hp);
  const barter=await step(born.state,'Предлагаю обменять меч на «Дорожный паёк»');
  assert.equal(barter.entry.results[0].ok,true);
  assert.equal(barter.state.hero.inventory.food,born.state.hero.inventory.food+1);
});
