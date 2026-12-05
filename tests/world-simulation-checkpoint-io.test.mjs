import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync,appendFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {openCampaignJournal,readCheckpoint,digestText} from './world-simulation-checkpoint-io.mjs';
const config={campaignId:'world-simulation-scale',years:500,seed:42};
const line=(revision)=>({campaignId:config.campaignId,revision,time:revision*1440,events:[]});
const input=(year,revision,history)=>({config,year,state:{id:config.campaignId,revision,time:revision*1440},archive:{records:[]},data:{events:{}},results:[{year,journalSha256:digestText(history.map(e=>JSON.stringify(e)+'\n').join(''))}],samples:[],counts:{},diagnostics:{}});
function fixture(t){const root=mkdtempSync(join(tmpdir(),'ws-checkpoint-'));t.after(()=>rmSync(root,{recursive:true,force:true}));return join(root,'run');}
function initial(dir){const journal=openCampaignJournal(dir,{config});try{journal.append(line(0));journal.append(line(1));journal.checkpoint(input(300,1,[line(0),line(1)]));}finally{journal.close();}}
test('new native process restores verified journal then appends without reapplying earlier entries',t=>{
  const dir=fixture(t),module=new URL('./world-simulation-checkpoint-io.mjs',import.meta.url).href;
  const code=`import {openCampaignJournal,digestText} from ${JSON.stringify(module)};const config=JSON.parse(process.argv[2]),dir=process.argv[1];const j=openCampaignJournal(dir,{config,resumeYear:300});try{const p=j.loaded.resume,history=j.loaded.history;const e={campaignId:config.campaignId,revision:2,time:2880,events:[]};j.append(e);p.year=500;p.state.revision=2;p.state.time=2880;p.results.push({year:500,journalSha256:digestText([...history,e].map(x=>JSON.stringify(x)+'\\n').join(''))});j.checkpoint(p);console.log(process.pid);}finally{j.close();}`;
  initial(dir);const child=spawnSync(process.execPath,['--input-type=module','-e',code,'--',dir,JSON.stringify(config)],{encoding:'utf8'});
  assert.equal(child.status,0,child.stderr);assert.notEqual(Number(child.stdout),process.pid);
  const r=readCheckpoint(dir,500,config);assert.deepEqual(r.history,[line(0),line(1),line(2)]);assert.equal(r.resume.state.revision,2);
});
test('reject tampered snapshot',t=>{const dir=fixture(t);initial(dir);const p=join(dir,'checkpoint-300.json'),x=JSON.parse(readFileSync(p));x.payload.state.revision=9;writeFileSync(p,JSON.stringify(x));assert.throws(()=>readCheckpoint(dir,300,config),/digest mismatch/);});
test('reject tampered journal or extra complete tail',t=>{const dir=fixture(t);initial(dir);appendFileSync(join(dir,'journal.ndjson'),JSON.stringify(line(2))+'\n');assert.throws(()=>readCheckpoint(dir,300,config),/journal digest mismatch/);});
test('reject partial last journal line',t=>{const dir=fixture(t);initial(dir);appendFileSync(join(dir,'journal.ndjson'),'{');assert.throws(()=>readCheckpoint(dir,300,config),/incomplete last entry/);});
test('reject mismatched source/run configuration',t=>{const dir=fixture(t);initial(dir);assert.throws(()=>readCheckpoint(dir,300,{...config,seed:43}),/configuration/);});
test('reject repeated and skipped revisions before write',t=>{const dir=fixture(t);const j=openCampaignJournal(dir,{config});try{j.append(line(0));assert.throws(()=>j.append(line(0)),/revision/);assert.throws(()=>j.append(line(2)),/revision/);j.append(line(1));j.checkpoint(input(300,1,[line(0),line(1)]));}finally{j.close();}assert.equal(readCheckpoint(dir,300,config).history.length,2);});
test('checkpoint rejects runner hash mismatch',t=>{const dir=fixture(t);const j=openCampaignJournal(dir,{config});try{j.append(line(0));const p=input(300,0,[line(0)]);p.results[0].journalSha256='bad';assert.throws(()=>j.checkpoint(p),/hash differ/);}finally{j.close();}});
test('no overwriting existing run or concurrent append',t=>{const dir=fixture(t);initial(dir);assert.throws(()=>openCampaignJournal(dir,{config}),/EEXIST/);const j=openCampaignJournal(dir,{config,resumeYear:300});try{assert.throws(()=>openCampaignJournal(dir,{config,resumeYear:300}),/EEXIST/);}finally{j.close();}});
