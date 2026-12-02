import { dayOf, daysInYear } from './time.js';

const profileWords=['surname','race','culture','group','status','appearance','trait','tradition'];
const bondMetrics=['love','trust','respect','attachment','dislike','resentment','fear','rivalry','duty'];
const bondStages=['acquaintance','friends','couple','former','family'];
const unionKinds=['love','arranged','political'];
const adulthood=18;
const integer=(value,min=0,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(value)&&value>=min&&value<=max;
const id=value=>typeof value==='string'&&/^[a-z0-9-]{1,80}$/i.test(value);
const word=value=>typeof value==='string'&&value.length<=120&&value.trim().length>0;
const record=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const fields=(value,keys)=>record(value)&&Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
const list=(value,max,check)=>Array.isArray(value)&&value.length<=max&&Array.from(value).every(check);
const distinct=items=>new Set(items).size===items.length;
const sortedUnique=items=>[...new Set(items)].sort();
const requireThat=(valid,message)=>{if(!valid)throw Error(message);};

export const pairKey=(a,b)=>a<b?`${a}|${b}`:`${b}|${a}`;

const personOf=(people,id)=>Object.hasOwn(people,id)?people[id]:undefined;
const biologicalParents=person=>[person?.mother,person?.father].filter(Boolean);
const parentsOf=(people,id)=>{
  const person=personOf(people,id);
  return [...biologicalParents(person),...(person?.adoptive??[])];
};

function ancestorIds(people,id) {
  const ancestors=new Set();
  const remaining=parentsOf(people,id);
  while(remaining.length){
    const parent=remaining.pop();
    if(ancestors.has(parent))continue;
    ancestors.add(parent);
    remaining.push(...parentsOf(people,parent));
  }
  return ancestors;
}

export function isAncestor(state,ancestorId,descendantId) {
  return ancestorIds(state.family?.people??{},descendantId).has(ancestorId);
}

function closeKin(people,a,b) {
  if(a===b||personOf(people,a)?.guardian===b||personOf(people,b)?.guardian===a)return true;
  if(ancestorIds(people,a).has(b)||ancestorIds(people,b).has(a))return true;
  const parents=parentsOf(people,a);
  const relatives=new Set([...parents,...parents.flatMap(id=>parentsOf(people,id))]);
  return parentsOf(people,b).some(id=>relatives.has(id)||parentsOf(people,id).some(parent=>relatives.has(parent)));
}

export function areCloseKin(state,a,b) {
  return id(a)&&id(b)&&closeKin(state.family?.people??{},a,b);
}

const orderUnions=(a,b)=>a.start-b.start||(a.end??Infinity)-(b.end??Infinity);

export function familyOf(state,id) {
  const {people={},households={},unions=[]}=state.family??{};
  const person=personOf(people,id);
  const ids=Object.keys(people).sort();
  const childrenOf=parent=>ids.filter(child=>parentsOf(people,child).includes(parent));
  const siblingsOf=sibling=>{
    const parents=parentsOf(people,sibling);
    const biological=biologicalParents(personOf(people,sibling));
    return ids.flatMap(other=>{
      if(other===sibling||!parentsOf(people,other).some(parent=>parents.includes(parent)))return [];
      const shared=biologicalParents(personOf(people,other)).filter(parent=>biological.includes(parent)).length;
      return [{id:other,kind:shared===2?'full':shared===1?'half':'adoptive'}];
    });
  };
  const parents=parentsOf(people,id);
  const children=childrenOf(id);
  const siblings=siblingsOf(id);
  const auntsUncles=sortedUnique(parents.flatMap(parent=>siblingsOf(parent).map(sibling=>sibling.id)));
  const marriages=unions.filter(union=>union.a===id||union.b===id).sort(orderUnions);
  const latest=marriages.at(-1);
  const partner=union=>union.a===id?union.b:union.a;
  const spouse=latest?.end===null?partner(latest):null;
  const alive=state.npcs.find(npc=>npc.id===id)?.alive;
  const maritalStatus=spouse?'married':latest?.cause==='death'?(alive?'widowed':'death-closed'):latest?'divorced':'single';
  const home=Object.values(households).find(home=>home.members.includes(id));

  return {
    mother:person?.mother??null,
    father:person?.father??null,
    children:children.filter(child=>biologicalParents(personOf(people,child)).includes(id)),
    siblings,
    grandparents:sortedUnique(parents.flatMap(parent=>parentsOf(people,parent))),
    grandchildren:sortedUnique(children.flatMap(childrenOf)),
    auntsUncles,
    niecesNephews:sortedUnique(siblings.flatMap(sibling=>childrenOf(sibling.id))),
    cousins:sortedUnique(auntsUncles.flatMap(childrenOf).filter(cousin=>cousin!==id)),
    adoptiveParents:sortedUnique(person?.adoptive??[]),
    adoptiveChildren:children.filter(child=>personOf(people,child).adoptive.includes(id)),
    guardian:person?.guardian??null,
    wards:ids.filter(ward=>personOf(people,ward).guardian===id),
    spouse,
    formerSpouses:sortedUnique(marriages.filter(union=>union.end!==null).map(partner).filter(former=>former!==spouse)),
    maritalStatus,
    household:home?{...home,members:[...home.members],resources:{...home.resources}}:null
  };
}

// Current age follows annual ticks for founders and freezes when they die.
const elapsedYears=(from,to)=>Math.floor(to/daysInYear)-Math.floor(from/daysInYear);
const bornAge=(npc,day)=>Math.floor((day-npc.birth.day)/daysInYear);

function oldestAt(npc,day,currentDay) {
  if(npc.birth)return bornAge(npc,day);
  return npc.alive?npc.age-elapsedYears(day,currentDay):npc.age;
}

function youngestAt(npc,day,currentDay) {
  if(npc.birth)return bornAge(npc,day);
  return Math.max(1,npc.age-elapsedYears(day,currentDay));
}

function couldBeAlive(npc,day) {
  return !npc.birth||(day>=npc.birth.day&&(npc.alive||bornAge(npc,day)<=npc.age));
}

function adultOn(npc,day,currentDay) {
  return oldestAt(npc,day,currentDay)>=adulthood&&couldBeAlive(npc,day);
}

function canBeParent(parent,child,currentDay) {
  if(child.birth)return adultOn(parent,child.birth.day,currentDay);
  return !parent.birth&&oldestAt(parent,1,currentDay)-youngestAt(child,1,currentDay)>=adulthood;
}

function canHaveAdopted(parent,child,currentDay) {
  let adultDay=1;
  if(parent.birth)adultDay=parent.birth.day+adulthood*daysInYear;
  else if(oldestAt(parent,1,currentDay)<adulthood)adultDay=(adulthood-oldestAt(parent,1,currentDay))*daysInYear;
  const adoptionDay=Math.max(adultDay,child.birth?.day??1);
  return adoptionDay<=currentDay&&adultOn(parent,adoptionDay,currentDay)&&couldBeAlive(child,adoptionDay)
    &&youngestAt(child,adoptionDay,currentDay)<adulthood;
}

function validatePeople(people,npcs,day) {
  const entries=Object.entries(people);
  const exists=id=>npcs.has(id);
  requireThat(entries.length===npcs.size,'Семейный реестр не соответствует списку жителей.');
  for(const [id,person] of entries){
    requireThat(exists(id)&&fields(person,['mother','father','adoptive','guardian','profile','acquired']),
      'Некорректная запись семейного реестра.');
    const {mother,father,adoptive,guardian,profile,acquired}=person;
    requireThat([mother,father].every(parent=>parent===null||exists(parent))&&list(adoptive,2,exists)
      &&distinct([...biologicalParents(person),...adoptive]),'Некорректная запись о родителях или усыновлении.');
    requireThat(guardian===null||exists(guardian),'Некорректная запись об опеке.');
    requireThat(fields(profile,['parentRole',...profileWords,'romance'])&&['mother','father'].includes(profile.parentRole)
      &&profileWords.every(key=>word(profile[key]))&&typeof profile.romance==='boolean','Некорректный семейный профиль жителя.');
    requireThat(fields(acquired,['bond','traditions','skills','interest'])&&integer(acquired.bond,0,100)
      &&integer(acquired.skills,0,100)&&list(acquired.traditions,6,word)&&distinct(acquired.traditions)
      &&(acquired.interest===''||word(acquired.interest)),
      'Некорректная запись о семейном воспитании.');
  }
  for(const [id,person] of entries){
    requireThat(!ancestorIds(people,id).has(id),'Обнаружен цикл в родословной.');
    const child=npcs.get(id);
    for(const role of ['mother','father']){
      const parent=person[role];
      if(parent===null)continue;
      requireThat(people[parent].profile.parentRole===role,'Роль родителя не соответствует семейной записи.');
      requireThat(canBeParent(npcs.get(parent),child,day),'Возраст родителя не соответствует хронологии рождения.');
    }
    for(const parent of person.adoptive){
      requireThat(canHaveAdopted(npcs.get(parent),child,day),'Возраст усыновителя не соответствует хронологии усыновления.');
    }
    if(person.guardian!==null){
      const guardian=npcs.get(person.guardian);
      requireThat(guardian.id!==id&&guardian.alive&&guardian.age>=adulthood&&child.alive&&child.age<adulthood
        &&!ancestorIds(people,guardian.id).has(id),'Возраст или родство не допускают такую опеку.');
    }
  }
}

function validateHouseholds(households,npcs,places,day) {
  const homes=Object.entries(households);
  const assigned=new Set();
  requireThat(homes.length<=100,'Превышено допустимое число домохозяйств.');
  for(const [key,home] of homes){
    requireThat(fields(home,['id','location','members','resources','created'])&&home.id===key&&id(key)
      &&places.has(home.location)&&integer(home.created,1,day)&&fields(home.resources,['food','money'])
      &&integer(home.resources.food)&&integer(home.resources.money)&&list(home.members,8,id)
      &&(home.members.length>0||home.resources.food>0||home.resources.money>0),'Некорректное домохозяйство.');
    for(const member of home.members){
      const npc=npcs.get(member);
      requireThat(npc?.alive&&!assigned.has(member)&&(npc.age>=adulthood||npc.location===home.location),
        'Состав домохозяйства или местонахождение несовершеннолетнего неверны.');
      assigned.add(member);
    }
  }
}

function validateBonds(bonds,npcs,people,day,partners) {
  const entries=Object.entries(bonds);
  requireThat(entries.length<=npcs.size*(npcs.size-1)/2,'Превышено допустимое число отношений жителей.');
  for(const [key,bond] of entries){
    requireThat(fields(bond,['a','b','stage','since','metrics'])&&npcs.has(bond.a)&&npcs.has(bond.b)&&bond.a!==bond.b
      &&key===pairKey(bond.a,bond.b)&&bondStages.includes(bond.stage)&&integer(bond.since,1,day)
      &&fields(bond.metrics,bondMetrics)&&bondMetrics.every(metric=>integer(bond.metrics[metric],0,100)),
      'Некорректная запись об отношениях жителей.');
    const a=npcs.get(bond.a), b=npcs.get(bond.b);
    requireThat([a,b].every(npc=>couldBeAlive(npc,bond.since)),'Хронология отношений не соответствует жизни жителей.');
    if(bond.stage==='couple'){
      requireThat([a,b].every(npc=>npc.alive&&adultOn(npc,bond.since,day))&&!closeKin(people,bond.a,bond.b),
        'Родство, возраст или состояние жителей не допускают романтических отношений.');
      requireThat((partners.get(a.id)??b.id)===b.id&&(partners.get(b.id)??a.id)===a.id,
        'Одновременные романтические отношения с разными жителями запрещены.');
      partners.set(a.id,b.id);
      partners.set(b.id,a.id);
    }
  }
}

function validateUnions(unions,npcs,people,day) {
  const usedIds=new Set();
  const histories=new Map();
  requireThat(list(unions,10000,record),'Некорректный список браков.');
  for(const union of unions){
    requireThat(fields(union,['id','a','b','start','kind','end','cause'])&&id(union.id)&&!usedIds.has(union.id)
      &&npcs.has(union.a)&&npcs.has(union.b)&&union.a!==union.b&&unionKinds.includes(union.kind)&&integer(union.start,1,day)
      &&(union.end===null?union.cause===null:integer(union.end,union.start,day)&&['divorce','death'].includes(union.cause)),
      'Некорректная запись о браке.');
    requireThat(!closeKin(people,union.a,union.b),'Брак между близкими родственниками запрещён.');
    const partners=[npcs.get(union.a),npcs.get(union.b)];
    requireThat(partners.every(npc=>adultOn(npc,union.start,day)),'Возраст или хронология жителей не допускают такой брак.');
    if(union.end===null){
      requireThat(partners.every(npc=>npc.alive),'Действующий брак содержит умершего жителя.');
    }else{
      requireThat(partners.every(npc=>couldBeAlive(npc,union.end)),'Хронология окончания брака не соответствует жизни жителей.');
      if(union.cause==='death'){
        requireThat(partners.some(npc=>!npc.alive&&(!npc.birth||bornAge(npc,union.end)===npc.age)),
          'Окончание брака не соответствует смерти жителя.');
      }
    }
    usedIds.add(union.id);
    for(const {id} of partners){
      if(!histories.has(id))histories.set(id,[]);
      histories.get(id).push(union);
    }
  }
  const activePartners=new Map();
  for(const [id,history] of histories){
    history.sort(orderUnions);
    requireThat(history.slice(1).every((union,index)=>(history[index].end??Infinity)<=union.start),
      'Одновременные браки одного жителя запрещены.');
    const latest=history.at(-1);
    if(latest.end===null)activePartners.set(id,latest.a===id?latest.b:latest.a);
  }
  return activePartners;
}

export function validateFamily(state) {
  const {family}=state;
  if(family===undefined)return true;
  const day=dayOf(state.time);
  const registryFields=['people','households','bonds','unions'];
  if(record(family)&&Object.hasOwn(family,'lastDay'))registryFields.push('lastDay');
  requireThat(fields(family,registryFields)&&record(family.people)&&record(family.households)&&record(family.bonds)
    &&(!Object.hasOwn(family,'lastDay')||integer(family.lastDay,0,day)),'Некорректный семейный реестр.');
  const npcs=new Map(state.npcs.map(npc=>[npc.id,npc]));
  const {people,households,bonds,unions}=family;
  validatePeople(people,npcs,day);
  validateHouseholds(households,npcs,new Set(state.locations.map(location=>location.id)),day);
  const activePartners=validateUnions(unions,npcs,people,day);
  validateBonds(bonds,npcs,people,day,activePartners);
  return true;
}
