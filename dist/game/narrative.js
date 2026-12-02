import { itemInfo } from './catalog.js';
import { byId, cleanText, listText, normalize } from './util.js';
import { activeConditions } from './health.js';
import { familyArchiveEntries } from './knowledge.js';
import { ageStage } from './lifespan.js';
import { hasShelter, here } from './world.js';
import { canConverse } from './npc.js';
import { parseAction } from './rules.js';

export function suggest(state) {
  if(!state.hero.alive)return [];
  const place=here(state), hero=state.hero;
  const npc=state.npcs.find(x=>x.id!==hero.id&&x.alive&&x.location===place.id&&canConverse(x));
  const routes=place.links.map(id=>byId(state.locations,id));
  const result=[];
  if(hero.thirst>=40&&hero.inventory.water)result.push('Пью воду из фляги');
  if(hero.hunger>=35&&hero.inventory.food)result.push('Ем дорожный паёк');
  const needsRecovery=activeConditions(hero).length>0;
  if(needsRecovery&&hero.inventory.kit)result.push('Использую аптечку');
  if(needsRecovery&&hasShelter(state,place)){
    result.push('Отдыхаю 2 часа в укрытии');
  }else if(needsRecovery){
    const sheltered=routes.find(route=>hasShelter(state,route));
    if(sheltered)result.push('Иду в «'+sheltered.name+'»');
  }
  if(hero.energy<40&&!result.some(action=>action.startsWith('Отдыхаю')))result.push('Отдыхаю');
  if(state.succession){
    if(familyArchiveEntries(state).length)result.push('Читаю семейный архив');
    const note=hero.notes.at(-1);
    if(note?.text.trim()&&!note.shared)result.push('Оставляю последнюю запись в семейном архиве');
  }
  result.push('Осматриваю окрестности');
  if(npc)result.push('Расспрашиваю о местных новостях');
  if(routes.length)result.push('Иду в «'+routes[0].name+'»');
  if(state.rules.enabled.includes('exploration'))result.push('Исследую окрестности в поисках тропы');
  if(result.length===1)result.push('Жду до утра');
  return [...new Set(result)].slice(0,4);
}

export const resultTitle={
  inspect:'Осмотр окрестностей',approach:'Новая встреча',talk:'Разговор',travel:'Дорога дальше',
  trade:'Сделка',explore:'За пределами знакомого',rest:'Передышка',wait:'Время идёт',
  consume:'В дороге',collect:'Поиски ресурсов',craft:'Работа руками',build:'Работа над убежищем',
  note:'Заметка в журнале',shareNote:'Запись для семьи',readArchive:'Семейный архив',promise:'Данное слово',attack:'Столкновение',gift:'Подарок',
  equip:'Подготовка',fulfill:'Обязательство',creative:'Следующий шаг',impossible:'Проверка правил'
};

export function completeProse(value,limit) {
  const prose=cleanText(value,limit);
  if(!prose||/[.!?…][»”"]?$/u.test(prose))return prose;
  const complete=prose.match(/^([\s\S]*[.!?…][»”"]?)\s+[^.!?…]+$/u);
  return complete?.[1]??prose+'.';
}

const dialogueQuotes=/^[«“"]+|[»”"]+$/gu;
const stateClaim=/\d|монет|золот[а-я]*\s+получ|богатств|воскрес|родил|уби[тлй]|погиб|умер|заверш[её]н|перемест|телепорт|отдал|передал|приобрет|добавил|поднял\s+меч|прода[лн]|я знаю, что ты/iu;
const familyClaim=/женил|женат|замуж|разв[её]л(?:ся|ась|ись)|вступил\p{L}*\s+в\s+брак|усынов|удочер|опекуном назнач|мой (?:отец|сын|брат|муж|супруг)|моя (?:мать|дочь|сестра|жена|супруга)|мои дети|наш реб[её]нок/iu;

export function modelNarration(data, state, results, dialogueNpc) {
  const atmosphere=completeProse(data?.atmosphere,419);
  let speech=cleanText(data?.dialogue,180).replace(dialogueQuotes,'').trim();
  if(dialogueNpc){
    const label=dialogueNpc.name+':';
    if(speech.startsWith(label))speech=speech.slice(label.length).trim().replace(dialogueQuotes,'').trim();
  }
  const refs=new Set(results.map((_,i)=>'r'+i));
  if(!/[а-яё]{3,}/iu.test(atmosphere)||!Array.isArray(data?.facts)||data.facts.some(x=>!refs.has(x))||stateClaim.test(atmosphere)||familyClaim.test(atmosphere))
    throw Error('Художественный ответ не соответствует фактам.');
  const candidates=listText(data.suggestions,2,130).filter(text=>!stateClaim.test(text)&&parseAction(state,text).every(x=>
    !['impossible','creative'].includes(x.type)&&(x.type!=='travel'||here(state).links.includes(x.target))));
  const repeated=dialogueNpc&&results.some(result=>result.npc===dialogueNpc.id&&normalize(result.text).includes(normalize(speech)));
  const dialogue=dialogueNpc&&/[а-яё]{2,}/iu.test(speech)&&!repeated&&!stateClaim.test(speech)&&!familyClaim.test(speech)
    ?dialogueNpc.name+' добавляет: «'+speech+'»':'';
  return {flavor:atmosphere+(dialogue?'\n\n'+dialogue:''),suggestions:candidates};
}

export function visibleFacts(state) {
  const place=here(state);
  return {
    world:state.world.name,genre:state.world.genre,description:state.world.description.slice(0,800),
    laws:state.world.laws.slice(0,800),weather:state.weather,time:state.time,
    location:{id:place.id,name:place.name,description:place.description},
    routes:place.links.map(id=>({id,name:byId(state.locations,id).name})),
    people:state.npcs.filter(x=>x.id!==state.hero.id&&x.alive&&x.location===place.id)
      .map(x=>({id:x.id,name:x.name,role:x.role,age:x.age,lifeStage:ageStage(state,x)})),
    inventory:Object.entries(state.hero.inventory).map(([id,count])=>({id,count,name:itemInfo(state,id).name})),
    hero:{name:state.hero.name,occupation:state.hero.occupation,energy:state.hero.energy,
      health:state.hero.hp,conditions:activeConditions(state.hero).map(x=>({name:x.label,recoveryMinutes:x.remaining})),
      goals:state.hero.goals.slice(0,3)},
    mechanisms:state.rules.enabled
  };
}
