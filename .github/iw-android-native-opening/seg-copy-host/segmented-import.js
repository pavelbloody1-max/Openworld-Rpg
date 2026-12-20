import {decodeSaveFile} from './game/save.js';
import {validateState,validateHistory} from './game/validation.js';
const part=(name,version,segments)=>({name,version,segments});

// Lab-only entry point: only the caller's separate experiment store is writable.
// No database choice, policy, or destination identity is accepted from a save.
export async function seedSegmentedSaveCopy(store,file,{makeId=()=>crypto.randomUUID()}={}){
 const incoming=await decodeSaveFile(file);
 const campaignId=makeId(), sourceCampaignId=incoming.state.id;
 if(typeof campaignId!=='string'||!/^[a-zA-Z0-9._-]{1,128}$/u.test(campaignId)||campaignId===sourceCampaignId){
  throw Error('Для тестовой копии нужен отдельный идентификатор.');
 }
 const state={...incoming.state,id:campaignId};
 const history=incoming.history.map(entry=>({...entry,campaignId}));
 validateState(state);validateHistory(state,history);
 const transactionId='qa-copy-'+crypto.randomUUID();
 const receipt={kind:'whole-campaign-copy',version:2,sourceCampaignId,targetCampaignId:campaignId,
   physicalRevision:0,gameRevision:state.revision};
 await store.save({campaignId,transactionId,expectedRevision:null,revision:0,components:[
  part('world',1,[state]),part('history',1,history),part('legacy-fork-receipt',2,[receipt])
 ]});
 return {campaignId,transactionId,state,history};
}
