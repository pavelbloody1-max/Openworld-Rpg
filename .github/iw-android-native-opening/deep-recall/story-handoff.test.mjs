import test from 'node:test';
import assert from 'node:assert/strict';
import {createCampaign,playTurn} from './game/session.js';
import {configureSuccession,switchHero,writeWill} from './game/succession.js';
import {encodeSave,decodeSave} from './game/save.js';
function driver(initial){
 let {state,history}=initial;
 const apply=n=>{state=n.state;history.push(n.entry);return n.entry;};
 return {get state(){return state;},get history(){return history;},apply,
  async turn(action,opts){return apply(await playTurn(state,action,{...opts,history}));},
  async snapshot(){return encodeSave(state,history);},
  async reload(){({state,history}=await decodeSave(await encodeSave(state,history)));}};
}
function accepted(entry,type) {
 assert.equal(entry.results[0].type,type);
 assert.equal(entry.results[0].ok,true);
}
test('authored peace scene preserves promise state and passes only an explicitly shared archive note through estate',async()=>{
 const {state,entry}=await createCampaign({genre:'fantasy',generations:true,seed:43,authoredStart:true,
  description:'Персонаж: Мира Ларен | генерал\nУтро после политического брака героя и Миры. Мирный договор заключён, но она насторожена.',
  location:'Общие покои'});
 const g=driver({state,history:[entry]});
 const mira=state.npcs.find(n=>n.name==='Мира Ларен').id;
 const outgoing=state.hero.id;
 assert.equal(state.npcs.find(n=>n.id===mira).occupation,'генерал');
 accepted(await g.turn('Обещаю «Мира Ларен», что двери останутся открытыми.'),'promise');
 const promise=structuredClone(g.state.obligations.at(-1));
 assert.equal(promise.status,'open');assert.equal(promise.npc,mira);assert.equal(promise.actorId,outgoing);
 accepted(await g.turn('Говорю с «Мира Ларен»: Оставь медный лист на восточном подоконнике.'),'talk');
 await g.reload();
 const recalled=await g.turn('Говорю с «Мира Ларен»: Напомни, что я тебе обещал?');
 accepted(recalled,'talk');assert.match(recalled.flavor,/двери останутся открытыми/u);
 assert.deepEqual(g.state.obligations,[promise]);
 const request=await g.turn('Говорю с «Мира Ларен»: Напомни, что и где я тебя просил оставить?');
 accepted(request,'talk');assert.match(request.flavor,/медный лист на восточном подоконнике/u);
 assert.deepEqual(g.state.obligations,[promise]);

 accepted(await g.turn('Записываю в дневник: Серебряный луг хранит нашу семейную историю.'),'note');
 accepted(await g.turn('Оставляю последнюю запись в семейном архиве'),'shareNote');
 accepted(await g.turn('Записываю в дневник: Тайна алого камня.'),'note');
 accepted(await g.turn('Выполняю обещание «Мира Ларен»'),'fulfill');
 assert.deepEqual(g.state.obligations,[{...promise,status:'fulfilled'}]);
 g.apply(configureSuccession(g.state,{policy:'testament'}));
 g.apply(writeWill(g.state,{heirs:[{id:mira,items:{note:1}}]}));
 const snapshot=await g.snapshot();

 for(const mode of ['choice','transfer']){
  const twin=driver(await decodeSave(snapshot));
  twin.apply(switchHero(twin.state,{targetId:mira,reason:mode,confirmed:true}));
  await twin.reload();
  const prior=twin.state.lineage.at(-1);
  assert.equal(prior.id,outgoing);assert.equal(twin.state.hero.id,mira);
  assert.equal(twin.state.obligations.find(o=>o.id===promise.id).status,'fulfilled');
  assert.equal(Boolean(prior.estate.shares.some(s=>s.id===mira&&s.inventory.note===1)),mode==='transfer');
  const e=await twin.turn('Читаю семейный архив');
  assert.equal(e.results[0].ok,mode==='transfer');
  assert.equal(/Серебряный луг/u.test(e.results[0].text),mode==='transfer');
  assert.doesNotMatch(e.results[0].text,/алого камня|медный лист/u);
  await twin.reload();
  assert.equal(twin.state.hero.knowledge?.some(n=>/Серебряный луг/u.test(n.text))??false,mode==='transfer');
  assert.ok(!(twin.state.hero.knowledge??[]).some(n=>/алого камня|медный лист/u.test(n.text)));
 }
 assert.equal(await g.snapshot(),snapshot,'both copies leave source archive untouched');
});
