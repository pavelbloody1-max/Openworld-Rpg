import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {spawnSync} from 'node:child_process';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';import {tmpdir,cpus} from 'node:os';import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {gzipSave,gunzipSave} from '../dist/game/archive.js';
import {encodePersistenceGzip} from '../dist/game/persistence-compression.js';
import {encodePersistenceGzipStrict} from '../dist/game/persistence-stream.js';
import {decodePersistenceFile} from '../dist/game/persistence-deserializer.js';
const count=500000,MiB=1048576,sha=x=>createHash('sha256').update(x).digest('hex');
const data=()=>({state:{id:'synthetic-world',revision:count},history:Array.from({length:count},(_,i)=>({id:`event-${i}`,time:i*1440,type:'historical',actor:`npc-${i%100}`,description:`Событие мира ${i}: `+'The settlement recorded a transaction and an agreement. '.repeat(2)}))});
const snap=()=>({...Object.fromEntries(Object.entries(process.memoryUsage()).map(([k,v])=>[k,+(v/MiB).toFixed(2)])),peakRSS:+(process.resourceUsage().maxRSS/1024).toFixed(2)});
const [mode,file]=process.argv.slice(2);
if(mode==='fixture'){const payload=data(),json=JSON.stringify(payload);await writeFile(file,gzipSync(JSON.stringify({format:'infinite-worlds',version:6,sha256:sha(json),payload})));}
else if(mode){const exp=mode.startsWith('export'),payload=exp?data():null,blob=exp?null:new Blob([await readFile(file)]);globalThis.gc?.();const before=snap(),t=performance.now();let output;
 if(mode==='export-legacy'){const json=JSON.stringify(payload),bytes=new TextEncoder().encode(json),digest=Buffer.from(await crypto.subtle.digest('SHA-256',bytes)).toString('hex');output=await gzipSave('{"format":"infinite-worlds","version":6,"sha256":"'+digest+'","payload":'+json+'}',32*MiB);}
 else if(mode==='export-first')output=await encodePersistenceGzip(payload);
 else if(mode==='export-strict')output=await encodePersistenceGzipStrict(payload,{validate:()=>{}});
 else if(mode==='import-legacy'){const wrapper=JSON.parse(await gunzipSave(blob,128*MiB));const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(wrapper.payload)))).toString('hex');assert.equal(hash,wrapper.sha256);output=wrapper.payload;}
 else if(mode==='import-strict')output=await decodePersistenceFile(blob,{validate:()=>{}});
 else throw Error('unknown mode');
 const elapsedMs=+(performance.now()-t).toFixed(2),after=snap();const wrapper=exp?JSON.parse(await gunzipSave(output,128*MiB)):null,hash=sha(JSON.stringify(exp?wrapper.payload:output));if(exp){assert.equal(hash,wrapper.sha256);assert.deepEqual(wrapper.payload,payload);}console.log(JSON.stringify({mode,count,elapsedMs,before,after,archiveBytes:exp?output.size:blob.size,hash}));
}else{const dir=await mkdtemp(join(tmpdir(),'iw-stage3-'));try{const file=join(dir,'fixture.gz'),run=(mode)=>{const p=spawnSync(process.execPath,['--expose-gc',fileURLToPath(import.meta.url),mode,file],{encoding:'utf8'});assert.equal(p.status,0,p.stderr);return p.stdout;};run('fixture');const rows=['export-legacy','export-first','export-strict','import-legacy','import-strict'].map(m=>JSON.parse(run(m)));for(const r of rows)assert.equal(r.hash,rows[0].hash);console.log(JSON.stringify({node:process.version,cpu:cpus()[0]?.model,method:'fresh separate processes, original archive.js, same fixture; controlled validation excluded equally',rows},null,2));}finally{await rm(dir,{recursive:true,force:true});}}
