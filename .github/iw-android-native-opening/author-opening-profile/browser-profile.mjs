import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {resolve,sep,join} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';

const [chrome,baseline,candidate,output]=process.argv.slice(2);
if(!chrome||!baseline||!candidate||!output)throw Error('Usage: run-indexeddb-witness.mjs CHROME BASELINE CANDIDATE REPORT');
let root=resolve(baseline);
const sha=value=>createHash('sha256').update(value).digest('hex');
const server=createServer(async (req,res)=>{
 try{
  const path=resolve(root,'.'+new URL(req.url,'http://127.0.0.1').pathname);
  if(!path.startsWith(root+sep)){res.writeHead(404).end();return;}
  if(path.endsWith('/sw.js')){res.writeHead(404).end();return;}
  const body=await readFile(path);
  res.writeHead(200,{'Cache-Control':'no-store','Content-Type':path.endsWith('.html')?'text/html':path.endsWith('.css')?'text/css':'text/javascript'}).end(body);
 }catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const pageUrl=`http://127.0.0.1:${server.address().port}/index.html`;
const profile=await mkdtemp(join(tmpdir(),'iw-idb-profile-'));
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function chromium(expression){
 const active=join(profile,'DevToolsActivePort');
 await rm(active,{force:true});
 const child=spawn(chrome,['--headless','--disable-background-networking','--disable-dev-shm-usage','--remote-debugging-port=0','--user-data-dir='+profile,pageUrl],{stdio:['ignore','ignore','pipe']});
 let stderr='';
 child.stderr.on('data',data=>{stderr=(stderr+data).slice(-4096);});
 const exited=new Promise((res,rej)=>{child.once('exit',res);child.once('error',rej);});
 exited.catch(()=>{});
 let ws;
 try{
  let page;
  for(let i=0;i<100&&!page;i++){
   if(child.exitCode!==null)throw Error('Chromium exited: '+stderr);
   try {
    const [port]= (await readFile(active,'utf8')).split('\n');
    page=(await (await fetch('http://127.0.0.1:'+port+'/json/list',{signal:AbortSignal.timeout(1000)})).json()).find(x=>x.type==='page'&&x.url===pageUrl);
   }catch{}
   if(!page)await delay(100);
  }
  if(!page)throw Error('Chrome page unavailable: '+stderr);
  ws=new WebSocket(page.webSocketDebuggerUrl);
  const open=once(ws,'open');
  await Promise.race([open,delay(5000).then(()=>{throw Error('CDP connection timeout');})]);
  let id=0;
  async function send(method,params={}){
   const token=++id;
   const reply=await new Promise((ok,fail)=>{
    const deadline=setTimeout(()=>complete(Error(method+' timeout')),20000);
    const complete=(error,value)=>{ws.removeEventListener('message',onMessage);clearTimeout(deadline);error?fail(error):ok(value);};
    function onMessage(e){const data=JSON.parse(e.data);if(data.id===token)complete(data.error&&Error(data.error.message),data.result);}
    ws.addEventListener('message',onMessage);ws.send(JSON.stringify({id:token,method,params}));
   });
   return reply;
  }
  // The target list exposes the requested URL before navigation commits.
  // Wait on a read-only readiness probe; never retry the storage mutation.
  let ready=false;
  for(let i=0;i<100&&!ready;i++){
   try{
    const probe=await send('Runtime.evaluate',{expression:'document.querySelector("#startup")?.hidden === true && location.href === '+JSON.stringify(pageUrl),returnByValue:true});
    ready=probe.result?.value===true;
   }catch(error){if(!/Execution context was destroyed|Cannot find (default )?context|Cannot find context/u.test(error.message))throw error;}
   if(!ready)await delay(100);
  }
  if(!ready)throw Error('IndexedDB witness document did not finish loading');
  const result=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
  if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description??result.exceptionDetails.text);
  // Graceful exit, not a second tab or reload. Each process acquires the same disposable profile.
  ws.send(JSON.stringify({id:++id,method:'Browser.close'}));
  const code=await Promise.race([exited,delay(5000).then(()=>{throw Error('Chrome exit timeout');})]);
  if(code!==0)throw Error('Chrome shutdown failed: '+code);
  return result.result.value;
 }finally{ws?.close();if(child.exitCode===null){child.kill();await exited.catch(()=>{});}}
}
async function witness(mode,baseline,candidate) {
 const $=s=>document.querySelector(s);
 const assert=(ok,label)=>{if(!ok)throw Error(label);};
 async function until(fn,label) {
   for(let i=0;i<120;i++){const value=fn();if(value)return value;await new Promise(r=>setTimeout(r,50));}
   throw Error(label+': '+$('#world-error')?.textContent);
 }
 const oldName='Контрольный мир без объявления', newName='Мир с ролью персонажа';
 const description='Персонаж: Мира Ларен | генерал\nМирный договор скрепили браком. Генерал насторожена.';
 async function records() {
   const db=await new Promise((ok,fail)=>{const job=indexedDB.open('infinite-worlds-v1');job.onsuccess=()=>ok(job.result);job.onerror=()=>fail(job.error);});
   try{
     const tx=db.transaction(['campaigns','journal'],'readonly');
     const all=name=>new Promise((ok,fail)=>{const q=tx.objectStore(name).getAll();q.onsuccess=()=>ok(q.result);q.onerror=()=>fail(q.error);});
     const [snapshots,journal]=await Promise.all([all('campaigns'),all('journal')]);
     return {snapshots,journal};
   }finally{db.close();}
 }
 async function stored(name) {
   const {snapshots,journal}=await records();
   const snapshot=snapshots.find(x=>x.current.world.name===name);
   assert(snapshot,'No named snapshot: '+name);
   return {snapshot,journal:journal.filter(x=>x.campaignId===snapshot.id)};
 }
 async function create(name,description) {
   $('header .new-world').click();
   await until(()=>$('#world-dialog').open,'New World dialog not opened');
   $('#world-form [name=worldName]').value=name;
   $('#world-form [name=location]').value='Общие покои';
   $('#world-form [name=description]').value=description;
   $('#create-button').click();
   await until(()=>!$('#world-dialog').open,'New World not created');
 }
 async function profile() {
   const npc=await until(()=>$('.npc-line[data-npc="npc-0"]'),'initial resident not shown');
   assert(npc.textContent.includes('Мира Ларен'),'wrong NPC in ordinary list');
   npc.click();
   await until(()=>$('#details-dialog').open,'profile did not open');
   const title=$('#details-title').textContent, card=$('#details-dialog').textContent;
   assert(title.includes('Мира Ларен')&&/Роль\s*·\s*генерал/u.test(card),'profile missing the named general: '+card.slice(0,240));
   $('#details-dialog [data-close]').click();
   return npc.dataset.npc;
 }
 if(mode==='legacy'){
   await create(oldName,'Старое описание, без объявления персонажа.');
   return await stored(oldName);
 }
 assert(JSON.stringify(await stored(oldName))===JSON.stringify(baseline),'old IndexedDB campaign changed');
 if(mode==='create'){
   await create(newName,description);
   const id=await profile(), current=await stored(newName);
   const actor=current.snapshot.current.npcs.find(n=>n.id===id);
   assert(actor?.name==='Мира Ларен'&&actor.occupation==='генерал'&&actor.role==='merchant','profile scope changed');
   assert(current.snapshot.current.world.description===description&&current.journal.length===1,'premise/seed not exact');
   assert(current.snapshot.current.npcs.filter(n=>n.occupation==='генерал').length===1,'occupation leaked');
   return current;
 }
 $('[data-view=worlds]').click();
 const load=await until(()=>document.querySelector('[data-load="'+candidate.snapshot.id+'"]'),'candidate not found in Worlds');
 load.click();
 await until(()=>!$('#play-view').hidden,'world not reopened');
 const npcId=await profile(), after=await stored(newName);
 assert(JSON.stringify(after)===JSON.stringify(candidate),'cold data changed');
 assert(JSON.stringify(await stored(oldName))===JSON.stringify(baseline),'control changed on reopen');
 return {cold:true,exactStateAndJournal:true,legacyUnchanged:true,npcId,revision:after.snapshot.current.revision};
}
try{
 const before=await chromium('('+witness.toString()+')("legacy")');
 root=resolve(candidate);
 const created=await chromium('('+witness.toString()+')("create",'+JSON.stringify(before)+')');
 const loaded=await chromium('('+witness.toString()+')("cold",'+JSON.stringify(before)+','+JSON.stringify(created)+')');
 if(!loaded.cold||!loaded.exactStateAndJournal||!loaded.legacyUnchanged)throw Error('Missing acceptance evidence');
 const report={...loaded,legacySha:sha(JSON.stringify(before)),candidateSha:sha(JSON.stringify(created))};
 await writeFile(output,JSON.stringify(report,null,2)+'\n');
 console.log(report);
}finally{
 server.close();await rm(profile,{recursive:true,force:true});
}
