import test from 'node:test';
import assert from 'node:assert/strict';
import {openNativeInference} from './ui/offline-inference-port.js';
const origin='https://iw-offline.preview.invalid';
const packet='{"event":"npc-initiative","options":["quiet","ask-promise"]}';
function fixture(reply){
 const {port1,port2}=new MessageChannel(),requests=[];
 const client=openNativeInference(port1,{timeoutMs:1000});
 port2.onmessage=({data})=>{
  const r=JSON.parse(data);
  requests.push(r);
  port2.postMessage(JSON.stringify({v:1,id:r.id,ok:true,text:reply}));
 };
 return {client,requests,close(){client.close();port2.close();}};
}
test('initiative accepts only the exact packet, and no story or only-one-option calls',async()=>{
 const x=fixture('ask-promise');
 try{
  for(const prompt of [packet+' ',packet.replace('quiet','wait'),packet.replace(',"ask-promise"',''),
   packet.replace('}',',"promise":"Оставить дверь незапертой"}'),'{"options":["quiet","ask-promise"],"event":"npc-initiative"}']){
   await assert.rejects(x.client.request('initiative',prompt),/Invalid request/u);
  }
  assert.equal(await x.client.request('initiative',packet),'ask-promise');
  assert.deepEqual(x.requests,[{v:1,id:1,kind:'initiative',prompt:packet}]);
 }finally{x.close();}
});
test('only quiet or ask-promise is accepted as native response',async()=>{
 for(const bad of ['A','B','inspect','ask-promise\n','QUIET','Герой решил открыть дверь.','{"id":"quiet"}']){
  const x=fixture(bad);
  try{await assert.rejects(x.client.request('initiative',packet),/Invalid response/u);}
  finally{x.close();}
 }
 const x=fixture('quiet');
 try{assert.equal(await x.client.request('initiative',packet),'quiet');}
 finally{x.close();}
});
test('initiative provider requires the matching port and honors abort without emitting a late result',async()=>{
 const oldLocation=globalThis.location,oldWindow=globalThis.window;
 const win=new EventTarget();
 globalThis.location={origin};globalThis.window=win;
 const {port1,port2}=new MessageChannel(),calls=[];
 const message=(from,source,ports)=>{
  const event=new Event('message');
  Object.assign(event,{origin:from,source,data:'IW_PORT_V1_READY',ports});
  win.dispatchEvent(event);
 };
 try{
  const {availableNpcInitiative}=await import('./ui/offline-opinion-port.js');
  assert.equal(availableNpcInitiative(),null);
  message('https://other.invalid',win,[port1]);
  message(origin,new EventTarget(),[port1]);
  assert.equal(availableNpcInitiative(),null);
  message(origin,win,[port1]);
  const choose=availableNpcInitiative();
  port2.onmessage=({data})=>{const r=JSON.parse(data);calls.push(r);
    if(r.id===1)port2.postMessage(JSON.stringify({v:1,id:r.id,ok:true,text:'quiet'}));};
  assert.equal(await choose(JSON.parse(packet)),'quiet');
  assert.deepEqual(calls,[{v:1,id:1,kind:'initiative',prompt:packet}]);
  const pre=new AbortController();pre.abort();
  await assert.rejects(choose(JSON.parse(packet),{signal:pre.signal}),/unavailable/iu);
  assert.equal(calls.length,1);
  const mid=new AbortController();
  const result=choose(JSON.parse(packet),{signal:mid.signal});
  mid.abort();
  port2.postMessage(JSON.stringify({v:1,id:2,ok:true,text:'ask-promise'}));
  await assert.rejects(result,/Closed|unavailable/iu);
  assert.equal(availableNpcInitiative(),null);
 }finally{port1.close();port2.close();globalThis.location=oldLocation;globalThis.window=oldWindow;}
});
