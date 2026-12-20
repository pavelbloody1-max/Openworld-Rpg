import test from 'node:test';
import assert from 'node:assert/strict';
import {createCampaign,playTurn} from './game/session.js';
import {encodeSave,decodeSave} from './game/save.js';
import {npcDetails} from './views.js';
const header='Персонаж: Мира Ларен | генерал';
const prose='Договор скрепили браком. Генерал насторожена.';
const create=(description,options={},overrides={})=>createCampaign({genre:'fantasy',seed:43,generations:true,location:'Общие покои',authoredStart:true,description,...overrides},null,options);
test('explicit description line binds canonical identity and shows occupation after cold save',async()=>{
 let calls=0;
 const {state,entry}=await create(header+'\n'+prose,{openingResident:()=>{calls++;return {name:'Эрик Речной'}}});
 const {state:plain}=await create(prose);
 const starts=state.npcs[0];
 assert.equal(starts.id,plain.npcs[0].id);
 assert.equal(starts.name,'Мира Ларен');assert.equal(starts.occupation,'генерал');
 const {name,occupation,...rest}=starts;
 const {name:oldName,...plainRest}=plain.npcs[0];
 assert.deepEqual(rest,plainRest);
 assert.deepEqual(state.npcs.slice(1),plain.npcs.slice(1));assert.equal(calls,0);
 assert.equal(state.world.description,header+'\n'+prose);
 assert.equal(entry.engine,'rules');
 const next=await playTurn(state,'Говорю с «Мира Ларен»: Как идут переговоры?',{history:[entry]});
 assert.equal(next.entry.results[0].npc,starts.id);
 const cold=await decodeSave(await encodeSave(next.state,[entry,next.entry]));
 assert.deepEqual(cold.state,next.state);
 assert.match(npcDetails(cold.state.npcs[0],cold.state,cold.history),/генерал/u);
 assert.doesNotMatch(npcDetails(cold.state.npcs[1],cold.state,cold.history),/генерал/u);
});
test('free prose does not create structured data or bypass original anti-duplicate guard',async()=>{
 const initial=await create('Мира Ларен не генерал.',{openingResident:()=>({name:'Мира Ларен'})});
 assert.ok(initial.state.npcs.every(n=>n.name!=='Мира Ларен'&&!('occupation' in n)));
 assert.equal(initial.entry.engine,'fallback');
 const cold=await decodeSave(await encodeSave(initial.state,[initial.entry]));
 assert.deepEqual(cold.state,initial.state);
});
test('malformed, duplicated, misplaced or conflicting declarations never silently bind',async()=>{
 for(const bad of ['Персонаж: Мира Ларен','Персонаж: Мира Ларен | генерал | капитан',header+'\n'+header,prose+'\n'+header,'Персонаж: Мира Ларен | <генерал>']){
  await assert.rejects(create(bad),/Персонаж/u);
 }
 await assert.rejects(create(header,{}, {character:{name:'Мира Ларен'}}),/Персонаж/u);
 const {state}=await create(prose);
 await assert.rejects(create('Персонаж: '+state.npcs[1].name+' | генерал'),/Персонаж/u);
});
