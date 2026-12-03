import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';
import {createNPCMemory} from '../dist/game/npc-memory.js';
const [scenario='A',size='1000',sample='200']=process.argv.slice(2),n=Number(size),samples=Number(sample);
assert.ok(['A','B','C','D'].includes(scenario)&&Number.isSafeInteger(n)&&n>=100&&Number.isSafeInteger(samples)&&samples>=100);
const now=()=>500*525600,exists=x=>/^p\d+$/.test(x),deps={exists,now,authorize:()=>true};
const measure=(arr,fn)=>{const a=performance.now(),r=fn();arr.push(performance.now()-a);return r;};
const stats=a=>{a.sort((x,y)=>x-y);return {n:a.length,mean:+(a.reduce((x,y)=>x+y,0)/a.length).toFixed(4),p95:+a[Math.ceil(a.length*.95)-1].toFixed(4),p99:+a[Math.ceil(a.length*.99)-1].toFixed(4),max:+a.at(-1).toFixed(4)};};
global.gc?.();const before=process.memoryUsage(),m=createNPCMemory(deps),counts=new Map(),write=[],get=[],search=[],denied=[],context=[],summary=[];
const owner=i=>scenario==='B'?(i%10<8?'p'+(Math.floor(i/10)%5):'p'+(5+Math.floor(i/10)%95)):'p0';
for(let i=0;i<n;i++){
 const p=owner(i);counts.set(p,(counts.get(p)||0)+1);
 const historic=scenario==='C'&&i<2,correction=scenario==='D'&&i>0,learnedAt=historic?i:scenario==='C'?now()-n+i:i;
 measure(write,()=>m.register({opId:'op'+i,owner:p,eventId:'e'+i,eventTime:learnedAt,learnedAt,kind:scenario==='C'&&i===1?'intention':'episode',status:scenario==='C'&&i===1?'open':'active',participants:['p1'],text:historic?(i===0?'Спасение жизни':'Обещание вернуться'):scenario==='D'?'Уточнение '+(i%100):'Событие '+(i%100),source:{type:'observed',ref:'e'+i},significance:historic?100:scenario==='C'?0:i%101,...(correction?{related:'nm:op0',relation:['refutes','confirms','clarifies','supersedes'][i%4]}:{})}));
}
const v=m.bind('p0'),q={keywords:scenario==='C'?'Спасение':scenario==='D'?'Уточнение':'Событие',limit:8,maxChars:6000},id='nm:op0';
if(scenario==='C'){assert.equal(v.search(q)[0].id,id);assert.ok(v.context(q).some(x=>x.id==='nm:op1'));}
if(scenario==='D'){const status=i=>({0:'refuted',1:'confirmed',2:'clarified',3:'outdated'}[i%4]);for(const at of [0,1,2,3,n-1])assert.equal(v.get(id,at).effectiveStatus,at===0?'active':status(at));}
const initial=v.search(q);for(let i=0;i<samples;i++){
 assert.ok(measure(get,()=>v.get(id,scenario==='D'?i%(n-1)+1:undefined)));assert.equal(measure(denied,()=>m.bind('p999').get(id)),null);
 const result=measure(search,()=>v.search(q));assert.deepEqual(result,initial);
 const ctx=measure(context,()=>v.context(q));assert.ok(ctx.length&&JSON.stringify(ctx).length<=6000);
 const sum=measure(summary,()=>v.summary(q));assert.ok(sum.records.length&&JSON.stringify(sum).length<=6000);
}
global.gc?.();const after=process.memoryUsage();const ts=performance.now(),serialized=JSON.stringify(m.serialize()),serializeMs=performance.now()-ts;
const tr=performance.now(),restored=createNPCMemory(deps,JSON.parse(serialized)),restoreMs=performance.now()-tr;
assert.equal(restored.check(),true);assert.deepEqual(restored.bind('p0').search(q),initial);assert.equal(JSON.stringify(restored.serialize()),serialized);
console.log(JSON.stringify({scenario,n,owners:counts.size,maxOwner:Math.max(...counts.values()),samples,write:stats(write),get:stats(get),denied:stats(denied),search:stats(search),context:stats(context),summary:stats(summary),serializeMs:+serializeMs.toFixed(2),restoreMs:+restoreMs.toFixed(2),bytes:Buffer.byteLength(serialized),heap:after.heapUsed,heapDelta:after.heapUsed-before.heapUsed,peakRss:process.resourceUsage().maxRSS*1024}));
