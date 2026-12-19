import test from 'node:test';
import assert from 'node:assert/strict';
import {createCampaign,playTurn} from './game/session.js';
import {encodeSave,decodeSave} from './game/save.js';
import {createScopedAdvice} from './game/scoped-advice.js';

const issue='broken-observatory-lens';
const question='Что ты думаешь о ремонте линзы?';
async function scenario(publicRepairs){
 const {state,entry}=await createCampaign({genre:'fantasy',seed:42,authoredStart:true,
   description:'Обсерватория закрыта до ремонта. Запасную линзу спрятали в шкафу за картой.',
   location:'Северная башня'});
 const npc=state.npcs.find(n=>n.location===state.hero.location);
 const history=[entry], input='Говорю с «'+npc.name+'»: '+question;
 const baseline=await playTurn(state,input,{history});
 assert.equal(baseline.entry.results[0].ok,true);
 return {state,history,input,baseline,npc,config:{issue,publicRepairs}};
}
test('lawful choices change with publicly available parts or help, preserving explicit order',async()=>{
 for(const [publicRepairs,option,expect] of [
  [['replacement-ready'],'replace',/заменить линзу запасной.*до открытия/u],
  [['optician-present'],'ask-optician',/позвать оптика.*до открытия/u]
 ]){
  const {state,history,input,baseline,config}=await scenario(publicRepairs);
  const packets=[];
  const provider=createScopedAdvice(config,packet=>{packets.push(packet);return option;});
  const turn=await playTurn(state,input,{history,npcReply:provider});
  assert.equal(packets.length,1);
  assert.deepEqual(packets[0].options.map(x=>x.id),['inspect',option]);
  assert.doesNotMatch(JSON.stringify(packets[0]),/шкаф|карт|Северная башня|Ивар/u);
  assert.equal(turn.entry.engine,'model');
  assert.match(turn.entry.flavor,expect);
  assert.deepEqual(turn.state,baseline.state);
  assert.deepEqual(turn.entry.results,baseline.entry.results);
  const encoded=await encodeSave(turn.state,[...history,turn.entry]);
  const restored=await decodeSave(encoded);
  assert.equal(await encodeSave(restored.state,restored.history),encoded);
 }
});
test('unoffered choices, raw prose, extra fields, and an unavailable selector do not become dialogue',async()=>{
 const {state,history,input,baseline,config}=await scenario(['optician-present']);
 for(const choice of ['replace','open','replace\n','Нельзя ремонтировать линзу без разрешения.',{id:'inspect',text:'Вы уже открыли дверь.'}]){
   const turn=await playTurn(state,input,{history,npcReply:createScopedAdvice(config,()=>choice)});
   assert.equal(turn.entry.engine,'fallback');
   assert.equal(turn.entry.flavor,'');
   assert.deepEqual(turn.state,baseline.state);
 }
 const turn=await playTurn(state,input,{history,npcReply:createScopedAdvice(config,()=>{throw Error('offline');})});
 assert.equal(turn.entry.engine,'fallback');
 assert.deepEqual(turn.state,baseline.state);
});
test('one known safe recommendation is rules-only; rejected scope never calls the selector',async()=>{
 let calls=0;
 const choose=()=>{calls++;return 'inspect';};
 assert.equal(createScopedAdvice({issue:'unrecognized',publicRepairs:[]},choose),null);
 assert.equal(createScopedAdvice({issue,publicRepairs:[]},choose),null);
 assert.equal(createScopedAdvice({issue,publicRepairs:['private-spare']},choose),null);
 const provider=createScopedAdvice({issue,publicRepairs:['replacement-ready']},choose);
 const signal=AbortSignal.abort();
 await assert.rejects(provider({heard:question},{signal}),/Unavailable/);
 assert.equal(calls,0);
});
