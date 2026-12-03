import {buildRequest,runTurn} from './ai-narrative-engine.js';
import {runScopedTurn} from './ai-narrative-context.js';
const require=(ok,msg)=>{if(!ok)throw Error(msg)};
// Proposed adapters: the world, registry and memory systems remain authoritative.
export async function prepareTurnContext(command,deps){
  require(typeof deps.readWorld==='function'&&typeof deps.readPeople==='function','Missing read adapter');
  const query={turnId:command.turnId,revision:command.revision,heroId:command.heroId};
  const snapshot=await deps.readWorld(query);
  require(snapshot&&snapshot.revision===command.revision,'Stale world snapshot');
  const people=await deps.readPeople({...query,place:snapshot.scene.place});
  const input={...query,action:command.action,scene:snapshot.scene,laws:snapshot.laws,facts:snapshot.facts,people};
  buildRequest(input); // validate mandatory context before handing it to the caller
  return input;
}
export async function runValidatedTurn(input,deps,options={}){
  const failure=code=>({status:'error',turnId:input?.turnId,code,events:[]});
  if(!deps||typeof deps.findCandidate!=='function'||typeof deps.checkSemantics!=='function'||typeof deps.commit!=='function')return failure('missing_consistency_adapter');
  const guardedCommit=async envelope=>{
    const matches=Object.create(null);
    // These are read-only advisory checks. The final adapter must recheck inside its transaction.
    try{
      for(const op of envelope.proposal.operations.filter(o=>o.type==='createNPC')){
        const candidate=await deps.findCandidate({revision:envelope.input.revision,place:envelope.input.scene.place,profile:structuredClone(op.data)});
        if(candidate?.status==='new')matches[op.actor]={status:'new'};
        else if(candidate?.status==='existing'){
          const p=candidate.profile;
          require(p&&typeof p.id==='string'&&/^[a-zA-Z0-9_:-]{1,100}$/.test(p.id)&&!p.id.startsWith('tmp:')&&p.id!==envelope.input.heroId&&p.alive===true&&p.location===envelope.input.scene.place,'Unavailable candidate');
          matches[op.actor]={status:'existing',id:p.id};
        }else return {status:'rejected'};
      }
      const existingIds=Object.values(matches).filter(m=>m.status==='existing').map(m=>m.id);
      require(new Set(existingIds).size===existingIds.length,'Conflicting identities');
      const verdict=await deps.checkSemantics(structuredClone({...envelope,matches}));
      if(verdict?.status!=='approved')return {status:'rejected'};
    }catch{return {status:'rejected'}}
    const receipt=await deps.commit({...envelope,matches});
    if(receipt?.status==='committed')for(const [temp,match] of Object.entries(matches)){
      const binding=receipt.bindings?.[temp];
      if(match.status==='existing'&&(binding?.status!=='reused'||binding?.id!==match.id))return {status:'unknown'};
      if(match.status==='new'&&binding?.status!=='created')return {status:'unknown'};
    }
    return receipt;
  };
  const adapted={...deps,commit:guardedCommit};
  return deps.view?runScopedTurn(input,adapted,options):runTurn(input,adapted,options);
}
