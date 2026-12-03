import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';
import {createNPCMemory} from '../dist/game/npc-memory.js';
const sizes=process.argv.slice(2).map(Number);if(!sizes.length)sizes.push(100,1000,10000,100000,500000);
const now=()=>500*525600,exists=x=>/^p\d+$/.test(x),deps={exists,now,authorize:()=>true};
const measure=(arr,fn)=>{const a=performance.now();const result=fn();arr.push(performance.now()-a);return result;};
const stats=a=>{a.sort((x,y)=>x-y);return {n:a.length,mean:+(a.reduce((x,y)=>x+y,0)/a.length).toFixed(4),p95:+a[Math.ceil(a.length*.95)-1].toFixed(4),p99:+a[Math.ceil(a.length*.99)-1].toFixed(4)};};
for(const n of sizes){
  global.gc?.();const before=process.memoryUsage(),m=createNPCMemory(deps),owners=Math.max(2,Math.ceil(n/500)),write=[],get=[],search=[],denied=[];
  for(let i=0;i<n;i++)measure(write,()=>m.register({opId:'op'+i,owner:'p'+(i%owners),eventId:'e'+i,eventTime:i,learnedAt:i,kind:i%20===0?'intention':'episode',status:i%20===0?'open':'active',participants:['p'+((i+1)%owners)],text:'Событие '+(i%100),source:{type:'observed',ref:'e'+i},significance:i%101}));
  for(let i=0;i<1000;i++){
    const index=(i*7919)%n,v=m.bind('p'+(index%owners));
    assert.ok(measure(get,()=>v.get('nm:op'+index)));
    assert.equal(measure(denied,()=>m.bind('p'+((index+1)%owners)).get('nm:op'+index)),null);
    const found=measure(search,()=>v.search({keywords:'Событие',limit:8,maxChars:6000}));assert.ok(found.length&&found.length<=8);assert.ok(JSON.stringify(found).length<=6000);
  }
  global.gc?.();const after=process.memoryUsage();let serialized,restored;const start=performance.now();serialized=JSON.stringify(m.serialize());const serializeMs=performance.now()-start;
  const t=performance.now();restored=createNPCMemory(deps,JSON.parse(serialized));const restoreMs=performance.now()-t;
  assert.ok(restored.check());assert.deepEqual(restored.bind('p0').search(),m.bind('p0').search());
  const bytes=Buffer.byteLength(serialized),peak=process.resourceUsage().maxRSS*1024;
  console.log(JSON.stringify({n,owners,write:stats(write),get:stats(get),search:stats(search),denied:stats(denied),serializeMs:+serializeMs.toFixed(2),restoreMs:+restoreMs.toFixed(2),heapDelta:after.heapUsed-before.heapUsed,rssDelta:after.rss-before.rss,peakRss:peak,bytes}));
  serialized=null;restored=null;
}
