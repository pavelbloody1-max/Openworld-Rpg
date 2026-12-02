import { ensureFamily, advanceHouseholds, handleFamilyDeath, householdOf, mergeHouseholds, splitHousehold } from './households.js';
import { areCloseKin, pairKey } from './kinship.js';
import { canConverse, isAdult } from './npc.js';
import { byId, clamp, hash, normalize } from './util.js';

const annualInterval=365;
const socialInterval=30;
const arrangedGenres=new Set(['medieval','historical','alternate','state']);
const politicalGenres=new Set(['state','alternate']);
const kinds=['love','arranged','political'];
const noop=()=>{};
const marriageLaws={
  arranged:{
    banned:/договорн\p{L}*\s+брак\p{L}*\s+(?:строго\s+)?запрещ|запрещ\p{L}*\s+договорн\p{L}*\s+брак/u,
    allowed:/договорн\p{L}*\s+брак\p{L}*\s+(?:разреш|принят)/u, genres:arrangedGenres
  },
  political:{
    banned:/политическ\p{L}*\s+брак\p{L}*\s+(?:строго\s+)?запрещ|запрещ\p{L}*\s+политическ\p{L}*\s+брак/u,
    allowed:/политическ\p{L}*\s+брак\p{L}*\s+(?:разреш|принят)/u, genres:politicalGenres
  }
};

function partnerOf(family,id) {
  const union=family.unions.find(item=>item.end===null&&(item.a===id||item.b===id));
  const pair=union??Object.values(family.bonds).find(item=>item.stage==='couple'&&(item.a===id||item.b===id));
  return pair?(pair.a===id?pair.b:pair.a):null;
}

function allowedKind(state,kind) {
  if(kind==='love')return true;
  const law=marriageLaws[kind];
  const text=normalize(state.world.laws);
  return !law.banned.test(text)&&(law.genres.has(state.world.genre)||law.allowed.test(text));
}

function relationship(family,a,b,day) {
  const id=pairKey(a,b);
  const [first,second]=id.split('|');
  return family.bonds[id]??={a:first,b:second,stage:'acquaintance',since:day,
    metrics:{love:0,trust:16,respect:24,attachment:8,dislike:0,resentment:0,fear:0,rivalry:0,duty:0}};
}

function modify(bond, changes) {
  for(const [emotion,change] of Object.entries(changes)){
    bond.metrics[emotion]=clamp(bond.metrics[emotion]+change,0,100);
  }
}

function eligiblePair(state,family,a,b) {
  if(a.id===state.hero.id||b.id===state.hero.id)return false;
  if(a.id===b.id||!a.alive||!b.alive||!isAdult(a)||!isAdult(b)||areCloseKin(state,a.id,b.id))return false;
  if(!family.people[a.id].profile.romance||!family.people[b.id].profile.romance)return false;
  const first=partnerOf(family,a.id), second=partnerOf(family,b.id);
  return (!first||first===b.id)&&(!second||second===a.id);
}

export function createUnion(state,aId,bId,kind,day,emit=noop) {
  const a=byId(state.npcs,aId), b=byId(state.npcs,bId);
  if(!a||!b||a.location!==b.location||!kinds.includes(kind)||!allowedKind(state,kind))return null;
  const family=ensureFamily(state);
  if(!eligiblePair(state,family,a,b)||family.unions.some(union=>union.end===null&&
    [union.a,union.b].some(id=>id===aId||id===bId)))return null;
  const home=mergeHouseholds(state,aId,bId,day,emit);
  if(!home)return null;
  const [first,second]=pairKey(aId,bId).split('|');
  const union={id:'union-'+(family.unions.length+1),a:first,b:second,start:day,kind,end:null,cause:null};
  family.unions.push(union);
  const bond=relationship(family,aId,bId,day);
  bond.stage='couple';
  bond.since=day;
  modify(bond,{duty:15,respect:4});
  const label={love:'брак по любви',arranged:'договорный брак',political:'политический брак'}[kind];
  emit('marriage',a.name+' и '+b.name+' заключают '+label+'.',home.location,[aId,bId],'local');
  return union;
}

export function endUnion(state,aId,bId,cause,day,emit=noop) {
  const family=state.family;
  if(!family||!['divorce','death'].includes(cause))return false;
  const union=family.unions.find(item=>item.end===null&&pairKey(item.a,item.b)===pairKey(aId,bId));
  if(!union||day<union.start)return false;
  const a=byId(state.npcs,aId), b=byId(state.npcs,bId);
  if(cause==='death'&&a.alive&&b.alive)return false;
  if(cause==='divorce'&&(!a.alive||!b.alive))return false;
  union.end=day;
  union.cause=cause;
  const bond=relationship(family,aId,bId,day);
  bond.stage='former';
  bond.since=day;
  if(cause==='divorce'){
    modify(bond,{love:-12,trust:-8,resentment:12});
    emit('divorce',a.name+' и '+b.name+' расторгают брак.',a.location,[aId,bId],'local');
    splitHousehold(state,bId,day,emit);
  }else{
    modify(bond,{attachment:5,fear:8,duty:5});
    const survivor=a.alive?a:b, deceased=a.alive?b:a;
    if(survivor.alive)survivor.emotion='скорбь';
    emit('widowhood','После смерти «'+deceased.name+'» брак с «'+survivor.name+'» завершён.',deceased.location,[aId,bId],'local');
  }
  return true;
}

export function onFamilyDeath(state,id,day,emit=noop) {
  const family=state.family;
  if(!family)return;
  const union=family.unions.find(item=>item.end===null&&(item.a===id||item.b===id));
  if(union)endUnion(state,id,union.a===id?union.b:union.a,'death',day,emit);
  for(const bond of Object.values(family.bonds)){
    if(bond.a!==id&&bond.b!==id)continue;
    if(bond.stage==='couple'){bond.stage='former';bond.since=day;}
    const relative=byId(state.npcs,bond.a===id?bond.b:bond.a);
    if(relative?.alive&&(bond.metrics.attachment>=40||bond.stage==='family')){
      relative.emotion='скорбь';
      modify(bond,{attachment:3,fear:5,duty:4});
    }
  }
  for(const relative of state.npcs){
    if(!relative.alive||!areCloseKin(state,id,relative.id))continue;
    const bond=relationship(family,id,relative.id,day);
    if(bond.stage==='acquaintance')bond.stage='family';
    relative.emotion='скорбь';
    modify(bond,{attachment:2,fear:3,duty:3});
  }
  handleFamilyDeath(state,id,day,emit);
}

function socialFit(first,second,a,b) {
  const shared=[['race',8],['culture',12],['group',8],['status',5],['trait',9],['tradition',8]];
  const overlap=shared.reduce((sum,[key,score])=>sum+(first[key]===second[key]?score:0),0);
  return 42+overlap-Math.min(25,Math.abs(a.age-b.age));
}

function behaveTogether(state,family,a,b,place,day,emit) {
  const key=pairKey(a.id,b.id);
  const related=areCloseKin(state,a.id,b.id);
  const home=householdOf(state,a.id);
  const cohabiting=home&&home.id===householdOf(state,b.id)?.id;
  const peer=(isAdult(a)&&isAdult(b))||(canConverse(a)&&canConverse(b)&&
    !isAdult(a)&&!isAdult(b)&&Math.abs(a.age-b.age)<=6);
  if(!related&&!cohabiting&&!peer)return;
  const bond=relationship(family,a.id,b.id,day);
  if(related&&bond.stage==='acquaintance')bond.stage='family';
  const roll=hash(state.seed+':family:'+day+':'+key);
  const score=socialFit(family.people[a.id].profile,family.people[b.id].profile,a,b);
  const jointWork=place.supply>=4&&(cohabiting||roll%3===0);
  const conflict=place.tension>=6||place.supply<=2||(score<54&&roll%7===0);
  const active=family.unions.find(union=>union.end===null&&pairKey(union.a,union.b)===key);
  if(conflict){
    const wasTense=bond.metrics.resentment>=30;
    modify(bond,{trust:-3,respect:-2,attachment:-1,dislike:3,resentment:3,fear:place.tension>=6?2:0,rivalry:2});
    if(!wasTense&&bond.metrics.resentment>=30){
      emit('family-conflict',a.name+' и '+b.name+' спорят о запасах и обязанностях.',place.id,[a.id,b.id],'private');
    }
    if(active&&bond.metrics.resentment>=56&&bond.metrics.trust<=35&&day-active.start>=annualInterval){
      endUnion(state,a.id,b.id,'divorce',day,emit);
    }else if(!active&&bond.stage==='couple'&&bond.metrics.resentment>=43){
      bond.stage='former';bond.since=day;
      emit('separation',a.name+' и '+b.name+' расстаются после продолжительных разногласий.',place.id,[a.id,b.id],'private');
      if(cohabiting)splitHousehold(state,b.id,day,emit);
    }
    return;
  }
  if(jointWork){
    modify(bond,{trust:4,respect:3,attachment:cohabiting?3:2,resentment:-2,dislike:-1,fear:-1,duty:cohabiting||related?2:0,rivalry:-1});
  }else modify(bond,{trust:1,respect:1,attachment:related?1:0});
  if(related)return;
  if(peer&&bond.stage==='acquaintance'&&bond.metrics.trust>=40){
    bond.stage='friends';bond.since=day;
    emit('friendship',a.name+' и '+b.name+' сближаются после совместной работы.',place.id,[a.id,b.id],'private');
  }
  if(!eligiblePair(state,family,a,b)||(bond.stage==='former'&&day-bond.since<180))return;
  const inclination=hash(state.seed+':affinity:'+key)%100;
  const attracted=score+20>=inclination&&Math.abs(a.age-b.age)<=32;
  if(attracted&&bond.metrics.trust>=27)modify(bond,{love:jointWork?6:3});
  if(active)return;
  if(bond.stage!=='couple'&&bond.metrics.trust>=44&&bond.metrics.love>=26){
    bond.stage='couple';bond.since=day;
    emit('couple',a.name+' и '+b.name+' становятся парой.',place.id,[a.id,b.id],'private');
    return;
  }
  if(bond.stage==='couple'&&day-bond.since>=180&&bond.metrics.love>=48&&bond.metrics.trust>=58){
    createUnion(state,a.id,b.id,'love',day,emit);
    return;
  }
  if(bond.stage==='friends'&&bond.metrics.respect>=56&&bond.metrics.love<40&&roll%5===0){
    const kind=a.faction!==b.faction&&allowedKind(state,'political')?'political':'arranged';
    if(allowedKind(state,kind))createUnion(state,a.id,b.id,kind,day,emit);
  }
}

export function advanceFamilies(state,day,emit=noop) {
  if(state.family){
    for(const npc of state.npcs){
      if(isAdult(npc)&&state.family.people[npc.id]?.guardian)state.family.people[npc.id].guardian=null;
    }
  }
  if(day%socialInterval!==0)return;
  const family=ensureFamily(state);
  if((family.lastDay??0)>=day)return;
  family.lastDay=day;
  advanceHouseholds(state,day,emit);
  const settlements=new Map();
  for(const npc of state.npcs){
    if(!npc.alive)continue;
    const people=settlements.get(npc.location)??[];
    if(!people.length)settlements.set(npc.location,people);
    people.push(npc);
  }
  for(const [location,people] of settlements){
    const place=byId(state.locations,location);
    for(let i=0;i<people.length;i++){
      for(let j=i+1;j<people.length;j++){
        const a=people[i], b=people[j];
        if(a.location===place.id&&b.location===place.id)behaveTogether(state,family,a,b,place,day,emit);
      }
    }
  }
}
