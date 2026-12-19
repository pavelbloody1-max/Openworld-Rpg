import test from 'node:test';
import assert from 'node:assert/strict';
import {createCampaign,playTurn} from './game/session.js';
import {encodeSave,decodeSave} from './game/save.js';
import {parseAction} from './game/rules.js';
const premise='Я жду у городских ворот. Письмо Сойки в тайном ящике известно только герою.';
async function fixture(mechanics={}){
 const {state,entry}=await createCampaign({genre:'fantasy',seed:42,authoredStart:true,
   description:premise,location:'Городские ворота',mechanics});
 const npc=state.npcs.find(n=>n.location===state.hero.location);
 return {state,entry,input:'Говорю с «'+npc.name+'»: Как продолжить это дело?'};
}
test('real open quest and unspent clues can rank an existing playable action without acting',async()=>{
 const {state,entry,input}=await fixture();
 const history=[entry], baseline=await playTurn(state,input,{history});
 assert.equal(baseline.entry.results[0].ok,true);
 assert.equal(baseline.state.quests[0].progress,1);
 let calls=0;
 const actual=await playTurn(state,input,{history,questAdvice:packet=>{
   calls++;
   assert.deepEqual(packet,{task:'choose-quest-clue',options:['inspect','explore']});
   return 'explore';
 }});
 assert.equal(calls,1);
 assert.deepEqual(actual.state,baseline.state);
 assert.deepEqual({...actual.entry,suggestions:baseline.entry.suggestions},baseline.entry);
 assert.deepEqual([...actual.entry.suggestions].sort(),[...baseline.entry.suggestions].sort());
 assert.equal(parseAction(actual.state,actual.entry.suggestions[0])[0].type,'explore');
 const saved=await encodeSave(actual.state,[entry,actual.entry]);
 const restored=await decodeSave(saved);
 assert.equal(await encodeSave(restored.state,restored.history),saved);
 assert.equal(restored.state.world.description,premise);
});
test('completed quest or disabled exploration never consults selection model',async()=>{
 let calls=0;
 const questAdvice=()=>{calls++;return 'explore';};
 const disabled=await fixture({exploration:false});
 await playTurn(disabled.state,disabled.input,{history:[disabled.entry],questAdvice});
 const {state,entry,input}=await fixture();
 const inspected=await playTurn(state,'Осматриваю окрестности',{history:[entry]});
 const history=[entry,inspected.entry];
 const closed=await playTurn(inspected.state,input,{history,questAdvice});
 assert.equal(closed.state.quests[0].status,'resolved');
 assert.equal(closed.entry.results[0].ok,true);
 assert.equal(calls,0);
});
test('unrelated speech, invalid model value and unavailable model leave the normal turn intact',async()=>{
 const {state,entry,input}=await fixture();
 const history=[entry], baseline=await playTurn(state,input,{history});
 for(const selector of [()=> 'travel',()=>({id:'explore'}),()=>{throw Error('offline');}]){
   assert.deepEqual(await playTurn(state,input,{history,questAdvice:selector}),baseline);
 }
 let calls=0;
 const speech=input.replace('Как продолжить это дело?','Доброе утро.');
 await playTurn(state,speech,{history,questAdvice:()=>{calls++;return 'explore';}});
 assert.equal(calls,0);
});
test('keep health priority and leave a completed turn unchanged if advice times out',async()=>{
 const {state,entry,input}=await fixture(), history=[entry];
 const baseline=await playTurn(state,input,{history});
 let aborted=false;
 const actual=await playTurn(state,input,{history,questAdviceTimeoutMs:5,questAdvice:(_,{signal})=>
   new Promise(resolve=>signal.addEventListener('abort',()=>{aborted=true;resolve('explore');},{once:true}))
 });
 assert.equal(aborted,true);
 assert.deepEqual(actual,baseline);
 const tired=structuredClone(state);
 tired.hero.energy=26;
 let calls=0;
 const rest=await playTurn(tired,input,{history,questAdvice:()=>{calls++;return 'explore';}});
 assert.equal(rest.entry.results[0].ok,true);
 assert.equal(rest.entry.suggestions[0],'Отдыхаю');
 assert.equal(calls,0);
});
