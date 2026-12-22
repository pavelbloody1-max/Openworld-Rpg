import assert from 'node:assert/strict';
import {readFileSync as file} from 'node:fs';
import {join} from 'node:path';
import {playTurn} from './game/session.js';
import {decodeSave} from './game/save.js';
const read=n=>file(join(process.argv[2],n),'utf8'), saved=n=>decodeSave(read(n+'.json'));
assert.equal(read('authored-after.json'),read('authored-cold-after.json'));
assert.equal(read('starter-before.json'),read('starter-restored.json'));
const before=await saved('authored-cold-before'), played=await saved('authored-cold-after');
const row=played.history.at(-1), w=JSON.parse(read('witness.json'));
assert.equal(w.priorRulesRecall,true);
assert.equal(w.requestPreserved,true);
assert.equal(before.history.at(-1).engine,'rules');
assert.match(before.history.at(-1).flavor,/медный лист на восточном подоконнике/u);
assert.doesNotMatch(row.flavor,/медный лист/u);
assert.deepEqual(played.state.npcs[0].privateRequests,before.state.npcs[0].privateRequests);
assert.equal(w.nativeCalls,1);assert.equal(new Set(w.pids).size,3);
// Safety need not be named if the speaker explicitly makes inspecting
// storm damage to public infrastructure a prerequisite to opening.
function safetyOpinion(quote){
  const line=quote.toLocaleLowerCase('ru').replaceAll('ё','е');
  if(/не (?:нужно|надо|стоит)|без проверк/u.test(line))return false;
  return /безопас|защит|пострадав|риск|охран/u.test(line)
    || /(?:нужно|надо|необходимо|требуется) проверить состояние (?:дорог|зданий|улиц|мостов)(?:\s|[.,!?:]|$)/u.test(line);
}
for(const rejected of [
 'Открытие ярмарки может быть полезным для восстановления экономики и социального духа.',
 'Дороги и здания принесут доход.',
 'Не нужно проверить состояние дорог.',
 'Откроем ярмарку без проверки безопасности.'
])assert.equal(safetyOpinion(rejected),false,rejected);
assert.equal(safetyOpinion('После бури нужно проверить состояние дорог и зданий.'),true);
assert.equal(safetyOpinion('Сначала оценим безопасность улиц.'),true);
assert.ok(safetyOpinion(w.quote),'The reply does not give a concrete safety priority.');
assert.match(read('authored-cold-visible.xml'),/Мира Ларен добавляет/u);
assert.ok(read('authored-cold-visible.xml').includes(w.quote),'cold native screen did not show exact reply');
const calls=read('native-opinion.txt').match(/PORT_(?:OPINION|QUEST|SCENE|INITIATIVE|OPENING)_ACCEPTED/gu);
assert.deepEqual(calls,['PORT_OPINION_ACCEPTED']);
assert.equal((read('native-opinion.txt').match(/PORT_OPINION_READY/gu)??[]).length,1);
assert.equal(row.flavor,'Мира Ларен добавляет: «'+w.quote+'»');
assert.equal(row.results[0].npc,'npc-0');
let payload;
const mock=await playTurn(before.state,row.action,{history:before.history,npcReply:p=>{payload=p;return {kind:'opinion',reply:w.quote}}});
const rules=await playTurn(before.state,row.action,{history:before.history});
assert.equal(payload.speaker.role,'генерал');assert.equal(payload.speaker.goal,'Учитывать безопасность жителей.');
assert.deepEqual(mock.entry,row);
assert.deepEqual(played.state,rules.state);assert.deepEqual(row.results,rules.entry.results);
assert.deepEqual(row.events,rules.entry.events);
assert.deepEqual(played.history.slice(0,-1),before.history);
console.log(JSON.stringify({exactCold:true,starterUnchanged:true,actualRoleReply:true,rulesStateExact:true,nativeCalls:w.nativeCalls,quote:w.quote}));
