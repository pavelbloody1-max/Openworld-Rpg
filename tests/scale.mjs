import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { writeSync } from 'node:fs';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
import { initialSuccession, registerAvatar } from '../dist/game/avatars.js';
import { simulateWorld } from '../dist/game/events.js';
import { ensureFamily } from '../dist/game/households.js';
import { pairKey, validateFamily } from '../dist/game/kinship.js';
import { npcRecordLimit } from '../dist/game/lifecycle.js';
import { createNPC } from '../dist/game/npc.js';
import { createCampaign, playTurn } from '../dist/game/session.js';
import { daysInYear } from '../dist/game/time.js';
import { validateState } from '../dist/game/validation.js';

const seed = 42;
const checkpointYears = [100, 300, 500];
const populations = [100, 500, 1000];
const settlements = 200;
const historicalNPCs = 2500;
const dayMinutes = 1440;
const MiB = 1024 * 1024;
const waits = Array.from({length: 7}, (_, days) => Array(days).fill('Жду 24 часа').join('. '));
const ms = value => Number(value.toFixed(3));
const mib = bytes => Number((bytes / MiB).toFixed(2));
const peakRSS = () => mib(process.resourceUsage().maxRSS * 1024);
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

async function campaign(id) {
  const {state, entry} = await createCampaign({genre: 'fantasy', name: 'Пробный мир',
    character: {name: 'Элин'}, difficulty: 'story', seed});
  state.id = entry.campaignId = id;
  return {state, entry};
}

function recordEvents(counts, events) {
  for (const {type} of events) counts[type] = (counts[type] ?? 0) + 1;
}

function worldCounts(state, events) {
  const {people = {}, households = {}, bonds = {}, unions = []} = state.family ?? {};
  const living = state.npcs.filter(npc => npc.alive).length;
  return {
    settlements: state.locations.length, living, deceased: state.npcs.length - living,
    familyPeople: Object.keys(people).length, households: Object.keys(households).length,
    bonds: Object.keys(bonds).length, unions: unions.length,
    closedUnions: unions.filter(union => union.end !== null).length,
    predecessors: state.lineage?.length ?? 0, heroAge: state.hero.age,
    totalEvents: Object.values(events).reduce((sum, count) => sum + count, 0), eventTypes: {...events}
  };
}

function timing(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  return {
    samples: samples.length,
    meanMs: ms(samples.reduce((sum, value) => sum + value, 0) / samples.length),
    p95Ms: ms(sorted[Math.ceil(.95 * sorted.length) - 1]),
    p99Ms: ms(sorted[Math.ceil(.99 * sorted.length) - 1]),
    maxMs: ms(sorted.at(-1))
  };
}

function addJournalEntry(hash, entry) {
  const json = JSON.stringify(entry);
  hash.update(json).update('\n');
  return Buffer.byteLength(json);
}

function journalDigest(history) {
  const hash = createHash('sha256');
  for (const entry of history) addJournalEntry(hash, entry);
  return hash.digest('hex');
}

async function measureIO(operation) {
  globalThis.gc?.();
  const rssBefore = mib(process.memoryUsage.rss());
  const peakBefore = peakRSS();
  const start = performance.now();
  let value;
  let error;
  try { value = await operation(); }
  catch (cause) { error = cause.message; }
  return {value, metrics: {ms: ms(performance.now() - start), rssBeforeMiB: rssBefore,
    rssAfterMiB: mib(process.memoryUsage.rss()), processHighWaterBeforeMiB: peakBefore,
    processHighWaterAfterMiB: peakRSS(), ...(error && {error})}};
}

async function archiveRoundTrip(state, history, expected, payloadBytes) {
  const {encodeSave, decodeSave, encodeSaveFile, decodeSaveFile, MAX_SAVE_BYTES} = await import('../dist/game/save.js');
  async function roundTrip(encode, decode) {
    const exported = await measureIO(encode);
    const result = {export: exported.metrics};
    if (exported.metrics.error) return result;
    const file = exported.value;
    result.bytes = typeof file === 'string' ? Buffer.byteLength(file) : file.size;
    assert.ok(result.bytes > 0);
    const imported = await measureIO(() => decode(file));
    result.import = imported.metrics;
    assert.ifError(result.import.error);
    assert.equal(digest(imported.value.state), expected.stateSha256);
    assert.equal(journalDigest(imported.value.history), expected.journalSha256);
    return result;
  }
  const json = await roundTrip(() => encodeSave(state, history), decodeSave);
  if (json.export.error) {
    assert.ok(payloadBytes > MAX_SAVE_BYTES);
    assert.match(json.export.error, /размер|слишком/i);
  }
  const gzip = await roundTrip(() => encodeSaveFile(state, history, {compressed: true}), decodeSaveFile);
  assert.ifError(gzip.export.error);
  return {payloadBytes, json, gzip};
}

async function baseline(withArchives) {
  let {state, entry} = await campaign('scale-baseline');
  assert.equal(state.succession, undefined, 'baseline mode must keep the original hero rules');
  const initialTime = state.time;
  const history = [entry];
  const hash = createHash('sha256');
  let journalBytes = addJournalEntry(hash, entry);
  const samples = [];
  const events = {};
  const checkpoints = [];
  let days = 0;
  let sampledRSS = process.memoryUsage.rss();
  let wallMs = 0;
  for (const years of checkpointYears) {
    const wallStart = performance.now();
    while (days < years * daysInYear) {
      const step = Math.min(6, years * daysInYear - days);
      const start = performance.now();
      ({state, entry} = await playTurn(state, waits[step], {history}));
      samples.push(performance.now() - start);
      days += step;
      assert.equal(state.time, initialTime + days * dayMinutes);
      assert.equal(entry.engine, 'rules');
      history.push(entry);
      journalBytes += addJournalEntry(hash, entry);
      recordEvents(events, entry.events);
      if (state.revision % 64 === 0) sampledRSS = Math.max(sampledRSS, process.memoryUsage.rss());
    }
    wallMs += performance.now() - wallStart;
    const fingerprints = {stateSha256: digest(state), journalSha256: hash.copy().digest('hex')};
    sampledRSS = Math.max(sampledRSS, process.memoryUsage.rss());
    const checkpoint = {years, days, turns: state.revision, journalEntries: history.length,
      ...worldCounts(state, events), ...timing(samples), wallMs: ms(wallMs),
      sampledRSSMiB: mib(sampledRSS), ...fingerprints};
    if (withArchives) {
      // Payload length equals the UTF-8 bytes of its static JSON keys, state and journal entries.
      const payloadBytes = Buffer.byteLength('{"state":,"history":[]}') +
        Buffer.byteLength(JSON.stringify(state)) + journalBytes + history.length - 1;
      checkpoint.archives = await archiveRoundTrip(state, history, fingerprints, payloadBytes);
    }
    checkpoints.push(checkpoint);
    process.stderr.write(`baseline ${withArchives ? 1 : 2}: ${years} years, ${state.revision} turns\n`);
  }
  return {checkpoints, peakRSSMiB: peakRSS()};
}

async function distributedCampaign(living, deceased) {
  const {state, entry} = await campaign(`scale-${living}-${deceased}`);
  const placeTemplate = state.locations[0];
  const locationId = index => `place-${index}`;
  state.locations = Array.from({length: settlements}, (_, index) => ({...placeTemplate,
    id: locationId(index), name: `Поселение ${index + 1}`,
    links: [locationId((index + settlements - 1) % settlements), locationId((index + 1) % settlements)]}));
  state.npcs = Array.from({length: living + deceased}, (_, index) => {
    const alive = index < living;
    const location = locationId(index % settlements);
    const npc = createNPC(index % 17 === 0 && alive ? 'merchant' : 'warden', index, state,
      {name: `Житель ${index + 1}`});
    return {...npc, age: alive ? 24 + index % 20 : 80 + index % 22, alive, hp: alive ? npc.hp : 0,
      location, knowledge: [{id: `home-${location}`, text: `Знает своё поселение ${location}.`}]};
  });
  const family = ensureFamily(state);
  // Closed unions make historical records participate in ordinary family lookups.
  for (let index = living; index + 1 < state.npcs.length; index += 2) {
    const [a, b] = pairKey(state.npcs[index].id, state.npcs[index + 1].id).split('|');
    family.unions.push({id: `union-${family.unions.length + 1}`, a, b, start: 1, kind: 'love', end: 1, cause: 'death'});
  }
  validateFamily(state);
  return {state, entry};
}

async function stress(living) {
  const {state} = await distributedCampaign(living, historicalNPCs);
  assert.throws(() => validateState(state), /список NPC/);
  const samples = [];
  const events = {};
  for (let day = 0; day < daysInYear; day++) {
    const from = state.time;
    state.time += dayMinutes;
    state.revision++;
    const emitted = [];
    const start = performance.now();
    simulateWorld(state, from, emitted);
    samples.push(performance.now() - start);
    recordEvents(events, emitted);
  }
  assert.equal(state.npcs.filter(npc => npc.alive).length, living);
  assert.equal(state.npcs.length, living + historicalNPCs);
  const metrics = {...worldCounts(state, events), ...timing(samples), peakRSSMiB: peakRSS()};
  process.stderr.write(`distributed: ${living} living, ${historicalNPCs} deceased, ${daysInYear} days\n`);
  return metrics;
}

async function validationBoundary() {
  let {state, entry} = await distributedCampaign(npcRecordLimit, 0);
  assert.equal(validateState(state), true);
  const overflow = structuredClone(state);
  overflow.npcs.push(createNPC('warden', overflow.npcs.length, state));
  assert.throws(() => validateState(overflow), /список NPC/);
  const generations = structuredClone(state);
  generations.succession = initialSuccession(generations);
  registerAvatar(generations);
  const generationSlots = generations.npcs.length;
  assert.equal(generationSlots, npcRecordLimit + 1);
  assert.equal(validateState(generations), true);
  generations.npcs.push(createNPC('warden', generationSlots, generations));
  assert.throws(() => validateState(generations), /список NPC/);
  const history = [entry];
  const events = {};
  const samples = [];
  for (let turn = 0; turn < daysInYear; turn++) {
    const start = performance.now();
    ({state, entry} = await playTurn(state, waits[1], {history}));
    samples.push(performance.now() - start);
    history.push(entry);
    recordEvents(events, entry.events);
  }
  assert.equal(state.npcs.length, npcRecordLimit);
  const metrics = {npcRecordLimit, generationSlots, ...worldCounts(state, events), ...timing(samples), peakRSSMiB: peakRSS()};
  process.stderr.write(`validated: ${npcRecordLimit} NPC records, ${samples.length} turns\n`);
  return metrics;
}

function runWorker(name, ...args) {
  const run = spawnSync(process.execPath, [...process.execArgv, fileURLToPath(import.meta.url),
    '--worker', name, ...args], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit']});
  if (run.error) throw run.error;
  assert.equal(run.status, 0, `${name} worker exited with ${run.signal ?? run.status}`);
  return JSON.parse(run.stdout);
}

const [mode, task, argument] = process.argv.slice(2);
if (mode === '--worker') {
  const result = task === 'stress' ? await stress(Number(argument)) :
    task === 'boundary' ? await validationBoundary() : await baseline(argument === 'archives');
  writeSync(1, JSON.stringify(result) + '\n');
} else {
  const baselineRuns = [runWorker('baseline', 'archives'), runWorker('baseline', 'repeat')];
  for (const [index, first] of baselineRuns[0].checkpoints.entries()) {
    const second = baselineRuns[1].checkpoints[index];
    assert.equal(first.stateSha256, second.stateSha256, `${first.years} years: state differs`);
    assert.equal(first.journalSha256, second.journalSha256, `${first.years} years: journal differs`);
  }
  const validation = runWorker('boundary');
  const distributed = populations.map(living => runWorker('stress', String(living)));
  console.log(JSON.stringify({environment: {node: process.version, platform: process.platform,
    arch: process.arch, cpu: cpus()[0]?.model, seed, explicitGC: typeof globalThis.gc === 'function'},
    baselineRuns, validation, distributed}, null, 2));
}
