import {buildRequest,validateProposal,runTurn} from './ai-narrative-engine.js';
const check=(condition,message)=>{if(!condition)throw Error(message)};
const bytes=x=>new TextEncoder().encode(JSON.stringify(x)).length;
const kinds=new Set(['fact','belief','rumor','memory','relationship','promise','event','goal','observation']);
const basePerson=p=>({id:p.id,name:p.name,alive:p.alive,location:p.location});
function viewFor(input,view){
  check(view&&typeof view.audience==='string'&&Array.isArray(view.records)&&view.records.length<=200,'Invalid audience context');
  const speaker=view.audience===input.heroId?null:input.people.find(p=>p.id===view.audience&&p.alive===true&&p.location===input.scene.place);
  check(view.audience===input.heroId||speaker,'Unknown, dead or absent audience');
  const visibleAction=speaker?view.visibleAction:input.action;
  check(typeof visibleAction==='string'&&visibleAction.trim()&&visibleAction.length<=6000,'Missing visible action');
  const records=[];
  for(const record of view.records){if(record?.audience!==view.audience)continue;check(kinds.has(record.kind)&&typeof record.text==='string'&&record.text.trim()&&record.text.length<=2000,'Invalid scoped record');records.push({kind:record.kind,text:record.text})}
  return {speaker,visibleAction,records};
}
// Trusted projection; foreign records and unrecognized fields never enter the saved view.
export function snapshotAudience(input,view){
  const {visibleAction,records}=viewFor(input,view);
  return {audience:view.audience,visibleAction,records:records.map(r=>({...r,audience:view.audience}))};
}
// All scene facts and identity summaries must already be public to the audience.
// A trusted memory adapter supplies the audience and the action that they observed.
export function buildScopedRequest(input,view,{maxBytes=24000,multiSpeaker=false}={}){
  const {speaker,visibleAction,records}=viewFor(input,view);
  const projected={...input,action:visibleAction,people:input.people.map(p=>speaker&&p.id!==speaker.id?basePerson(p):p)};
  const request=buildRequest(projected,{maxBytes});
  const data=JSON.parse(request.messages[1].content);data.audience=view.audience;data.records=[];
  if(speaker)request.messages[0].content+=(multiSpeaker?' Generate dialogue operations and optional knowledge proposals for the designated audience NPC. A knowledge proposal must target another participating NPC, depend on your earlier dialogue and quote its exact spoken words. No disclosure is confirmed before commit.':' Generate only dialogue operations for the designated audience NPC.')+' Do not speak or act for any other character. Use only visible action and audience records. Beliefs and rumors are not world facts.';
  else request.messages[0].content+=' Narrator is limited to the player-visible world and player-authorized records. Never reveal unobserved secrets. Beliefs and rumors are not facts.';
  const render=()=>{request.messages[1].content=JSON.stringify(data);return bytes(request)};
  if(render()>maxBytes){for(const person of data.people){for(const key of Object.keys(person)){if(!['id','name','alive','location'].includes(key))delete person[key]}if(render()<=maxBytes)break}}
  check(render()<=maxBytes,'Mandatory scoped context exceeds budget');
  for(const record of records){data.records.push(record);if(render()>maxBytes){data.records.pop();render()}}
  return request;
}
export function validateScopedProposal(raw,input,view,{candidateReview=false}={}){
  const {speaker}=viewFor(input,view);const proposal=validateProposal(raw,input,{candidateReview:!speaker&&candidateReview===true});
  if(speaker)check(proposal.clarification===null&&proposal.operations.every(o=>o.type==='dialogue'&&o.actor===speaker.id),'Speaker proposal exceeded scope');
  return proposal;
}
export async function runScopedTurn(input,deps,options={}){
  try{
    input=structuredClone(input);deps={...deps};options={...options};
    const view=structuredClone(deps.view);const {visibleAction,records}=viewFor(input,view);
    // Only the authorized records become part of the idempotency input.
    const scoped={...input,narrativeView:{audience:view.audience,visibleAction,records}};
    return await runTurn(scoped,{...deps,provider:async(_request,meta)=>deps.provider(buildScopedRequest(input,view,options),meta),validateResponse:p=>validateScopedProposal(p,input,view,{candidateReview:deps.candidateReview===true})},options);
  }catch{return {status:'error',turnId:input?.turnId,code:'invalid_audience_context',events:[]}}
}
