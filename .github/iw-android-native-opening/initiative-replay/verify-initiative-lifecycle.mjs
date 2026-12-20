import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {decodeSave,encodeSave} from './game/save.js';
import {playTurn} from './game/session.js';

const dir=process.argv[2];
const saved=name=>decodeSave(readFileSync(join(dir,name+'.json'),'utf8'));
const prior=await saved('known-cold-before');
const after=await saved('known-cold-after');
const promise=prior.state.obligations.find(o=>o.status==='open'&&o.actorId===prior.state.hero.id);
assert.ok(promise);
const npc=prior.state.npcs.find(n=>n.id===promise.npc);
assert.ok(npc);
assert.equal(after.history.at(-1).flavor,npc.name+' спрашивает: «Ваше обещание ещё в силе?»');
assert.deepEqual(after.state.obligations,prior.state.obligations,'An NPC question cannot close a promise');

let calls=0;
const selector=()=>{calls++;return 'ask-promise';};
const silent=await playTurn(after.state,'Жду',{history:after.history,npcInitiative:selector});
assert.equal(calls,0,'A saved question must not recur on the next neutral turn');
assert.equal(silent.entry.flavor,'');
assert.deepEqual(silent.state.obligations,prior.state.obligations);

const close='Выполняю обещание «'+npc.name+'»';
for(const from of [prior,after]){
 const turn=await playTurn(from.state,close,{history:from.history,npcInitiative:selector});
 assert.equal(turn.entry.results[0].type,'fulfill');
 assert.equal(turn.entry.results[0].npc,npc.id);
 assert.equal(turn.entry.results[0].ok,true);
 assert.deepEqual(turn.state.obligations,prior.state.obligations.map(o=>o.id===promise.id?{...o,status:'fulfilled'}:o));
 const data=await encodeSave(turn.state,[...from.history,turn.entry]);
 const reload=await decodeSave(data);
 assert.equal(await encodeSave(reload.state,reload.history),data);
 const revisit=await playTurn(reload.state,'Жду',{history:reload.history,npcInitiative:selector});
 assert.equal(revisit.entry.flavor,'');
 assert.equal(revisit.state.obligations.find(o=>o.id===promise.id).status,'fulfilled');
}
assert.equal(calls,0,'A completed promise must not reach the model even if no prior question was recorded');
console.log(JSON.stringify({initiativeLeavesPromiseOpen:true,silenceLeavesPromiseOpen:true,
 playerCanFulfillBeforeOrAfterQuestion:true,closedPromiseAndColdSaveExact:true,noDuplicateOrClosedRequest:true}));
