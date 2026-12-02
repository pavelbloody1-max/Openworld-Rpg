import { lifeStage, npcStageLabels } from './npc.js';
import { hash, normalize } from './util.js';

const peoples=[
  {race:'Человек', aliases:['человек','люди','людей','human','humans'], maturity:40, old:80, limit:120},
  {race:'Лесной народ', aliases:['лесной народ','лесного народа','forest folk'], maturity:70, old:150, limit:250},
  {race:'Горный народ', aliases:['горный народ','горного народа','mountain folk'], maturity:55, old:110, limit:180},
  {race:'Эльф', aliases:['эльф','эльфийка','эльфы','эльфов','elf','elves'], maturity:120, old:250, limit:450},
  {race:'Дварф', aliases:['дварф','дварфы','дварфов','гном','гномы','гномов','dwarf','dwarves'], maturity:70, old:150, limit:250},
  {race:'Дракон', aliases:['дракон','драконы','драконов','dragon','dragons'], maturity:250, old:600, limit:1200}
];
const defaultPeople=peoples[0];
const matchRace=race=>peoples.find(item=>item.aliases.includes(normalize(race)));
const escapePattern=text=>text.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const separator='[\\s:—–«»"-]*';
const years='(\\d{1,6})\\s*(?:лет\b|года?\b|годов\b|years?\\b)'.replaceAll('\b','(?!\\p{L})');
const sections=value=>normalize(value).split(/[.!?;\n]+/);
const mortal=/^(?:не\s+бессмерт\p{L}*|(?:смертн|mortal\b|not immortal\b))/u;
const immortal=/^(?:бессмерт\p{L}*|(?:никогда\s+)?не\s+старе\p{L}*|не\s+умира\p{L}*\s+от\s+старости|immortal\b|never ages?\b|does not age\b|do not age\b)/u;
const expectancy=new RegExp('^(?:дожива\\p{L}*|живет|живут|живу|живем|lives?|продолжительность жизни|срок жизни|lifespan)'+separator+
  '(?:(?:в среднем|обычно|до|около|up to|around|of)\\s+)*'+years,'u');

function subjectPattern(names) {
  return names.map(escapePattern).sort((a,b)=>b.length-a.length).join('|');
}

function biographyClauses(person) {
  const names=[normalize(person.name),'он','она','они','я','he','she','they','i'].filter(Boolean);
  const subject=new RegExp('^(?:'+subjectPattern(names)+')(?![\\p{L}\\p{N}-])'+separator,'u');
  return sections(person.biography).map(part=>part.trim().replace(subject,''));
}

function personalRace(person, clauses) {
  if(person.race)return person.race;
  for(const clause of clauses){
    const stated=clause.match(/^(?:раса|вид|race|species)\s*[:—–-]\s*([\p{L}][\p{L} -]*)(?=,|$)/u);
    if(stated)return stated[1].trim();
    for(const people of peoples){
      const startsWithRace=new RegExp('^(?:'+subjectPattern(people.aliases)+')(?![\\p{L}\\p{N}-])','u');
      if(startsWithRace.test(clause))return people.race;
    }
  }
  return matchRace(person.origin)?.race;
}

function loreClauses(state, race, people, name) {
  const subjects=[normalize(race),...(people?.aliases??[]),normalize(name)].filter(Boolean);
  const subject='(?<![\\p{L}\\p{N}-])(?:'+subjectPattern([...new Set(subjects)])+')(?![\\p{L}\\p{N}-])';
  const attached=new RegExp(subject+separator,'u');
  const lifetime=new RegExp('(?:продолжительность жизни|срок жизни|lifespan of)\\s+'+subject+separator+years,'u');
  return ['history','description','laws'].flatMap(field=>sections(state.world[field]).flatMap(part=>{
    const match=attached.exec(part);
    if(!match)return [];
    const yearsOnly=lifetime.exec(part)?.[1];
    return [yearsOnly?'срок жизни '+yearsOnly+' лет':part.slice(match.index+match[0].length)];
  }));
}

function facts(clauses) {
  const result={};
  for(const clause of clauses){
    if(mortal.test(clause))result.immortal=false;
    else if(immortal.test(clause))result.immortal=true;
    const limit=Number(expectancy.exec(clause)?.[1]);
    if(limit>=20){
      result.limit=limit;
      if(result.immortal===undefined)result.immortal=false;
    }
  }
  return result;
}

export function lifespanFor(state,person) {
  const saved=person.id===state.hero.id?null:state.avatars?.[person.id]?.profile;
  const profile=saved??person;
  const clauses=biographyClauses(profile);
  const race=personalRace(profile,clauses)??state.family?.people[person.id]?.profile.race??defaultPeople.race;
  const people=matchRace(race);
  const base=people??defaultPeople;
  const lifespans=state.succession?.lifespans??{};
  const raceKey=normalize(people?.race??race);
  const configured=Object.entries(lifespans).find(([key])=>normalize(matchRace(key)?.race??key)===raceKey)?.[1];
  const settings={...facts(loreClauses(state,race,people,person.name)),...facts(clauses),...configured};
  const limit=settings.limit??base.limit;
  const maturity=settings.maturity??Math.max(18,Math.round(base.maturity*limit/base.limit));
  const old=settings.old??Math.max(maturity+1,Math.round(base.old*limit/base.limit));
  return {race,maturity,old:settings.immortal?Infinity:old,limit:settings.immortal?Infinity:limit,
    immortal:settings.immortal??false};
}

export const ageStageLabels={...npcStageLabels,mature:'Зрелость',old:'Старость'};

export function ageStage(state,person) {
  const stage=lifeStage(person.age);
  if(!state.succession||stage!=='adult')return stage;
  const lifespan=lifespanFor(state,person);
  if(person.age>=lifespan.old)return 'old';
  return person.age>=lifespan.maturity?'mature':'adult';
}

export function diesOfOldAge(state,person,lifespan) {
  if(lifespan.immortal||person.age<lifespan.old)return false;
  if(person.age>=lifespan.limit)return true;
  const yearsPastOld=person.age-lifespan.old;
  const progress=yearsPastOld/(lifespan.limit-lifespan.old);
  const chance=0.025+0.275*progress;
  return hash(`${state.seed}:old-age:${person.age}:${person.id}`)/2**32<chance;
}
