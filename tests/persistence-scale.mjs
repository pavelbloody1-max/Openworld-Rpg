// Isolated transport benchmark, not a game simulation. Same payload and Node runtime.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { encodePersistenceGzip } from '../dist/game/persistence-compression.js';
import { encodePersistenceGzipStrict } from '../dist/game/persistence-stream.js';
const mib = n => +(n/1048576).toFixed(2);
const snapshot = () => ({...Object.fromEntries(Object.entries(process.memoryUsage()).map(([k,v])=>[k,mib(v)])),peakRSS:mib(process.resourceUsage().maxRSS*1024)});
const encoder=new TextEncoder();
const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');
// Transport-only reproduction of save.js encode + archive.js gzipSave at c0f1f8e.
// Game validators are excluded equally from both paths.
async function baselineEncode(state,history,phases){
  const json=JSON.stringify({state,history}); phases.stringify=snapshot();
  if(json.length>128*1024*1024)throw Error('expanded limit');
  const bytes=encoder.encode(json); phases.utf8=snapshot();
  const prefix=JSON.stringify({format:'infinite-worlds',version:6,sha256:'0'.repeat(64)}).slice(0,-1)+',"payload":';
  if(bytes.byteLength+prefix.length+1>128*1024*1024)throw Error('expanded limit');
  const hash=await digest(bytes); phases.digest=snapshot();
  return prefix.replace('0'.repeat(64),hash)+json+'}';
}
async function baseline(payload,phases){
  const text=await baselineEncode(payload.state,payload.history,phases); phases.wrapper=snapshot();
  const stream=new Blob([text]).stream().pipeThrough(new CompressionStream('gzip')); phases.blob=snapshot();
  const chunks=[]; let total=0;
  for await(const chunk of stream){total+=chunk.byteLength;if(total>32*1024*1024)throw Error('compressed limit');chunks.push(chunk);}
  return new Blob(chunks,{type:'application/gzip'});
}
if(process.argv[2]==='worker'){
  const mode=process.argv[3],count=Number(process.argv[4]);
  const payload={state:{id:'synthetic-world',revision:count},history:Array.from({length:count},(_,i)=>({id:`event-${i}`,time:i*1440,type:'historical',actor:`npc-${i%100}`,description:`Событие мира ${i}: `+'The settlement recorded a transaction and an agreement. '.repeat(2)}))};
  globalThis.gc?.();const phases={before:snapshot()};const start=performance.now();
  const archive=await (mode==='baseline'?baseline(payload,phases):mode==='optimized'?encodePersistenceGzip(payload):encodePersistenceGzipStrict(payload,{validate:()=>{},onPhase:name=>{if(name!=='chunk')phases[name]=snapshot();}}));
  const elapsedMs=+(performance.now()-start).toFixed(2);phases.after=snapshot();
  // Verification happens after capturing export peak; never included in the export metric.
  const plain=gunzipSync(Buffer.from(await archive.arrayBuffer()));const envelope=JSON.parse(plain.toString('utf8'));
  const hash=createHash('sha256').update(JSON.stringify(envelope.payload)).digest('hex');
  assert.equal(hash,envelope.sha256);assert.deepEqual(envelope.payload,payload);
  console.log(JSON.stringify({mode,count,elapsedMs,archiveBytes:archive.size,expandedBytes:plain.length,hash,phases}));
}else{
  const sizes=process.argv.slice(2).map(Number);const rows=[];
  for(const count of sizes.length?sizes:[10000,100000,250000,500000]){
    const pair=[];for(const mode of ['baseline','optimized','strict']){
      const p=spawnSync(process.execPath,['--expose-gc',fileURLToPath(import.meta.url),'worker',mode,String(count)],{encoding:'utf8'});
      assert.equal(p.status,0,p.stderr);pair.push(JSON.parse(p.stdout));
    }
    for(const row of pair.slice(1)){assert.equal(pair[0].hash,row.hash);assert.equal(pair[0].expandedBytes,row.expandedBytes);}rows.push(...pair);
  }
  console.log(JSON.stringify({node:process.version,platform:process.platform,arch:process.arch,cpu:cpus()[0]?.model,rows},null,2));
}
