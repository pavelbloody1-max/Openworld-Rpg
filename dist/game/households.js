import { changeItem } from './character.js';
import { areCloseKin, isAncestor, pairKey } from './kinship.js';
import { isAdult, lifeStage } from './npc.js';
import { daysInYear } from './time.js';
import { byId, cleanText, hash, normalize } from './util.js';
import { hasShelter } from './world.js';

const householdLimit=8;
const traits=['Любознательность','Терпение','Наблюдательность','Решительность','Заботливость'];
const appearances=['Тёмные волосы','Светлые глаза','Вьющиеся волосы','Веснушки','Густые брови'];
const motherNames=['ина','рута','ника','лея','лада','элви','мирта','мара','ида','сана','мира','тала'];
const fatherNames=['ян','савва','кай','вель','риан','ивар','севин','лиан','арсен'];
const backgrounds={
  fantasy:{races:['Человек','Лесной народ','Горный народ'],culture:'Пограничные земли',tradition:'Песни у домашнего очага'},
  medieval:{culture:'Речные марки',tradition:'Семейная летопись'},
  historical:{culture:'Портовые общины',tradition:'Семейные рассказы о дальних дорогах'},
  apocalypse:{culture:'Общины восстановления',tradition:'Общие работы в поселении'},
  survival:{culture:'Северные общины',tradition:'Заготовка запасов к зиме'},
  sci:{races:['Человек','Житель внеземной колонии'],culture:'Купольные общины',tradition:'День основания колонии'},
  space:{races:['Человек','Житель внеземной колонии'],culture:'Орбитальные общины',tradition:'Встреча вернувшихся экипажей'},
  life:{culture:'Городские общины',tradition:'Общий стол по выходным'},
  default:{culture:'Местная община',tradition:'Семейные праздники'}
};
const interests={merchant:'Торговля',scout:'Изучение маршрутов',warden:'Забота об общине',resident:'Местное ремесло'};
const stocks=['food','money'];
const noEvent=()=>{};

function surname(name) {
  const words=name.trim().split(/\s+/);
  return words.length>1?cleanText(words.at(-1),120):'Без фамилии';
}

function describe(state,npc) {
  const background=backgrounds[state.world.genre]??backgrounds.default;
  const n=hash(state.seed+':family-profile:'+npc.id);
  const first=normalize(npc.name).split(/\s+/)[0];
  const parentRole=motherNames.includes(first)||(!fatherNames.includes(first)&&n%2===0)?'mother':'father';
  const races=background.races??['Человек'];
  return {parentRole,surname:surname(npc.name),race:races[(n>>>3)%races.length],culture:background.culture,
    group:byId(state.factions,npc.faction)?.name??'Местная община',status:npc.birth?'Местный житель':'Житель поселения',
    appearance:appearances[(n>>>9)%appearances.length],trait:cleanText(npc.personality.split(',')[0],120,traits[n%traits.length]),
    tradition:background.tradition,romance:n%10!==0};
}

export function ensureFamily(state) {
  const family=state.family??={people:{},households:{},bonds:{},unions:[]};
  for(const npc of state.npcs){
    if(Object.hasOwn(family.people,npc.id))continue;
    family.people[npc.id]={mother:null,father:null,adoptive:[],guardian:null,profile:describe(state,npc),
      acquired:{bond:0,traditions:[],skills:0,interest:''}};
  }
  return family;
}

export function householdOf(state,id) {
  return Object.values(state.family?.households??{}).find(home=>home.members.includes(id))??null;
}

function createHome(state,location,members,day) {
  const households=state.family.households;
  const prefix='home-'+members[0].slice(0,40)+'-'+day;
  let id=prefix;
  for(let n=2;households[id];n++)id=prefix+'-'+n;
  return households[id]={id,location,members,resources:{food:0,money:0},created:day};
}

function parents(person) {
  return [person.mother,person.father,...person.adoptive].filter(Boolean);
}

function adoptionAllowed(state) {
  return !/(?:усыновлен\S*|удочерен\S*|adoption)[^.!?\n]{0,40}(?:запрещ|недопустим|forbidden|prohibited)|(?:запрещ\S*|(?:forbid|prohibit)\w*)\s+(?:усыновлен|удочерен|adoption)/u.test(normalize(state.world.laws));
}

function canMerge(a,b) {
  return !a||!b||(a.members.length+b.members.length<=householdLimit&&
    stocks.every(key=>Number.isSafeInteger(a.resources[key]+b.resources[key])));
}

export function mergeHouseholds(state,a,b,day,emit=noEvent) {
  const adult=byId(state.npcs,a), partner=byId(state.npcs,b);
  if(a===b||!adult?.alive||!partner?.alive||!isAdult(adult)||!isAdult(partner)||adult.location!==partner.location)return null;
  const first=householdOf(state,a), second=householdOf(state,b);
  if(first&&first===second)return first;
  if([first,second].some(home=>home&&home.location!==adult.location)||!canMerge(first,second))return null;
  if((first??second)?.members.length===householdLimit&&!(first&&second))return null;
  ensureFamily(state);
  const home=first??second??createHome(state,adult.location,[a,b],day);
  if(first&&second){
    home.members.push(...second.members);
    for(const key of stocks)home.resources[key]+=second.resources[key];
    delete state.family.households[second.id];
  }else if(first||second)home.members.push(first?b:a);
  emit('household-formed',adult.name+' и '+partner.name+' теперь ведут общее хозяйство.',home.location,[a,b],'local');
  return home;
}

function moveShare(from,to,members) {
  const share=Object.fromEntries(stocks.map(key=>[key,
    Math.floor(from.resources[key]/from.members.length)*members]));
  if(members===from.members.length)Object.assign(share,from.resources);
  if(stocks.some(key=>!Number.isSafeInteger(to.resources[key]+share[key])))return false;
  for(const key of stocks){
    to.resources[key]+=share[key];
    from.resources[key]-=share[key];
  }
  return true;
}

function availableHome(state,home,location) {
  if(home.members.length>=householdLimit)return false;
  return home.location===location||(home.members.length===1&&
    byId(state.locations,home.location)?.links.includes(location)&&habitable(state,byId(state.locations,location)));
}

function accommodate(state,adult,child,day) {
  const current=householdOf(state,child.id);
  const existing=householdOf(state,adult.id);
  if(existing&&existing===current)return true;
  if(existing&&!availableHome(state,existing,child.location))return false;
  if(!existing&&current?.members.length>=householdLimit)return false;
  const home=existing??current??createHome(state,child.location,[adult.id,child.id],day);
  if(existing){
    if(current){
      if(!moveShare(current,home,1))return false;
      current.members=current.members.filter(id=>id!==child.id);
      if(!current.members.length)delete state.family.households[current.id];
    }
    home.location=child.location;
    home.members.push(child.id);
  }else if(current)home.members.push(adult.id);
  return true;
}

function careEligible(state,adult,child) {
  return adult?.alive&&child?.alive&&adult.id!==child.id&&isAdult(adult)&&!isAdult(child)&&
    adult.location===child.location&&!isAncestor(state,child.id,adult.id);
}

function familyAfterAdoption(state,childId,adultId) {
  const {family}=state;
  const person=family.people[childId];
  const updated={...person,adoptive:[...person.adoptive,adultId],guardian:null};
  const view={family:{people:{...family.people,[childId]:updated}}};
  const related=pair=>areCloseKin(view,pair.a,pair.b);
  if(family.unions.some(related)||Object.values(family.bonds).some(bond=>bond.stage==='couple'&&related(bond)))return null;
  return updated;
}

export function assignGuardian(state,adultId,childId,day,emit=noEvent) {
  const adult=byId(state.npcs,adultId), child=byId(state.npcs,childId);
  if(!careEligible(state,adult,child))return false;
  const person=ensureFamily(state).people[childId];
  if(person.guardian===adultId||parents(person).includes(adultId)||!accommodate(state,adult,child,day))return false;
  person.guardian=adultId;
  emit('guardianship',adult.name+' берёт под опеку жителя по имени '+child.name+'.',child.location,[adultId,childId],'local');
  return true;
}

export function adoptChild(state,adultId,childId,day,emit=noEvent) {
  const adult=byId(state.npcs,adultId), child=byId(state.npcs,childId);
  if(!careEligible(state,adult,child)||!adoptionAllowed(state))return false;
  const person=ensureFamily(state).people[childId];
  if(person.adoptive.length>=2||parents(person).includes(adultId))return false;
  const updated=familyAfterAdoption(state,childId,adultId);
  if(!updated||!accommodate(state,adult,child,day))return false;
  Object.assign(person,updated);
  emit('adoption',adult.name+' принимает в семью жителя по имени '+child.name+'.',child.location,[adultId,childId],'local');
  return true;
}

function habitable(state,place) {
  return Boolean(place&&place.supply>=3&&place.tension<=6&&hasShelter(state,place));
}

function settle(npc,destination,day) {
  npc.location=destination.id;
  npc.emotion=destination.tension>=6?'тревога':npc.mood;
  npc.knowledge.push({id:'home-move-'+day,text:'Переехал в «'+destination.name+'» на день '+day+'.'});
  if(npc.knowledge.length>28)npc.knowledge.splice(1,1);
}

export function moveHousehold(state,id,destinationId,day,emit=noEvent) {
  const home=state.family?.households[id];
  if(!home?.members.length)return null;
  if(home.members.includes(state.hero.id)&&state.hero.alive)return null;
  const origin=byId(state.locations,home.location), destination=byId(state.locations,destinationId);
  if(!origin?.links.includes(destinationId)||!habitable(state,destination))return null;
  const present=home.members.map(member=>byId(state.npcs,member)).filter(npc=>npc?.alive&&npc.location===origin.id);
  if(!present.length)return null;
  home.location=destinationId;
  for(const npc of present)settle(npc,destination,day);
  emit('household-move','Жители переселились из «'+origin.name+'» в «'+destination.name+'».',
    destinationId,present.map(npc=>npc.id),'local');
  return home;
}

function caregiverAtHome(state,child,home,excluding=null) {
  const person=state.family.people[child.id];
  for(const id of [...parents(person),person.guardian]){
    const adult=byId(state.npcs,id);
    if(id!==excluding&&adult?.alive&&isAdult(adult)&&adult.location===child.location&&home.members.includes(id))return adult;
  }
  return null;
}

export function splitHousehold(state,npcId,day,emit=noEvent) {
  const adult=byId(state.npcs,npcId), original=householdOf(state,npcId);
  if(!adult?.alive||!isAdult(adult)||!original||original.members.length<2)return null;
  const staying=original.members.filter(id=>id!==npcId).map(id=>byId(state.npcs,id));
  const minors=staying.filter(npc=>npc.alive&&!isAdult(npc)&&!caregiverAtHome(state,npc,original,npcId));
  const dependents=minors.filter(child=>{
    const person=state.family.people[child.id];
    return [...parents(person),person.guardian].includes(npcId)||!staying.some(npc=>
      npc.alive&&isAdult(npc)&&npc.location===original.location);
  });
  const departing=[npcId,...dependents.map(child=>child.id)];
  if(departing.length===original.members.length)return null;
  const position=byId(state.locations,adult.location), origin=byId(state.locations,original.location);
  const elsewhere=adult.location!==original.location&&habitable(state,position)&&
    (!dependents.length||origin.links.includes(position.id));
  const home=createHome(state,elsewhere?position.id:original.location,departing,day);
  moveShare(original,home,departing.length);
  original.members=original.members.filter(id=>!departing.includes(id));
  if(elsewhere)for(const child of dependents)settle(child,position,day);
  for(const child of staying.filter(npc=>!departing.includes(npc.id)&&!isAdult(npc))){
    const person=state.family.people[child.id];
    if(person.guardian===npcId)person.guardian=null;
  }
  emit('household-split',adult.name+' начинает вести отдельное хозяйство.',home.location,departing,'local');
  return home;
}

function capableParent(state,adult,day) {
  if(!adult?.alive||!isAdult(adult)||adult.hp<20)return false;
  const role=state.family.people[adult.id].profile.parentRole;
  const latest=day-daysInYear;
  return adult.age<=(role==='mother'?55:75)&&!state.npcs.some(npc=>
    npc.birth?.day<day&&npc.birth.day>latest&&state.family.people[npc.id].mother===adult.id);
}

function birthParents(state,child,day) {
  const family=state.family;
  const local=state.npcs.filter(npc=>npc.location===child.location&&capableParent(state,npc,day));
  for(const adult of local){
    for(const partner of local){
      if(adult.id>=partner.id)continue;
      const a=family.people[adult.id].profile, b=family.people[partner.id].profile;
      if(a.parentRole===b.parentRole||areCloseKin(state,adult.id,partner.id))continue;
      const bond=family.bonds[pairKey(adult.id,partner.id)];
      const union=family.unions.some(entry=>entry.end===null&&entry.start<=day&&
        pairKey(entry.a,entry.b)===pairKey(adult.id,partner.id));
      if(union||(bond?.stage==='couple'&&bond.since<day))return [[adult,a],[partner,b]];
    }
  }
  const linked=local.find(adult=>Object.values(family.bonds).some(bond=>bond.stage==='couple'&&bond.since<day&&
    (bond.a===adult.id||bond.b===adult.id))||family.unions.some(union=>union.end===null&&union.start<=day&&
      (union.a===adult.id||union.b===adult.id)));
  const settled=day>90&&family.lastDay>0?local.filter(adult=>{
    const home=householdOf(state,adult.id);
    return adult.age>=20&&adult.age<=54&&home&&availableHome(state,home,child.location);
  }):[];
  const single=linked??settled.find(adult=>{
    const {mother,father}=family.people[adult.id];
    return Boolean(mother||father);
  })??settled[0];
  return single?[[single,family.people[single.id].profile]]:[];
}

function inheritProfile(state,child,record,known,day) {
  const laws=normalize(state.world.laws);
  const followsMother=/(?:фамил\S*|surname)[^.!?\n]{0,36}(?:матер|mother)|материнск\S* фамил/u.test(laws);
  const followsFather=/(?:фамил\S*|surname)[^.!?\n]{0,36}(?:отц|father)|отцовск\S* фамил/u.test(laws);
  const maternal=followsMother||(!followsFather&&['life','space','sci'].includes(state.world.genre));
  const preferred=known.find(([,profile])=>profile.parentRole===(maternal?'mother':'father'))??known[0];
  const [,namesake]=preferred;
  const n=hash(state.seed+':inherit:'+day);
  const [,appearanceSource]=known[n%known.length];
  const [,traitSource]=known[(n>>>3)%known.length];
  const profile=record.profile;
  profile.surname=namesake.surname==='Без фамилии'?profile.surname:namesake.surname;
  profile.race=appearanceSource.race;
  profile.appearance=appearanceSource.appearance;
  profile.trait=traitSource.trait;
  profile.culture=namesake.culture;
  profile.group=namesake.group;
  profile.status=cleanText('Ребёнок семьи '+profile.surname,120);
  const inheritedName=cleanText(child.name.split(/\s+/)[0]+' '+profile.surname,60);
  if(!state.npcs.some(npc=>npc.id!==child.id&&npc.name===inheritedName))child.name=inheritedName;
}

function selectCaregiver(state,child,day,emit,canRelocate) {
  const person=state.family.people[child.id];
  const home=householdOf(state,child.id)??createHome(state,child.location,[child.id],day);
  const current=caregiverAtHome(state,child,home);
  if(current){
    if(parents(person).includes(current.id))person.guardian=null;
    return current;
  }
  const legalParents=parents(person).map(id=>byId(state.npcs,id)).filter(npc=>npc?.alive);
  for(const adult of legalParents){
    if(careEligible(state,adult,child)&&accommodate(state,adult,child,day)){
      person.guardian=null;
      return adult;
    }
  }
  const candidates=state.npcs.filter(adult=>careEligible(state,adult,child)).sort((a,b)=>
    Number(home.members.includes(b.id))-Number(home.members.includes(a.id))||
    Number(areCloseKin(state,b.id,child.id))-Number(areCloseKin(state,a.id,child.id))||
    (a.id<b.id?-1:1));
  for(const adult of candidates){
    if(assignGuardian(state,adult.id,child.id,day,emit))return adult;
  }
  if(canRelocate&&!home.members.some(id=>{
    const npc=byId(state.npcs,id);
    return npc?.alive&&isAdult(npc);
  })){
    const origin=byId(state.locations,home.location);
    for(const id of origin.links){
      const destination=byId(state.locations,id);
      if(!habitable(state,destination))continue;
      const available=state.npcs.find(npc=>{
        if(!npc.alive||!isAdult(npc)||npc.location!==id||isAncestor(state,child.id,npc.id))return false;
        const candidateHome=householdOf(state,npc.id);
        return !candidateHome||availableHome(state,candidateHome,id);
      });
      if(available&&moveHousehold(state,home.id,id,day,emit))return selectCaregiver(state,child,day,emit,false);
    }
  }
  return null;
}

export function registerBirth(state,resident,day,emit=noEvent) {
  const family=ensureFamily(state);
  const record=family.people[resident.id];
  if(!record||householdOf(state,resident.id))return record;
  const known=birthParents(state,resident,day);
  for(const [adult,profile] of known)record[profile.parentRole]=adult.id;
  if(known.length){
    inheritProfile(state,resident,record,known,day);
    if(known.length===2)mergeHouseholds(state,known[0][0].id,known[1][0].id,day,emit);
  }
  selectCaregiver(state,resident,day,emit,false);
  return record;
}

function stockHome(state,home,place) {
  if(!state.rules.enabled.includes('economy'))return;
  const present=home.members.map(id=>byId(state.npcs,id)).filter(npc=>npc?.alive&&npc.location===home.location);
  const adults=present.filter(isAdult);
  for(const adult of adults){
    if((adult.inventory.food??0)>1&&home.resources.food<present.length){
      changeItem(adult,'food',-1);
      home.resources.food++;
    }
    if(adult.money>1&&home.resources.money<8){
      adult.money--;
      home.resources.money++;
    }
  }
  if(adults.length&&place.supply>=4&&home.resources.food<present.length&&home.resources.money>=2){
    const merchant=present.find(npc=>npc.id!==state.hero.id&&npc.role==='merchant');
    if(!merchant||Number.isSafeInteger(merchant.money+2)){
      place.supply--;
      home.resources.food++;
      home.resources.money-=2;
      if(merchant)merchant.money+=2;
    }
  }
  home.resources.food=Math.max(0,home.resources.food-present.length);
}

function raiseChild(state,child,caregiver,day,emit) {
  const record=state.family.people[child.id];
  const place=byId(state.locations,child.location);
  const tradition=caregiver?state.family.people[caregiver.id].profile.tradition:
    (backgrounds[state.world.genre]??backgrounds.default).tradition;
  const acquired=record.acquired;
  const stage=lifeStage(child.age);
  const support=place.supply>=3&&place.tension<7;
  if(caregiver)acquired.bond=Math.min(100,acquired.bond+(stage==='early'?2:1));
  if(stage!=='early'&&(caregiver||support)){
    if(acquired.traditions.length<6&&!acquired.traditions.includes(tradition))acquired.traditions.push(tradition);
    acquired.skills=Math.min(100,acquired.skills+(stage==='teen'&&support?2:1));
  }
  if(stage==='teen'&&!acquired.interest&&(caregiver||support)){
    acquired.interest=interests[caregiver?.role??'resident'];
    child.motivation='Интерес в местной жизни — '+acquired.interest.toLowerCase()+'.';
    child.goals=[child.motivation];
  }
  if(caregiver&&hash(state.seed+':care:'+child.id+':'+day)%6===0){
    const activity=stage==='early'?'помогает освоиться дома':stage==='child'?'знакомит с местными обычаями':'делится опытом работы';
    emit('family-care',caregiver.name+' '+activity+'.',child.location,[child.id,caregiver.id],'private');
  }
}

export function advanceHouseholds(state,day,emit=noEvent) {
  const family=ensureFamily(state);
  for(const home of Object.values(family.households)){
    const place=byId(state.locations,home.location);
    stockHome(state,home,place);
    const pressure=place.tension>=7||place.supply<=2;
    if(pressure&&home.members.some(id=>{
      const npc=byId(state.npcs,id);
      return npc?.alive&&isAdult(npc)&&npc.location===place.id;
    })){
      const destinations=place.links.map(id=>byId(state.locations,id)).filter(target=>habitable(state,target));
      destinations.sort((a,b)=>(b.supply-b.tension)-(a.supply-a.tension));
      if(destinations.length)moveHousehold(state,home.id,destinations[0].id,day,emit);
    }
  }
  for(const npc of state.npcs){
    if(!npc.alive)continue;
    const person=family.people[npc.id];
    if(!isAdult(npc)){
      if(!npc.birth&&!householdOf(state,npc.id))continue;
      const caregiver=selectCaregiver(state,npc,day,emit,day>(npc.birth?.day??0));
      raiseChild(state,npc,caregiver,day,emit);
      if(caregiver?.id===person.guardian&&person.acquired.bond>=12&&
        !parents(person).some(id=>byId(state.npcs,id)?.alive)&&hash(state.seed+':adoption:'+npc.id+':'+day)%5===0){
        adoptChild(state,caregiver.id,npc.id,day,emit);
      }
    }else if(npc.birth&&npc.age<=20&&day>=npc.birth.day+18*daysInYear&&
      !family.unions.some(union=>union.end===null&&(union.a===npc.id||union.b===npc.id))&&
      hash(state.seed+':emancipation:'+npc.id+':'+day)%3===0){
      splitHousehold(state,npc.id,day,emit);
    }
  }
}

export function handleFamilyDeath(state,id,day,emit=noEvent) {
  const dead=byId(state.npcs,id), family=state.family;
  if(!family||!dead||dead.alive)return;
  const former=householdOf(state,id);
  const mourners=state.npcs.filter(npc=>npc.alive&&
    (former?.members.includes(npc.id)||family.people[npc.id].guardian===id||areCloseKin(state,npc.id,id)));
  if(former){
    former.members=former.members.filter(member=>member!==id);
    if(!former.members.length){
      const owner=id===state.hero.id?state.hero:dead;
      const food=Math.min(former.resources.food,Number.MAX_SAFE_INTEGER-(owner.inventory.food??0));
      const money=Math.min(former.resources.money,Number.MAX_SAFE_INTEGER-owner.money);
      changeItem(owner,'food',food);
      owner.money+=money;
      former.resources.food-=food;
      former.resources.money-=money;
      if(stocks.every(key=>former.resources[key]===0))delete family.households[former.id];
    }
  }
  family.people[id].guardian=null;
  for(const person of Object.values(family.people))if(person.guardian===id)person.guardian=null;
  if(mourners.length)emit('family-loss','Семья и близкие скорбят. Умерший житель — '+dead.name+'.',
    former?.location??dead.location,[id,...mourners.slice(0,9).map(npc=>npc.id)],'local');
  for(const child of mourners.filter(npc=>!isAdult(npc)))selectCaregiver(state,child,day,emit,day>(child.birth?.day??0));
}
