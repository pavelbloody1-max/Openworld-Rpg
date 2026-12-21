import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as file} from 'node:fs';
import {createCampaign,playTurn} from './game/session.js';
import {decodeSaveFile,encodeSaveFile,encodeSave} from './game/save.js';
import {gzipSave} from './game/archive.js';
const app=file(new URL('./app.js',import.meta.url),'utf8');
test('strict is wired only at existing file import and compressed export; IndexedDB stays legacy',()=>{
 assert.match(app,/encodeSaveFile\(loaded\.state,loaded\.history,\{compressed:true,persistenceMode:'strict'\}\)/u);
 assert.match(app,/library\.importCopy\(await decodeSaveFile\(file,\{persistenceMode:'strict'\}\)\)/u);
 assert.match(app,/library=await openLibrary\(\);/u);
 assert.match(app,/encodeSave\(loaded\.state,loaded\.history\)/u);
});
test('historical wrapper versions and malformed copies through the same file codec',async()=>{
 const {state,entry}=await createCampaign({genre:'fantasy',seed:43,authoredStart:true,
 description:'Персонаж: Мира Ларен | генерал',generations:true});
 const moved=await playTurn(state,'Жду',{history:[entry]});
 const expected={state:moved.state,history:[entry,moved.entry]};
 const original=await encodeSave(expected.state,expected.history);
 for(let version=1;version<=6;version++){
  const wrapper={...JSON.parse(original),version};
  const text=JSON.stringify(wrapper);
  const bytes=new Blob([text]);
  const compressed=await gzipSave(text,32*1024*1024);
  for(const copy of [bytes,compressed])
   assert.deepEqual(await decodeSaveFile(copy,{persistenceMode:'strict'}),expected);
 }
 const zipped=await encodeSaveFile(expected.state,expected.history,{compressed:true,persistenceMode:'strict'});
 assert.deepEqual(await decodeSaveFile(zipped),expected);
 const invalid=JSON.parse(original);invalid.payload.state.world.name+='!';
 const bad=await gzipSave(JSON.stringify(invalid),32*1024*1024);
 await assert.rejects(decodeSaveFile(bad,{persistenceMode:'strict'}),/integrity check failed/u);
 const truncated=zipped.slice(0,zipped.size-12);
 await assert.rejects(decodeSaveFile(truncated,{persistenceMode:'strict'}));
 assert.equal(await encodeSave(expected.state,expected.history),original);
});
