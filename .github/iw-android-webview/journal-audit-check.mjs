import assert from 'node:assert/strict';
import {createReadStream,readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {auditJournal,ROWS_PER_AUDIT_PAGE,MAX_AUDIT_PAGE_BYTES} from './journal-audit.mjs';

// Establish the reference independently, from exact NDJSON source bytes (UTF-8
// and LF included), not from objects returned by the snapshot loader.
async function rawPages(file,limit){
  const whole=createHash('sha256');
  const pages=[],history=[];
  let carry=Buffer.alloc(0), part=createHash('sha256'), count=0,bytes=0,total=0;
  const seal=()=>{
    pages.push({first:count-(count%ROWS_PER_AUDIT_PAGE||ROWS_PER_AUDIT_PAGE),rows:count%ROWS_PER_AUDIT_PAGE||ROWS_PER_AUDIT_PAGE,bytes,sha256:part.digest('hex')});
    part=createHash('sha256');bytes=0;
  };
  for await(const block of createReadStream(file,{end:limit-1,highWaterMark:64*1024})){
    whole.update(block);total+=block.length;
    const input=carry.length?Buffer.concat([carry,block]):block;
    let pos=0, newline;
    while ((newline=input.indexOf(10,pos))!==-1){
      part.update(input.subarray(pos,newline+1));bytes+=newline+1-pos;
      history.push(JSON.parse(input.toString('utf8',pos,newline)));
      pos=newline+1;count++;
      if(count%ROWS_PER_AUDIT_PAGE===0)seal();
    }
    carry=input.subarray(pos);
    assert.ok(carry.length<MAX_AUDIT_PAGE_BYTES,'unterminated oversized row');
  }
  assert.equal(total,limit);assert.equal(carry.length,0);
  if(count%ROWS_PER_AUDIT_PAGE)seal();
  return {reference:{rows:count,bytes:total,journalSha256:whole.digest('hex'),pages},history};
}

const dir=process.argv[2];
const original=JSON.parse(readFileSync(join(dir,'reference.json'),'utf8'));
const referenceSet=[];
for(const r of original.filter(x=>[300,500].includes(x.year))){
  const {reference,history}=await rawPages(join(dir,'journal.ndjson'),r.journalBytes);
  assert.equal(reference.journalSha256,r.journalSha256);
  assert.equal(reference.rows,r.turns+1);
  const t=performance.now();
  const result=await auditJournal(history,reference);
  const auditMs=performance.now()-t;
  const changedAt=r.year===300?0:history.length-1, originalRow=history[changedAt];
  history[changedAt]={...originalRow, fakeQaKey:'mutated'};
  await assert.rejects(auditJournal(history,reference),/audit mismatch/);
  history[changedAt]=originalRow;
  await assert.rejects(auditJournal(history.slice(1),reference),/audit shape/);
  [history[0],history[1]]=[history[1],history[0]];
  await assert.rejects(auditJournal(history,reference),/Wrong audit revision/);
  [history[0],history[1]]=[history[1],history[0]];
  const wrongPage={...reference,pages:[{...reference.pages[0],bytes:MAX_AUDIT_PAGE_BYTES+1},...reference.pages.slice(1)]};
  await assert.rejects(auditJournal(history,wrongPage),/Bad audit reference page/);
  const wrongDigest={...reference,pages:[{...reference.pages[0],sha256:'0'.repeat(64)},...reference.pages.slice(1)]};
  await assert.rejects(auditJournal(history,wrongDigest),/audit mismatch/);
  const oversized={...history[0],qaBlob:'x'.repeat(MAX_AUDIT_PAGE_BYTES+1)};
  const originalFirst=history[0];history[0]=oversized;
  await assert.rejects(auditJournal(history,reference),/canonical size limit/);
  history[0]=originalFirst;
  referenceSet.push({year:r.year,...reference});
  console.log(JSON.stringify({year:r.year,...result,auditMs,sourceSha256:reference.journalSha256,negatives:6}));
}
assert.deepEqual(referenceSet.map(r=>r.year),[300,500]);
writeFileSync(join(import.meta.dirname,'audit-page-reference.json'),JSON.stringify(referenceSet)+'\n');
