import { genres, difficulties } from './catalog.js';
import { createHero } from './character.js';
import { createNPC } from './npc.js';
import { byId, cleanText, hash, textMatches } from './util.js';

export function worldState(input, blueprint = {}) {
  const genre=Object.hasOwn(genres,input.genre)?input.genre:'custom';
  const def=genres[genre];
  const seed=Number.isInteger(input.seed)?input.seed>>>0:hash(crypto.randomUUID());
  const places=def.places.map((fallback,i)=>({
    id:'place-'+i,
    name:cleanText(i===0?input.location:'',80,cleanText(blueprint.places?.[i]?.name,80,fallback)),
    description:cleanText(blueprint.places?.[i]?.description,360,i===0?'Здесь сходятся пути и встречаются жители окрестностей.':'Здесь проходит местный путь. Следы указывают на недавнее движение.'),
    links:i===0?['place-1','place-2']:['place-0'],
    supply:7-i, tension:i, explored:i===0, shelter:i!==1, landmark:i===2
  }));
  const used=new Set();
  for(const [i,place] of places.entries()){
    if(used.has(place.name))place.name=def.places[i]+' · '+(i+1);
    used.add(place.name);
  }
  const state={
    schema:1,id:crypto.randomUUID(),revision:0,seed,rng:seed,
    world:{
      genre, name:cleanText(input.name,90,cleanText(blueprint.name,90,def.title)),
      description:cleanText(input.description,2400,cleanText(blueprint.description,1200,def.dilemma)),
      laws:cleanText(input.rules,1600), history:cleanText(input.history,1600),
      opening:cleanText(blueprint.opening,600,def.dilemma),
      tool:cleanText(blueprint.tool,70,def.tool)
    },
    rules:{difficulty:Object.hasOwn(difficulties,input.difficulty)?input.difficulty:'balanced',
      enabled:['economy','exploration','craft',...def.tags].filter(id=>input.mechanics?.[id]!==false)},
    time:8*60+20,weather:genre==='space'?'Стабильная орбита':'Лёгкий туман',
    locations:places,npcs:[],quests:[],obligations:[],projects:[],
    factions:[{id:'guild',name:'Содружество торговцев',power:5},{id:'watch',name:'Совет местных',power:5}],
    factionRelation:0,activeContact:null,
    hero:createHero(input.character??{},def,places[0].id,input.starter!==false)
  };
  state.npcs=['merchant','scout','warden'].map((role,i)=>createNPC(role,i,state,blueprint.npcs?.[i]));
  state.quests.push({id:'lead-0',title:'Узнать, что произошло',detail:state.world.opening,status:'open',location:places[0].id,progress:0,evidence:[]});
  return state;
}

export function here(state) { return byId(state.locations,state.hero.location); }

export function hasShelter(state,place) {
  return place.shelter||state.projects.some(project=>project.location===place.id&&project.status==='ready');
}

export function locate(state,text) {
  return state.locations.find(place=>textMatches(text,place.name))?.id ?? null;
}

const prefixes=['Дальний','Тихий','Северный','Западный','Старый','Каменный','Тенистый','Высокий'];
const terrain=['разъезд','пост','узел','переход','кордон','рубеж','дозор'];

export function openRoute(state) {
  const from=here(state);
  if(state.locations.length>=800||from.links.length>=5)return null;
  const n=state.locations.length;
  const prefix=prefixes[(n+state.seed)%prefixes.length];
  const suffix=terrain[(n+Math.floor(state.seed/7))%terrain.length];
  const place={id:'place-'+n,name:prefix+' '+suffix+' · '+n,
    description:'В стороне от старого маршрута обнаружено новое место. Следы помогут разобраться, кто здесь бывал.',
    links:[from.id],supply:3+n%5,tension:n%4,explored:false,shelter:n%3!==0,landmark:n%4===0};
  state.locations.push(place);
  from.links.push(place.id);
  return place;
}
