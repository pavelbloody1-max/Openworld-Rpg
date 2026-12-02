import assert from 'node:assert/strict';
import { createAI } from '../dist/game/ai.js';
import { createUnion } from '../dist/game/family.js';
import { ensureFamily } from '../dist/game/households.js';
import { createCampaign, playTurn } from '../dist/game/session.js';

const {state,entry}=await createCampaign({genre:'fantasy',seed:42,difficulty:'story'});
const [npc,spouse]=state.npcs;
npc.age=32;
spouse.age=30;
spouse.location=npc.location;
state.hero.location=npc.location;
state.hero.visited=[npc.location];
const family=ensureFamily(state);
family.people[npc.id].profile.romance=true;
family.people[spouse.id].profile.romance=true;
assert.ok(createUnion(state,npc.id,spouse.id,'love',1));

const live=createAI({mode:'llama',url:process.env.IW_LIVE_MODEL_URL??'http://127.0.0.1:3035/v1',
  model:process.env.IW_LIVE_MODEL_NAME??'qwen-local'});
let matchingContext=false;
const ai={interpret:live.interpret,narrate:payload=>{
  matchingContext=payload.speaker?.family?.spouse?.id===spouse.id;
  return live.narrate(payload);
}};
const start=performance.now();
const result=await playTurn(state,'Спрашиваю «'+npc.name+'» о семье',{history:[entry],ai});
console.log(JSON.stringify({engine:result.entry.engine,result:result.entry.results[0].text,flavor:result.entry.flavor,
  notice:result.entry.notice,seconds:((performance.now()-start)/1000).toFixed(1),matchingContext},null,2));
assert.equal(result.entry.engine,'model');
assert.equal(result.entry.results[0].type,'talk');
assert.equal(result.entry.results[0].ok,true);
assert.ok(result.entry.results[0].text.includes(spouse.name));
assert.equal(matchingContext,true);
assert.ok(result.entry.flavor.length>5);
assert.ok(!result.entry.flavor.includes('Супруг или супруга — '+spouse.name+'.'));
assert.deepEqual(result.state.family,state.family);
