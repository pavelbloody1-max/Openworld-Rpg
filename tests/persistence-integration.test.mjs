// Central CI: exact engine validators and original save.js, no test validator substitute.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createCampaign,playTurn} from '../dist/game/session.js';
import {encodeSaveFile,decodeSaveFile,encodeSave,decodeSave} from '../dist/game/save.js';
import {validateState,validateHistory} from '../dist/game/validation.js';
import {encodePersistenceGzip} from '../dist/game/persistence-compression.js';
import {encodePersistenceGzipStrict} from '../dist/game/persistence-stream.js';
import {decodePersistenceFile} from '../dist/game/persistence-deserializer.js';
const validate=({state,history})=>{validateState(state);validateHistory(state,history);};
async function world(){let {state,entry}=await createCampaign({genre:'fantasy',name:'Пробный мир',character:{name:'Элин'},difficulty:'story',seed:42});state.id=entry.campaignId='persistence-integration';const history=[entry];for(let i=0;i<30;i++){({state,entry}=await playTurn(state,'Жду 24 часа',{history}));history.push(entry);}return {state,history};}
test('original and optimized transports cross-read a real seed-42 campaign',async()=>{const p=await world();validate(p);const expected=JSON.parse(JSON.stringify(p));const legacy=await encodeSaveFile(p.state,p.history,{compressed:true});assert.deepEqual(await decodePersistenceFile(legacy,{validate}),expected);for(const blob of [await encodePersistenceGzip(p),await encodePersistenceGzipStrict(p,{validate})])assert.deepEqual(await decodeSaveFile(blob),expected);const plain=await encodeSave(p.state,p.history);assert.deepEqual(await decodePersistenceFile(new Blob([plain]),{validate}),await decodeSave(plain));});
test('real state validation rejects corrupted relationships even with correct transport hash',async()=>{const p=await world();p.state.revision++;const file=await encodePersistenceGzip(p);await assert.rejects(decodePersistenceFile(file,{validate}));});
