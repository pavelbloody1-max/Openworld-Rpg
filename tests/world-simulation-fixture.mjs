// Test doubles only. No production trust or persistence is asserted by these fixtures.
export const npc=(id,alive=false,extra={})=>({id,name:id,alive,age:alive?30:82,hp:alive?100:0,location:'place-0',money:0,inventory:{},...extra});
export function world(npcs,withSuccession=true){
  const s={id:'world-1',time:144000,revision:7,hero:{id:'hero'},npcs,family:{people:Object.fromEntries(npcs.map(n=>[n.id,{guardian:null}])),unions:[],households:{},bonds:{}},obligations:[]};
  if(withSuccession)s.succession={anchorId:'hero',deaths:Object.fromEntries(npcs.filter(n=>!n.alive).map(n=>[n.id,{day:100,cause:'old-age'}]))};
  return s;
}
export function evidence(s,{unknownCause=false}={}){
  const rows=new Map(),proofs=new Map(),transactions=new Map();
  for(const n of s.npcs.filter(n=>!n.alive)){
    const d=s.succession?.deaths?.[n.id]??{day:100,cause:unknownCause?null:'old-age'};
    const time=(d.day-1)*1440,eventId='death-'+n.id,operationId='op-'+n.id;
    const row={campaignId:s.id,revision:s.revision,event:{id:eventId,type:'death',time,actors:[n.id],...(d.cause===null?{}:{cause:d.cause})}};
    const proof={campaignId:s.id,npcId:n.id,operationId,expectedRevision:s.revision-1,revision:s.revision,time,cause:d.cause,eventIds:[eventId],outcomes:{family:'complete',household:'complete',estate:'complete',obligations:'complete',succession:'not-applicable'}};
    rows.set(eventId,row);proofs.set(n.id,proof);transactions.set(operationId,{campaignId:s.id,operationId,revision:s.revision,status:'committed',eventIds:[eventId]});
  }
  const authority={readDeathEvents:(c,n)=>c===s.id&&rows.has('death-'+n)?[rows.get('death-'+n)]:[],readCompletion:(c,n)=>c===s.id?proofs.get(n):null,readCommittedTransaction:(c,o)=>c===s.id?transactions.get(o):null,readEvent:(c,e)=>c===s.id?rows.get(e):null};
  return {authority,rows,proofs,transactions};
}
