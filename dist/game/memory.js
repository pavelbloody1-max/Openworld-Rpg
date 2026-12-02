import { canSeeEvent, familyContextFor, familyEventTypes } from './family-context.js';
import { heroName } from './character.js';
import { ageStage } from './lifespan.js';
import { lifecycleEvents } from './lifecycle.js';
import { lifeStage } from './npc.js';
import { normalize } from './util.js';

const words = text => new Set((normalize(text).match(/[\p{L}\p{N}]{4,}/gu)??[]).map(word=>word.slice(0,5)));
const order = (a,b) => b.score-a.score || b.entry.revision-a.entry.revision;
const worldEventTypes=new Set([
  ...lifecycleEvents,'death','economy','politics','movement','discovery','project','quest','succession',
  'household-formed','household-move','household-split','family-loss','adoption','guardianship','marriage','divorce','widowhood'
]);

function accessibleEntry(state,entry) {
  if(!state?.succession||(entry.actorId??'hero')===state.hero.id)return entry;
  const events=entry.events.filter(event=>worldEventTypes.has(event.type)&&event.scope!=='private'&&canSeeEvent(state,event));
  if(!events.length)return null;
  return {
    actorId:entry.actorId,revision:entry.revision,time:entry.time,source:'world',action:'',title:'События мира',results:[],
    events:events.map(({id,type,text,location,actors,time,scope})=>({id,type,location,actors,time,scope,
      text:type==='discovery'?text.replace(/^Вы открыли новый путь:/u,'Открыт новый путь:'):text}))
  };
}

function matchScore(keys,tokens) {
  let score=0;
  for(const key of keys)if(tokens.has(key))score++;
  return score;
}

export function recall(history, query, cap=5, state=null) {
  const keys=words(query);
  if(!keys.size)return [];
  const scored=[];
  for(const item of history){
    const entry=accessibleEntry(state,item);
    if(!entry)continue;
    const tokens=words([entry.action,entry.title,...entry.results.map(x=>x.text),...entry.events.filter(event=>!state||canSeeEvent(state,event)).map(x=>x.text)].join(' '));
    const score=matchScore(keys,tokens);
    if(score)scored.push({entry,score});
  }
  return scored.sort(order).slice(0,cap).map(x=>x.entry);
}

function knownFacts(knowledge,query) {
  const keys=words(query);
  if(!keys.size)return knowledge.slice(-5);
  return knowledge.slice().reverse().map(fact=>({fact,score:matchScore(keys,words(fact.text))}))
    .sort((a,b)=>b.score-a.score).slice(0,5).map(item=>item.fact);
}

function summary(state,entry) {
  const events=entry.events.filter(event=>canSeeEvent(state,event));
  const notable=events.filter(event=>lifecycleEvents.includes(event.type)||familyEventTypes.includes(event.type));
  return {
    ...(entry.source==='world'?{source:'world'}:{}),
    hero:heroName(state,entry.actorId),turn:entry.revision,time:entry.time,action:entry.action.slice(0,320),title:entry.title,
    results:entry.results.slice(0,4).map(x=>x.text.slice(0,200)),
    events:[...new Set([...notable,...events])].slice(0,3).map(x=>x.text.slice(0,160))
  };
}

export function modelMemory(state, history, query) {
  const recent=[];
  for(let i=history.length-1;i>=0&&recent.length<4;i--){
    const entry=accessibleEntry(state,history[i]);
    if(entry)recent.push(entry);
  }
  recent.reverse();
  const recentIds=new Set(recent.map(x=>x.revision));
  const threads=state.quests.filter(x=>x.status==='open'&&x.location===state.hero.location).slice(0,3);
  return {
    recent:recent.map(entry=>summary(state,entry)), relevant:recall(history,query,8,state).filter(x=>!recentIds.has(x.revision)).slice(0,4).map(entry=>summary(state,entry)),
    threads:state.succession?threads.map(({evidence,...thread})=>thread):threads,
    promises:state.obligations.filter(x=>x.status==='open'&&(x.actorId??'hero')===state.hero.id).slice(-4),
    ...(state.succession?{knowledge:knownFacts(state.hero.knowledge??[],query)}:{})
  };
}

export function contextForNPC(npc,state,history=[]) {
  if(state?.succession&&npc.id===state.hero.id)return null;
  const memory=npc.memories.slice(-6);
  return {
    id:npc.id,name:npc.name,role:npc.role,age:npc.age,lifeStage:state?ageStage(state,npc):lifeStage(npc.age),emotion:npc.emotion,motivation:npc.motivation,
    beliefs:npc.beliefs,relation:npc.relation,knowledge:npc.knowledge.slice(-5),
    family:state?familyContextFor(state,npc.id,history):null,
    interlocutor:state&&{id:state.hero.id,name:state.hero.name}, memory:state?memory.map(item=>({...item,hero:heroName(state,item.actorId)})):memory
  };
}
