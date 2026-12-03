// Central CI only: uses real game engine, seed 42, baseline hero mode, max 500 years.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir,cpus} from 'node:os';
import {createCampaign,playTurn} from '../dist/game/session.js';
import {daysInYear} from '../dist/game/time.js';
import {encodeSaveFile,decodeSaveFile} from '../dist/game/save.js';
import {validateState,validateHistory} from '../dist/game/validation.js';
import {encodePersistenceGzipStrict} from '../dist/game/persistence-stream.js';
import {decodePersistenceFile} from '../dist/game/persistence-deserializer.js';
const years=[100,300,500],dayMinutes=1440,waits=Array.from({length:7},(_,n)=>Array(n).fill('Жду 24 часа').join('. '));
const validate=({state,history})=>{validateState(state);validateHistory(state,history);};
const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
function fingerprint({state,history}){const j=createHash('sha256');for(const entry of history)j.update(JSON.stringify(entry)).update('\n');return {stateSha256:sha(state),journalSha256:j.digest('hex'),turns:state.revision,events:history.reduce((n,x)=>n+x.events.length,0)};}
const snapshot=()=>({rssMiB:process.memoryUsage.rss()/1048576,heapMiB:process.memoryUsage().heapUsed/1048576,peakRSSMiB:process.resourceUsage().maxRSS/1024});
async function measure(operation){globalThis.gc?.();const before=snapshot(),start=performance.now(),value=await operation();return {value,metrics:{before,after:snapshot(),ms:performance.now()-start}};}
async function start(){const {state,entry}=await createCampaign({genre:'fantasy',name:'Пробный мир',character:{name:'Элин'},difficulty:'story',seed:42});state.id=entry.campaignId='scale-baseline';assert.equal(state.succession,undefined);return {state,history:[entry]};}
async function advance(snapshot,year){let {state,history}=snapshot;const initial=history[0].time;let days=(state.time-initial)/dayMinutes;assert.ok(Number.isInteger(days)&&days<=year*daysInYear);while(days<year*daysInYear){const step=Math.min(6,year*daysInYear-days);const next=await playTurn(state,waits[step],{history});state=next.state;history.push(next.entry);days+=step;assert.equal(state.time,initial+days*dayMinutes);assert.equal(next.entry.engine,'rules');}return {state,history};}
const decode=(mode,blob)=>mode==='baseline'?decodeSaveFile(blob):decodePersistenceFile(blob,{validate});
const encode=(mode,p)=>mode==='baseline'?encodeSaveFile(p.state,p.history,{compressed:true}):encodePersistenceGzipStrict(p,{validate});
const [task,mode,target,prior,out]=process.argv.slice(2);
if(task==='control'){
  let p=await start();const checkpoints=[];for(const y of years){p=await advance(p,y);checkpoints.push({year:y,...fingerprint(p)});}console.log(JSON.stringify(checkpoints));
}else if(task==='interval'){
  const y=Number(target);assert.ok(years.includes(y));let p,priorImport=null;if(prior==='-')p=await start();else{const loaded=await measure(async()=>decode(mode,new Blob([await readFile(prior)])));p=loaded.value;priorImport=loaded.metrics;}
  p=await advance(p,y);const fp=fingerprint(p);const saved=await measure(()=>encode(mode,p));await writeFile(out,new Uint8Array(await saved.value.arrayBuffer()));console.log(JSON.stringify({year:y,mode,...fp,bytes:saved.value.size,export:saved.metrics,priorImport}));
}else if(task==='verify'){
  const result=await measure(async()=>decode(mode,new Blob([await readFile(target)])));console.log(JSON.stringify({...fingerprint(result.value),import:result.metrics}));
}else{
  const dir=await mkdtemp(join(tmpdir(),'iw-world-persistence-'));function run(...args){const p=spawnSync(process.execPath,['--expose-gc',fileURLToPath(import.meta.url),...args],{encoding:'utf8'});assert.equal(p.status,0,p.stderr);return JSON.parse(p.stdout);}
  try{const control=run('control'),runs=[];for(const m of ['baseline','strict']){let previous='-';for(const y of years){const file=join(dir,`${m}-${y}.gz`),row=run('interval',m,String(y),previous,file),verified=run('verify',m,file),expected=control.find(x=>x.year===y);for(const field of ['stateSha256','journalSha256','turns','events']){assert.equal(row[field],expected[field]);assert.equal(verified[field],expected[field]);}runs.push({...row,import:verified.import});previous=file;}}
    console.log(JSON.stringify({node:process.version,cpu:cpus()[0]?.model,control,runs,method:'fresh process per interval and independent import; not cumulative baseline CI worker'},null,2));
  }finally{await rm(dir,{recursive:true,force:true});}
}
