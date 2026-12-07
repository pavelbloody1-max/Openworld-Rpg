import {archiveTrial} from './atomic-prototype.mjs';
import {openPersistenceIndexedDB} from './dist/game/persistence-storage.js';
import {canonicalPersistenceBytes} from './dist/game/persistence-serializer.js';
const encode=new TextEncoder(), checkedYear=y=>{if(![300,500].includes(y))throw Error('Bad horizon');};
const sha=async data=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),b=>b.toString(16).padStart(2,'0')).join('');
const insist=(valid,label)=>{if(!valid)throw Error(label);};
const sameSHA=(x,y)=>['state','history','archive','authority'].every(k=>x[k]===y[k]);
const memory=()=>performance.memory?.usedJSHeapSize??null;
export async function readSeed(origin,year){
 checkedYear(year);
 const get=async name=>{const r=await fetch(new URL('/input/'+name,origin),{cache:'no-store'});insist(r.ok,'missing '+name);return r;};
 const expected=(await (await get('reference.json')).json()).find(x=>x.year===year);
 const env=await (await get('checkpoint-'+year+'.json')).json(),p=env.payload;
 insist(expected&&env.version===1&&p.year===year&&p.state.time-p.start===expected.days*1440&&
   p.state.revision===expected.turns&&p.config.gitHead==='6720accd639d3faa7e33de0c3c47fc4e3a8ef8ae','wrong fixture identity or horizon');
 insist(await sha(encode.encode(JSON.stringify(p)))===env.sha256,'bad checkpoint envelope');
 let journal=await (await get('journal-'+year+'.ndjson')).arrayBuffer();
 insist(journal.byteLength===expected.journalBytes&&journal.byteLength===p.journalBytes,'wrong journal prefix length');
 const checks={state:expected.stateSha256,history:expected.journalSha256,archive:expected.archiveSha256,authority:expected.evidenceSha256};
 insist(await sha(journal)===checks.history&&checks.history===p.journalSha256,'journal source SHA mismatch');
 const text=new TextDecoder('utf-8',{fatal:true}).decode(journal);journal=null;
 insist(text.endsWith('\n'),'incomplete journal');
 const history=text.slice(0,-1).split('\n').map(l=>JSON.parse(l));
 insist(history.length===p.state.revision+1&&history.at(-1)?.time===p.state.time,'bad journal revision/time');
 const seed={state:p.state,history,archive:p.archive,data:p.data};
 const actual=await fingerprints(seed);
 insist(sameSHA(actual,checks),'source components do not match compiled simulation');
 return {seed,checks};
}
export async function fingerprints({state,history,archive,data}){
 const canonical=x=>canonicalPersistenceBytes(x,{rejectCredentials:true});
 const parts=[];
 const lf=new Uint8Array([10]);
 for(const row of history)parts.push(canonical(row),lf);
 const historyHash=await sha(await new Blob(parts).arrayBuffer());
 return {state:await sha(canonical(state)),history:historyHash,archive:await sha(canonical(archive)),authority:await sha(canonical(data))};
}
const native=()=>insist(isSecureContext&&typeof IDBFactory==='function'&&indexedDB instanceof IDBFactory&&crypto.subtle,'native IndexedDB unavailable');
export const dbName=year=>'iw-segments-experiment-four-components-'+year;
export async function populate(year){
 native();
 const {seed,checks}=await readSeed(location.origin,year);
 let t=performance.now();
 const db=await openPersistenceIndexedDB(dbName(year));
 const openMs=performance.now()-t;
 try{
  const trial=archiveTrial(db);
  insist(!(await trial.store.checkpoint(seed.state.id)),'database already used');
  t=performance.now();
  const head=await trial.commit(seed,{expectedPhysicalRevision:null,transactionId:'native-long-'+year});
  return {year,id:seed.state.id,root:head.sha256,bytes:head.manifest.totalBytes,rows:seed.history.length,expected:checks,
    segments:head.manifest.components.reduce((n,x)=>n+x.segments.length,0),openMs,commitMs:performance.now()-t,memory:memory()};
 }finally{db.close();}
}
export async function reopen(year,before){
 native();checkedYear(year);
 const t=performance.now(),db=await openPersistenceIndexedDB(dbName(year)),openMs=performance.now()-t;
 const stats={chunkReads:0,chunkLatencySumMs:0,chunkBytes:0,manifestReads:0,manifestLatencySumMs:0};
 try{
  const instrumented={...db,
    async getHead(...a){const t=performance.now();try{return await db.getHead(...a);}finally{stats.manifestReads++;stats.manifestLatencySumMs+=performance.now()-t;}},
    async getChunk(...a){const t=performance.now();try{const x=await db.getChunk(...a);stats.chunkBytes+=x?.byteLength??0;return x;}
      finally{stats.chunkReads++;stats.chunkLatencySumMs+=performance.now()-t;}}
  };
  const trial=archiveTrial(instrumented),start=performance.now(),loaded=await trial.load(before.id),loadMs=performance.now()-start;
  insist(loaded.head.sha256===before.root&&loaded.head.manifest.revision===0&&loaded.head.manifest.totalBytes===before.bytes&&
    loaded.snapshot.history.length===before.rows&&stats.chunkReads===before.segments&&stats.chunkBytes===before.bytes,'reopen head mismatch');
  const actual=await fingerprints(loaded.snapshot);
  insist(sameSHA(actual,before.expected),'reopened component SHA mismatch');
  return {loadMs,openMs,sha:actual,memory:memory(),...stats};
 }finally{db.close();}
}
