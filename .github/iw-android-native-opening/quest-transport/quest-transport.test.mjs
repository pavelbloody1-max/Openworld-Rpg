import test from 'node:test';
import assert from 'node:assert/strict';
import {openNativeInference} from './ui/offline-inference-port.js';
const packet='{"task":"choose-quest-clue","options":["inspect","explore"]}';
function fixture(reply){
 const {port1,port2}=new MessageChannel(),requests=[];
 const client=openNativeInference(port1,{timeoutMs:5000});
 port2.onmessage=({data})=>{
   const request=JSON.parse(data);
   requests.push(request);
   port2.postMessage(JSON.stringify({v:1,id:request.id,ok:true,text:reply}));
 };
 return {client,requests,close(){client.close();port2.close();}};
}
test('quest request is canonical, stripped of scene text, and receives only an offered token',async()=>{
 const x=fixture('explore');
 try{
  assert.equal(await x.client.request('quest',packet),'explore');
  assert.deepEqual(x.requests,[{v:1,id:1,kind:'quest',prompt:packet}]);
  for(const prompt of [
    packet+' ',packet.replace('inspect','travel'),packet.replace(',"explore"',''),
    '{"task":"choose-quest-clue","options":["inspect","explore"],"quest":"Частный журнал"}',
    '{"options":["inspect","explore"],"task":"choose-quest-clue"}'
  ])await assert.rejects(x.client.request('quest',prompt),/Invalid request/u);
  assert.equal(x.requests.length,1);
 }finally{x.close();}
});
test('quest response rejects arbitrary strings and preserves exact case',async()=>{
 for(const bad of ['travel','Explore','explore\n','Герой уже нашёл путь','{"id":"inspect"}']){
  const x=fixture(bad);
  try{await assert.rejects(x.client.request('quest',packet),/Invalid response/u);}
  finally{x.close();}
 }
});
test('quest adapter uses the existing matching-origin port and aborts a pending request',async()=>{
 const origin='https://iw-offline.preview.invalid';
 const oldLocation=globalThis.location,oldWindow=globalThis.window;
 const win=new EventTarget();
 globalThis.location={origin};globalThis.window=win;
 const {port1,port2}=new MessageChannel(),calls=[];
 try{
  const {availableQuestAdvice}=await import('./ui/offline-opinion-port.js');
  assert.equal(availableQuestAdvice(),null);
  const event=new Event('message');
  Object.assign(event,{origin,source:win,data:'IW_PORT_V1_READY',ports:[port1]});
  win.dispatchEvent(event);
  const advice=availableQuestAdvice();
  port2.onmessage=({data})=>{const r=JSON.parse(data);calls.push(r);
   if(r.id===1)port2.postMessage(JSON.stringify({v:1,id:r.id,ok:true,text:'inspect'}));
  };
  assert.equal(await advice(JSON.parse(packet)),'inspect');
  assert.deepEqual(calls,[{v:1,id:1,kind:'quest',prompt:packet}]);
  const controller=new AbortController();
  const result=advice(JSON.parse(packet),{signal:controller.signal});
  controller.abort();
  await assert.rejects(result,/Closed|unavailable/iu);
  assert.equal(availableQuestAdvice(),null);
 }finally{port1.close();port2.close();globalThis.location=oldLocation;globalThis.window=oldWindow;}
});
