import { difficulties, genres, itemIds, npcRoles, skillLabels } from './catalog.js';
import { conditions, exposureLimit } from './health.js';
import { estateCustomCategories, estateCustomSplits, estatePolicies, validateEstateState } from './estate.js';
import { validateFamily } from './kinship.js';
import { ageFromBirth, npcRecordLimit } from './lifecycle.js';
import { isAdult } from './npc.js';
import { dayOf } from './time.js';
import { byId } from './util.js';

const integer = (x, min=0, max=Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(x)&&x>=min&&x<=max;
const text = (x, max=2400) => typeof x==='string'&&x.length<=max;
const record = x => x!==null&&typeof x==='object'&&!Array.isArray(x);
const list = (x, max, check) => Array.isArray(x)&&x.length<=max&&x.every(check);
const key = (x,k) => Object.hasOwn(x,k);
const distinct = x => new Set(x).size===x.length;
const sameValue = (a,b) => JSON.stringify(a)===JSON.stringify(b);
const requireThat = (valid, error) => {if(!valid)throw Error(error);};
const id = x => typeof x==='string'&&/^[a-z0-9-]{1,80}$/i.test(x);
const entities = (x,max) => list(x,max,a=>record(a)&&id(a.id))&&distinct(x.map(a=>a.id));
const words=x=>list(x,40,y=>text(y));
const bag=x=>record(x)&&Object.entries(x).every(([k,n])=>itemIds.includes(k)&&integer(n,1));
const stats=x=>record(x)&&Object.keys(skillLabels).every(k=>integer(x[k],0,10));
const alive = x=>Number.isFinite(x.hp)&&x.hp>=0&&x.hp<=100&&x.alive===(x.hp>0);
const amount=x=>integer(x,0,100);
const receipts=x=>list(x,300,y=>record(y)&&integer(y.time)&&text(y.text,1000));
const reasons=['death','retirement','transfer','choice','story'];

function validateGenerations(state,placeExists,actorExists) {
  const {succession,avatars}=state;
  if(succession===undefined){
    requireThat(avatars===undefined&&state.wills===undefined&&state.willHistory===undefined
      &&(state.lineage??[]).every(former=>former.successorId===undefined),'Отсутствуют правила преемства.');
    return;
  }
  const {designated,custom,lifespans}=succession;
  const exists=npc=>id(npc)&&Boolean(byId(state.npcs,npc));
  const firstTransition=state.lineage?.find(former=>former.successorId!==undefined);
  requireThat(record(succession)&&['free','heir','end'].includes(succession.mode)&&estatePolicies.includes(succession.policy)
    &&typeof succession.closed==='boolean'&&integer(succession.startedAt,0,state.time)
    &&succession.anchorId===(firstTransition?.id??state.hero.id)
    &&(!state.lineage?.length||succession.startedAt===state.lineage.at(-1).time)
    &&id(succession.anchorId)&&actorExists(succession.anchorId)&&(designated===null||exists(designated))
    &&record(succession.deaths),'Некорректные правила преемства.');
  requireThat(custom===undefined||(record(custom)&&list(custom.order,estateCustomCategories.length,key=>estateCustomCategories.includes(key))
    &&distinct(custom.order)&&estateCustomSplits.includes(custom.split)
    &&typeof custom.testament==='boolean'&&typeof custom.allowNonKin==='boolean'),'Некорректная традиция наследования.');
  requireThat(lifespans===undefined||(record(lifespans)&&Object.keys(lifespans).length<=32&&Object.entries(lifespans).every(([race,rule])=>
    race.length>0&&text(race,120)&&record(rule)&&Object.keys(rule).every(key=>['maturity','old','limit','immortal'].includes(key))
    &&(rule.immortal===undefined||typeof rule.immortal==='boolean')
    &&['maturity','old','limit'].every(key=>rule[key]===undefined||integer(rule[key],18,100000))
    &&(rule.maturity===undefined||rule.old===undefined||rule.maturity<rule.old)
    &&(rule.old===undefined||rule.limit===undefined||rule.old<rule.limit))),'Некорректные правила продолжительности жизни.');
  const day=dayOf(state.time);
  requireThat(Object.entries(succession.deaths).every(([who,loss])=>{
    const person=who===state.hero.id?state.hero:byId(state.npcs,who);
    return person?.alive===false&&record(loss)&&integer(loss.day,1,day)&&['old-age','combat','survival','illness','accident'].includes(loss.cause);
  }),'Некорректная запись о смерти персонажа.');
  const active=byId(state.npcs,state.hero.id);
  requireThat(!active||(emptyPossessions(active)&&['name','age','location','hp','alive'].every(key=>active[key]===state.hero[key])),
    'Роль действующего героя расходится с жителем или дублирует имущество.');
  requireThat(state.hero.id===succession.anchorId||Boolean(active),'Действующий герой отсутствует среди жителей.');
  requireThat(avatars===undefined||(record(avatars)&&Object.entries(avatars).every(([who,avatar])=>{
    if(!record(avatar)||!exists(who)||avatar.profile?.id!==who||!emptyPossessions(avatar.profile)||!record(avatar.relations)
      ||!Object.entries(avatar.relations).every(([target,score])=>exists(target)&&integer(score,-100,100))
      ||!list(avatar.contacts,npcRecordLimit+1,exists)||!distinct(avatar.contacts))return false;
    validateHero(avatar.profile,placeExists,state.time);
    return true;
  })),'Некорректный архив личных профилей.');
  validateEstateState(state);
}

function emptyPossessions(person) {
  return person.money===0&&record(person.inventory)&&Object.keys(person.inventory).length===0&&(person.equipment?.length??0)===0;
}

function sumAssets(owners) {
  const holdings={money:0n};
  for(const owner of owners){
    holdings.money+=BigInt(owner.money);
    for(const [item,count] of Object.entries(owner.inventory))holdings[item]=(holdings[item]??0n)+BigInt(count);
  }
  return Object.entries(holdings).sort().map(([item,count])=>item+':'+count);
}

function assetRecord(value) {
  return record(value)&&integer(value.money)&&bag(value.inventory)
    &&list(value.equipment,2,i=>['tool','gear'].includes(i)&&key(value.inventory,i))&&distinct(value.equipment);
}

function validEstateRecord(estate,former,npcs) {
  return record(estate)&&estate.actorId===former.id&&estate.recipientId===former.successorId
    &&estate.reason===former.reason&&estate.revision===former.revision&&estate.time===former.time&&estatePolicies.includes(estate.policy)
    &&estate.transfer===['death','transfer'].includes(former.reason)
    &&list(estate.shares,npcs.length,share=>assetRecord(share)&&share.id!==former.id&&Boolean(byId(npcs,share.id))
      &&(share.guardianId===null||Boolean(byId(npcs,share.guardianId))))
    &&distinct(estate.shares.map(share=>share.id))&&(estate.transfer||estate.shares.length===0)
    &&assetRecord(estate.unallocated)&&sameValue(sumAssets([former.profile]),sumAssets([estate.unallocated,...estate.shares]));
}

function validateHero(hero,placeExists,time) {
  requireThat(record(hero)&&id(hero.id)&&placeExists(hero.location)&&list(hero.visited,800,placeExists)&&hero.visited.includes(hero.location)&&distinct(hero.visited)
    &&['name','occupation','appearance','origin','biography','personality','status'].every(k=>text(hero[k]))&&hero.name
    &&['goals','strengths','weaknesses','abilities'].every(k=>words(hero[k]))
    &&[hero.energy,hero.hunger,hero.thirst].every(amount)&&alive(hero)&&stats(hero.skills)&&record(hero.practice)
    &&Object.keys(skillLabels).every(k=>integer(hero.practice[k]))&&integer(hero.age,1)&&integer(hero.xp)&&integer(hero.money)
    &&receipts(hero.notes)&&record(hero.flags),'Некорректный профиль героя.');
  const {health}=hero;
  requireThat(health===undefined||(record(health)&&Object.keys(health).length===2&&integer(health.exposure,0,exposureLimit-1)
    &&record(health.conditions)&&Object.entries(health.conditions).every(([name,episode])=>
      key(conditions,name)&&record(episode)&&Object.keys(episode).length===2&&integer(episode.since,0,time)&&integer(episode.remaining,1,conditions[name].recovery))),
    'Некорректное состояние здоровья героя.');
  requireThat(bag(hero.inventory)&&list(hero.equipment,2,i=>['tool','gear'].includes(i)&&key(hero.inventory,i))&&distinct(hero.equipment),'Некорректный инвентарь героя.');
  requireThat((hero.race===undefined||text(hero.race,120))&&
    (hero.knowledge===undefined||(list(hero.knowledge,100,fact=>record(fact)&&id(fact.id)&&text(fact.text,400))&&distinct(hero.knowledge.map(fact=>fact.id))))
    &&hero.notes.every(note=>note.shared===undefined||id(note.shared)),'Некорректные знания или записи героя.');
}

function birthLocationIsConsistent(npc,state) {
  return npc.location===npc.birth.location||Object.values(state.family?.households??{}).some(home=>
    Array.isArray(home?.members)&&home.members.includes(npc.id)&&home.location===npc.location);
}

function validBirth(npc,state,placeExists,day) {
  const birth=npc.birth;
  if(birth===undefined)return npc.role!=='resident'&&npc.age>=1;
  if(!record(birth)||Object.keys(birth).length!==2||!integer(birth.day,1,day)||!placeExists(birth.location))return false;
  const age=ageFromBirth(day,birth.day);
  return npc.id==='resident-'+birth.day&&npc.role==='resident'&&(npc.alive?npc.age===age:npc.age<=age)
    &&(!npc.alive||isAdult(npc)||birthLocationIsConsistent(npc,state));
}

export function validateState(state) {
  requireThat(record(state)&&state.schema===1&&id(state.id)&&integer(state.revision)&&integer(state.time)&&integer(state.seed,0,0xffffffff)&&integer(state.rng,0,0xffffffff),'Некорректный снимок или версия сохранения.');
  const {world,rules,hero,locations,npcs,factions,quests,obligations,projects}=state;
  requireThat(record(world)&&key(genres,world.genre)&&['name','description','laws','history','opening','tool'].every(k=>text(world[k]))&&world.name&&world.tool&&text(state.weather,160),'Некорректное описание мира.');
  requireThat(record(rules)&&key(difficulties,rules.difficulty)&&list(rules.enabled,5,k=>['economy','exploration','craft','combat','survival'].includes(k))&&distinct(rules.enabled),'Некорректные правила мира.');
  requireThat(entities(locations,800)&&locations.length>=3,'Некорректная география.');
  const placeExists=place=>id(place)&&Boolean(byId(locations,place));
  const names=locations.map(x=>x.name);
  requireThat(distinct(names)&&locations.every(x=>text(x.name,100)&&x.name&&text(x.description,500)
    &&list(x.links,5,k=>k!==x.id&&placeExists(k)&&byId(locations,k).links?.includes?.(x.id))&&distinct(x.links)
    &&integer(x.supply,0,10)&&integer(x.tension,0,10)&&[x.explored,x.shelter,x.landmark].every(x=>typeof x==='boolean')),'Некорректные связи на карте.');
  const anchor=state.succession?.anchorId;
  requireThat(entities(npcs,npcRecordLimit+Number(typeof anchor==='string'&&npcs?.some?.(npc=>npc?.id===anchor))),
    'Некорректный список NPC.');
  const lineage=state.lineage??[];
  requireThat(list(lineage,10000,former=>record(former)&&id(former.id)),'Некорректная хроника героев.');
  let expectedActor='hero', previousRevision=0, previousTime=0;
  for(const former of lineage){
    const existing=former.successorId!==undefined;
    requireThat(former.id===expectedActor&&integer(former.revision,previousRevision+1,state.revision)
      &&integer(former.time,previousTime,state.time)&&former.profile?.id===former.id
      &&(existing?Boolean(byId(npcs,former.id))&&Boolean(byId(npcs,former.successorId))&&former.id!==former.successorId
        &&integer(former.startedAt,previousTime,former.time)&&reasons.includes(former.reason)
        &&(former.reason==='death')===!former.profile.alive&&assetRecord(former.profile)
        &&validEstateRecord(former.estate,former,npcs):former.profile.alive===false)&&record(former.relations)
      &&Object.entries(former.relations).every(([npc,relation])=>byId(npcs,npc)&&integer(relation,-100,100)),
      'Некорректный архив предыдущего героя.');
    validateHero(former.profile,placeExists,former.time);
    previousRevision=former.revision;
    previousTime=former.time;
    expectedActor=former.successorId??'heir-'+former.revision;
  }
  validateHero(hero,placeExists,state.time);
  requireThat(hero.id===expectedActor,'Идентификатор героя расходится с хроникой.');
  const actorExists=actor=>actor===hero.id||Boolean(byId(lineage,actor));
  requireThat(entities(factions,20)&&factions.length>=2&&factions.every(x=>text(x.name,100)&&integer(x.power,0,10))
    &&integer(state.factionRelation,-100,100),'Некорректное состояние фракций.');
  requireThat(npcs.every(x=>placeExists(x.location)&&alive(x)&&key(npcRoles,x.role)
    &&['name','biography','personality','motivation','emotion','mood'].every(k=>text(x[k],400))
    &&integer(x.age)&&integer(x.money)&&bag(x.inventory)&&typeof x.met==='boolean'
    &&(x.equipment===undefined||(list(x.equipment,2,i=>['tool','gear'].includes(i)&&key(x.inventory,i))&&distinct(x.equipment)))
    &&(x.skills===undefined||stats(x.skills))
    &&integer(x.relation,-100,100)&&record(x.relationships)&&record(x.reputation)&&x.reputation.hero===x.relation
    &&(x.reputation.family===undefined||integer(x.reputation.family,-12,12))
    &&receipts(x.memories)&&x.memories.every(item=>actorExists(item.actorId??'hero'))&&list(x.knowledge,100,k=>record(k)&&id(k.id)&&text(k.text,400))
    &&words(x.goals)&&words(x.beliefs)&&Boolean(byId(factions,x.faction))),
    'Некорректный NPC или инвентарь NPC.');
  requireThat(npcs.every(npc=>validBirth(npc,state,placeExists,dayOf(state.time))),'Некорректная запись о рождении жителя.');
  requireThat(state.activeContact===null||Boolean(byId(npcs,state.activeContact)),'Неизвестный собеседник.');
  requireThat(entities(quests,830)&&quests.every(x=>placeExists(x.location)&&text(x.title,180)&&text(x.detail,800)&&['open','resolved'].includes(x.status)&&integer(x.progress,0,2)
    &&(x.evidence==null||(list(x.evidence,2,id)&&distinct(x.evidence)&&x.evidence.length===x.progress))),'Некорректный журнал заданий.');
  requireThat(entities(obligations,100000)&&obligations.every(x=>byId(npcs,x.npc)
    &&(actorExists(x.actorId??'hero')||(state.succession&&x.kind&&byId(npcs,x.actorId)))
    &&text(x.detail,220)&&integer(x.time,0,state.time)&&['open','fulfilled'].includes(x.status)),'Некорректный журнал обещаний.');
  requireThat(entities(projects,800)&&projects.every(x=>placeExists(x.location)&&text(x.title,180)&&integer(x.ready)&&['building','ready'].includes(x.status)),'Некорректные проекты.');
  validateFamily(state);
  validateGenerations(state,placeExists,actorExists);
  return true;
}

function validateControlTransition(before,after,former) {
  const incoming=byId(before.npcs,after.hero.id);
  const outgoing=byId(after.npcs,before.hero.id);
  requireThat(incoming?.alive&&isAdult(incoming)&&outgoing&&former.successorId===incoming.id&&after.time===before.time
    &&['name','age','location','hp','alive'].every(key=>incoming[key]===after.hero[key])
    &&['name','age','location','hp','alive'].every(key=>outgoing[key]===before.hero[key])
    &&['locations','quests','projects','factions','factionRelation','rng','weather'].every(key=>sameValue(before[key],after[key]))
    &&after.activeContact===null&&sameValue(sumAssets([before.hero,...before.npcs]),sumAssets([after.hero,...after.npcs])),
    'Переход управления нарушил личность, состояние мира или сохранность имущества.');
  const {shares,unallocated}=former.estate;
  const distributed=new Map(shares.map(share=>[share.id,share]));
  requireThat(sameValue(sumAssets([outgoing]),sumAssets([unallocated]))&&before.npcs.every(npc=>{
    if(npc.id===before.hero.id)return true;
    const resident=byId(after.npcs,npc.id);
    const owner=resident?.id===after.hero.id?after.hero:resident;
    const share=distributed.get(npc.id);
    return owner&&['alive','hp','location','age','memories','knowledge','goals','biography','personality','faction']
      .every(key=>sameValue(npc[key],resident[key]))
      &&sameValue(sumAssets([owner]),sumAssets(share?[npc,share]:[npc]));
  }),'Имущество или личный профиль жителей расходятся с итогами передачи.');
  if(before.family){
    requireThat(['households','bonds','unions'].every(key=>sameValue(before.family[key],after.family[key]))
      &&Object.entries(before.family.people).every(([id,person])=>sameValue(person,after.family.people[id])),
      'Смена героя изменила семью.');
  }
}

export function validateTransition(before, after) {
  requireThat(before.id===after.id&&before.schema===after.schema&&after.revision===before.revision+1,'Нарушена последовательность сохранения.');
  requireThat(after.time>=before.time,'Игровое время не может идти назад.');
  requireThat(after.seed===before.seed&&JSON.stringify(after.world)===JSON.stringify(before.world)&&JSON.stringify(after.rules)===JSON.stringify(before.rules),'Установленные условия мира изменились.');
  const beforeLineage=before.lineage??[], afterLineage=after.lineage??[];
  if(before.hero.id===after.hero.id){
    requireThat(before.hero.alive||!after.hero.alive,'Воскрешение героя запрещено.');
    requireThat(sameValue(beforeLineage,afterLineage),'Хроника героев изменилась вне смены героя.');
  }else{
    const former=afterLineage.at(-1);
    requireThat(afterLineage.length===beforeLineage.length+1&&sameValue(afterLineage.slice(0,-1),beforeLineage)
      &&former?.revision===after.revision&&former.time===before.time&&sameValue(former.profile,before.hero)
      &&sameValue(former.relations,Object.fromEntries(before.npcs.map(npc=>[npc.id,npc.relation]))),
      'Смена героя требует сохранить прежний профиль в хронике.');
    if(former.successorId!==undefined)validateControlTransition(before,after,former);
    else {
    requireThat(!before.succession&&!before.hero.alive&&after.hero.alive&&after.hero.id==='heir-'+after.revision,
      'Смена героя доступна только после гибели персонажа.');
    requireThat(after.time===before.time&&after.hero.location===before.hero.location
      &&['money','inventory','equipment'].every(key=>sameValue(after.hero[key],before.hero[key])),
      'Состояние наследства расходится с последним имуществом героя.');
    requireThat((after.hero.health?.exposure??0)===0&&Object.keys(after.hero.health?.conditions??{}).length===0,
      'Преемнику передано состояние здоровья прежнего героя.');
    requireThat(['locations','quests','obligations','projects','factions','factionRelation','rng','weather','family']
      .every(key=>sameValue(before[key],after[key]))&&after.activeContact===null
      &&after.npcs.length===before.npcs.length
      &&before.npcs.every(npc=>{
        const current=byId(after.npcs,npc.id);
        return current&&current.relation===0&&current.met===false
          &&['alive','hp','location','money','inventory','memories','knowledge'].every(key=>sameValue(npc[key],current[key]));
      }), 'Смена героя нарушила состояние мира.');
    }
  }
  if(before.succession)requireThat(after.succession?.anchorId===before.succession.anchorId,
    'Исходный персонаж кампании изменился.');
  requireThat(before.npcs.every(npc=>{
    const current=byId(after.npcs,npc.id);
    return current&&current.name===npc.name&&(npc.alive||!current.alive);
  }), 'NPC исчез, сменил имя или воскрес.');
  requireThat(before.npcs.every(npc=>{
    const current=byId(after.npcs,npc.id);
    return sameValue(npc.birth,current.birth)&&current.age>=npc.age&&(npc.alive||current.age===npc.age);
  }), 'Дата рождения или возраст жителя изменились с нарушением хронологии.');
  const knownIds=new Set(before.npcs.map(npc=>npc.id));
  const introduced=after.npcs.filter(npc=>!knownIds.has(npc.id)&&!(after.succession?.anchorId===before.hero.id&&npc.id===before.hero.id));
  const from=dayOf(before.time), until=dayOf(after.time);
  requireThat(introduced.every(npc=>npc.alive&&npc.age===0&&npc.birth&&npc.birth.day>from&&npc.birth.day<=until
    &&birthLocationIsConsistent(npc,after)), 'Рождение нового жителя не соответствует изменению игрового времени.');
  requireThat(before.locations.every(place=>byId(after.locations,place.id)?.name===place.name),'Место исчезло или сменило название.');
  if(before.family){
    requireThat(after.family&&Object.entries(before.family.people).every(([id,person])=>{
      const current=after.family.people[id];
      return current&&current.mother===person.mother&&current.father===person.father&&
        person.adoptive.every(parent=>current.adoptive.includes(parent));
    }), 'Сохранённое родство изменилось.');
    requireThat(before.family.unions.every((union,index)=>{
      const next=after.family.unions[index];
      return next&&['id','a','b','start','kind'].every(key=>next[key]===union[key])
        &&(union.end===null?(next.end===null||next.end>=from):(next.end===union.end&&next.cause===union.cause));
    }), 'История браков изменилась.');
  }
  requireThat((after.family?.unions??[]).slice(before.family?.unions.length??0).every(union=>union.start>=from),
    'Новый брак появился задним числом.');
  return validateState(after);
}

export function validateEntry(entry) {
  requireThat(record(entry)&&id(entry.campaignId)&&integer(entry.revision)&&integer(entry.time)
    &&(entry.actorId==null||id(entry.actorId))
    &&text(entry.action,1500)&&text(entry.title,240)&&text(entry.story,1600)&&text(entry.flavor,700)&&text(entry.notice,300)
    &&list(entry.results,6,x=>record(x)&&text(x.type,40)&&text(x.text,2600)&&typeof x.ok==='boolean'&&integer(x.minutes,0,1440))
    &&list(entry.events,1024,x=>record(x)&&id(x.id)&&text(x.type,40)&&text(x.text,900)&&integer(x.time,0,entry.time)
      &&(x.scope===undefined||['local','private'].includes(x.scope))
      &&(x.witnessed===undefined||typeof x.witnessed==='boolean')
      &&(x.location===null||id(x.location))&&list(x.actors,10,id))
    &&list(entry.suggestions,6,x=>text(x,160)&&x)
    &&['rules','model','fallback'].includes(entry.engine),'Некорректная запись журнала.');
  return true;
}

export function validateHistory(state, history) {
  requireThat(Array.isArray(history)&&history.length===state.revision+1,'Журнал действий неполон.');
  const lineage=state.lineage??[];
  const births=new Map(state.npcs.filter(npc=>npc.birth).map(npc=>[npc.id,npc.birth]));
  let previous=-1, generation=0;
  for(const [index,entry] of history.entries()){
    validateEntry(entry);
    requireThat(entry.campaignId===state.id&&entry.revision===index&&entry.time>=previous&&entry.time<=state.time,'Нарушена последовательность журнала.');
    const former=lineage[generation];
    if(former?.revision===index){
      generation++;
      const successor=lineage[generation]?.id??state.hero.id;
      requireThat(entry.time===former.time&&entry.time===previous
        &&entry.events.some(event=>event.type==='succession'&&sameValue(event.actors,[former.id,successor])),
        'В журнале отсутствует подтверждённая смена героя.');
    }
    const expected=lineage[generation]?.id??state.hero.id;
    requireThat((entry.actorId??'hero')===expected,'Герой журнала не соответствует хронике.');
    for(const event of entry.events.filter(event=>event.type==='birth')){
      const resident=births.get(event.actors[0]);
      requireThat(resident&&event.actors.length===1&&resident.location===event.location&&resident.day===dayOf(event.time),
        'Событие рождения жителя не совпадает с записью о рождении.');
      births.delete(event.actors[0]);
    }
    previous=entry.time;
  }
  requireThat(births.size===0,'В журнале отсутствует событие рождения жителя.');
  requireThat(previous===state.time,'Время журнала расходится со снимком.');
}
