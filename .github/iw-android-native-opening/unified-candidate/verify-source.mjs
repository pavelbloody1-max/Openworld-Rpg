import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createCampaign,playTurn} from './game/session.js';
import {decodeSave,encodeSave} from './game/save.js';
const source=name=>readFileSync(new URL(name,import.meta.url),'utf8');

const app=source('./app.js'), page=source('./index.html'), manifest=source('../AndroidManifest.xml');
assert.match(app,/availableAndroidSave/u);
assert.match(app,/availableQuestAdvice\(\)/u);
assert.match(app,/availableNpcInitiative\(\)/u);
assert.match(app,/availableOpeningResident\(\)/u);
assert.match(app,/npcInitiativeTimeoutMs:20000/u);
assert.match(page,/connect-src 'none'/u);
assert.doesNotMatch(manifest,/<uses-permission\b|android:debuggable\s*=\s*"true"/u);
assert.match(source('../PortActivity.java'),/INITIATIVE_PACKET\.equals\(prompt\)/u);
assert.match(source('../PortActivity.java'),/QUEST_PACKET\.equals\(prompt\)/u);

const premise='Новый мир без выбранной модели. Утром начинается переговорная встреча.';
const {state,entry}=await createCampaign({genre:'fantasy',seed:42,authoredStart:true,
  description:premise,location:'Общие покои'});
assert.equal(entry.engine,'rules');
assert.ok(entry.story.includes(premise));
const waited=await playTurn(state,'Жду',{history:[entry]});
assert.equal(waited.entry.results[0].type,'wait');
assert.equal(waited.entry.engine,'rules');
assert.equal(waited.entry.flavor,'');
const raw=await encodeSave(waited.state,[entry,waited.entry]);
const cold=await decodeSave(raw);
assert.deepEqual(cold.state,waited.state);
assert.equal(await encodeSave(cold.state,cold.history),raw);

const segmentedAndroidPass=/\bopenLibrary\(\s*[^)]*segmentedCopy/u.test(app);
const worldSimulationAndroidPass=/\bplayTurn\([^;]+\bworldSimulation\s*[,}:]/u.test(app);
// These are wiring indicators, not release claims or substitutes for end-to-end gates.
console.log(JSON.stringify({profile:'isolated-source-not-a-release',ordinaryModelRoutes:true,
  noNetworkPermissionAndCsp:true,rulesFallbackAndExactColdCodec:true,
  segmentedLibraryConfiguredByApp:segmentedAndroidPass,worldSimulationProvidedByApp:worldSimulationAndroidPass}));
