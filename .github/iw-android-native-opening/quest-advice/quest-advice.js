import {parseAction} from './rules.js';

const question=/^Как продолжить это дело[?.!]?$/iu;
const ranks=['inspect','explore'];
export async function groundedQuestAdvice(choose,state,{result,spokenLine,options,timeoutMs=20000}) {
 if(typeof choose!=='function'||!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>20000||
    !state.hero.alive||state.hero.energy<40||result?.type!=='talk'||!result.ok||!result.npc||!question.test(spokenLine))return options;
 const quests=state.quests.filter(q=>q.status==='open'&&q.location===state.hero.location);
 if(quests.length!==1||!Array.isArray(quests[0].evidence))return options;
 const actions=new Map();
 for(const text of options){
   const intents=parseAction(state,text);
   const id=intents.length===1?intents[0].type:'';
   if(ranks.includes(id)&&!quests[0].evidence.includes(id)&&
      (id!=='explore'||state.rules.enabled.includes('exploration')))actions.set(id,text);
 }
 // Recovery and basic needs already rank above inspect in the engine's list.
 // Don't move the advisory action above that existing priority.
 if(actions.size!==2||!actions.has(parseAction(state,options[0])[0]?.type))return options;
 const candidates=ranks.filter(id=>actions.has(id));
 const controller=new AbortController();
 let timer;
 try {
  const id=await Promise.race([
   Promise.resolve().then(()=>choose({task:'choose-quest-clue',options:[...candidates]},{signal:controller.signal})),
   new Promise(resolve=>{timer=setTimeout(()=>{controller.abort();resolve(null);},timeoutMs);})
  ]);
  if(controller.signal.aborted||typeof id!=='string'||!actions.has(id))return options;
  const first=actions.get(id);
  return [first,...options.filter(text=>text!==first)];
 }catch{return options;}finally{clearTimeout(timer);}
}
