import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { createAI } from '../dist/game/ai.js';
import { createCampaign, generateCharacter, playTurn } from '../dist/game/session.js';

const url=process.env.IW_LIVE_MODEL_URL??'http://127.0.0.1:8081/v1';
const mode=process.env.IW_LIVE_MODEL_MODE??'llama';
const model=process.env.IW_LIVE_MODEL_NAME??'qwen-local';
const ai=createAI({mode,url,model});
async function measured(label,operation) {
  const start=performance.now();
  const result=await operation();
  console.log(label+' · '+((performance.now()-start)/1000).toFixed(1)+' с');
  return result;
}
const preset={
  genre:'custom',seed:42,difficulty:'story',name:'Океан облаков',location:'Белый док',
  description:'Небесные острова соединены канатными мостами. Верфь чинит крылья планеров.',
  rules:'Торговля запрещена',character:{name:'Рин',skills:{charm:3,insight:3}}
};
let {state,entry}=await createCampaign(preset);
const advanced=await measured('Реальный ход через API',()=>playTurn(state,'Я отдыхаю',{history:[entry],ai}));
console.log(JSON.stringify({engine:advanced.entry.engine,type:advanced.entry.results[0].type,flavor:advanced.entry.flavor,notice:advanced.entry.notice}));
assert.equal(advanced.entry.engine,'model');
assert.equal(advanced.entry.results[0].type,'rest');
assert.ok(advanced.entry.flavor.length>5);
assert.equal(advanced.state.hero.money,state.hero.money);

const profile=await measured('Реальная генерация героя',()=>generateCharacter('custom',42,'Молодой мастеровитый пилот родом с облачной верфи, зовут Рин.',ai));
console.log(JSON.stringify({name:profile.name,occupation:profile.occupation}));
assert.ok(profile.name.length>1);
assert.ok(profile.biography.length>5);
assert.equal(profile.inventory,undefined);

const created=await measured('Реальная генерация мира',()=>createCampaign(preset,ai));
console.log(JSON.stringify({engine:created.entry.engine,places:created.state.locations.map(x=>x.name),opening:created.state.world.opening,notice:created.entry.notice}));
assert.equal(created.entry.engine,'model');
assert.equal(created.state.locations[0].name,'Белый док');
assert.equal(created.state.world.laws,preset.rules);
