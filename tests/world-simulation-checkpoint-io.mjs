// Test infrastructure only. No production save format or transaction authority.
import {createHash} from 'node:crypto';
import {readFileSync,openSync,closeSync,writeFileSync,fsyncSync,renameSync,mkdirSync,unlinkSync,statSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
export const digestText=x=>createHash('sha256').update(x).digest('hex');
const json=x=>JSON.stringify(x);
const digest=x=>digestText(json(x));
function syncDir(dir){const fd=openSync(dir,'r');try{fsyncSync(fd);}finally{closeSync(fd);}}
function atomicJson(dir,name,value){
  const target=join(dir,name),temp=target+'.tmp';
  assert.ok(!existsSync(target),'checkpoint already exists');
  const fd=openSync(temp,'wx',0o600);
  try{writeFileSync(fd,json(value)+'\n');fsyncSync(fd);}finally{closeSync(fd);}
  renameSync(temp,target);syncDir(dir);
}
function journalBytes(dir){return readFileSync(join(dir,'journal.ndjson'));}
export function readJournal(dir){
  const bytes=journalBytes(dir),text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  assert.ok(text.endsWith('\n'),'journal has incomplete last entry');
  const history=text.slice(0,-1).split('\n').map(line=>JSON.parse(line));
  assert.ok(history.length>0,'empty history');
  return {history,bytes:bytes.length,sha256:digestText(bytes)};
}
export function readCheckpoint(dir,year,config){
  assert.ok(Number.isInteger(year)&&year>0&&year<=500,'invalid checkpoint year');
  const envelope=JSON.parse(readFileSync(join(dir,`checkpoint-${year}.json`),'utf8'));
  assert.equal(envelope.version,1);assert.equal(digest(envelope.payload),envelope.sha256,'checkpoint digest mismatch');
  const p=envelope.payload;
  assert.deepEqual(p.config,config,'campaign configuration/source mismatch');
  assert.equal(p.year,year,'checkpoint year mismatch');
  assert.equal(p.results.at(-1)?.year,year,'missing checkpoint result');
  const j=readJournal(dir);
  assert.equal(j.sha256,p.journalSha256,'journal digest mismatch (including extra tail)');
  assert.equal(j.bytes,p.journalBytes,'journal byte count mismatch');
  assert.equal(j.history.length,p.state.revision+1,'journal revision count mismatch');
  assert.equal(j.history.at(-1)?.revision,p.state.revision,'last journal revision mismatch');
  assert.equal(j.history.at(-1)?.time,p.state.time,'last journal time mismatch');
  return {resume:p,history:j.history};
}
export function openCampaignJournal(dir,{resumeYear=null,config}={}){
  // New runs require a fresh directory; resume requires an existing checkpoint.
  if(resumeYear===null)mkdirSync(dir,{recursive:false});
  const lock=join(dir,'.run-lock');const lockfd=openSync(lock,'wx',0o600);closeSync(lockfd);
  let fd,closed=false;
  try{
    const loaded=resumeYear===null?null:readCheckpoint(dir,resumeYear,config);
    fd=openSync(join(dir,'journal.ndjson'),resumeYear===null?'wx':'a',0o600);
    let lastRevision=loaded?.resume.state.revision??-1;
    let lastTime=loaded?.resume.state.time??-1;
    let byteCount=loaded?.resume.journalBytes??0;
    const hash=createHash('sha256');
    if(loaded){const bytes=journalBytes(dir);hash.update(bytes);assert.equal(hash.copy().digest('hex'),loaded.resume.journalSha256);}
    return {
      loaded,
      append(entry){
        assert.ok(!closed,'journal closed');
        assert.equal(entry.revision,lastRevision+1,'nonsequential journal revision');
        assert.ok(Number.isSafeInteger(entry.time)&&entry.time>=lastTime,'nonmonotonic journal time');
        assert.equal(entry.campaignId,config.campaignId,'wrong campaign');
        const line=Buffer.from(json(entry)+'\n');writeFileSync(fd,line);hash.update(line);byteCount+=line.length;
        lastRevision=entry.revision;lastTime=entry.time;
      },
      checkpoint(payload){
        assert.ok(!closed,'journal closed');
        assert.deepEqual(payload.config,config);assert.equal(payload.state.revision,lastRevision);assert.equal(payload.state.time,lastTime);
        assert.equal(payload.results.at(-1)?.year,payload.year);
        fsyncSync(fd);
        const sha256=hash.copy().digest('hex');
        assert.equal(payload.results.at(-1).journalSha256,sha256,'runner and disk journal hash differ');
        assert.equal(statSync(join(dir,'journal.ndjson')).size,byteCount);
        const full={...payload,results:payload.results.map((r,i)=>i===payload.results.length-1?{...r,journalBytes:byteCount}:r),journalSha256:sha256,journalBytes:byteCount};
        atomicJson(dir,`checkpoint-${payload.year}.json`,{version:1,payload:full,sha256:digest(full)});
        return {journalSha256:sha256,journalBytes:byteCount};
      },
      close(){if(closed)return;closed=true;try{fsyncSync(fd);}finally{try{closeSync(fd);}finally{unlinkSync(lock);syncDir(dir);}}}
    };
  }catch(e){if(fd!==undefined)closeSync(fd);unlinkSync(lock);throw e;}
}
