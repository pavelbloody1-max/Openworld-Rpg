import test from 'node:test';
import assert from 'node:assert/strict';
import {createCampaign,playTurn} from './game/session.js';
import {encodeSave,decodeSave} from './game/save.js';
const setup=desc=>createCampaign({genre:'fantasy',seed:42,authoredStart:true,location:desc.startsWith('Мир')?'Общие покои':'Архив над рекой',description:desc});
const wedding='Мирный договор скрепили браком. Женщина-генерал опасается, что её считают заложницей.';
const route=s=>s.locations.find(x=>x.id===s.locations.find(p=>p.id===s.hero.location).links[0]);
const display=(x)=>Object.fromEntries(Object.entries(x).filter(([k])=>!['flavor','engine'].includes(k)));
test('promise: observed memory and engine journal, without passing names or private promise to model',async()=>{
 const {state,entry}=await setup(wedding);
 const actor=state.npcs.find(n=>n.location===state.hero.location);
 const text='Обещаю «'+actor.name+'» оставить дверь незапертой';
 const history=[entry], plain=await playTurn(state,text,{history});
 let sent;
 const {state:s,entry:e}=await playTurn(state,text,{history,consequenceBeat:p=>{sent=p;return '{"order":"effect","link":"and"}';}});
 assert.deepEqual(sent,{event:'promise-recorded',effects:['recipient-remembers','game-journal']});
 assert.doesNotMatch(JSON.stringify(sent),/незаперт|Ивар|заложниц/iu);
 assert.equal(e.engine,'model');
 assert.equal(e.flavor,'В журнале появилось обещание, и '+actor.name+' его помнит.');
 assert.deepEqual(s,plain.state);
 assert.deepEqual(display(e),display(plain.entry));
 const raw=await encodeSave(s,[entry,e]);
 assert.equal(await encodeSave(...Object.values(await decodeSave(raw))),raw);
});
test('reject captured hallucinations, raw text, extra claims, prototype keys, malformed objects',async()=>{
 const {state,entry}=await setup(wedding);
 const npc=state.npcs.find(n=>n.location===state.hero.location);
 const text='Обещаю «'+npc.name+'» оставить дверь незапертой',history=[entry];
 const baseline=await playTurn(state,text,{history});
 const invalid=['Ивар Ветреный записал ваше обещание в свой журнал.',
  'Ивар Ветреный узнал о вашем обещании, которое появилось в общем игровом журнале.',
  '{"order":"effect","link":"and","journal":"shared"}','{"order":"__proto__","link":"and"}',
  '{"order":"effect","order":"actor","link":"and"}','{"order":"effect","link":"so"}',' {"order":"effect","link":"and"}','{"order":"effect","link":"and"}\n'];
 for(const output of invalid)assert.deepEqual(await playTurn(state,text,{history,consequenceBeat:()=>output}),baseline);
});
test('travel differentiates discovery and return using saved visited IDs',async()=>{
 const {state,entry}=await setup('Архив открыт. Ключ лежит на подоконнике, дальше решает герой.');
 const home=state.locations.find(p=>p.id===state.hero.location), dest=route(state), calls=[];
 const provider=p=>{calls.push(p);return '{"order":"actor","link":"pause"}';};
 const first=await playTurn(state,'Иду в «'+dest.name+'»',{history:[entry],consequenceBeat:provider});
 const back=await playTurn(first.state,'Иду в «'+home.name+'»',{history:[entry,first.entry],consequenceBeat:provider});
 assert.deepEqual(calls.map(x=>x.effects),[['arrival','first-visit'],['arrival','return']]);
 assert.match(first.entry.flavor,/впервые/u);
 assert.match(back.entry.flavor,/вернулись/u);
 assert.doesNotMatch(JSON.stringify(calls),/Архив|тракт|ключ/iu);
 assert.equal(back.state.hero.location,home.id);
});
test('unrelated or failed actions have no extra model call; hanging provider falls back exactly',async()=>{
 const {state,entry}=await setup('Архив открыт. Герой выбирает следующий ход.');
 const history=[entry];
 for(const input of ['Осматриваю окрестности','Иду в «Несуществующий город»']){
  let calls=0;
  const replay=await playTurn(state,input,{history,consequenceBeat:()=>{calls++;return '{}';}});
  assert.equal(calls,0);
  assert.deepEqual(replay,await playTurn(state,input,{history}));
 }
 const input='Иду в «'+route(state).name+'»';
 let aborted=false;
 const replay=await playTurn(state,input,{history,consequenceBeatTimeoutMs:5,consequenceBeat:(_,{signal})=>
  new Promise(resolve=>signal.addEventListener('abort',()=>{aborted=true;resolve(null);},{once:true}))
 });
 assert.equal(aborted,true);
 assert.deepEqual(replay,await playTurn(state,input,{history}));
});
