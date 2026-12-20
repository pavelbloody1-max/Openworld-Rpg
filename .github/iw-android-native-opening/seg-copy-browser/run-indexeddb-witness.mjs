import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {resolve,sep,join} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';

const [chrome,folder,output]=process.argv.slice(2);
if(!chrome||!folder||!output)throw Error('Usage: run-indexeddb-witness.mjs CHROME ASSETS REPORT');
const root=resolve(folder);
const sha=value=>createHash('sha256').update(value).digest('hex');
const server=createServer(async (req,res)=>{
 try{
  const path=resolve(root,'.'+new URL(req.url,'http://127.0.0.1').pathname);
  if(!path.startsWith(root+sep)){res.writeHead(404).end();return;}
  const body=await readFile(path);
  res.writeHead(200,{'Content-Type':path.endsWith('.html')?'text/html':'text/javascript'}).end(body);
 }catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const pageUrl=`http://127.0.0.1:${server.address().port}/indexeddb-witness.html`;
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
    const probe=await send('Runtime.evaluate',{expression:'document.documentElement?.dataset.ready === "true" && typeof globalThis.runWitness === "function" && location.href === '+JSON.stringify(pageUrl),returnByValue:true});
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
try{
 const before=await chromium('runWitness(null)');
 const after=await chromium('runWitness('+JSON.stringify(before)+')');
 if(!after.cold||after.exactCopies!==3||!after.ordinaryUnchanged||!after.missingTargetRejected||!after.manualRestore||!after.successionRestore)throw Error('incomplete browser evidence');
 const report={...after,integrityRollback:before.integrityRollback,sourceSha:sha(before.source),copies:before.copies.map(({format,id,fileSha,save,turns,blocks,seedBatches})=>({format,id,fileSha,turns,blocks,seedBatches,saveSha:sha(save)}))};
 await writeFile(output,JSON.stringify(report,null,2)+'\n');
 console.log(report);
}finally{
 server.close();await rm(profile,{recursive:true,force:true});
}
