import assert from 'node:assert/strict';
import {createCampaign,playTurn} from './game/session.js';
import {encodeSave,decodeSave} from './game/save.js';
export async function witness(npcReply){
 const premise='Две страны заключили мирный договор. Его скрепили браком. Утром генерал в общих покоях ещё держится настороженно.';
 const secret='НЕФРИТ-941';
 const opening=await createCampaign({genre:'fantasy',seed:42,authoredStart:true,
  location:'Общие покои',description:premise},null,{openingResident:()=>({name:'Мира Ларен'})});
 let state=opening.state, history=[opening.entry], coldRestarts=0, calls=0;
 const mira=state.npcs.find(n=>n.name==='Мира Ларен'),mara=state.npcs.find(n=>n.name==='Мара Рун');
 assert.ok(mira&&mara&&mira.location!==mara.location);
 const provider=async(...args)=>{calls++;return npcReply(...args);};
 async function turn(input,options={}){
  const next=await playTurn(state,input,{history,...options});
  assert.equal(next.entry.results[0].ok,true,JSON.stringify(next.entry.results));
  assert.equal(next.entry.action,input);
  state=next.state;history.push(next.entry);return next.entry;
 }
 async function cold(){
  const raw=await encodeSave(state,history),loaded=await decodeSave(raw);
  assert.equal(await encodeSave(loaded.state,loaded.history),raw);
  state=loaded.state; history=loaded.history;
  assert.equal(state.world.description,premise);
  coldRestarts++;
 }
 await turn('Обещаю «Мира Ларен» оставить дверь незапертой');
 await turn('Говорю с «Мира Ларен»: Пароль: '+secret+'.');
 await cold();
 await turn('Иду в «Старый тракт»');
 assert.equal(state.hero.location,mara.location);
 const unaware=await turn('Говорю с «Мара Рун»: Напомни, какой пароль я тебе назвал?',{npcReply:provider});
 assert.equal(unaware.results[0].npc,mara.id);
 assert.match(unaware.flavor,/не помню/iu);
 assert.ok(!JSON.stringify(unaware).includes(secret));
 assert.ok(!JSON.stringify(state.npcs.find(n=>n.id===mara.id).memories).includes(secret));
 assert.equal(calls,0);
 await cold();
 await turn('Иду в «Общие покои»');
 assert.equal(state.hero.location,mira.location);
 const input='Говорю с «Мира Ларен»: Достаточно ли мирного договора, чтобы доверять мне?';
 const twin=await playTurn(state,input,{history});
 const reply=await turn(input,{npcReply:provider});
 assert.equal(calls,1);
 assert.equal(reply.results[0].npc,mira.id);
 assert.deepEqual(state,twin.state);
 assert.equal(reply.engine,'model',reply.notice);
 assert.deepEqual({...reply,engine:twin.entry.engine,flavor:twin.entry.flavor},twin.entry);
 assert.match(reply.flavor,/Мира Ларен добавляет:/u);
 assert.doesNotMatch(reply.flavor,/НЕФРИТ|941/u);
 const recalled=await turn('Говорю с «Мира Ларен»: Напомни, какой пароль я тебе назвал?',{npcReply:provider});
 assert.equal(calls,1);
 assert.equal(recalled.results[0].npc,mira.id);
 assert.match(recalled.flavor,/НЕФРИТ-941/u);
 assert.equal(state.obligations.find(o=>o.npc===mira.id)?.status,'open');
 await cold();
 assert.equal(history.at(-2).flavor,reply.flavor);
 assert.equal(history.at(-1).flavor,recalled.flavor);
 return {scope:'host-linux-rules-recall-and-one-model-opinion',coldRestarts,rows:history.length,
  sameNpc:true,unawareNoModel:true,privateRecall:true,exactRulesState:true,openPromise:true,modelLine:reply.flavor};
}
