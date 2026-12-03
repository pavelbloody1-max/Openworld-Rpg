import {buildRequest,runTurn,validReceipt,validateProposal} from './ai-narrative-engine.js';
import {runScopedTurn,buildScopedRequest,snapshotAudience} from './ai-narrative-context.js';
const require=(ok,msg)=>{if(!ok)throw Error(msg)};
// Proposed adapters: the world, registry and memory systems remain authoritative.
export async function prepareTurnContext(command,deps){
  require(typeof deps.readWorld==='function'&&typeof deps.readPeople==='function','Missing read adapter');
  command=structuredClone(command);deps={...deps};
  const query={turnId:command.turnId,revision:command.revision,heroId:command.heroId};
  const snapshot=structuredClone(await deps.readWorld(structuredClone(query)));
  require(snapshot&&snapshot.revision===query.revision&&(snapshot.heroId===undefined||snapshot.heroId===query.heroId),'Stale world snapshot');
  const read=structuredClone(await deps.readPeople({...query,place:snapshot.scene.place}));
  require(Array.isArray(read)||read?.revision===query.revision,'Stale people snapshot');const people=Array.isArray(read)?read:read.people;
  const input={...query,...(snapshot.time!==undefined?{time:snapshot.time}:{}),action:command.action,scene:snapshot.scene,laws:snapshot.laws,facts:snapshot.facts,people};
  buildRequest(input); // validate mandatory context before handing it to the caller
  return input;
}
export async function runValidatedTurn(input,deps,options={}){
  const failure=code=>({status:'error',turnId:input?.turnId,code,events:[]});
  if(!deps||typeof deps.findCandidate!=='function'||typeof deps.checkSemantics!=='function'||typeof deps.commit!=='function')return failure('missing_consistency_adapter');
  try{input=structuredClone(input);deps={...deps};options={...options};if(deps.view)deps.view=structuredClone(deps.view);}catch{return failure('invalid_input_or_model_response')}
  const guardedCommit=async envelope=>{
    const matches=Object.create(null);
    // These are read-only advisory checks. The final adapter must recheck inside its transaction.
    try{
      for(const op of envelope.proposal.operations.filter(o=>o.type==='createNPC')){
        const candidate=await deps.findCandidate({revision:envelope.input.revision,place:envelope.input.scene.place,profile:structuredClone(op.data)});
        if(candidate?.status==='new')matches[op.actor]={status:'new'};
        else if(candidate?.status==='existing'){
          const p=candidate.profile;
          require(p&&typeof p.id==='string'&&/^[a-zA-Z0-9-]{1,80}$/.test(p.id)&&!p.id.startsWith('tmp:')&&p.id!==envelope.input.heroId&&p.alive===true&&p.location===envelope.input.scene.place,'Unavailable candidate');
          matches[op.actor]={status:'existing',id:p.id};
        }else return {status:'rejected'};
      }
      const existingIds=Object.values(matches).filter(m=>m.status==='existing').map(m=>m.id);
      require(new Set(existingIds).size===existingIds.length,'Conflicting identities');
      const verdict=await deps.checkSemantics(structuredClone({...envelope,matches}));
      if(verdict?.status!=='approved')return {status:'rejected'};
    }catch{return {status:'rejected'}}
    const receipt=await deps.commit(structuredClone({...envelope,matches}));
    if(receipt?.status==='committed'&&!validReceipt(receipt,envelope.input,envelope.proposal,matches,true))return {status:'unknown'};
    return receipt;
  };
  const adapted={...deps,candidateReview:true,commit:guardedCommit};
  return deps.view?runScopedTurn(input,adapted,options):runTurn(input,adapted,options);
}

// Multi-speaker preparation is read-only. Scene identity/facts must be common-public;
// individual records and observable actions are provided by the authorized memory adapter.
function sceneViews(input,views){
  require(Array.isArray(views)&&views.length>=2&&views.length<=8,'Invalid speaker count');
  const result=views.map(v=>snapshotAudience(input,v));
  const ids=result.map(v=>v.audience);
  require(!ids.includes(input.heroId)&&new Set(ids).size===ids.length,'Invalid scene speakers');
  return result;
}
export async function prepareSceneContext(command,deps){
  command=structuredClone(command);deps={...deps};
  const input=await prepareTurnContext(command,{...deps,readWorld:async q=>{const s=structuredClone(await deps.readWorld(q));require(s?.heroId===q.heroId,'Missing or stale hero snapshot');return s},readPeople:async q=>{const s=structuredClone(await deps.readPeople(q));require(s?.revision===q.revision&&Array.isArray(s.people),'Missing or stale people revision');return s}});
  require(Number.isSafeInteger(input.time)&&input.time>=0&&typeof deps.readAudience==='function','Missing time or audience adapter');
  const participants=command.participants??input.people.filter(p=>p.alive&&p.location===input.scene.place).map(p=>p.id);
  require(Array.isArray(participants)&&participants.length>=2&&participants.length<=8&&new Set(participants).size===participants.length&&participants.every(id=>input.people.some(p=>p.id===id&&p.alive&&p.location===input.scene.place)),'Invalid participants');
  const views=[];
  for(const audience of participants){
    const view=structuredClone(await deps.readAudience({turnId:input.turnId,revision:input.revision,time:input.time,heroId:input.heroId,place:input.scene.place,participants:[...participants],audience}));
    require(view?.revision===input.revision&&view.time===input.time&&view.audience===audience,'Stale audience snapshot');views.push(view);
  }
  return {...input,narrativeViews:sceneViews(input,views)};
}
// A speaker may propose explicit knowledge transfer only through its own spoken words.
// This does not grant knowledge: the transaction must verify perception and permission.
function validateSceneProposal(raw,input,authors,participants=authors){
  const p=validateProposal(raw,input);require(p.clarification===null,'Private clarification forbidden');
  const previous=new Map();
  for(const o of p.operations){
    require(authors.has(o.actor)&&['dialogue','knowledge'].includes(o.type),'Scene scope exceeded');
    require(o.dependsOn.every(id=>previous.get(id)?.actor===o.actor),'Cross-speaker dependency forbidden before confirmation');
    if(o.type==='knowledge')require(o.actor!==o.data.target&&participants.has(o.data.target)&&o.dependsOn.some(id=>{const d=previous.get(id);return d?.type==='dialogue'&&d.data.text===o.data.text}),'Ungrounded disclosure');
    previous.set(o.id,o);
  }
  return p;
}
// All speaker responses are proposals; no inter-speaker disclosure or commit until the full batch is ready.
export async function runMultiSpeakerTurn(input,deps,options={}){
  const turnId=input?.turnId;
  try{
    input=structuredClone(input);deps={...deps};options={...options};
    require(!deps.view&&typeof deps.provider==='function','Invalid scene adapter');
    require(Number.isSafeInteger(input.time)&&input.time>=0,'Missing scene time');
    const views=sceneViews(input,input.narrativeViews);input={...input,narrativeViews:views};
    const allowed=new Set(views.map(v=>v.audience));
    const validateResponse=p=>validateSceneProposal(p,input,allowed);
    return await runValidatedTurn(input,{...deps,validateResponse,provider:async(_request,meta)=>{
      const operations=[];
      for(const [i,view] of views.entries()){
        if(meta.signal.aborted)throw Object.assign(Error('Scene cancelled'),{code:'cancelled'});
        const request=buildScopedRequest(input,view,options);
        request.messages[0].content=request.messages[0].content.replace('Generate only dialogue operations for the designated audience NPC.','Generate dialogue operations and optional knowledge proposals for the designated audience NPC. A knowledge proposal must target another participating NPC, depend on your earlier dialogue and quote its exact spoken words. No disclosure is confirmed before commit.');
        require(new TextEncoder().encode(JSON.stringify(request)).length<=(options.maxBytes??24000),'Scene request budget exceeded');
        const p=validateSceneProposal(await deps.provider(request,meta),input,new Set([view.audience]),allowed);
        const ids=new Map(p.operations.map((o,j)=>[o.id,`speaker-${i+1}-op-${j+1}`]));
        for(const o of p.operations)operations.push({...o,id:ids.get(o.id),dependsOn:o.dependsOn.map(d=>ids.get(d))});
        require(operations.length<=24,'Scene operation budget exceeded');
      }
      return {version:1,turnId:input.turnId,revision:input.revision,operations,clarification:null};
    }},options);
  }catch{return {status:'error',turnId,code:'invalid_scene_context',events:[]}}
}
