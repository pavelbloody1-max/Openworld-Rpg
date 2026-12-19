import test from 'node:test';
import assert from 'node:assert/strict';
import {createCampaign,playTurn} from './game/session.js';
import {parseAction} from './game/rules.js';
import {encodeSave,decodeSave} from './game/save.js';
const premise='Мирный договор скрепили браком. Письмо известно только герою.';
async function setup(){
 const {state,entry}=await createCampaign({genre:'fantasy',seed:42,authoredStart:true,location:'Общие покои',description:premise});
 const recipient=state.npcs.find(n=>n.location===state.hero.location);
 const text='Обещаю «'+recipient.name+'» оставить дверь незапертой';
 const taught=await playTurn(state,text,{history:[entry]});
 return {state:taught.state,history:[entry,taught.entry],recipient};
}
async function spoken(state,history,npc,extra={}){
 for(let i=0;i<4;i++){
  const input='Говорю с «'+npc.name+'»: Сегодня я здесь ненадолго.';
  const baseline=await playTurn(state,input,{history});
  if(baseline.entry.results[0].ok)return {baseline,advanced:await playTurn(state,input,{history,...extra})};
  state=baseline.state;
  history.push(baseline.entry);
 }
 throw Error('Fixture had no accepted conversation');
}
test('offer a playable next question to the one recipient without passing private content to model',async()=>{
 const {state,history,recipient}=await setup();
 const packets=[];
 const {baseline,advanced}=await spoken(state,history,recipient,{followup:plan=>{packets.push(plan);return 'promise-recall';}});
 assert.deepEqual(packets,[{event:'accepted-dialogue',topics:['local-news','promise-recall']}]);
 assert.doesNotMatch(JSON.stringify(packets),/Ивар|письмо|дверь|ненадолго/iu);
 assert.deepEqual(advanced.state,baseline.state);
 const candidate='Говорю с «'+recipient.name+'»: Напомни, что я тебе обещал.';
 assert.equal(advanced.entry.suggestions[2],candidate);
 assert.equal(advanced.entry.suggestions.length,4);
 assert.equal(parseAction(advanced.state,candidate)[0].target,recipient.id);
 assert.deepEqual({...advanced.entry,suggestions:baseline.entry.suggestions},baseline.entry);
 const encoded=await encodeSave(advanced.state,[...history,advanced.entry]);
 assert.deepEqual((await decodeSave(encoded)).history.at(-1),advanced.entry);
 const replay=await playTurn(advanced.state,candidate,{history:[...history,advanced.entry]});
 assert.equal(replay.entry.results[0].npc,recipient.id);
});
test('other character gets a rules-only local question without invoking the model',async()=>{
 const {state,history,recipient}=await setup();
 const other=state.npcs.find(n=>n.id!==recipient.id);
 const place=state.locations.find(p=>p.id===other.location);
 const move=await playTurn(state,'Иду в «'+place.name+'»',{history});
 assert.equal(move.state.hero.location,place.id);
 const options=[];
 const {baseline,advanced}=await spoken(move.state,[...history,move.entry],other,{followup:plan=>{options.push(plan);return 'promise-recall';}});
 assert.deepEqual(options,[]);
 assert.equal(advanced.entry.suggestions[2],'Говорю с «'+other.name+'»: Что нового в этих местах?');
 assert.equal(parseAction(advanced.state,advanced.entry.suggestions[2])[0].target,other.id);
 assert.deepEqual({...advanced,entry:{...advanced.entry,suggestions:baseline.entry.suggestions}},baseline);
});
test('discard model-written actions, off-topic values and canceled/failed dialogue',async()=>{
 const {state,history,recipient}=await setup();
 for(const wrong of ['promise-recall\n','Говорю с «Мара Рун»: Напомни, что я тебе обещал.','inspect','__proto__',{}]){
  const {baseline,advanced}=await spoken(state,[...history],recipient,{followup:()=>wrong});
  assert.deepEqual(advanced,baseline);
 }
 let calls=0;
 const attempt=await playTurn(state,'Говорю с «Несуществующий человек»: Привет.',{history,followup:()=>{calls++;return 'local-news';}});
 assert.equal(attempt.entry.results[0].ok,false);
 assert.equal(calls,0);
});
