import { onFamilyDeath } from './family.js';
import { registerBirth } from './households.js';
import { npcRoles } from './catalog.js';
import { planResidentWill, settleResidentEstate } from './estate.js';
import { diesOfOldAge, lifespanFor } from './lifespan.js';
import { createNPC, isAdult, lifeStage } from './npc.js';
import { daysInYear } from './time.js';
import { byId, hash, random } from './util.js';
import { hasShelter } from './world.js';

export const npcRecordLimit=100;
export const lifecycleEvents=['birth','growth','coming-of-age'];
const livingLimit=20;
const settlementLimit=5;
const birthInterval=90;
const firstNames=['Ина','Рута','Ника','Ян','Савва','Лея','Лада','Элви','Мирта','Кай','Вель','Риан'];
const surnames=['Лин','Вейл','Долин','Рун','Ольм','Восс','Грай','Рэй','Лар','Соль','Лист','Корн'];
const ambitions={
  early:'Осваивает речь и знакомые голоса.',
  child:'Учится и знакомится с жителями поселения.',
  teen:'Пробует разные занятия и ищет своё дело.',
  adult:npcRoles.resident.goal
};

export function ageFromBirth(day,birthDay) {
  return Math.floor((day-birthDay)/daysInYear);
}

function inhabitantName(state,day) {
  const count=firstNames.length*surnames.length;
  const offset=hash(state.seed+':name:'+day);
  const used=new Set(state.npcs.map(npc=>npc.name));
  for(let i=0;i<count;i++){
    const index=(offset+i)%count;
    const name=firstNames[index%firstNames.length]+' '+surnames[Math.floor(index/firstNames.length)];
    if(!used.has(name))return name;
  }
}

function updateAmbition(npc) {
  npc.motivation=ambitions[lifeStage(npc.age)];
  npc.goals=[npc.motivation];
}

function birth(state,day,emit) {
  const npcId='resident-'+day;
  const living=state.npcs.filter(npc=>npc.alive);
  const founder=state.succession?.anchorId;
  const reserved=founder&&!byId(state.npcs,founder)?1:0;
  if(living.length>=livingLimit||state.npcs.length+reserved>=npcRecordLimit||byId(state.npcs,npcId))return;
  const communities=state.locations.filter(place=>{
    if(place.supply<4||place.tension>4||!hasShelter(state,place))return false;
    const here=living.filter(npc=>npc.location===place.id);
    return here.length<settlementLimit&&here.some(isAdult)&&!state.npcs.some(npc=>
      npc.birth?.location===place.id&&day-npc.birth.day<daysInYear);
  });
  if(!communities.length)return;
  const place=communities[hash(state.seed+':birth:'+day)%communities.length];
  const name=inhabitantName(state,day);
  const resident={
    ...createNPC('resident',state.npcs.length,state,{name,biography:'Место рождения — «'+place.name+'».'}),
    id:npcId,location:place.id,age:0,birth:{day,location:place.id},money:0,inventory:{},
    knowledge:[{id:'home-'+place.id,text:'Растёт в месте «'+place.name+'».'}]
  };
  updateAmbition(resident);
  if(state.rules.enabled.includes('economy'))place.supply--;
  state.npcs.push(resident);
  registerBirth(state,resident,day,emit);
  emit('birth','В месте «'+place.name+'» рождается '+resident.name+'.',place.id,[resident.id]);
}

export function recordDeath(state,id,day,cause,emit,text) {
  const npc=byId(state.npcs,id);
  const person=id===state.hero.id?state.hero:npc;
  if(!person)return false;
  if(state.succession){
    const deaths=state.succession.deaths??={};
    if(Object.hasOwn(deaths,id))return false;
    deaths[id]={day,cause};
  }else if(!person.alive)return false;
  person.alive=false;
  person.hp=0;
  if(npc&&npc!==person)Object.assign(npc,{alive:false,hp:0,age:person.age,location:person.location});
  emit('death',text??person.name+(cause==='old-age'?' умирает от старости.':' погибает.'),person.location,[id]);
  onFamilyDeath(state,id,day,emit);
  if(state.succession&&id!==state.hero.id){
    settleResidentEstate(state,id,emit);
  }
  return true;
}

function advanceAge(state,person,day,annual,emit,shadow) {
  if(!person.alive)return;
  const birth=(shadow??person).birth;
  const age=birth?ageFromBirth(day,birth.day):person.age+Number(annual);
  if(age<=person.age)return;
  const previousStage=lifeStage(person.age);
  person.age=age;
  if(shadow)shadow.age=age;
  const stage=lifeStage(age);
  if(birth&&stage!==previousStage){
    updateAmbition(shadow??person);
    const milestone=stage==='adult'?'достигает совершеннолетия':stage==='teen'?'становится подростком':'начинает учиться';
    emit(stage==='adult'?'coming-of-age':'growth',person.name+' '+milestone+'.',person.location,[person.id]);
  }
  const death=state.succession?diesOfOldAge(state,person,lifespanFor(state,person)):age>=80&&random(state)<0.2;
  if(death)recordDeath(state,person.id,day,'old-age',emit);
}

export function advanceLifecycle(state,day,emit) {
  const annual=day%daysInYear===0;
  const shadow=state.succession?byId(state.npcs,state.hero.id):null;
  if(state.succession){
    if(!shadow)advanceAge(state,state.hero,day,annual,emit);
  }else if(annual)state.hero.age++;
  for(const npc of state.npcs){
    if(npc===shadow)advanceAge(state,state.hero,day,annual,emit,npc);
    else {
      if(state.succession&&annual&&npc.alive&&!state.wills?.[npc.id]&&npc.age>=lifespanFor(state,npc).maturity){
        planResidentWill(state,npc.id,emit);
      }
      advanceAge(state,npc,day,annual,emit);
    }
  }
  if(day%birthInterval===0)birth(state,day,emit);
}
