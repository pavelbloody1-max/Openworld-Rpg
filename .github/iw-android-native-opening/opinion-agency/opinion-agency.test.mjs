import test from 'node:test';
import assert from 'node:assert/strict';
import {createCampaign,playTurn} from './game/session.js';
import {encodeSave,decodeSave} from './game/save.js';
const premise='Обсерватория закрыта. Ключ есть только у героя.';
const reply=text=>({kind:'opinion',reply:text});
async function fixture(){
 const {state,entry}=await createCampaign({genre:'fantasy',seed:42,authoredStart:true,
  description:premise,location:'Северная башня'});
 const npc=state.npcs.find(n=>n.location===state.hero.location);
 const action='Говорю с «'+npc.name+'»: Что ты думаешь о закрытой обсерватории?';
 const history=[entry];
 return {state,history,action,npc,baseline:await playTurn(state,action,{history})};
}
test('discard an opinion that assigns an unperformed action to the player',async()=>{
 const {state,history,action,baseline}=await fixture();
 assert.equal(baseline.entry.results[0].ok,true);
 for(const text of ['Вы сами открываете дверь обсерватории.',
                    '«Ты теперь входишь в башню», говорит сторож.',
                    'Ты уже решил войти в башню.']){
  const turn=await playTurn(state,action,{history,npcReply:()=>reply(text)});
  assert.equal(turn.entry.engine,'fallback',text);
  assert.equal(turn.entry.flavor,'');
  assert.deepEqual(turn.state,baseline.state);
  assert.deepEqual(turn.entry.results,baseline.entry.results);
  const reopened=await decodeSave(await encodeSave(turn.state,[...history,turn.entry]));
  assert.deepEqual(reopened.history.at(-1),turn.entry);
  assert.equal(reopened.state.world.description,premise);
 }
});
test('accept NPC opinion and leave optional actions with the player',async()=>{
 const {state,history,action,baseline,npc}=await fixture();
 assert.equal(baseline.entry.results[0].ok,true);
 for(const text of ['Я бы сперва осмотрел дверь обсерватории.',
                    'Вы можете подождать у двери.',
                    'Если вы войдёте, я подожду здесь.']){
  const turn=await playTurn(state,action,{history,npcReply:()=>reply(text)});
  assert.equal(turn.entry.engine,'model',text);
  assert.equal(turn.entry.flavor,npc.name+' добавляет: «'+text+'»');
  assert.deepEqual(turn.state,baseline.state);
 }
});
