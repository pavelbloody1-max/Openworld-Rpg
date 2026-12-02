import { genres, itemIds, skillLabels } from './catalog.js';
import { newHealth } from './health.js';
import { clamp, cleanText, listText, hash } from './util.js';

const names=['Эйра','Мирон','Тая','Лев','Рин','Нора','Илья','Ада'];

export function randomCharacter(genre = 'fantasy', seed = Date.now()) {
  const def = genres[genre] ?? genres.custom;
  const n = hash(seed+genre);
  return {
    name:names[n%names.length],
    age:21+n%31,
    occupation:def.roles[(n>>>4)%def.roles.length],
    origin:def.places[(n>>>7)%def.places.length],
    appearance:['Седая прядь, внимательный взгляд','Короткие волосы, крепкие руки','Лёгкая походка, тёмный плащ'][n%3],
    personality:['Любознательность и терпение','Сдержанность и решимость','Общительность и осторожность'][n%3],
    biography:'Недавний переезд привёл к знакомству с местными жителями и их заботами.',
    status:'Недавний житель',
    goals:['Найти своё место в новой общине'],
    strengths:['Внимательность'],
    weaknesses:['Недостаток местных связей'],
    abilities:[],
    skills:{might:1+(n%3),insight:1+((n>>>3)%3),charm:1+((n>>>6)%3),craft:1+((n>>>9)%3)}
  };
}

export function createHero(profile, def, location, useStarter = true) {
  const inventory = useStarter ? {food:2,water:2,tool:1,note:1} : {};
  for (const id of itemIds) {
    const count = profile.inventory?.[id];
    if (Number.isInteger(count) && count >= 0 && count <= 12) {
      if (count === 0) delete inventory[id];
      else inventory[id]=count;
    }
  }
  const supplied = (key, fallback, size=240) => cleanText(profile[key], size, fallback);
  const skills = Object.fromEntries(Object.keys(skillLabels).map(id => {
    const input=Number(profile.skills?.[id]);
    return [id,Number.isInteger(input) && profile.skills?.[id] !== '' ? clamp(input,0,4) : 1];
  }));
  const age=Number(profile.age);
  return {
    id:'hero', name:supplied('name','Путник',60), age:Number.isInteger(age)&&age>=1&&age<=180?age:27,
    appearance:supplied('appearance',''), origin:supplied('origin',''), biography:supplied('biography','',1000),
    personality:supplied('personality',''), occupation:supplied('occupation',def.roles[0],80),
    status:supplied('status','Путешественник',80),
    goals:listText(profile.goals), strengths:listText(profile.strengths), weaknesses:listText(profile.weaknesses),
    abilities:listText(profile.abilities), skills, practice:{might:0,insight:0,charm:0,craft:0},
    xp:0, hp:100, energy:100, hunger:0, thirst:0, money:16, location,
    inventory, equipment:inventory.tool ? ['tool'] : [], visited:[location], notes:[], flags:{}, health:newHealth(),
    alive:true
  };
}

export function train(hero, skill, success) {
  hero.xp+=success?3:1;
  if (!skill) return;
  hero.practice[skill]+=success?2:1;
  const threshold=(hero.skills[skill]+1)*6;
  if(hero.practice[skill]>=threshold && hero.skills[skill]<10){
    hero.practice[skill]-=threshold;
    hero.skills[skill]++;
  }
}

export function changeItem(owner,id,delta) {
  const next=(owner.inventory[id] ?? 0)+delta;
  if(!Number.isInteger(next)||next<0) throw Error('Недостаточно предметов.');
  if(next) owner.inventory[id]=next;
  else {
    delete owner.inventory[id];
    if(owner.equipment) owner.equipment=owner.equipment.filter(item=>item!==id);
  }
}

export function heroName(state, actorId = 'hero') {
  if(actorId===state.hero.id)return state.hero.name;
  return state.lineage?.find(record=>record.id===actorId)?.profile.name??'Герой';
}
