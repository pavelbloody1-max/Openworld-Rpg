import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createReadStream,statSync,readFileSync,existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join,resolve,sep} from 'node:path';
const root=fileURLToPath(new URL('.',import.meta.url));
const allowed=new Set(['/qa-browser.mjs','/atomic-prototype.mjs']);
const ref=JSON.parse(readFileSync(join(root,'input/reference.json'),'utf8'));
const server=createServer((req,res)=>{
 if(req.method!=='GET'){res.writeHead(405).end();return;}
 const url=new URL(req.url,'http://127.0.0.1');
 if(url.pathname==='/'){res.writeHead(200,{'Content-Type':'text/html','Cache-Control':'no-store'}).end('<title>Infinite Worlds storage QA</title>');return;}
 let base=join(root,'fixture'),path,end;
 if(url.pathname==='/input/reference.json'||/^\/input\/checkpoint-(300|500)\.json$/.test(url.pathname)){base=root;path=resolve(root,'.'+url.pathname);}
 else if(/^\/input\/journal-(300|500)\.ndjson$/.test(url.pathname)){base=root;path=join(root,'input/journal.ndjson');end=ref.find(x=>url.pathname.includes('-'+x.year+'.'))?.journalBytes-1;}
 else if(allowed.has(url.pathname)||/^\/dist\/game\/[A-Za-z0-9._-]+\.js$/.test(url.pathname)){path=resolve(base,'.'+url.pathname);}
 if(!path||!path.startsWith(resolve(base)+sep)){res.writeHead(404).end();return;}
 let length;
 try { const file=statSync(path);if(!file.isFile())throw Error('not a file');length=file.size; } catch {res.writeHead(404).end();return;}
 if(end!==undefined){if(!Number.isSafeInteger(end)||end<0||end>=length){res.writeHead(416).end();return;}length=end+1;}
 const type=path.endsWith('.mjs')||path.endsWith('.js')?'text/javascript':path.endsWith('.json')?'application/json':'application/octet-stream';
 res.writeHead(200,{'Content-Type':type,'Content-Length':length,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
 const stream=createReadStream(path,end===undefined?{}:{start:0,end});
 stream.on('error',()=>res.destroy());res.on('close',()=>stream.destroy());stream.pipe(res);
});
await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok);});
const origin='http://127.0.0.1:'+server.address().port;
let browser;
try{
 if(process.argv.includes('--node-input-only')){
  const {readSeed}=await import('./fixture/qa-browser.mjs');
  for(const year of [300,500]){
    const {seed,checks}=await readSeed(origin,year);
    console.log(JSON.stringify({profile:'Node input-only, no IndexedDB',year,rows:seed.history.length,checks}));
  }
 }else{
  const {chromium}=await import('playwright');
  const executablePath=process.env.IW_QA_CHROMIUM;
  assert.ok(!executablePath||existsSync(executablePath),'No installed Playwright Chromium available');
  browser=await chromium.launch({executablePath,timeout:30000});
  for(const year of [300,500]){
   const context=await browser.newContext({serviceWorkers:'block'});context.setDefaultTimeout(45000);
   try{
    await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    const page=await context.newPage();await page.goto(origin);
    const before=await page.evaluate(async year=>(await import('/qa-browser.mjs')).populate(year),year);
    await page.close();
    const restore=await context.newPage();await restore.goto(origin);
    const after=await restore.evaluate(async ({year,before})=>(await import('/qa-browser.mjs')).reopen(year,before),{year,before});
    console.log(JSON.stringify({profile:'Chromium native IndexedDB, new page same test context',chromium:browser.version(),before,after}));
   }finally{await context.close();}
  }
 }
}finally{await browser?.close();server.closeAllConnections();server.close();}
