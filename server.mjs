import http from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root=fileURLToPath(new URL('./dist/',import.meta.url));
const port=Number(process.env.PORT??3000);
const host=process.env.IW_HOST??'127.0.0.1';
const contentTypes={
  '.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8','.webmanifest':'application/manifest+json',
  '.png':'image/png','.webp':'image/webp'
};

http.createServer(async(req,res)=>{
  if(!['GET','HEAD'].includes(req.method)){res.writeHead(405,{Allow:'GET, HEAD'}).end();return;}
  let file, stats;
  try{
    const pathname=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);
    if(pathname.includes('\\')||pathname.includes('\0'))throw Error('Invalid path');
    file=resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
    if(!file.startsWith(resolve(root)+sep)||!Object.hasOwn(contentTypes,extname(file)))throw Error('Invalid path');
    stats=await stat(file);
    if(!stats.isFile())throw Error('Not a file');
  }catch{res.writeHead(404,{'Content-Type':'text/plain; charset=utf-8'}).end('Страница не найдена');return;}
  res.writeHead(200,{
    'Content-Type':contentTypes[extname(file)],'Content-Length':stats.size,'Cache-Control':'no-cache',
    'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'
  });
  if(req.method==='HEAD'){res.end();return;}
  createReadStream(file).on('error',()=>res.destroy()).pipe(res);
}).listen(port,host,()=>console.log('Infinite Worlds: http://'+host+':'+port));
