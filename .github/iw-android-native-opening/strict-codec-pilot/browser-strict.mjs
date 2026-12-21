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
 const $=s=>document.querySelector(s), assert=(v,m)=>{if(!v)throw Error(m);};
 async function until(fn,label) {
  for(let i=0;i<120;i++){const value=await fn();if(value)return value;await new Promise(r=>setTimeout(r,50));}
  throw Error(label+': '+$('#toast')?.textContent);
 }
 async function stored() {
  const db=await new Promise((ok,fail)=>{const job=indexedDB.open('infinite-worlds-v1');job.onsuccess=()=>ok(job.result);job.onerror=()=>fail(job.error);});
  try{
   const tx=db.transaction(['campaigns','journal'],'readonly');
   const all=name=>new Promise((ok,fail)=>{const r=tx.objectStore(name).getAll();r.onsuccess=()=>ok(r.result);r.onerror=()=>fail(r.error);});
   const [snapshots,journal]=await Promise.all([all('campaigns'),all('journal')]);
   return snapshots.map(snapshot=>({snapshot,journal:journal.filter(x=>x.campaignId===snapshot.id)}));
  }finally{db.close();}
 }
 const bytes=x=>Uint8Array.from(atob(x),c=>c.charCodeAt(0));
 const b64=async blob=>{const data=new Uint8Array(await blob.arrayBuffer());return btoa(String.fromCharCode(...data));};
 async function exportZip(id){
   const menu=$('[data-view=worlds]');menu.click();
   const button=await until(()=>$('[data-export="'+id+'"][data-compressed]'),'archive button unavailable');
   const original=URL.createObjectURL,click=HTMLAnchorElement.prototype.click;
   let blob;
   URL.createObjectURL=function(value){blob=value;return original.call(this,value);};
   HTMLAnchorElement.prototype.click=function(){if(!this.download)click.call(this);};
   try{
     button.click();
     await until(()=>blob,'no archive from ordinary button');
     const archive=await b64(blob);
     assert(bytes(archive)[0]===31&&bytes(archive)[1]===139,'missing gzip magic');
     return archive;
   }finally{URL.createObjectURL=original;HTMLAnchorElement.prototype.click=click;}
 }
 function sendArchive(content){
   const input=$('#import-file'), items=new DataTransfer();
   items.items.add(new File([content],'control.json.gz',{type:'application/gzip'}));
   input.files=items.files;
   input.dispatchEvent(new Event('change',{bubbles:true}));
 }
 if(mode==='legacy'){
   const [first]=await stored();
   return {old:first,gzip:await exportZip(first.snapshot.id)};
 }
 const source=baseline.old.snapshot.id;
 const get=async id=>(await stored()).find(x=>x.snapshot.id===id);
 assert(JSON.stringify(await get(source))===JSON.stringify(baseline.old),'old world changed');
 if(mode==='candidate'){
   sendArchive(bytes(baseline.gzip));
   await until(()=>$('#toast').textContent.includes('отдельный мир'),'no import completion');
   const copy=(await stored()).find(x=>x.snapshot.id!==source);assert(copy,'no separate copy');
   const id=copy.snapshot.id;
   const sourceState=baseline.old.snapshot.current;
   assert(JSON.stringify(copy.snapshot.current)===JSON.stringify({...sourceState,id}),'copied state mismatch');
   assert(JSON.stringify(copy.journal)===JSON.stringify(baseline.old.journal.map(row=>({...row,campaignId:id}))),'copied journal mismatch');
   const gzip=await exportZip(id), beforeBad=JSON.stringify(await stored());
   $('#toast').textContent='';
   sendArchive(bytes(gzip).slice(0,-12));
   await until(()=>$('#toast').textContent.length,'bad archive did not report');
   assert(!$('#toast').textContent.includes('отдельный мир'),'invalid archive accepted');
   assert(JSON.stringify(await stored())===beforeBad,'bad import changed storage');
   return {copy,gzip,badRejected:true};
 }
 assert(JSON.stringify(await get(candidate.copy.snapshot.id))===JSON.stringify(candidate.copy),'copied world changed after restart');
 assert(candidate.badRejected,'no failed import evidence');
 return {cold:true,exactCopy:true,oldUnchanged:true,badRejected:true};
}
try{
 const before=await chromium('('+witness.toString()+')("legacy")');
 root=resolve(candidate);
 const copied=await chromium('('+witness.toString()+')("candidate",'+JSON.stringify(before)+')');
 const loaded=await chromium('('+witness.toString()+')("cold",'+JSON.stringify(before)+','+JSON.stringify(copied)+')');
 if(!loaded.cold||!loaded.exactCopy||!loaded.oldUnchanged||!loaded.badRejected)throw Error('Missing acceptance evidence');
 const report={...loaded,legacyGzip:sha(Buffer.from(before.gzip,'base64')),strictGzip:sha(Buffer.from(copied.gzip,'base64'))};
 await writeFile(output,JSON.stringify(report,null,2)+'\n');
 console.log(report);
}finally{
 server.close();await rm(profile,{recursive:true,force:true});
}
