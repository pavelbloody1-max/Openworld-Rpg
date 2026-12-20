import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,writeFile,stat} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {createGunzip} from 'node:zlib';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {performance} from 'node:perf_hooks';
import {makeFixture,ROWS,WORLD_ID} from './fixture.mjs';

const [phase,mode,dir,assetDir]=process.argv.slice(2);
assert.ok(['encode','decode'].includes(phase));
assert.ok(['legacy','strict'].includes(mode));
const {createCampaign}=await import(pathToFileURL(resolve(assetDir,'game/session.js')));
const {encodeSave,encodeSaveFile,decodeSaveFile,MAX_SAVE_BYTES,MAX_EXPANDED_SAVE_BYTES}
  =await import(pathToFileURL(resolve(assetDir,'game/save.js')));
function fingerprint({state,history}){
  const h=createHash('sha256');h.update(JSON.stringify(state)+'\n');
  for(const entry of history)h.update(JSON.stringify(entry)+'\n');
  return h.digest('hex');
}
async function byteWitness(stream){
  let bytes=0;const digest=createHash('sha256');
  for await(const chunk of stream){bytes+=chunk.length;digest.update(chunk);}
  return {bytes,sha256:digest.digest('hex')};
}
if(phase==='encode'){
  const fixture=await makeFixture(createCampaign);
  const witness=fingerprint(fixture);
  await assert.rejects(encodeSave(fixture.state,fixture.history),/Размер сохранения превышает 32 МБ/);
  const t=performance.now();
  const b=await encodeSaveFile(fixture.state,fixture.history,{compressed:true,persistenceMode:mode});
  const codecMs=Math.round(performance.now()-t),rssKiB=process.resourceUsage().maxRSS;
  assert.equal(fingerprint(fixture),witness);
  const path=resolve(dir,mode+'.json.gz');
  await writeFile(path,new Uint8Array(await b.arrayBuffer()),{flag:'wx'});
  const gzip=await byteWitness(createReadStream(path));
  const expanded=await byteWitness(createReadStream(path).pipe(createGunzip()));
  assert.ok(expanded.bytes>=118_000_000&&expanded.bytes<=125_000_000,JSON.stringify(expanded));
  assert.ok(expanded.bytes>MAX_SAVE_BYTES&&expanded.bytes<=MAX_EXPANDED_SAVE_BYTES);
  assert.ok(gzip.bytes>0&&gzip.bytes<=MAX_SAVE_BYTES);
  console.log(JSON.stringify({phase,mode,rows:ROWS,rawLimitRejected:true,sourceUnchanged:true,witness,gzip,expanded,codecMs,rssKiB}));
}else{
  const producer=process.env.PRODUCER;
  assert.ok(['legacy','strict'].includes(producer));
  const report=JSON.parse(await readFile(resolve(dir,producer+'.encode.json'),'utf8'));
  const path=resolve(dir,producer+'.json.gz');
  assert.equal((await stat(path)).size,report.gzip.bytes);
  const blob=new Blob([await readFile(path)]);
  const t=performance.now();
  const result=await decodeSaveFile(blob,{persistenceMode:mode});
  const codecMs=Math.round(performance.now()-t),rssKiB=process.resourceUsage().maxRSS;
  assert.equal(result.state.id,WORLD_ID);
  assert.equal(result.state.revision,ROWS-1);
  assert.equal(result.history.length,ROWS);
  assert.equal(fingerprint(result),report.witness);
  assert.deepEqual(await byteWitness(createReadStream(path)),report.gzip);
  console.log(JSON.stringify({phase,mode,producer,rows:ROWS,exactStateAndJournal:true,sourceFileUnchanged:true,codecMs,rssKiB}));
}
