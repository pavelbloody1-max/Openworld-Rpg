import {createSegmentStore} from '../dist/game/persistence-storage.js';
import {readFile,writeFile,mkdir,mkdtemp,rename,access,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir,cpus} from 'node:os';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
const campaign='scale-world',chunks=60,recordsPerChunk=2000;
const text='История: '+'x'.repeat(1980);
const make=(segment,i)=>({id:`event-${segment*recordsPerChunk+i}`,text});
// Single-writer test-only filesystem adapter; rename is not a power-loss durability guarantee.
function diskBackend(dir){const path=(c,h)=>join(dir,c+'-'+h+'.json');const indexPath=join(dir,'head.json');
  async function index(){try{return JSON.parse(await readFile(indexPath,'utf8'));}catch(e){if(e.code==='ENOENT')return null;throw e;}}
  return {async putChunk(c,h,b){try{await writeFile(path(c,h),b,{flag:'wx'});}catch(e){if(e.code!=='EEXIST')throw e;}},async getChunk(c,h){return new Uint8Array(await readFile(path(c,h)));},async getHead(c){const x=await index();return x?.current.manifest.campaignId===c?{current:x.current,previous:x.previous}:null;},async lookup(c,t){const x=await index();return x?.current.manifest.campaignId===c&&x.current.manifest.transactionId===t?x.current:null;},async commit(record){const x=await index(),m=record.manifest;if((x?.current.manifest.revision??null)!==m.expectedRevision)throw Error('revision conflict');for(const c of m.components)for(const s of c.segments)await access(path(m.campaignId,s.sha256));await writeFile(indexPath+'.tmp',JSON.stringify({current:record,previous:x?.current??null}));await rename(indexPath+'.tmp',indexPath);return record;}};}
const [mode,dir]=process.argv.slice(2);
const peak=()=>+(process.resourceUsage().maxRSS/1024).toFixed(2);
if(mode==='write'||mode==='read'){
  const store=createSegmentStore(diskBackend(dir));const start=performance.now();let record,count=0;
  if(mode==='write'){
    async function* segments(){for(let s=0;s<chunks;s++)yield Array.from({length:recordsPerChunk},(_,i)=>make(s,i));}
    record=await store.save({campaignId:campaign,transactionId:'checkpoint-0',expectedRevision:null,revision:0,components:[{name:'history',version:1,segments:segments()}]});count=chunks*recordsPerChunk;
  }else{record=await store.checkpoint(campaign);assert.ok(record);let segment=0;for await(const entries of store.readComponent(record,'history')){assert.equal(entries.length,recordsPerChunk);for(let i=0;i<entries.length;i++)assert.deepEqual(entries[i],make(segment,i));count+=entries.length;segment++;}assert.equal(segment,chunks);assert.deepEqual(await store.lookup(campaign,'checkpoint-0'),record);}
  assert.ok(record.manifest.totalBytes>235146468);console.log(JSON.stringify({mode,count,totalBytes:record.manifest.totalBytes,sha256:record.sha256,peakRSSMiB:peak(),elapsedMs:+(performance.now()-start).toFixed(2)}));
}else{
  const dir=await mkdtemp(join(tmpdir(),'iw-segments-'));try{const rows=[];for(const m of ['write','read']){const p=spawnSync(process.execPath,['--expose-gc',fileURLToPath(import.meta.url),m,dir],{encoding:'utf8'});assert.equal(p.status,0,p.stderr);rows.push(JSON.parse(p.stdout));}assert.equal(rows[0].sha256,rows[1].sha256);assert.equal(rows[0].totalBytes,rows[1].totalBytes);assert.equal(rows[0].count,rows[1].count);console.log(JSON.stringify({node:process.version,cpu:cpus()[0]?.model,rows},null,2));}finally{await rm(dir,{recursive:true,force:true});}
}
