import { npcRoles } from './catalog.js';
import { cleanText, random } from './util.js';
import { changeRelation } from './relationships.js';

const names={
  fantasy:['Ивар Ветреный','Мара Рун','Севин Долин'],
  space:['Ида Восс','Лиан Рэй','Сана Ито'],
  default:['Мира Корн','Арсен Лин','Тала Рен']
};

export const isAdult=npc=>npc.age>=18;
export const canConverse=npc=>npc.age>=6;

export function lifeStage(age) {
  if(age<6)return 'early';
  if(age<12)return 'child';
  return age<18?'teen':'adult';
}

export const npcStageLabels={early:'Раннее детство',child:'Детство',teen:'Подростковый возраст',adult:'Взрослый'};

export function createNPC(role, index, state, proposal = {}) {
  const def=npcRoles[role];
  const name=cleanText(proposal.name,60,(names[state.world.genre]??names.default)[index%3]);
  const place=state.locations[role==='merchant'?0:index%state.locations.length];
  const biography=cleanText(proposal.biography,320,'Давно живёт в этих краях и несколько раз менял ремесло, прежде чем найти своё место.');
  const motivation=cleanText(proposal.motivation,220,def.goal);
  return {
    id:'npc-'+index, name, role, location:place.id, age:26+index*9, alive:true, hp:55,
    biography, personality:cleanText(proposal.personality,200,def.trait), goals:[def.goal],
    motivation, mood:def.mood, emotion:def.mood, beliefs:['Доверие нужно заслужить поступками.'],
    relation:0, reputation:{hero:0}, relationships:{}, memories:[],
    knowledge:[{id:'home-'+place.id,text:'Знает своё место работы и окрестности ('+place.name+').'}],
    inventory:role==='merchant'?{food:12,water:14,kit:4,ore:5,gear:2}:{food:2,water:1},
    money:role==='merchant'?48:12, met:false, faction:role==='merchant'?'guild':'watch'
  };
}

export function meet(npc, state, text, amount = 0) {
  npc.met=true;
  const previous=npc.relation;
  if(amount)changeRelation(npc,amount);
  if(text) {
    npc.memories.push({id:'m-'+state.revision+'-'+npc.memories.length,time:state.time,actorId:state.hero.id,text:cleanText(text,300)});
    if(npc.memories.length>36)npc.memories.shift();
  }
  return npc.relation-previous;
}

export function moveNPC(state, day, emit) {
  const sharedHomes=Object.values(state.family?.households??{}).filter(home=>home.members.length>1);
  const residents=new Set(sharedHomes.flatMap(home=>home.members));
  const candidates=state.npcs.filter(npc=>npc.id!==state.hero.id&&npc.alive&&isAdult(npc)&&npc.role!=='merchant'&&!residents.has(npc.id));
  if(!candidates.length)return;
  const npc=candidates[Math.floor(random(state)*candidates.length)];
  const current=state.locations.find(x=>x.id===npc.location);
  if(!current?.links.length)return;
  const nearby=current.links.map(id=>state.locations.find(x=>x.id===id));
  const places=nearby.filter(x=>x.supply>1);
  const dest=(places.length?places:nearby)[Math.floor(random(state)*(places.length||nearby.length))];
  npc.location=dest.id;
  npc.emotion=dest.tension>=7?'тревога':npc.mood;
  npc.knowledge.push({id:'route-'+day,text:'Был в месте «'+dest.name+'» на день '+day+'.'});
  if(npc.knowledge.length>28)npc.knowledge.splice(1,1);
  emit('movement',npc.name+' перемещается в «'+dest.name+'».',dest.id,[npc.id]);
}
