import {otherResidents} from './avatars.js';

const neutral=/^(?:я )?(?:жду|осматриваюсь)[.!]?$/iu;
const samePromise=(a,b)=>a.id===b.id&&a.npc===b.npc&&a.actorId===b.actorId&&a.detail===b.detail&&a.status===b.status;

export async function groundedNpcInitiative(provider,before,state,{action,history,result,timeoutMs}) {
 if(!neutral.test(action)||!result?.ok||!['inspect','wait'].includes(result.type)||!state.hero.alive||
    before.hero.id!==state.hero.id||before.hero.location!==state.hero.location)return '';
 const candidates=[];
 for(const npc of otherResidents(state)){
  if(!npc.alive||npc.location!==state.hero.location||!/^[^«»"\r\n:.!?]{1,60}$/u.test(npc.name))continue;
  const previous=otherResidents(before).find(n=>n.id===npc.id&&n.alive&&n.location===before.hero.location);
  if(!previous)continue;
  const promises=state.obligations.filter(o=>o.status==='open'&&o.npc===npc.id&&o.actorId===state.hero.id);
  if(promises.length!==1)continue;
  const promise=promises[0];
  if(!before.obligations.some(o=>samePromise(o,promise)))continue;
  const remembers=n=>n.memories.some(m=>m.actorId===state.hero.id&&m.text==='Обещание: '+promise.detail);
  if(!remembers(previous)||!remembers(npc))continue;
  const line=npc.name+' спрашивает: «Ваше обещание ещё в силе?»';
  if(!history.some(e=>e.campaignId===state.id&&e.actorId===state.hero.id&&e.time>=promise.time&&e.flavor===line))
   candidates.push(line);
 }
 if(candidates.length!==1)return '';
 const controller=new AbortController();
 const limit=Number.isInteger(timeoutMs)&&timeoutMs>0&&timeoutMs<=25000?timeoutMs:4000;
 let timer;
 try{
  const answer=await Promise.race([
   Promise.resolve().then(()=>provider({event:'npc-initiative',options:['quiet','ask-promise']},{signal:controller.signal})),
   new Promise(resolve=>{timer=setTimeout(()=>{controller.abort();resolve(null);},limit);})
  ]);
  return !controller.signal.aborted&&answer==='ask-promise'?candidates[0]:'';
 }catch{return '';}
 finally{clearTimeout(timer);}
}
