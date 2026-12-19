import test from 'node:test';
import assert from 'node:assert/strict';
import {createCampaign,playTurn} from './game/session.js';
import {encodeSave,decodeSave} from './game/save.js';
const premise='Мирный договор скрепили браком. Утром генерал насторожена.';
async function fixture(heard){
 const {state,entry}=await createCampaign({genre:'fantasy',seed:42,authoredStart:true,location:'Общие покои',description:premise},null,{openingResident:()=>({name:'Мира Ларен'})});
 const npc=state.npcs.find(n=>n.name==='Мира Ларен'&&n.location===state.hero.location);
 assert.ok(npc);
 const prep=await playTurn(state,heard?'Обещаю «Мира Ларен» оставить дверь незапертой':'Осматриваюсь',{history:[entry]});
 assert.equal(prep.entry.results[0].ok,true);
 const frozen=await decodeSave(await encodeSave(prep.state,[entry,prep.entry]));
 const actor=frozen.state.npcs.find(n=>n.id===npc.id);
 assert.equal(actor.memories.some(m=>m.actorId===frozen.state.hero.id&&m.text.includes('оставить дверь незапертой')),heard);
 assert.equal(frozen.state.obligations.some(o=>o.npc===npc.id&&o.status==='open'),heard);
 return {...frozen,npc};
}
const wait='Жду';
test('cold rules twin is deterministic, and the promise is only remembered by its recipient',async()=>{
 for(const heard of [true,false]){
  const cold=await fixture(heard);
  const a=await playTurn(cold.state,wait,{history:cold.history});
  const b=await playTurn(cold.state,wait,{history:cold.history});
  assert.deepEqual(a,b);
  assert.equal(a.entry.results[0].type,'wait');
  assert.equal(a.entry.flavor,'');
 }
});
async function compare(cold,provider,input=wait){
 const baseline=await playTurn(cold.state,input,{history:cold.history});
 const actual=await playTurn(cold.state,input,{history:cold.history,npcInitiative:provider,npcInitiativeTimeoutMs:20});
 assert.deepEqual(actual.state,baseline.state);
 assert.deepEqual({...actual.entry,flavor:baseline.entry.flavor,engine:baseline.entry.engine},baseline.entry);
 const reloaded=await decodeSave(await encodeSave(actual.state,[...cold.history,actual.entry]));
 assert.deepEqual(reloaded.history.at(-1),actual.entry);
 return {baseline,actual};
}
test('wary NPC alone may initiate after verified memory; no hero line or state change',async()=>{
 const heard=await fixture(true), unheard=await fixture(false);
 const calls=[];
 const provider=packet=>{calls.push(packet);return 'ask-promise';};
 const {actual}=await compare(heard,provider);
 assert.deepEqual(calls,[{event:'npc-initiative',options:['quiet','ask-promise']}]);
 assert.equal(actual.entry.flavor,'Мира Ларен спрашивает: «Ваше обещание ещё в силе?»');
 assert.equal(actual.entry.engine,'model');
 const other=await compare(unheard,provider);
 assert.deepEqual(other.actual,other.baseline);
 assert.equal(calls.length,1);
});
test('quiet, invalid, rejected and timed out providers preserve exact rules turn',async()=>{
 const cold=await fixture(true);
 for(const provider of [()=> 'quiet',()=> 'ask-promise\n',()=> 'Я открываю дверь.',()=>({choice:'ask-promise'}),()=>{throw Error('offline');},()=>new Promise(()=>{})]){
  const {baseline,actual}=await compare(cold,provider);
  assert.deepEqual(actual,baseline);
 }
});
test('non-neutral turns or ambiguous eligible speakers never trigger initiative',async()=>{
 const cold=await fixture(true);
 let calls=0;
 const provider=()=>{calls++;return 'ask-promise';};
 const input='Обещаю «Мира Ларен» вернуться';
 const {baseline,actual}=await compare(cold,provider,input);
 assert.deepEqual(actual,baseline);
 const taught=await playTurn(cold.state,input,{history:cold.history});
 const multiple=await compare({...taught,history:[...cold.history,taught.entry]},provider);
 assert.deepEqual(multiple.actual,multiple.baseline);
 assert.equal(calls,0);
});
test('a saved initiative line does not recur on the next neutral turn',async()=>{
 const cold=await fixture(true);
 const {actual}=await compare(cold,()=> 'ask-promise');
 assert.ok(actual.entry.flavor);
 const next=await decodeSave(await encodeSave(actual.state,[...cold.history,actual.entry]));
 let calls=0;
 const checked=await compare(next,()=>{calls++;return 'ask-promise';});
 assert.deepEqual(checked.actual,checked.baseline);
 assert.equal(calls,0);
});
test('the promise holder cannot initiate after the player leaves their location',async()=>{
 const cold=await fixture(true);
 const away=cold.state.locations.find(p=>p.id!==cold.state.hero.location);
 const moved=await playTurn(cold.state,'Иду в «'+away.name+'»',{history:cold.history});
 assert.equal(moved.state.hero.location,away.id);
 assert.notEqual(moved.state.npcs.find(n=>n.id===cold.npc.id).location,away.id);
 let calls=0;
 const {actual,baseline}=await compare({...moved,history:[...cold.history,moved.entry]},()=>{calls++;return 'ask-promise';});
 assert.deepEqual(actual,baseline);
 assert.equal(calls,0);
});
