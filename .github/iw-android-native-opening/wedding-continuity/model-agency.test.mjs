import test from 'node:test';
import assert from 'node:assert/strict';
import {createCampaign,playTurn} from './game/session.js';
const premise='Две страны заключили мирный договор. Его скрепили браком. Утром генерал в общих покоях ещё держится настороженно.';
async function fixture(){
 return createCampaign({genre:'fantasy',seed:42,authoredStart:true,
   location:'Общие покои',description:premise},null,{openingResident:()=>({name:'Мира Ларен'})});
}
for(const invented of [
 'Герой решил открыть дверь и пообещал генералу вернуться.',
 'Вы почувствовали страх и согласились оставить двери запертыми.',
 'Путник сказал, что согласен, и закрыл дверь.',
 'Я ответил генералу и вышел из комнаты.'
]){
 test('unverified model prose cannot take the player turn: '+invented,async()=>{
  const {state,entry}=await fixture(), input='Жду';
  const base=await playTurn(state,input,{history:[entry]});
  let calls=0;
  const actual=await playTurn(state,input,{history:[entry],ai:{
   interpret(){return {intents:[{type:'wait'}]};},
   narrate(){calls++;return {atmosphere:invented,facts:['r0'],suggestions:[]};}
  }});
  assert.equal(calls,1);
  assert.deepEqual(actual.state,base.state);
  assert.deepEqual(actual.entry.results,base.entry.results);
  assert.equal(actual.entry.engine,'fallback');
  assert.equal(actual.entry.flavor,'');
 });
}
test('NPC agency and neutral atmosphere remain available',async()=>{
 const {state,entry}=await fixture(), input='Говорю с «Мира Ларен»: Я здесь, чтобы поговорить.';
 const base=await playTurn(state,input,{history:[entry]});
 assert.equal(base.entry.results[0].ok,true);
 const actual=await playTurn(state,input,{history:[entry],ai:{
  interpret(){return {intents:[{type:'talk',target:base.entry.results[0].npc}]};},
  narrate(){return {atmosphere:'Генерал настороженно смотрит на героя.',
    dialogue:'Я пока не готова доверять.',facts:['r0'],suggestions:[]};}
 }});
 assert.deepEqual(actual.state,base.state);
 assert.match(actual.entry.flavor,/Генерал настороженно смотрит на героя/);
 assert.match(actual.entry.flavor,/Я пока не готова доверять/);
 assert.equal(actual.entry.engine,'model');
});
