import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {cpus,tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const mib=n=>+(n/1048576).toFixed(2);
const snap=()=>({...Object.fromEntries(Object.entries(process.memoryUsage()).map(([k,v])=>[k,mib(v)])),peakRSS:mib(process.resourceUsage().maxRSS*1024)});
const fixture=count=>({state:{id:'synthetic-world',revision:count},history:Array.from({length:count},(_,i)=>({id:`event-${i}`,time:i*1440,type:'historical',actor:`npc-${i%100}`,description:`Событие мира ${i}: `+'The settlement recorded a transaction and an agreement. '.repeat(2)}))});
// Transport reproduction of archive.js gunzipSave and save.js decode; excludes game validators equally.
async function unpack(blob,phase){
  const compressed=blob.stream().pipeThrough(new TransformStream({transform(chunk,c){for(let i=0;i<chunk.byteLength;i+=8192)c.enqueue(chunk.subarray(i,i+8192));}}));
  const reader=compressed.pipeThrough(new DecompressionStream('gzip')).getReader();
  const decoder=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});const parts=[];let total=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>128*1024*1024)throw Error('expanded limit');parts.push(decoder.decode(value,{stream:true}));}}finally{await reader.cancel();reader.releaseLock();}
  parts.push(decoder.decode());phase('decodeParts');const raw=parts.join('');phase('join');return raw;
}
async function digest(text,phase){const bytes=new TextEncoder().encode(text);phase('utf8');const hash=Buffer.from(await crypto.subtle.digest('SHA-256',bytes)).toString('hex');phase('digest');return hash;}
async function baseline(blob,phase){
  const wrapper=JSON.parse(await unpack(blob,phase));phase('parse');
  assert.equal(wrapper.format,'infinite-worlds');assert.ok([1,2,3,4,5,6].includes(wrapper.version));
  const json=JSON.stringify(wrapper.payload);phase('stringify');assert.equal(await digest(json,phase),wrapper.sha256);return wrapper.payload;
}
const [mode,arg,n]=process.argv.slice(2);
if(mode==='fixture'){
  const payload=fixture(+arg);const json=JSON.stringify(payload);const hash=createHash('sha256').update(json).digest('hex');const raw=`{"format":"infinite-worlds","version":6,"sha256":"${hash}","payload":${json}}`;await writeFile(n,gzipSync(raw));console.log(JSON.stringify({hash,expandedBytes:Buffer.byteLength(raw)}));
}else if(mode==='worker'){
  const blob=new Blob([await readFile(n)]);globalThis.gc?.();const phases={};const start=performance.now();const phase=name=>{phases[name]={ms:+(performance.now()-start).toFixed(2),...snap()};};phase('before');
  const payload=arg==='baseline'?await baseline(blob,phase):await (await import('../dist/game/persistence-deserializer.js')).decodePersistenceFile(blob,{validate:()=>{},onPhase:phase});phase('complete');
  const elapsedMs=phases.complete.ms;const peakRSS=phases.complete.peakRSS;const hash=createHash('sha256').update(JSON.stringify(payload)).digest('hex');console.log(JSON.stringify({mode:arg,elapsedMs,peakRSS,archiveBytes:blob.size,hash,phases}));
}else{
  const dir=await mkdtemp(join(tmpdir(),'iw-profile-'));const rows=[];
  function run(...args){const p=spawnSync(process.execPath,['--expose-gc',fileURLToPath(import.meta.url),...args],{encoding:'utf8'});assert.equal(p.status,0,p.stderr);return JSON.parse(p.stdout);}
  const sizes=process.argv.slice(2).map(Number);
  try{for(const count of sizes.length?sizes:[10000,100000,250000,500000]){const file=join(dir,`${count}.gz`);const f=run('fixture',String(count),file);for(const m of process.env.BASELINE_ONLY?['baseline']:['baseline','optimized']){const result=run('worker',m,file);assert.equal(result.hash,f.hash);rows.push({count,expandedBytes:f.expandedBytes,...result});}}}finally{await rm(dir,{recursive:true,force:true});}
  console.log(JSON.stringify({node:process.version,platform:process.platform,arch:process.arch,cpu:cpus()[0]?.model,rows},null,2));
}
