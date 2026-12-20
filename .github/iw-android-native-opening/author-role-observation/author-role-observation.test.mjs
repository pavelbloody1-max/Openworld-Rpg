import test from 'node:test';
import assert from 'node:assert/strict';
import {createCampaign,playTurn} from './game/session.js';
import {encodeSave,decodeSave} from './game/save.js';
import {validateScenario} from './game/ai-narrative-scenario.js';
import {toRegistryCandidate} from './game/ai-narrative-registry.js';
test('the actual current opening preserves authored prose but the focused NPC sees no structured occupation',async()=>{
 const description='Генерал насторожена. Мирный договор скрепили браком.';
 const {state,entry}=await createCampaign({genre:'fantasy',seed:43,location:'Общие покои',authoredStart:true,description},null,{openingResident:()=>({name:'Мира Ларен'})});
 const cold=await decodeSave(await encodeSave(state,[entry]));
 assert.equal(cold.state.world.description,description);
 assert.deepEqual(cold.state,state);
 const actor=cold.state.npcs.find(n=>n.name==='Мира Ларен');
 assert.equal(actor.role,'merchant');assert.equal(actor.occupation,undefined);
 let packet;
 const next=await playTurn(cold.state,'Говорю с «Мира Ларен»: Как идут переговоры?',{history:cold.history,npcReply:p=>{packet=p;return null}});
 assert.equal(next.entry.results[0].npc,actor.id);
 assert.equal(packet?.speaker.role,'merchant');
 assert.equal(packet.speaker.occupation,undefined);
 assert.ok(!JSON.stringify(packet).includes('генерал'));
});
test('exact source offsets cover a statement or denial but are not semantic confirmation',()=>{
 for(const source of ['Мира Ларен — генерал.','Мира Ларен не генерал.']){
  const start=source.indexOf('генерал'),end=start+'генерал'.length;
  const draft={version:1,facts:[{kind:'character',start,end,text:'генерал'}],additions:[],opening:'Утро.',unknowns:[],conflicts:[]};
  const proposed=validateScenario(source,draft);
  assert.equal(proposed.status,'proposed');assert.equal(proposed.facts[0].text,'генерал');
  const matched=toRegistryCandidate({name:'Мира Ларен',occupation:'генерал',role:'merchant',location:'place-0'},{fields:{role:'roleKey'}});
  assert.equal(matched.profile.occupation,'генерал'); assert.equal(matched.profile.roleKey,'merchant');
  assert.throws(()=>validateScenario(source,{...draft,facts:[{...draft.facts[0],start:start-1}]}),/Invalid source span/);
 }
});
test('a provider echo of an already named person is refused rather than resolving the authored identity',async()=>{
 const description='Мира Ларен — генерал. Мирный договор скрепили браком.';
 const create=(openingResident)=>createCampaign({genre:'fantasy',seed:43,location:'Общие покои',authoredStart:true,description},null,{openingResident});
 const echo=await create(()=>({name:'Мира Ларен'}));
 const absent=await create(undefined);
 assert.equal(echo.entry.engine,'fallback');
 assert.equal(echo.state.world.description,description);
 assert.ok(echo.entry.story.includes('Мира Ларен'));
 assert.ok(!echo.state.npcs.some(n=>n.name==='Мира Ларен'));
 assert.deepEqual(echo.state.npcs,absent.state.npcs);
});
