// Read-only legacy recovery proposal. Never truncates history or changes a campaign.
// Host must validate and explicitly publish an independent copy via approved importCopy.
export function prepareLegacyRecovery(record,history,{validateState,validateHistory,manual=false}={}){
  if(!record||!Array.isArray(history)||typeof validateState!=='function'||typeof validateHistory!=='function'||![false,true,'succession'].includes(manual))throw Error('invalid recovery input');
  const fallbacks=[record.previous,record.preSwitch,record.manual].filter(x=>Number.isSafeInteger(x?.revision)&&x.revision>=0).sort((a,b)=>b.revision-a.revision);
  const candidates=manual?[manual==='succession'?record.preSwitch:record.manual]:[record.current,...fallbacks];
  for(const state of candidates.filter(Boolean)){
    if(!Number.isSafeInteger(state.revision)||state.revision<0)continue;const relevant=history.slice(0,state.revision+1);
    try{if(validateState(state)===false||validateHistory(state,relevant)===false)continue;}catch{continue;}
    const recovered=state!==record.current||history.length!==relevant.length;
    return {snapshot:{state:structuredClone(state),history:structuredClone(relevant)},requiresCopy:Boolean(manual||recovered),recovered:!manual&&recovered,sourceCampaignId:record.id,sourceRevision:record.current?.revision??null,rejectedJournalEntries:history.length-relevant.length};
  }
  throw Error('no valid recovery checkpoint');
}
