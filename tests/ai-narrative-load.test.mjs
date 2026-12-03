import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {runTurn,buildRequest,validateProposal} from '../dist/game/ai-narrative-engine.js';
const bytes=x=>Buffer.byteLength(JSON.stringify(x));
const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
// Controlled test adapter only. It is not the NPC Registry, Persistence, or world simulation.
async function simulate(n){
  let state={revision:0,people:[],ledger:{},relations:{},events:[]};let calls=0,errors=0,replays=0,peakHeap=0,prepMs=0,validationMs=0,requestBytes=0,responseBytes=0,requestMax=0,responseMax=0;
  const start=performance.now();
  const commit=async({input,proposal})=>{
    const prior=state.ledger[input.turnId];if(prior)return prior.result;
    if(input.revision!==state.revision)return {status:'rejected'};
    const bindings={},events=[],people=state.people.slice(),relations={...state.relations};
    const resolve=id=>bindings[id]?.id??id;
    for(const o of proposal.operations){
      if(o.type==='createNPC'){
        if(people.some(p=>p.name===o.data.name))return {status:'rejected'};
        const id='npc-'+(people.length+1);bindings[o.actor]={id,status:'created'};people.push({id,name:o.data.name,alive:true,location:o.data.location,personality:'Cautious'});
      }else if(o.type==='dialogue')events.push({actorId:resolve(o.actor),text:o.data.text});
      else if(o.type==='relationship')relations[resolve(o.actor)]=(relations[resolve(o.actor)]??0)+1;
      else if(o.type==='event')events.push({text:o.data.text});
    }
    const result={status:'committed',turnId:input.turnId,revision:state.revision+1,events,...(Object.keys(bindings).length?{bindings}:{})};
    state.revision++;state.people=people;state.relations=relations;state.events.push(...events);state.ledger[input.turnId]={input,proposal,result};return result;
  };
  for(let i=0;i<n;i++){
    const ctx={turnId:'turn-'+i,revision:state.revision,heroId:'hero',action:'I look around and greet the residents.',scene:{place:'hall'},laws:['No magic'],facts:['Peace was signed'],people:state.people.slice(-40)};
    const operations=[];
    if(i%251===0||!state.people.length){operations.push({id:'c',type:'createNPC',actor:'tmp:new',dependsOn:[],data:{name:'Resident '+i,location:'hall',profession:'Innkeeper'}});operations.push({id:'d',type:'dialogue',actor:'tmp:new',dependsOn:['c'],data:{text:'Welcome, traveler.'}})}
    else{const person=state.people[Math.floor(i/7)%state.people.length];if(!ctx.people.some(p=>p.id===person.id))ctx.people.push(person);operations.push({id:'d',type:'dialogue',actor:person.id,dependsOn:[],data:{text:'Welcome back, traveler.'}});if(i%5===0)operations.push({id:'r',type:'relationship',actor:person.id,dependsOn:['d'],data:{target:'hero',reason:'The traveler greeted me respectfully.'}})}
    if(i%11===0)operations.push({id:'e',type:'event',actor:'narrator',dependsOn:[],data:{text:'A letter arrives.'}});
    const response={version:1,turnId:ctx.turnId,revision:ctx.revision,operations,clarification:null};
    const provider=async request=>{calls++;const r=bytes(request);requestBytes+=r;requestMax=Math.max(requestMax,r);if(i%17===3)throw Object.assign(Error('offline'),{code:'unavailable'});const b=bytes(response);responseBytes+=b;responseMax=Math.max(responseMax,b);return response};
    // Separate measurements of the same public preparation and validation functions.
    let t=performance.now();buildRequest(ctx);prepMs+=performance.now()-t;
    t=performance.now();validateProposal(response,ctx);validationMs+=performance.now()-t;
    const deps={provider,lookup:async id=>state.ledger[id]??null,commit};
    const rev=state.revision;const result=await runTurn(ctx,deps);
    if(i%17===3){assert.equal(result.status,'error');assert.equal(state.revision,rev);errors++;}
    else{assert.equal(result.status,'committed');assert.equal(state.revision,rev+1);if(i%13===0){const count=calls;const again=await runTurn(ctx,deps);assert.deepEqual(again,result);assert.equal(calls,count);assert.equal(state.revision,rev+1);replays++;}}
    if(i===Math.floor(n/2)){const before=sha(state);state=JSON.parse(JSON.stringify(state));assert.equal(sha(state),before);}
    if(i%100===0)peakHeap=Math.max(peakHeap,process.memoryUsage().heapUsed);
  }
  assert.equal(state.revision,n-errors);assert.equal(calls,n);assert.equal(Object.keys(state.ledger).length,n-errors);
  return {digest:sha(state),turns:n,committed:state.revision,errors,replays,calls,npcs:state.people.length,events:state.events.length,elapsedMs:Math.round((performance.now()-start)*100)/100,prepMs:Math.round(prepMs*100)/100,validationMs:Math.round(validationMs*100)/100,requestBytes,responseBytes,requestMax,responseMax,peakHeapMiB:Math.round(peakHeap/1048576*100)/100};
}
for(const n of [100,1000,10000])test('deterministic controlled narrative '+n+' turns',async()=>{const a=await simulate(n),b=await simulate(n);assert.equal(a.digest,b.digest);for(const k of ['committed','errors','replays','calls','npcs','events','requestBytes','responseBytes'])assert.equal(a[k],b[k]);console.log('LOAD '+JSON.stringify({first:a,repeat:b}));});
