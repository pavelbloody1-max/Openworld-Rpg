import assert from 'node:assert/strict';
import { createAI } from '../dist/game/ai.js';
import { registerAvatar } from '../dist/game/avatars.js';
import { ensureFamily } from '../dist/game/households.js';
import { createCampaign, playTurn } from '../dist/game/session.js';
import { switchHero } from '../dist/game/succession.js';

const opening=await createCampaign({genre:'fantasy',seed:42,difficulty:'story',generations:true,
  character:{name:'Ана',age:65,skills:{charm:4}}});
const {state,entry}=opening;
const [witness,successor]=state.npcs;
successor.location=witness.location;
registerAvatar(state);
const family=ensureFamily(state);
family.people[successor.id][family.people[state.hero.id].profile.parentRole]=state.hero.id;

const history=[entry];
async function play(current,action,ai) {
  const turn=await playTurn(current,action,{history,ai});
  history.push(turn.entry);
  return turn.state;
}

const privateNote='Записываю пароль лиловых ворот';
const sharedNote='Записываю, где найти медный ключ';
const witnessedAction='Говорю с торговцем про серебряную печать';
let current=await play(state,witnessedAction);
current=await play(current,'Осматриваюсь');
current=await play(current,privateNote);
current=await play(current,sharedNote);
current=await play(current,'Оставляю последнюю запись в семейном архиве');
const change=switchHero(current,{targetId:successor.id,reason:'choice',confirmed:true});
history.push(change.entry);
current=await play(change.state,'Читаю семейный архив');

const live=createAI({mode:'llama',url:process.env.IW_LIVE_MODEL_URL??'http://127.0.0.1:8091/v1',
  model:process.env.IW_LIVE_MODEL_NAME??'qwen-local'},(url,options)=>{
  const request=JSON.parse(options.body);
  return fetch(url,{...options,body:JSON.stringify({...request,temperature:0,max_tokens:240})});
});
let interpretation,speaker;
const ai={
  interpret:payload=>{
    interpretation=payload;
    return live.interpret(payload);
  },
  narrate:payload=>{
    speaker=payload.speaker;
    return live.narrate(payload);
  }
};
const start=performance.now();
await play(current,'Говорю с торговцем о старой заставе',ai);
const result=history.at(-1);
assert.equal(result.engine,'model');
assert.equal(result.results[0].type,'talk');
assert.equal(result.results[0].ok,true);
assert.match(JSON.stringify(interpretation?.memory),/Дело завершено: Узнать, что произошло/);
assert.match(JSON.stringify(interpretation?.memory?.knowledge),/медный ключ/);
assert.doesNotMatch(JSON.stringify(interpretation),/лиловых ворот|серебряную печать/);
assert.equal(speaker?.interlocutor?.id,successor.id);
assert.ok(speaker.memory.some(item=>item.hero==='Ана'&&item.text.includes(witnessedAction)));
assert.doesNotMatch(JSON.stringify(speaker),/лиловых ворот|медный ключ/);
assert.ok(result.flavor.length>5);
console.log(`Qwen succession memory passed in ${((performance.now()-start)/1000).toFixed(1)} s`);
