import test from 'node:test';
import assert from 'node:assert/strict';
import {openNativeInference} from './ui/offline-inference-port.js';
import {createCampaign,playTurn} from './game/session.js';
const weather='Моросит дождь.', time='Утро · 08:42.', promise='Открытое обещание нынешнему собеседнику.';
const payload=(focus,choices)=>JSON.stringify({focus,choices});
function fixture(reply='A',deliveryDelayMs=0){
 const {port1,port2}=new MessageChannel(), calls=[];
 // IPC scheduling on a shared runner is not an inference-latency contract.
 const link=openNativeInference(port1,{timeoutMs:5000});
 port2.onmessage=({data})=>{
  const r=JSON.parse(data);calls.push(r);
  const deliver=()=>port2.postMessage(JSON.stringify({v:1,id:r.id,ok:true,text:reply}));
  if(deliveryDelayMs>0)setTimeout(deliver,deliveryDelayMs);else deliver();
 };
 return {link,calls,close(){link.close();port2.close();}};
}
test('scene request is a canonical closed engine fact set; returns only offered code',async()=>{
 const x=fixture('A',150);
 try{
  const valid=payload('weather',{A:weather,B:time});
  assert.equal(await x.link.request('scene',valid),'A');
  assert.deepEqual(x.calls,[{v:1,id:1,kind:'scene',prompt:valid}]);
  for(const data of [
    payload('weather',{A:'Ивар прячет письмо',B:time}),
    payload('weather',{A:weather,B:'Ночь · 99:00.'}),
    payload('weather',{A:weather,B:'Вечер · 08:42.'}),
    payload('weather',{B:time,A:weather}),
    payload('general',{A:weather,B:time,C:promise}),
    payload('promise',{A:weather,B:time}),
    JSON.stringify({focus:'general',choices:{A:weather,B:time},secret:'Дверь незаперта'})
  ])await assert.rejects(x.link.request('scene',data),/Invalid request/);
  assert.equal(x.calls.length,1);
 }finally{x.close();}
});
test('scene response cannot inject prose or return C where there was no promise',async()=>{
 for(const bad of ['C',' A','A\n','Герой решил открыть дверь']){
  const x=fixture(bad);
  try{await assert.rejects(x.link.request('scene',payload('general',{A:weather,B:time})),/Invalid response/);}
  finally{x.close();}
 }
 const x=fixture('C');
 try{assert.equal(await x.link.request('scene',payload('promise',{A:weather,B:time,C:promise})),'C');}
 finally{x.close();}
});
test('bounded scene selector receives only engine-owned facts and never controls game state',async()=>{
 const {state,entry}=await createCampaign({genre:'fantasy',seed:42,authoredStart:true,description:'Мирный договор. Письмо известно только герою.',location:'Общие покои'});
 const action='Осматриваю окрестности и смотрю на погоду';
 const history=[entry], baseline=await playTurn(state,action,{history});
 const x=fixture();
 try{
  const candidate=await playTurn(state,action,{history,sceneBeat:(data)=>x.link.request('scene',JSON.stringify(data))});
  assert.deepEqual(candidate.state,baseline.state);
  assert.equal(candidate.entry.engine,'model');
  assert.match(candidate.entry.flavor,/туман|Ясно|ветер|небо|дожд/u);
  assert.doesNotMatch(x.calls[0].prompt,/письмо|договор|покои|Ивар/iu);
 }finally{x.close();}
});
test('adding scene transport does not change opening or opinion packets',async()=>{
 for(const [kind,input,reply] of [
  ['opening',{genre:'fantasy'},{name:'Эрик Вард'}],
  ['opinion',{speaker:{role:'торговец',goal:'Проверить мост'},heard:'Что ты думаешь о мосте?'},{kind:'opinion',reply:'Мост нужно осмотреть.'}]
 ]){
  const x=fixture(JSON.stringify(reply));
  try{
   assert.deepEqual(JSON.parse(await x.link.request(kind,JSON.stringify(input))),reply);
   assert.equal(x.calls[0].kind,kind);
   assert.deepEqual(JSON.parse(x.calls[0].prompt),input);
  }finally{x.close();}
 }
});

test('Android scene adapter skips general inspect and rejects late results after abort',async()=>{
 const origin='https://iw-offline.preview.invalid';
 const oldLocation=globalThis.location,oldWindow=globalThis.window;
 const win=new EventTarget();
 globalThis.location={origin};globalThis.window=win;
 const {port1,port2}=new MessageChannel(),calls=[];
 try{
  const {availableSceneBeat}=await import('./ui/offline-opinion-port.js');
  assert.equal(availableSceneBeat(),null);
  const event=new Event('message');
  Object.assign(event,{origin,source:win,data:'IW_PORT_V1_READY',ports:[port1]});
  win.dispatchEvent(event);
  const scene=availableSceneBeat();
  port2.onmessage=({data})=>{
   const r=JSON.parse(data);calls.push(r);
   if(r.id===1)port2.postMessage(JSON.stringify({v:1,id:r.id,ok:true,text:'B'}));
  };
  assert.equal(await scene({focus:'general',choices:{A:weather,B:time}}),null);
  assert.equal(await scene({focus:'time',choices:{A:weather,B:time}}),'B');
  assert.equal(calls.length,1);
  assert.equal(calls[0].kind,'scene');
  const controller=new AbortController();
  const pending=scene({focus:'time',choices:{A:weather,B:time}},{signal:controller.signal});
  controller.abort();
  await assert.rejects(pending,/Closed|unavailable/iu);
  assert.equal(availableSceneBeat(),null);
 }finally{port1.close();port2.close();globalThis.location=oldLocation;globalThis.window=oldWindow;}
});

test('timeout preserves a completed turn and rejects narrative contradictory to the inspection',async()=>{
 const {state,entry}=await createCampaign({genre:'fantasy',seed:42});
 const action='Осматриваю окрестности и смотрю на погоду';
 const history=[entry], baseline=await playTurn(state,action,{history});
 let aborted=false;
 const timed=await playTurn(state,action,{history,sceneBeatTimeoutMs:5,sceneBeat:(_,{signal})=>
  new Promise(resolve=>signal.addEventListener('abort',()=>{aborted=true;resolve(null);},{once:true}))
 });
 assert.equal(aborted,true);
 assert.deepEqual(timed,baseline);
 const contradictory=await playTurn(state,action,{history,sceneBeat:()=> 'B'});
 assert.deepEqual(contradictory,baseline);
});
