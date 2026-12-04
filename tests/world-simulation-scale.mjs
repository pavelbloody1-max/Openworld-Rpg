// Reproducible opt-in test coordinator, NOT a production transaction implementation.
// Run only on a temporary checkout with WORLD_SIMULATION_INTEGRATION.patch applied.
import {createHash} from 'node:crypto';
import {createCampaign,playTurn} from '../dist/game/session.js';
import {simulateWorld} from '../dist/game/events.js';
import {switchHero,successorCandidates} from '../dist/game/succession.js';
import {validateState} from '../dist/game/validation.js';
import {emptyArchive,partitionNPCs,restoreNPCs} from '../dist/game/npc-archive.js';
import {legacyArchivePolicy,refreshHistoricalProjection} from '../dist/game/world-simulation-adapter.js';
import {familyClosed} from '../dist/game/world-simulation-estate.js';
import {retainedEstate,hasRetainedEstate} from '../dist/game/world-simulation-history.js';
const check=(x,msg)=>{if(!x)throw Error(msg);};
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const blank=()=>({events:{},deaths:{},proofs:{},transactions:{},cases:{}});
function authority(data){return {readDeathEvents:(id,n)=>data.deaths[n]??[],readEvent:(id,e)=>data.events[e],readCompletion:(id,n)=>data.proofs[n],readCommittedTransaction:(id,op)=>data.transactions[op],readEstateCase:(id,n)=>data.cases[n]};}
function record(state,entry,data,oldHero){
  const deaths=entry.events.filter(e=>e.type==='death');
  if(!deaths.length&&!oldHero)return false;
  const op='tx-'+entry.revision, eventIds=entry.events.map(e=>e.id);
  for(const event of entry.events)data.events[event.id]={campaignId:state.id,revision:entry.revision,event};
  data.transactions[op]={status:'committed',campaignId:state.id,operationId:op,revision:entry.revision,eventIds};
  for(const e of deaths){const npcId=e.actors[0];check(!data.deaths[npcId],'duplicate death '+npcId);data.deaths[npcId]=[data.events[e.id]];}
  for(const npcId of [...deaths.map(e=>e.actors[0]),...(oldHero?[oldHero]:[])]){
    const n=state.npcs.find(n=>n.id===npcId), d=data.deaths[npcId]?.[0];
    if(!n||!d||!familyClosed(state,n))continue;
    const estate=retainedEstate(state,n), pending=hasRetainedEstate(estate);
    // Test completion is conditional on observable postconditions; never move retained assets.
    const emptyResidual=Object.values(state.family.households).some(h=>!h.members.length&&Object.values(h.resources??{}).some(v=>v!==0));
    if(emptyResidual)continue;
    const deathOp='tx-'+d.revision;
    data.proofs[npcId]={campaignId:state.id,npcId,operationId:op,expectedRevision:entry.revision-1,revision:entry.revision,time:d.event.time,cause:d.event.cause??null,eventIds,outcomes:{family:'complete',household:'complete',estate:pending?'pending':'complete',obligations:estate.obligationIds.length?'pending':'complete',succession:'complete'},...(entry.revision!==d.revision?{deathOperationId:deathOp,deathRevision:d.revision,deathEventId:d.event.id}:{})};
    if(pending)data.cases[npcId]={caseId:'case-'+npcId,campaignId:state.id,npcId,assetOwnerId:npcId,deathOperationId:deathOp,status:'pending',revision:entry.revision};
  }
  return true;
}
export async function runWorldScale({years=500,generations=false,restore=false,full=false,step=6}={}){
  check(Number.isInteger(years)&&years>0&&years<=500,'invalid horizon');check(Number.isInteger(step)&&step>0&&step<=6,'invalid step');
  let {state,entry}=await createCampaign({genre:'fantasy',name:'Пробный мир',description:'',rules:'',history:'',location:'',seed:42,difficulty:'story',generations,character:{name:'Элин'}});
  state.id='world-simulation-scale';entry.campaignId=state.id;
  const start=state.time, checkpoints=[100,300,500].filter(y=>y<=years);if(!checkpoints.includes(years))checkpoints.push(years);
  let archive=emptyArchive(),data=blank(),policy; const hash=createHash('sha256'), counts={},diagnostics={},samples=[],results=[];let switches=0,turns=0,restores=0,stopped=null;
  const options=()=>({authority:authority(data),allowDeferredEstates:true});
  const rebind=()=>policy=legacyArchivePolicy(archive,options());rebind();
  function split(){archive=refreshHistoricalProjection(state,archive,options());const ids=new Set(archive.records.map(r=>r.npc.id));const split=partitionNPCs({...state,npcs:state.npcs.filter(n=>!ids.has(n.id))},archive,options());archive=split.archive;const rebuilt=restoreNPCs(split.active,archive);check(digest(rebuilt)===digest(state.npcs),'lossy archive split');state.npcs=rebuilt;rebind();}
  function journal(e){hash.update(JSON.stringify(e)+'\n');for(const event of e.events??[])counts[event.type]=(counts[event.type]??0)+1;}
  journal(entry);
  const onBirthDiagnostic=d=>{for(const r of d.reasons??[])diagnostics[r]=(diagnostics[r]??0)+1;};
  function snapshot(year){validateState(state,policy);const pop=policy.populationCounts(state);const ordered=[...samples].sort((a,b)=>a-b);return {year,days:Math.floor((state.time-start)/1440),turns,living:pop.living,dead:state.npcs.filter(n=>!n.alive).length,total:state.npcs.length,archived:pop.archived,pending:pop.pending,deferred:state.npcs.filter(n=>!n.alive).length-pop.archived-pop.pending,households:Object.keys(state.family?.households??{}).length,bonds:state.family?.unions?.length??0,switches,restores,events:{...counts},diagnostics:{...diagnostics},stateSha256:digest(state),archiveSha256:digest(archive),evidenceSha256:digest(data),journalSha256:hash.copy().digest('hex'),serializedBytes:new TextEncoder().encode(JSON.stringify({state,archive,data})).length,meanMs:samples.reduce((a,b)=>a+b,0)/Math.max(1,samples.length),p95Ms:ordered[Math.floor((ordered.length-1)*.95)]??0,p99Ms:ordered[Math.floor((ordered.length-1)*.99)]??0,rss:typeof process!=='undefined'&&process.memoryUsage?process.memoryUsage().rss:null};}
  for(const year of checkpoints){const end=start+year*365*1440;
    while(state.time<end){
      if(!state.hero.alive){const candidate=successorCandidates(state).find(n=>n.eligible);if(!generations||!candidate){stopped='no eligible successor';break;}const old=state.hero.id;({state,entry}=switchHero(state,{targetId:candidate.id,reason:'death'},policy));switches++;journal(entry);record(state,entry,data,old);split();continue;}
      const days=Math.min(step,Math.ceil((end-state.time)/1440)),t=Date.now();
      if(full){({state,entry}=await playTurn(state,Array(days).fill('Жду 24 часа').join('. '),{worldSimulation:policy,onBirthDiagnostic}));}
      else{const from=state.time;state.time+=days*1440;state.revision++;const events=[];simulateWorld(state,from,events,{worldSimulation:policy,onBirthDiagnostic});entry={campaignId:state.id,revision:state.revision,time:state.time,events};}
      turns++;journal(entry);if(record(state,entry,data))split();samples.push(Date.now()-t);
      if(restore&&turns%1000===0){({state,archive,data}=JSON.parse(JSON.stringify({state,archive,data})));rebind();validateState(state,policy);restores++;}
    }
    results.push(snapshot(year));if(stopped)break;
  }
  return {mode:full?'full-turn':'background-only',generations,restore,step,stopped,results};
}
