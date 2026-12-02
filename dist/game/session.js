import { worldState, here } from './world.js';
import { byId, cleanText, normalize } from './util.js';
import { validateState, validateEntry, validateTransition } from './validation.js';
import { checkedIntents, declinedAction, parseAction, resolveIntent } from './rules.js';
import { modelMemory, contextForNPC } from './memory.js';
import { completeProse, modelNarration, resultTitle, suggest, visibleFacts } from './narrative.js';
import { randomCharacter } from './character.js';
import { genres, itemIds } from './catalog.js';
import { initialSuccession, otherResidents, syncAvatar } from './avatars.js';

const offline='Модель недоступна или её ответ отклонён. Ход обработан игровыми правилами.';
const directVerb=/^(?:я\s+)?(?:отдыхаю|жду|осматрива|пью|использую|применяю|пользуюсь|лечу(?:сь|\s+(?:травму|лихорадку|рану))|перевязываю|обрабатываю|ем\s|покупаю|продаю|обмениваю|надеваю|изготавливаю|пишу|атакую|нападаю|иду|помогаю|обещаю|рассказываю|спрашиваю|говорю)/u;

function preserveExplicitActions(rules, proposed) {
  const actions=[...proposed];
  let index=0, protectedCount=0;
  for(const intent of rules){
    const text=normalize(intent.text);
    if(declinedAction.test(text))return null;
    if(!intent.explicitTarget&&(intent.type==='creative'||!directVerb.test(text)))continue;
    protectedCount++;
    const match=proposed.findIndex((item,i)=>i>=index&&item.type===intent.type
      &&(!(intent.target||intent.explicitTarget)||item.target===intent.target)&&(!intent.item||item.item===intent.item)
      &&(!intent.offer||item.offer===intent.offer)&&(!intent.mode||item.mode===intent.mode)
      &&(!intent.quantity||item.quantity===intent.quantity));
    if(match<0)return null;
    actions[match]={...proposed[match],text:intent.text};
    index=match+1;
  }
  if(protectedCount===rules.length&&proposed.length!==rules.length)return null;
  return actions;
}

export async function generateCharacter(genre,seed,prompt='',ai=null) {
  const procedural=randomCharacter(genre,seed);
  if(!ai)return procedural;
  const proposed=await ai.character({genre:genres[genre]?.label??genres.custom.label,description:cleanText(prompt,1200)});
  if(typeof proposed.name!=='string'||!proposed.name.trim())throw Error('Модель не вернула имя героя.');
  return Object.fromEntries(Object.keys(procedural).map(key=>[key,proposed[key]??procedural[key]]));
}

export async function createCampaign(input,ai=null) {
  let blueprint={};
  let engine='rules', notice='';
  if(ai){
    try{
      blueprint=await ai.world({
        genre:genres[input.genre]?.label??genres.custom.label,name:cleanText(input.name,90),
        description:cleanText(input.description,2400), laws:cleanText(input.rules,1600),
        history:cleanText(input.history,1600), location:cleanText(input.location,80)
      });
      if(!cleanText(blueprint?.opening,600)||!Array.isArray(blueprint.places)||blueprint.places.length!==3
        ||!Array.isArray(blueprint.npcs)||blueprint.npcs.length!==3
        ||blueprint.places.some(x=>!cleanText(x?.name,80))||blueprint.npcs.some(x=>!cleanText(x?.name,60)))
        throw Error('Модель не описала начальную сцену.');
      blueprint={...blueprint,opening:completeProse(blueprint.opening,599)};
      engine='model';
    }catch{
      blueprint={}; engine='fallback';
      notice='Модель недоступна или её ответ отклонён. Начальная сцена создана генератором игры.';
    }
  }
  const state=worldState(input,blueprint);
  if(input.generations===true){
    state.succession=initialSuccession(state);
    const race=cleanText(input.character?.race,120);
    if(race)state.hero.race=race;
    const age=Number(input.character?.age);
    if(Number.isInteger(age)&&age>180&&age<=10000)state.hero.age=age;
  }
  const place=here(state);
  const entry={
    campaignId:state.id,revision:0,time:state.time,actorId:state.hero.id,action:'',title:'Начало пути',
    story:state.world.opening,flavor:'',notice,engine,results:[],events:[],suggestions:suggest(state)
  };
  if(input.description?.trim()&&engine!=='model')
    entry.story=cleanText(state.world.description,700)+'\n\n'+state.world.opening;
  const present=otherResidents(state).filter(npc=>npc.location===place.id&&npc.alive);
  if(present.length)entry.story+='\n\nПоблизости: '+present.map(npc=>npc.name).join(', ')+'.';
  validateState(state); validateEntry(entry);
  return {state,entry};
}

export async function playTurn(before, input, {history=[],ai=null}={}) {
  validateState(before);
  const action=cleanText(input,1500);
  if(!action)throw Error('Опишите действие.');
  if(before.succession?.closed)throw Error('Сначала возобновите историю кампании.');
  if(!before.hero.alive)throw Error('Герой погиб. Продолжите кампанию за другого персонажа.');
  let intents=parseAction(before,action);
  let interpreted=false, narrated=false, fallback=false, corrected=false;
  if(ai && !intents.some(x=>['impossible','shareNote','readArchive'].includes(x.type))){
    let answer;
    try{
      answer=await ai.interpret({input:action,allowedItems:itemIds,scene:visibleFacts(before),memory:modelMemory(before,history,action)});
    }catch{fallback=true;}
    if(!fallback){
      try{
        const proposed=checkedIntents(before,answer,action);
        const matched=preserveExplicitActions(intents,proposed);
        if(matched&&!(matched.every(x=>x.type==='creative')&&intents.some(x=>x.type!=='creative'))){
          intents=matched;
          interpreted=true;
        }else corrected=true;
      }catch{corrected=true;}
    }
  }
  const state=structuredClone(before);
  state.revision++;
  const events=[],results=[];
  for(const intent of intents){
    if(!state.hero.alive)break;
    results.push(resolveIntent(state,intent,events));
    syncAvatar(state);
  }
  validateTransition(before,state);
  let options=suggest(state), flavor='';
  if(ai && !fallback && !results.every(x=>x.type==='impossible')){
    try{
      const speaker=results.findLast(x=>x.type==='talk'&&x.ok&&x.npc)?.npc;
      const npc=byId(state.npcs,speaker);
      const facts=results.map((x,i)=>({id:'r'+i,success:x.ok,text:x.text.slice(0,560)}));
      const data=await ai.narrate({
        scene:npc?{world:state.world.name,weather:state.weather,location:here(state).name}:visibleFacts(state),
        results:npc?facts.filter((x,i)=>results[i].npc===npc.id):facts,
        ...(npc?{speaker:contextForNPC(npc,state,[...history,{events}])}:{memory:modelMemory(state,history,action)})
      });
      const generated=modelNarration(data,state,results,npc);
      flavor=generated.flavor;
      if(state.hero.alive){
        const keep=Object.keys(state.hero.health?.conditions??{}).length?options.length:2;
        options=[...new Set([...options.slice(0,keep),...generated.suggestions,...options])].slice(0,4);
      }
      narrated=true;
    }catch{fallback=true;}
  }
  const entry={
    campaignId:state.id,revision:state.revision,time:state.time,actorId:state.hero.id,action,
    title:results.length===1?(resultTitle[results[0].type]??'Ход'):'Последствия ваших действий',
    story:'',flavor,notice:fallback?offline:corrected?'Повествование создано моделью. Явное действие сохранено по исходному тексту.':'',
    engine:fallback?'fallback':interpreted||narrated?'model':'rules',results,events,suggestions:options
  };
  validateEntry(entry);
  return {state,entry};
}
