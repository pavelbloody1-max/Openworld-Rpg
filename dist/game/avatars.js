import { genres, npcRoles } from './catalog.js';
import { createHero } from './character.js';
import { ensureFamily } from './households.js';
import { areCloseKin, pairKey } from './kinship.js';
import { lifespanFor } from './lifespan.js';
import { createNPC } from './npc.js';
import { byId, cleanText, clamp, normalize } from './util.js';

export const otherResidents=state=>state.npcs.filter(npc=>npc.id!==state.hero.id);
function localPolicy(state) {
  const law=normalize(state.world.laws);
  const match=law.match(/(?:^|[.!?;]\s*)наследовани[ея]\s*[:—-]?\s*(по завещанию|по старшинству|поровну|по семейной линии)/u);
  const recognized={'по завещанию':'testament','по старшинству':'seniority','поровну':'equal','по семейной линии':'lineage'};
  if(match)return recognized[match[1]];
  return ['medieval','historical'].includes(state.world.genre)?'seniority':'equal';
}

export const initialSuccession=(state)=>({mode:'free',policy:localPolicy(state),designated:null,closed:false,
  anchorId:state.hero.id,startedAt:state.lineage?.at(-1)?.time??Math.min(500,state.time),deaths:{}});

export function registerAvatar(state) {
  const {hero}=state;
  let npc=byId(state.npcs,hero.id);
  if(npc)return npc;
  const race=lifespanFor(state,hero).race;
  npc={...createNPC('scout',state.npcs.length,state,{name:hero.name,personality:hero.personality,
    biography:hero.biography,motivation:hero.goals[0]}),id:hero.id,name:hero.name,
    biography:cleanText(hero.biography,320),personality:cleanText(hero.personality,200),
    age:hero.age,location:hero.location,hp:hero.hp,alive:hero.alive,money:0,inventory:{},
    knowledge:structuredClone(hero.knowledge??[]).slice(-100),goals:hero.goals.slice(0,40)};
  state.npcs.push(npc);
  const person=ensureFamily(state).people[hero.id];
  person.profile.appearance=cleanText(hero.appearance,120,person.profile.appearance);
  person.profile.status=cleanText(hero.status,120,person.profile.status);
  person.profile.race=race;
  return npc;
}

export function syncAvatar(state) {
  const {hero}=state;
  const npc=state.succession&&byId(state.npcs,hero.id);
  if(!npc)return;
  for(const key of ['age','location','hp','alive'])npc[key]=hero[key];
}

function npcSkills(npc,person) {
  const acquired=Math.floor((person?.acquired.skills??0)/34);
  return {
    might:npc.role==='warden'?3:1,
    insight:npc.role==='scout'?3:1,
    charm:npc.role==='merchant'?3:1,
    craft:1+acquired
  };
}

export function residentSkills(state,npc) {
  return state.avatars?.[npc.id]?.profile.skills??npc.skills??npcSkills(npc,state.family?.people[npc.id]);
}

function possessions(owner) {
  return {money:owner.money,inventory:{...owner.inventory},equipment:[...(owner.equipment??[])]};
}

export function relinquishAvatar(state,npc) {
  const profile=structuredClone(state.hero);
  const relations=Object.fromEntries(state.npcs.filter(other=>other.id!==npc.id).map(other=>[other.id,other.relation]));
  const contacts=state.npcs.filter(other=>other.id!==npc.id&&other.met).map(other=>other.id);
  Object.assign(npc,possessions(profile));
  const past={profile:{...profile,money:0,inventory:{},equipment:[]},relations,contacts};
  (state.avatars??={})[npc.id]=past;
}

export function assumeAvatar(state,npc) {
  const previous=state.avatars?.[npc.id];
  const person=state.family?.people[npc.id];
  const profile=previous?structuredClone(previous.profile):createHero({name:npc.name,age:npc.age,
    occupation:npcRoles[npc.role].label,biography:npc.biography,personality:npc.personality,
    origin:byId(state.locations,npc.birth?.location??npc.location).name,appearance:person?.profile.appearance,
    status:person?.profile.status,goals:npc.goals,skills:residentSkills(state,npc)},genres[state.world.genre],npc.location,false);
  const acquired=[...(profile.knowledge??[]),...npc.knowledge];
  const knowledge=[...new Map(acquired.map(fact=>[fact.id,fact])).values()].slice(-100);
  state.hero={...profile,...possessions(npc),id:npc.id,name:npc.name,age:npc.age,hp:npc.hp,
    alive:npc.alive,location:npc.location,visited:[...new Set([...profile.visited,npc.location])],knowledge,
    skills:{...residentSkills(state,npc)},race:profile.race??lifespanFor(state,npc).race};
  npc.money=0;
  npc.inventory={};
  if(npc.equipment)npc.equipment=[];
  state.activeContact=null;
  const former=state.lineage?.at(-1);
  const sharedFamily=former&&areCloseKin(state,npc.id,former.id);
  for(const other of state.npcs){
    const bond=state.family?.bonds[pairKey(npc.id,other.id)];
    const inherited=bond?clamp(Math.trunc((bond.metrics.trust-bond.metrics.resentment-16)/2),-25,35):0;
    other.relation=other===npc?0:previous?.relations[other.id]??inherited;
    other.reputation.hero=other.relation;
    const knownDeeds=sharedFamily&&other.memories.some(memory=>(memory.actorId??'hero')===former.id);
    other.reputation.family=other===npc||!knownDeeds?0:clamp(Math.trunc((former.relations[other.id]??0)/4),-12,12);
    other.met=other!==npc&&(previous?.contacts.includes(other.id)??Boolean(bond));
  }
}
