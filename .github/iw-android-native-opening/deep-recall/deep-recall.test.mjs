import test from 'node:test';
import assert from 'node:assert/strict';
import {createCampaign,playTurn} from './game/session.js';
import {decodeSave,encodeSave} from './game/save.js';
import {switchHero} from './game/succession.js';
const secret='НЕФРИТ-941', question='Напомни, какой пароль я тебе назвал?';
async function setup(){
 let {state,entry}=await createCampaign({genre:'fantasy',generations:true,seed:43,authoredStart:true,
  description:'Персонаж: Мира Ларен | генерал\nПосле мирного договора она остаётся осторожна.',location:'Общие покои'});
 let history=[entry];
 const mira=state.npcs.find(n=>n.name==='Мира Ларен').id, mara=state.npcs.find(n=>n.name==='Мара Рун').id;
 function apply(n){state=n.state;history.push(n.entry);return n.entry;}
 async function turn(action,opts){return apply(await playTurn(state,action,{history,...opts}));}
 async function talk(line,actor=mira,opts){
   for(let i=0;i<8;i++){const e=await turn(line,{dialogueTarget:actor,...opts});if(e.results[0].ok){assert.equal(e.results[0].npc,actor);return e;}}
   assert.fail('requested actor never became available');
 }
 return {get state(){return state;},mira,mara,turn,talk,
  switchTo(actor){return apply(switchHero(state,{targetId:actor,reason:'choice',confirmed:true}));},
  async travelTo(actor){
   const target=state.npcs.find(n=>n.id===actor);
   if(target.location!==state.hero.location){
    const place=state.locations.find(x=>x.id===target.location);
    assert.equal((await turn('Иду в «'+place.name+'»')).results[0].ok,true);
   }
  },
  async reload(){({state,history}=await decodeSave(await encodeSave(state,history)));}};
}
test('heard password lasts beyond 45 conversations/reload without entering model input',async()=>{
 const g=await setup();await g.reload();await g.talk('Пароль: '+secret+'.');
 for(let i=0;i<45;i++)await g.talk('Как идут переговоры, вопрос '+i+'?');
 await g.reload();
 const npc=g.state.npcs.find(n=>n.id===g.mira);
 assert.equal(npc.memories.length,36);assert.ok(!npc.memories.some(x=>x.text.includes(secret)));
 assert.match((await g.talk(question)).flavor,/НЕФРИТ-941/u);
 let packet;
 await g.talk('Достаточно ли договора для доверия?',g.mira,{npcReply:value=>{packet=value;return {kind:'opinion',reply:'Договор ещё не означает доверия.'};}});
 assert.ok(packet);assert.doesNotMatch(JSON.stringify(packet),/НЕФРИТ|941/u);
});
test('alternate NPC and alternate hero do not receive private facts; first actor retains them',async()=>{
 const g=await setup();const former=g.state.hero.id;
 assert.equal((await g.turn('Пароль: ОНИКС-946.',{dialogueTarget:g.mara})).results[0].ok,false);
 await g.talk('Пароль: '+secret+'.');
 await g.travelTo(g.mara);assert.match((await g.talk(question,g.mara)).flavor,/не помню/u);
 g.switchTo(g.mara);await g.travelTo(g.mira);await g.reload();
 assert.notEqual(g.state.hero.id,former);
 const reply=await g.talk(question);
 assert.match(reply.flavor,/не помню/u);assert.doesNotMatch(reply.flavor,/НЕФРИТ|ОНИКС/u);
 assert.deepEqual(g.state.npcs.find(n=>n.id===g.mira).privateDialoguePasswords,[{actor:former,tokens:[secret]}]);
});
test('multiple past exact disclosures prompt clarification even after eviction',async()=>{
 const g=await setup();await g.talk('Пароль: '+secret+'.');await g.talk('Пароль: ОНИКС-946.');
 for(let i=0;i<40;i++)await g.talk('Как идут переговоры?');await g.reload();
 assert.match((await g.talk(question)).flavor,/разные пароли/u);
});
test('a heard ordinary request survives eviction with its exact object and place, not completion',async()=>{
 const g=await setup();
 const ask='Напомни, что и где я тебя просил оставить?';
 const detail=/медный лист на восточном подоконнике/u;
 const request='Оставь медный лист на восточном подоконнике.';
 const requestEntry=await g.talk(request);
 assert.doesNotMatch(requestEntry.flavor,/оставила|выполнила/u);
 for(let i=0;i<42;i++)await g.talk('Как идут переговоры, вопрос '+i+'?');
 await g.reload();
 const npc=g.state.npcs.find(n=>n.id===g.mira);
 assert.ok(!npc.memories.some(x=>detail.test(x.text)));
 const reply=await g.talk(ask);
 assert.match(reply.flavor,detail);
 assert.doesNotMatch(reply.flavor,/оставила|выполнила/u);
 const twin=await setup();
 await twin.talk(request);
 await twin.travelTo(twin.mara);
 const control=await twin.talk(ask,twin.mara);
 assert.match(control.flavor,/не помню/iu);assert.doesNotMatch(control.flavor,detail);
 twin.switchTo(twin.mara);await twin.travelTo(twin.mira);await twin.reload();
 const switched=await twin.talk(ask);
 assert.match(switched.flavor,/не помню/iu);assert.doesNotMatch(switched.flavor,detail);
});
