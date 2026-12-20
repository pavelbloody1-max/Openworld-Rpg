import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {MessageChannel} from 'node:worker_threads';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {WORLD_ID,ROWS} from './fixture.mjs';
const [dir,src]=process.argv.slice(2);
const {createSaveClient}=await import(pathToFileURL(resolve(src,'assets/ui/android-save-port.js')));
const expected=JSON.parse(await readFile(resolve(dir,'legacy.encode.json'),'utf8')).gzip;
const blob=new Blob([await readFile(resolve(dir,'legacy.json.gz'))]);
const name='infinite-worlds-'+WORLD_ID.slice(0,8)+'-turn-'+(ROWS-1)+'.json.gz';
for(const final of ['saved','cancelled']){
  const {port1,port2}=new MessageChannel(), write=createSaveClient(port1);
  const digest=createHash('sha256');let seq=0,bytes=0,chunks=0,commits=0,maxPacket=0;
  port2.onmessage=({data})=>{
    const packet=JSON.parse(data);
    maxPacket=Math.max(maxPacket,data.length);
    assert.ok(data.length<=66000);assert.equal(packet.v,1);assert.equal(packet.id,1);
    assert.equal(packet.seq,seq++);assert.ok(packet.seq<=685);
    let status='next';
    if(packet.seq===0){
      assert.equal(packet.op,'begin');assert.equal(packet.name,name);assert.equal(packet.size,expected.bytes);
    }else if(packet.op==='chunk'){
      const buf=Buffer.from(packet.data,'base64');
      assert.equal(buf.length,Math.min(48*1024,expected.bytes-bytes));assert.ok(buf.length>0);
      bytes+=buf.length;chunks++;digest.update(buf);
    }else{
      assert.equal(packet.op,'commit');assert.equal(bytes,expected.bytes);commits++;status=final;
    }
    port2.postMessage(JSON.stringify({v:1,id:packet.id,seq:packet.seq,status}));
  };
  try{
    assert.equal(await write(name,blob),final==='saved');
    assert.equal(chunks,Math.ceil(expected.bytes/(48*1024)));assert.equal(commits,1);
    assert.equal(digest.digest('hex'),expected.sha256);
    console.log(JSON.stringify({phase:'node-messageport-reference-receiver',final,chunks,bytes,maxPacket,commitSequence:seq-1,exact:true}));
  }finally{write.close();port2.close();}
}
