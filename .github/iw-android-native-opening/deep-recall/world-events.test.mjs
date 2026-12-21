import test from 'node:test';
import assert from 'node:assert/strict';
import {createCampaign,playTurn} from './game/session.js';
import {decodeSaveFile,encodeSaveFile} from './game/save.js';
const secret='НЕФРИТ-941';
const question='Напомни, какой пароль я тебе назвал?';
async function world(heard) {
  let {state,entry}=await createCampaign({genre:'fantasy',generations:true,seed:43,
    mechanics:{survival:false},authoredStart:true,
    description:'Персонаж: Мира Ларен | генерал\nПосле мирного договора она остаётся осторожна.',
    location:'Общие покои'});
  let history=[entry];
  const mira=state.npcs.find(n=>n.name==='Мира Ларен').id;
  async function turn(action,options={}) {
    const next=await playTurn(state,action,{history,...options});
    state=next.state;history.push(next.entry);return next.entry;
  }
  async function talk(line) {
    for(let i=0;i<8;i++){
      const e=await turn('Говорю с «Мира Ларен»: '+line);
      if(e.results[0].ok){assert.equal(e.results[0].npc,mira);return e;}
    }
    assert.fail('same NPC not available');
  }
  await talk(heard?'Пароль: '+secret+'.':'Обсуждаю мирный договор.');
  for(let i=0;i<45;i++)await talk('Как идут переговоры, вопрос '+i+'?');
  const start=state.time,events=new Set(),types=new Set();
  for(let i=0;i<600&&events.size<1000;i++){
    const e=await turn('Отдыхаю 24 часа в укрытии');
    assert.equal(e.results[0].ok,true);
    for(const ev of e.events){
      assert.equal(typeof ev.id,'string');assert.ok(!events.has(ev.id),'duplicate world event');
      events.add(ev.id);types.add(ev.type);
    }
  }
  assert.ok(events.size>=1000);
  assert.ok(state.time-start<=600*1440);
  assert.ok(types.size>1);
  assert.ok(state.npcs.some(n=>n.id===mira));
  assert.ok(!state.npcs.find(n=>n.id===mira).memories.some(m=>m.text.includes(secret)));
  const before=state.revision,archive=await encodeSaveFile(state,history,{compressed:true});
  const cold=await decodeSaveFile(archive);
  assert.deepEqual(cold.state,state);
  assert.deepEqual(cold.history,history);
  ({state,history}=cold);
  const place=state.locations.find(p=>p.id===state.npcs.find(n=>n.id===mira).location);
  if(place.id!==state.hero.location)assert.equal((await turn('Иду в «'+place.name+'»')).results[0].ok,true);
  const reply=await talk(question);
  return {events:events.size,revision:before,days:(cold.state.time-start)/1440,reply:reply.flavor};
}
test('exact knowledge and absence of knowledge survive 1000 real world events and a GZIP round trip',async()=>{
  const heard=await world(true),unheard=await world(false);
  assert.match(heard.reply,/НЕФРИТ-941/u);
  assert.match(unheard.reply,/не помню/u);assert.doesNotMatch(unheard.reply,/НЕФРИТ/u);
  assert.deepEqual([unheard.events,unheard.days],[heard.events,heard.days]);
  console.log(JSON.stringify({heard,unheard}));
});
