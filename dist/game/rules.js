import { difficulties, findItem, itemIds, itemInfo } from './catalog.js';
import { changeItem, train } from './character.js';
import { otherResidents, syncAvatar } from './avatars.js';
import { byId, clamp, cleanText, normalize, random, textMatches } from './util.js';
import { onFamilyDeath } from './family.js';
import { knownFamilySummary } from './family-context.js';
import { rememberFamilyArchive, shareFamilyNote } from './knowledge.js';
import { recordDeath } from './lifecycle.js';
import { dayOf, passTime, waiting } from './time.js';
import { advanceHealth, checkPenalty, travelBurden, treatmentTarget, useMedicine } from './health.js';
import { hasShelter, here, locate, openRoute } from './world.js';
import { canConverse, isAdult, meet } from './npc.js';
import { trade, unitPrice } from './economy.js';
import { combat } from './combat.js';
import { eventSink, simulateWorld } from './events.js';
import { fulfillPromise, makeProgress, recordPromise } from './quests.js';

const verbs='подход|подош|рассматр|осматри|внимательно|пытаюсь определ|присматр|спраш|говор|расска|бесед|предлага|обмен|торг|покуп|куп|прода|продат|пью|пить|ем |съед|отдых|жду|иду|направ|исслед|обыск|собира|добуд|добыв|стро|мастер|надева|атак|напада|лечу|использую|применяю|пользуюсь|перевязываю|обрабатываю|чита|помога|благодар|дарю|обещ|выполня|записыва';
const conjunction = new RegExp('(?:,\\s*|\\s+)(?:а затем|а потом|затем|потом|и)\\s+(?=(?:я\\s+)?(?:'+verbs+'))|,\\s*(?=(?:я\\s+)?(?:'+verbs+'))','iu');

export const declinedAction=/^(?:я\s+)?не\s+(?:напад|атак|покуп|прода|ухож|иду|отдых|вздрем|сплю|ложусь спать|использу|применя|пользуюсь|перевязыва|обрабатыва|лечу(?:сь|\s+(?:травму|лихорадку|рану)))/u;
const medicalAction=/^(?:я\s+)?(?:лечусь|лечу\s+(?:травму|лихорадку|рану)|перевязываю|обрабатываю\s+рану|(?:использую|применяю|пользуюсь)\s+(?:(?:свою|одну|походную)\s+)?аптечк)/u;

const attackAction=/напада|атаку|наношу удар|ударяю/u;
const quotedTarget=/(?:^|\s)(с|к|у|для|на)\s+(?:«([^»]+)»|"([^"]+)")/gu;
const namedTarget=/(?:^|\s)(?:с|к|у|для)\s+(?:[«"]|[А-ЯЁ][а-яё]{2,}|[A-Z][a-z]{2,})/u;
const namedOpponent=/(?:^|\s)на\s+(?:[«"]|[А-ЯЁ][а-яё]{2,}|[A-Z][a-z]{2,})/u;
const namePhrase=value=>' '+normalize(value).replace(/[^\p{L}\p{N}-]+/gu,' ').trim()+' ';

function quotedNPCName(text,attack) {
  const mentions=[...text.matchAll(quotedTarget)];
  const opponent=attack?mentions.find(mention=>mention[1]==='на'):null;
  const person=opponent??mentions.find(mention=>mention[1]!=='на');
  return person?normalize(person[2]??person[3]):null;
}

function mentionsNPC(text,attack) {
  return namedTarget.test(text)||(attack&&namedOpponent.test(text));
}

const npcTarget = (state,text,raw,attack,quotedName) => {
  const residents=otherResidents(state);
  if(quotedName!==null)return residents.find(npc=>normalize(npc.name)===quotedName)?.id??null;
  const phrase=namePhrase(raw);
  const named=residents.find(npc=>phrase.includes(namePhrase(npc.name)))
    ??residents.find(npc=>textMatches(text,npc.name))
    ??residents.find(npc=>textMatches(text,npc.name.split(' ')[0]));
  if(named)return named.id;
  if(mentionsNPC(raw,attack))return null;
  const role=/торгов(?:ец|ца|цу|цами?|цев|цем)|купец|купцу|продавц/.test(text)?'merchant':/проводни/.test(text)?'scout':/хранител/.test(text)?'warden':null;
  return role?residents.find(npc=>npc.role===role)?.id??null:null;
};
function classify(state, raw) {
  const text=normalize(raw);
  const attack=attackAction.test(text);
  const quotedName=quotedNPCName(raw,attack);
  const target=npcTarget(state,text,raw,attack,quotedName);
  const item=findItem(state,text);
  const base={text:raw,target,item,explicitTarget:quotedName!==null};
  if(/телепорт|воскреш|воскрес|бессмерт|переписываю время|создаю из ничего|бесконечно монет/.test(text))return {...base,type:'impossible'};
  if(declinedAction.test(text))return {...base,type:'creative'};
  if(/^(?:я )?читаю семейный (?:архив|дневник)$/u.test(text))return {...base,type:'readArchive'};
  if(/обмен|меняю .* на /.test(text)){
    const parts=text.split(/\s+на\s+/,2);
    return {...base,type:'trade',mode:'barter',item:findItem(state,parts[1]??''),offer:findItem(state,parts[0]),quantity:quantityIn(parts[1]??'')};
  }
  if(/купит|куплю|покуп|приобрета|продат|продаю/.test(text))
    return {...base,type:'trade',mode:/продат|продаю/.test(text)?'sell':'buy',quantity:quantityIn(text)};
  if(/торгуюсь|торговать/.test(text))return {...base,type:'talk'};
  if(/подхож|подойд|подош/.test(text)&&target)return {...base,type:'approach'};
  if(/обещаю|обязуюсь/.test(text))return {...base,type:'promise'};
  if(/выполняю обещание/.test(text))return {...base,type:'fulfill'};
  if(/дарю|отдаю|угощаю/.test(text))return {...base,type:'gift'};
  if(attack)return {...base,type:'attack'};
  if(/пью|выпива|попить|пить/.test(text))return {...base,type:'consume',item:'water'};
  if(/(?:^|\s)(?:ем|есть)(?:$|\s)|съед|перекуш|едим/.test(text))return {...base,type:'consume',item:'food'};
  if(medicalAction.test(text))return {...base,type:'consume',item:'kit'};
  if(/надева|снаряжа|экипиру/.test(text))return {...base,type:'equip'};
  if(/отдых|вздрем|сплю|ложусь спать/.test(text))return {...base,type:'rest'};
  if(/жду|ждать|ожида|пропускаю время/.test(text))return {...base,type:'wait'};
  if(/спраш|бесед|говор|рассказы|разгов|помогаю|благодар|обращаюсь/.test(text))return {...base,type:'talk'};
  if(/иду|направля|отправля|переход|пойти|возвращ|бегу/.test(text))return {...base,type:'travel',target:locate(state,text)};
  if(/строю|построить/.test(text))return {...base,type:'build'};
  if(/мастер|изготавли|делаю бинт|крафт/.test(text))return {...base,type:'craft'};
  if(/собира|добыва|добыть|подбира|поднимаю|беру/.test(text))return {...base,type:'collect'};
  if(/исслед|развед|ищу|поиск|обыскива/.test(text))return {...base,type:'explore'};
  if(/осматри|рассматри|присматри|огляды|осмотр|изучаю|читаю|определить.*стоимост/.test(text))return {...base,type:'inspect'};
  if(/записыва|пишу|отмечаю в (?:книж|днев|журнал)/.test(text))return {...base,type:'note'};
  return {...base,type:'creative'};
}

function quantityIn(text) {
  return Number(text.match(/(?:^|\s)(\d{1,4})(?=\s+\p{L})/u)?.[1]??1);
}

export const intentTypes=['inspect','approach','talk','trade','travel','explore','collect','craft','build',
  'rest','wait','consume','equip','attack','gift','promise','fulfill','note','creative','impossible'];

export function parseAction(state,text) {
  if(/^(?:я )?оставляю последнюю запись в семейном архиве[.!]?$/u.test(normalize(text))){
    return [{type:'shareNote',text}];
  }
  const segments=text.split(/(?:[.!?;]+|\n+)/).flatMap(sentence=>sentence.split(conjunction)).map(x=>x.trim()).filter(Boolean);
  return (segments.length ? segments : [text]).slice(0,6).map(segment=>classify(state,segment));
}

export function checkedIntents(state,data,input) {
  if(!Array.isArray(data?.intents)||!data.intents.length||data.intents.length>6)throw Error('Неверный список намерений.');
  return data.intents.map(intent=>{
    if(!intent||!intentTypes.includes(intent.type))throw Error('Неизвестный тип намерения.');
    const {type}=intent;
    const validTargets=type==='travel'?state.locations:otherResidents(state);
    if(intent.target!=null && !byId(validTargets,intent.target))throw Error('Неизвестная цель.');
    if(intent.item!=null && !itemIds.includes(intent.item))throw Error('Неизвестный предмет.');
    if(intent.offer!=null && !itemIds.includes(intent.offer))throw Error('Неизвестный предмет обмена.');
    if(intent.quantity!=null && (!Number.isInteger(intent.quantity)||intent.quantity<1||intent.quantity>20))throw Error('Неверное количество.');
    if(intent.mode!=null && !['buy','sell','barter'].includes(intent.mode))throw Error('Неверный режим сделки.');
    const fragment=cleanText(intent.text,500);
    const text=fragment&&normalize(input).includes(normalize(fragment))?fragment:input;
    return {type,target:intent.target??null,item:intent.item??null,offer:intent.offer??null,
      mode:intent.mode??'buy',quantity:intent.quantity??1,text};
  });
}

function targetNPC(state,intent) {
  if(intent.target) return intent.target===state.hero.id?null:byId(state.npcs,intent.target);
  if(mentionsNPC(intent.text,intent.type==='attack'))return null;
  const active=byId(state.npcs,state.activeContact);
  const at=otherResidents(state).filter(npc=>npc.alive&&npc.location===state.hero.location);
  if(intent.type==='trade')return at.find(npc=>npc.role==='merchant');
  if(active?.alive&&active.location===state.hero.location)return active;
  return at.find(isAdult)??at.find(canConverse);
}

function roll(state, skill, location, difficulty = 0) {
  const hero=state.hero;
  const weather=/ветер|дождь|поток/i.test(state.weather)?5:0;
  const chance=clamp(62+hero.skills[skill]*6+difficulties[state.rules.difficulty].modifier
    -location.tension*3-weather-difficulty-checkPenalty(hero,skill)-Math.max(0,35-hero.energy)/1.8,12,96);
  const number=Math.floor(random(state)*100)+1;
  return {chance:Math.round(chance),number,success:number<=chance};
}

const systemFor={trade:'economy',explore:'exploration',collect:'exploration',craft:'craft',build:'craft',attack:'combat'};
const lawPatterns={
  trade:/торговл[яию]\s+(?:строго\s+)?запрещ|запрещ\p{L}*\s+торговл/iu,
  attack:/насилие\s+запрещ|запрещ\p{L}*\s+насилие/iu,
  build:/строительств\p{L}*\s+запрещ|запрещ\p{L}*\s+строительств/iu
};
const social=['approach','talk','trade','attack','gift','promise','fulfill'];
const adultActions=['trade','attack','promise','fulfill'];

export function resolveIntent(state,intent,events) {
  const {type,item,text}=intent;
  const hero=state.hero, place=here(state);
  const emit=eventSink(state,events);
  const result={type,ok:true,text:'',minutes:0};
  const refuse=text=>({...result,ok:false,text});
  const spend=(minutes,energy=0)=>{
    result.minutes=minutes;
    const sheltered=type!=='travel'&&hasShelter(state,place);
    const living=hero.alive;
    const from=passTime(state,minutes,energy);
    syncAvatar(state);
    if(state.succession&&!hero.alive)recordDeath(state,hero.id,dayOf(state.time),living?'survival':'combat',emit);
    advanceHealth(state,{minutes,sheltered,resting:type==='rest'},emit);
    simulateWorld(state,from,events);
  };
  if(!hero.alive)return refuse('Герой погиб. Продолжите кампанию за другого персонажа.');
  if(type==='impossible')return refuse('Это действие невозможно по установленным правилам мира.');
  const system=systemFor[type];
  if(system&&!state.rules.enabled.includes(system))return refuse('Эта механика отключена для выбранного мира.');
  if(lawPatterns[type]?.test(state.world.laws))return refuse('Действие запрещено установленным законом мира.');
  const npc=social.includes(type)?targetNPC(state,intent):null;
  if(social.includes(type) && (!npc?.alive||npc.location!==place.id))
    return refuse(npc&&!npc.alive?npc.name+' погиб ранее.':'Нужного персонажа здесь нет.');
  if(npc){
    if(!isAdult(npc)&&adultActions.includes(type))return refuse('Это действие доступно только со взрослыми NPC.');
    if(type==='talk'&&!canConverse(npc))return refuse(npc.name+' ещё слишком мал для разговора.');
    result.npc=npc.id;
  }
  const check=(skill, difficulty=0)=>{
    result.roll=roll(state,skill,place,difficulty);
    train(hero,skill,result.roll.success);
    result.ok=result.roll.success;
    return result.ok;
  };
  switch(type){
    case 'inspect': {
      if(!place.explored)place.explored=true;
      train(hero,'insight',true);
      result.text=place.description+' '+(place.links.length>0?'Отсюда ведут пути: '+place.links.map(id=>byId(state.locations,id).name).join(', ')+'.':'');
      const residents=otherResidents(state).filter(x=>x.alive&&x.location===place.id);
      if(residents.length)result.text+=' Поблизости: '+residents.map(x=>x.name).join(', ')+'.';
      const merchant=residents.find(x=>x.role==='merchant');
      if(merchant&&/товар|цен|стоимост|лавк/i.test(text)&&state.rules.enabled.includes('economy')){
        const stock=Object.entries(merchant.inventory).slice(0,5).map(([id,count])=>
          itemInfo(state,id).name+' × '+count+' по '+unitPrice(state,place,id)+' мон.');
        result.text+=' В продаже: '+(stock.join(', ')||'ничего')+'.';
      }
      spend(10,2);
      break;
    }
    case 'approach':
      state.activeContact=npc.id;
      meet(npc,state,null);
      result.text=npc.name+' обращает на вас внимание.';
      spend(5);
      break;
    case 'talk': {
      state.activeContact=npc.id;
      const disposition=npc.relation+(npc.reputation.family??0);
      const success=disposition>-45 && check('charm',Math.max(0,-disposition)/2);
      result.ok=success;
      const memory=npc.memories.findLast(x=>(x.actorId??'hero')===hero.id&&x.text.includes('Обещание:'));
      const delta=meet(npc,state,'Герой: '+text,success?5:1);
      const familyTopic=/семь|родител|супруг|дет[яие]|опекун/iu.test(text);
      const relatives=familyTopic?knownFamilySummary(state,npc.id):'';
      const reply=success?(relatives?'«'+relatives+'»':memory?'«Помню наш разговор об обещании. Если есть новости, я выслушаю».':
        '«Сейчас меня больше всего занимает вот что: '+npc.motivation+'»'):'«Мне нужно время. Вернёмся к этому разговору позже».';
      result.text=npc.name+': '+reply+(delta?' Отношение +'+delta+'.':'');
      spend(15,2);
      break;
    }
    case 'trade': {
      if(!Number.isInteger(intent.quantity)||intent.quantity<1||intent.quantity>20)return refuse('За одну сделку доступно от 1 до 20 предметов.');
      const deal=trade(state,npc,intent,place);
      Object.assign(result,deal);
      state.activeContact=npc.id;
      meet(npc,state,deal.ok?deal.text:null,deal.ok?3:0);
      spend(deal.ok?15:5);
      break;
    }
    case 'travel': {
      const dest=byId(state.locations,intent.target);
      if(!dest||!place.links.includes(dest.id))return refuse('Укажите соседнее место. Сейчас доступны: '+place.links.map(id=>byId(state.locations,id).name).join(', ')+'.');
      const burden=travelBurden(hero);
      if(hero.energy<12+burden.energy)return refuse('Слишком мало сил для перехода. Можно отдохнуть.');
      hero.location=dest.id;
      if(!hero.visited.includes(dest.id))hero.visited.push(dest.id);
      state.activeContact=null;
      result.text='Вы добрались до места «'+dest.name+'». '+dest.description;
      spend(48+dest.tension*5+burden.minutes,10+burden.energy);
      break;
    }
    case 'explore': {
      if(hero.energy<8)return refuse('Слишком мало сил для разведки.');
      place.explored=true;
      if(check('insight',5)){
        const dest=openRoute(state);
        if(dest){
          result.discovered={id:dest.id,name:dest.name};
          result.text='Вы открыли новый путь: '+dest.name+'.';
          emit('discovery',result.text,dest.id);
        } else result.text='Вы сверили ориентиры и уточнили знакомые маршруты.';
      } else result.text='Поиски заняли время. Свежих следов пока нет.';
      spend(35,8);
      break;
    }
    case 'collect':
      if(item&&item!=='ore'&&item!=='artifact')return refuse('Сейчас в окрестностях можно искать сырьё и находки.');
      if(place.supply<2)return refuse('Местные запасы истощены.');
      if(check('insight',item==='artifact'?20:3)){
        const found=item==='artifact'&&place.landmark?'artifact':'ore';
        changeItem(hero,found,1);
        place.supply--;
        result.text='Найдено: '+itemInfo(state,found).name+' × 1.';
      }else result.text='Подходящей находки пока нет.';
      spend(25,6);
      break;
    case 'craft':
      if((hero.inventory.ore??0)<2)return refuse('Для изготовления аптечки нужны две единицы сырья.');
      if(check('craft')){
        changeItem(hero,'ore',-2); changeItem(hero,'kit',1);
        result.text='Из двух единиц сырья сделана аптечка.';
      }else result.text='Изготовление прервалось. Материалы можно использовать снова.';
      spend(35,7);
      break;
    case 'build':
      if(state.projects.some(x=>x.location===place.id))return refuse('Здесь уже есть проект убежища.');
      if((hero.inventory.ore??0)<3)return refuse('Для строительства необходимо три единицы сырья.');
      changeItem(hero,'ore',-3);
      state.projects.push({id:'shelter-'+place.id,title:'Полевое убежище',location:place.id,ready:state.time+1440,status:'building'});
      result.text='Строительство убежища началось. Оно займёт около суток.';
      spend(45,12);
      break;
    case 'rest': {
      const sheltered=hasShelter(state,place);
      const minutes=waiting(text,state.time,60);
      const fever=hero.health?.conditions.fever;
      const feverMinutes=fever?(sheltered?Math.min(minutes,fever.remaining):minutes):0;
      const effectiveMinutes=minutes-feverMinutes/2;
      hero.energy=clamp(hero.energy+Math.round((sheltered?26:14)*effectiveMinutes/60),0,100);
      if(sheltered)hero.hp=clamp(hero.hp+Math.round(5*minutes/60),0,100);
      result.text=sheltered?'Вы отдохнули в укрытии.':'Вы отдохнули на открытом месте.';
      if(feverMinutes>0)result.text+=' Лихорадка замедляет восстановление сил.';
      spend(minutes);
      break;
    }
    case 'wait':
      result.text='Вы ждёте, пока проходит время.';
      spend(waiting(text,state.time));
      break;
    case 'consume': {
      const target=item==='kit'?treatmentTarget(text):null;
      if(target&&!hero.health?.conditions[target])return refuse('У героя нет этого состояния.');
      if(!['food','water','kit'].includes(item)||!hero.inventory[item])return refuse('В инвентаре нет нужного расходного предмета.');
      changeItem(hero,item,-1);
      if(item==='food')hero.hunger=clamp(hero.hunger-38,0,100);
      if(item==='water')hero.thirst=clamp(hero.thirst-50,0,100);
      result.text='Использовано: '+itemInfo(state,item).name+'.';
      if(item==='kit')result.text+=useMedicine(state,target,emit);
      spend(5);
      break;
    }
    case 'equip':
      if(!['tool','gear'].includes(item)||!hero.inventory[item])return refuse('Для экипировки предмет должен находиться в инвентаре.');
      if(!hero.equipment.includes(item))hero.equipment.push(item);
      result.text='Экипировано: '+itemInfo(state,item).name+'.';
      spend(5);
      break;
    case 'attack': {
      if(hero.energy<10)return refuse('Для боя не хватает сил.');
      const outcome=combat(state,npc,check('might',8),emit);
      Object.assign(result,outcome);
      if(outcome.death){
        if(state.succession)recordDeath(state,npc.id,dayOf(state.time),'combat',emit,outcome.text);
        else{
          emit('death',outcome.text,place.id,[npc.id]);
          onFamilyDeath(state,npc.id,dayOf(state.time),emit);
        }
      }
      spend(10,14);
      break;
    }
    case 'gift':
      if(!item||!hero.inventory[item])return refuse('У героя нет этого предмета.');
      changeItem(hero,item,-1); changeItem(npc,item,1);
      meet(npc,state,'Герой подарил: '+itemInfo(state,item).name+'.',9);
      result.text=npc.name+' принимает подарок. Отношения стали теплее.';
      spend(10);
      break;
    case 'promise':
      recordPromise(state,npc,text);
      meet(npc,state,'Обещание: '+text,2);
      result.text=npc.name+' запоминает ваше обещание. Оно добавлено в журнал.';
      spend(10);
      break;
    case 'fulfill': {
      const promise=fulfillPromise(state,npc);
      if(!promise)return refuse('У вас нет открытого обещания этому персонажу.');
      meet(npc,state,'Обсудили завершение обещания: '+promise.detail,8);
      result.text='Обещание отмечено как выполненное после разговора.';
      spend(15);
      break;
    }
    case 'note':
      hero.notes.push({text:cleanText(text,500),time:state.time});
      if(hero.notes.length>200)hero.notes.shift();
      result.text='Запись сохранена в журнале героя.';
      spend(5);
      break;
    case 'shareNote':
    case 'readArchive': {
      if(!state.succession)return refuse('Сначала откройте правила преемства этой кампании.');
      Object.assign(result,type==='shareNote'?shareFamilyNote(state):rememberFamilyArchive(state));
      if(result.ok)spend(5);
      break;
    }
    default:
      result.ok=false;
      result.text='Для этого намерения пока нет правила. Уточните, что должно измениться, или попробуйте исследовать, говорить, путешествовать или действовать с предметом.';
  }
  makeProgress(state,place.id,result,emit);
  if(!hero.alive&&!state.succession)emit('death','Герой погиб.',hero.location,[hero.id]);
  return result;
}
