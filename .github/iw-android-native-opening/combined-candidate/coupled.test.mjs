import assert from 'node:assert/strict';
import test from 'node:test';
import {createCampaign,playTurn} from './game/session.js';
import {decodeSaveFile,encodeSaveFile,decodeSave,encodeSave} from './game/save.js';
test('combined candidate preserves stored authored role and scoped dialogue across both gzip modes',async()=>{
 const {state,entry}=await createCampaign({genre:'fantasy',generations:true,seed:43,
    authoredStart:true,description:'Персонаж: Мира Ларен | генерал\nТайное условие: ЖЕМЧУГ-931.',location:'Городская площадь'});
 const original=await encodeSave(state,[entry]);
 const action='Говорю с «Мира Ларен»: Что ты думаешь об открытии городской ярмарки после бури?';
 const before=await decodeSave(original);
 const rules=await playTurn(before.state,action,{history:before.history});
 const actual=await playTurn(before.state,action,{history:before.history,npcReply:p=>{
   assert.deepEqual(p.speaker,{role:'генерал',goal:'Учитывать безопасность жителей.'});
   assert.doesNotMatch(JSON.stringify(p),/ЖЕМЧУГ|Мира Ларен/u);
   return {kind:'opinion',reply:'После бури нужно проверить состояние дорог и зданий.'};
 }});
 assert.deepEqual(actual.state,rules.state);assert.deepEqual(actual.entry.results,rules.entry.results);
 assert.equal(actual.entry.engine,'model');
 assert.equal(actual.state.npcs[0].occupation,'генерал');
 const rows=[entry,actual.entry], saved=[];
 for(const persistenceMode of ['legacy','strict'])saved.push(await encodeSaveFile(actual.state,rows,{compressed:true,persistenceMode}));
 assert.deepEqual(new Uint8Array(await saved[0].arrayBuffer()),new Uint8Array(await saved[1].arrayBuffer()));
 for(const blob of saved)for(const persistenceMode of ['legacy','strict'])
   assert.deepEqual(await decodeSaveFile(blob,{persistenceMode}),{state:actual.state,history:rows});
 assert.equal(await encodeSave(before.state,before.history),original);
});
