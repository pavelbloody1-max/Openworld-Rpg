import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {decodeSave} from './game/save.js';
import {playTurn} from './game/session.js';
const out=process.argv[2];
const read=name=>readFileSync(join(out,name),'utf8');
const witness=JSON.parse(read('witness.json'));
assert.match(witness.advice_file,/^quest-talk-[0-3]\.json$/u);
const fresh=await decodeSave(read('fresh-opening.json'));
const advised=await decodeSave(read(witness.advice_file));
const final=await decodeSave(read('quest-manual.json'));
assert.equal(read('quest-cold.json'),read('quest-manual.json'));
assert.equal(read('starter-restored.json'),read('starter-before.json'));
let {state,history}=fresh;
for(const row of advised.history.slice(1)){
 const step=await playTurn(state,row.action,{history});
 assert.deepEqual({...row,suggestions:step.entry.suggestions},step.entry);
 state=step.state; history.push(row);
}
assert.deepEqual(state,advised.state);
const last=final.history.at(-1), advanced=await playTurn(state,last.action,{history});
assert.deepEqual(advanced.state,final.state);
assert.deepEqual(advanced.entry,last);
console.log(JSON.stringify({exactAdviceRulesState:true,exactManualRulesState:true,exactCold:true,oldWorldUnchanged:true}));
