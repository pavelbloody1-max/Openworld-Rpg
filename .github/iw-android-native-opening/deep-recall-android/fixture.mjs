import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {createCampaign,playTurn} from './game/session.js';
import {encodeSave,decodeSave} from './game/save.js';
const out=process.argv[2], detail='медный лист на восточном подоконнике';
const fixtures=[];
for(const known of [true,false]){
 const name=known?'Просьба Мире':'Контроль Миры';
 let {state,entry}=await createCampaign({genre:'fantasy',generations:true,seed:43,authoredStart:true,
   name,location:'Общие покои',description:'Персонаж: Мира Ларен | генерал\nПосле мирного договора она остаётся осторожна.'});
 const history=[entry],npcId=state.npcs.find(n=>n.name==='Мира Ларен').id;
 async function talk(words){
  for(let i=0;i<8;i++){
   const next=await playTurn(state,'Говорю с «Мира Ларен»: '+words,{history});
   state=next.state;history.push(next.entry);
   if(next.entry.results[0].ok){assert.equal(next.entry.results[0].npc,npcId);return;}
  }
  assert.fail('listener not available');
 }
 await talk(known?'Оставь '+detail+'.':'Обсуждаю мирный договор.');
 for(let i=0;i<45;i++)await talk('Как идут переговоры, вопрос '+i+'?');
 const npc=state.npcs.find(n=>n.id===npcId);
 assert.equal(state.hero.location,npc.location);
 assert.equal(npc.memories.length,36);
 assert.ok(!npc.memories.some(x=>x.text.includes(detail)));
 assert.equal(Boolean(npc.privateRequests),known);
 const action='Говорю с «Мира Ларен»: Напомни, что и где я тебя просил оставить?';
 const save=await encodeSave(state,history), cold=await decodeSave(save);
 const next=await playTurn(cold.state,action,{history:cold.history});
 assert.equal(next.entry.results[0].npc,npcId);assert.equal(next.entry.results[0].ok,true);
 assert.equal(next.entry.flavor.includes(detail),known);
 assert.doesNotMatch(next.entry.flavor,/оставила|выполнила/u);
 const nameOnDisk='infinite-worlds-'+state.id.slice(0,8)+'-turn-'+state.revision+'.json';
 await writeFile(join(out,nameOnDisk),save);
 fixtures.push({known,name,nameOnDisk,priorRevision:state.revision,npcId,action,
   flavor:next.entry.flavor,sha:createHash('sha256').update(save).digest('hex')});
}
assert.notEqual(fixtures[0].nameOnDisk,fixtures[1].nameOnDisk);
await writeFile(join(out,'fixtures.json'),JSON.stringify(fixtures)+'\n');
console.log(JSON.stringify({fixtureRows:fixtures.map(({known,npcId,priorRevision})=>({known,npcId,priorRevision})),excludedFromRecentMemory:true}));
