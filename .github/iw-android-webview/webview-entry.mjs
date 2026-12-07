import {archiveTrial} from './atomic-prototype.mjs';
import {openPersistenceIndexedDB} from './dist/game/persistence-storage.js';
import {auditJournal} from './journal-audit.mjs';
import {databaseName,profileReopen} from './profile-reopen.mjs';
const APP = 'https://appassets.androidplatform.net';
const KEY = 'iw-native-webview-diagnostics-v1';
const status = document.getElementById('qa-status');
const send = item => {
  status.textContent = item.phase + (item.year ? ' · ' + item.year : '');
  console.info('IW_WEBVIEW_QA ' + JSON.stringify(item));
};
const demand=(v,m)=>{if(!v)throw Error(m);};
async function get(name){
  const res=await fetch(new URL('/qa-input/'+name,APP),{cache:'no-store'});
  demand(res.ok,'Missing QA input');
  return res;
}
async function seedFromAsset(year,ref,reference){
  const {version,sha256,payload:p}=await (await get('checkpoint-'+year+'.json')).json();
  const encoded=new TextEncoder().encode(JSON.stringify(p));
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoded)),x=>x.toString(16).padStart(2,'0')).join('');
  demand(version===1&&hash===sha256&&p.year===year&&p.state.revision===ref.turns&&p.state.time-p.start===ref.days*1440&&
    p.journalBytes===ref.journalBytes&&p.journalSha256===ref.journalSha256&&
    p.config.gitHead==='6720accd639d3faa7e33de0c3c47fc4e3a8ef8ae','Wrong snapshot identity');
  const body=(await get('journal-'+year+'.iwqa')).body;
  demand(body,'Missing data stream');
  const decoder=new TextDecoder('utf-8',{fatal:true}),reader=body.getReader(),history=[];
  let tail='',size=0;
  try{
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      size+=value.byteLength;demand(size<=ref.journalBytes,'Unexpected asset length');
      const text=tail+decoder.decode(value,{stream:true});
      let start=0,end;
      while((end=text.indexOf('\n',start))!==-1){
        const row=JSON.parse(text.slice(start,end));
        demand(row.revision===history.length&&row.campaignId===p.state.id&&history.length<reference.rows,'Wrong journal sequence');
        history.push(row);start=end+1;
      }
      tail=text.slice(start);
      demand(tail.length<=1024*1024,'Journal row exceeds test cap');
    }
    tail+=decoder.decode();
  }finally{reader.releaseLock();}
  demand(size===p.journalBytes&&tail===''&&history.at(-1)?.time===p.state.time,'Incomplete journal fixture');
  await auditJournal(history,reference);
  return {state:p.state,history,archive:p.archive,data:p.data};
}
async function main(){
  demand(location.origin===APP&&isSecureContext&&typeof IDBFactory==='function'&&indexedDB instanceof IDBFactory,
    'Wrong origin or native IndexedDB unavailable');
  const prior=JSON.parse(localStorage.getItem(KEY)??'null');
  demand(prior===null||[300,500].includes(prior.year)&&['seeded','verified'].includes(prior.phase),'Bad QA phase marker');
  if (prior?.phase==='verified'&&prior.year===500){send({phase:'complete'});return;}
  const year=prior?.phase==='seeded'?prior.year:prior?.year===300?500:300;
  const ref=(await (await get('reference.json')).json()).find(x=>x.year===year);
  const reference=(await (await get('audit-page-reference.json')).json()).find(x=>x.year===year);
  demand(ref&&reference&&ref.journalSha256===reference.journalSha256,'Missing independent references');
  if(prior?.phase==='seeded'){
    // Native harness must force-stop and check a new app PID between phases.
    await profileReopen(prior.before,reference,{report:send});
    localStorage.setItem(KEY,JSON.stringify({phase:'verified',year}));
    send({phase:'verified',year});
    return;
  }
  send({phase:'seed-start',year});
  const seed=await seedFromAsset(year,ref,reference);
  const db=await openPersistenceIndexedDB(databaseName(year));
  let head;
  try{
    const trial=archiveTrial(db);
    demand(!(await trial.store.checkpoint(seed.state.id)),'Refusing to overwrite an existing QA snapshot');
    head=await trial.commit(seed,{expectedPhysicalRevision:null,transactionId:'android-webview-seed-'+year});
  }finally{db.close();}
  const before={year,id:seed.state.id,root:head.sha256,bytes:head.manifest.totalBytes,rows:ref.turns+1,
    segments:head.manifest.components.reduce((n,x)=>n+x.segments.length,0),
    expected:{state:ref.stateSha256,history:ref.journalSha256,archive:ref.archiveSha256,authority:ref.evidenceSha256}};
  localStorage.setItem(KEY,JSON.stringify({phase:'seeded',year,before}));
  send({phase:'seeded',year,rows:before.rows,bytes:before.bytes});
}
main().catch(e=>{send({phase:'failed',error:String(e?.message??e).slice(0,120)});});
