import {archiveTrial} from './atomic-prototype.mjs';
import {openPersistenceIndexedDB} from './dist/game/persistence-storage.js';
import {canonicalPersistenceBytes} from './dist/game/persistence-serializer.js';
import {auditJournal} from './journal-audit.mjs';

export const databaseName = year => {
  if (year !== 300 && year !== 500) throw Error('Unsupported QA horizon');
  return 'iw-segments-experiment-webview-qa-' + year;
};
async function sha(record){
  const bytes=canonicalPersistenceBytes(record,{maxBytes:4*1024*1024,rejectCredentials:true});
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
}
// Emit only aggregate numbers; callback must be synchronous and must not retain
// objects from the snapshot. No login, bridge or game state is exposed by this module.
export async function profileReopen(before, reference, {factory, report=()=>{}}={}){
  const {year,id,root,bytes,segments,expected}=before;
  if (reference.year!==year||reference.journalSha256!==expected.history||reference.rows!==before.rows)
    throw Error('Wrong audit provenance');
  const t=performance.now();
  report({phase:'open-start',year});
  const db=await openPersistenceIndexedDB(databaseName(year),factory);
  try{
    report({phase:'open-done',year,ms:performance.now()-t});
    let chunkReads=0,chunkBytes=0;
    const measured={...db,async getChunk(...args){
      const chunk=await db.getChunk(...args);
      chunkReads++;
      chunkBytes+=chunk?.byteLength??0;
      return chunk;
    }};
    const start=performance.now();
    const loaded=await archiveTrial(measured).load(id);
    const loadMs=performance.now()-start;
    const {head,snapshot}=loaded;
    if (head.sha256!==root||head.manifest.revision!==0||head.manifest.totalBytes!==bytes||
        snapshot.history.length!==before.rows||chunkReads!==segments||chunkBytes!==bytes) throw Error('Reopened manifest mismatch');
    report({phase:'load-done',year,ms:loadMs,chunkReads,chunkBytes});
    const auditStart=performance.now();
    const journal=await auditJournal(snapshot.history,reference);
    const actual={state:await sha(snapshot.state),history:reference.journalSha256,archive:await sha(snapshot.archive),authority:await sha(snapshot.data)};
    if (!Object.keys(actual).every(key=>actual[key]===expected[key])) throw Error('Reopened component SHA mismatch');
    const outcome={phase:'audit-done',year,ms:performance.now()-auditStart,maxDigestBytes:journal.maxDigestBytes,hashes:actual};
    report(outcome);
    return outcome;
  }finally{db.close();}
}
