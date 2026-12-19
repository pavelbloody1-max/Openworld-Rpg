import {answerKnownPromise} from './narrative.js';
import {parseAction} from './rules.js';
import {activeConditions} from './health.js';

export async function groundedDialogueFollowup(provider,state,result,options,timeoutMs=4000){
  if(!state.hero.alive||state.succession?.closed||!result?.ok||result.type!=='talk'||
    activeConditions(state.hero).length||state.hero.energy<40||state.hero.thirst>=40||state.hero.hunger>=35)return null;
  const npc=state.npcs.find(n=>n.id===result.npc&&n.alive&&n.location===state.hero.location);
  if(!npc||!/^[^«»"\r\n:.!?]{1,60}$/u.test(npc.name))return null;
  const address='Говорю с «'+npc.name+'»: ';
  const potential=new Map([['local-news',address+'Что нового в этих местах?']]);
  const promises=state.obligations.filter(p=>p.npc===npc.id&&p.actorId===state.hero.id&&/^promise-\d+-\d+$/.test(p.id));
  const recall=address+'Напомни, что я тебе обещал.';
  if(promises.length===1&&promises[0].status==='open'&&
    npc.memories.some(m=>m.actorId===state.hero.id&&m.text==='Обещание: '+promises[0].detail)&&
    answerKnownPromise(recall,state,npc.id).startsWith('Ты обещал: '))potential.set('promise-recall',recall);

  for(const [key,text] of potential){
    const intents=parseAction(state,text);
    if(options.includes(text)||intents.length!==1||intents[0].type!=='talk'||intents[0].target!==npc.id)potential.delete(key);
  }
  const insert=text=>[...options.slice(0,2),text,...options.slice(2)].slice(0,4);
  if(!potential.size)return null;
  // With only one distinct, legal topic, do not spend a generation.
  if(potential.size===1)return insert(potential.values().next().value);
  // The model never gets the NPC name, player line, promise contents or IDs.
  const plan={event:'accepted-dialogue',topics:[...potential.keys()]};
  const controller=new AbortController();
  const max=Number.isInteger(timeoutMs)&&timeoutMs>0&&timeoutMs<=25000?timeoutMs:4000;
  let timer;
  try {
    const key=await Promise.race([
      Promise.resolve().then(()=>provider(plan,{signal:controller.signal})),
      new Promise(resolve=>{timer=setTimeout(()=>{controller.abort();resolve(null);},max);})
    ]);
    if(controller.signal.aborted||typeof key!=='string'||!potential.has(key))return null;
    return insert(potential.get(key));
  }catch{return null;}
  finally{clearTimeout(timer);}
}
