import test from 'node:test';
import assert from 'node:assert/strict';
import {createCampaign,playTurn} from './game/session.js';
import {encodeSave,decodeSave} from './game/save.js';
test('exact NPC recall outlives the model context window without widening the model packet',async()=>{
 const secret='НЕФРИТ-941';
 const {state:seed,entry}=await createCampaign({genre:'fantasy',seed:42,authoredStart:true,
  location:'Общие покои',description:'После мирного договора генерал остаётся осторожна.'},
  null,{openingResident:()=>({name:'Мира Ларен'})});
 let state=seed,history=[entry];
 const input=words=>'Говорю с «Мира Ларен»: '+words;
 async function turn(words,options={}){
  for(let i=0;i<4;i++){
   const next=await playTurn(state,input(words),{history,...options});
   state=next.state;
   history.push(next.entry);
   if(next.entry.results[0].ok)return next.entry;
   assert.equal(next.entry.results[0].type,'talk');
  }
  throw Error('fixture never reached an accepted conversation');
 }
 await turn('Пароль: '+secret+'.');
 for(let i=0;i<7;i++)await turn('Как идут переговоры?');
 const where=state.npcs.find(n=>n.name==='Мира Ларен');
 assert.ok(where.memories.some(x=>x.text.includes(secret)));
 assert.ok(!where.memories.slice(-6).some(x=>x.text.includes(secret)));
 const cold=await decodeSave(await encodeSave(state,history));
 state=cold.state;history=cold.history;
 let modelCalls=0;
 const recalled=await turn('Напомни, какой пароль я тебе назвал?',{npcReply:()=>{modelCalls++;throw Error('not expected');}});
 assert.equal(modelCalls,0);
 assert.match(recalled.flavor,/НЕФРИТ-941/u);
 let packet;
 await turn('Достаточно ли договора для доверия?',{npcReply:value=>{
   packet=value;
   return {kind:'opinion',reply:'Договор ещё не означает доверия.'};
 }});
 assert.ok(packet);
 assert.doesNotMatch(JSON.stringify(packet),/НЕФРИТ|941/u);
});
