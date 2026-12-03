// Trust boundary: authority is supplied by the host, never by a save or narrative proposal.
const id=x=>typeof x==='string'&&/^[a-z0-9-]{1,80}$/i.test(x);
const int=x=>Number.isSafeInteger(x)&&x>=0;
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const check=(ok,message)=>{if(!ok)throw Error(message);};
const own=(o,k)=>o&&Object.hasOwn(o,k)?o[k]:undefined;
export const deathCauses=Object.freeze(['old-age','combat','survival','illness','accident']);
const cause=x=>x===null||deathCauses.includes(x);
const dayOf=t=>Math.floor(t/1440)+1;
const sameIds=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((x,i)=>x===b[i]);
const uniqueIds=a=>Array.isArray(a)&&a.length>0&&a.every(id)&&new Set(a).size===a.length;
const eventValid=(r,campaign)=>obj(r)&&r.campaignId===campaign&&int(r.revision)&&obj(r.event)&&id(r.event.id)&&int(r.event.time)&&Array.isArray(r.event.actors)&&r.event.actors.every(id);
const result=(status,detail,fact=null,completion=null)=>({status,detail,fact,completion});
// A typed death event supplies exact minutes, never parse narrative text for cause.
// A succession death record supplies day and cause, not exact minutes.
export function resolveDeath(state,npc,authority){
  check(id(state?.id)&&int(state.time)&&int(state.revision)&&id(npc?.id),'invalid history input');
  if(npc.alive!==false||npc.hp!==0)return result('CONFLICT','not a dead NPC');
  const stored=own(state.succession?.deaths,npc.id);
  if(stored!==undefined&&(!obj(stored)||!int(stored.day)||stored.day<1||stored.day>dayOf(state.time)||!deathCauses.includes(stored.cause)))return result('CONFLICT','invalid succession death');
  const entries=authority?.readDeathEvents?.(state.id,npc.id)??[];
  if(!Array.isArray(entries)||entries.some(e=>!eventValid(e,state.id)||e.revision>state.revision||e.event.type!=='death'||!sameIds(e.event.actors,[npc.id])||e.event.time>state.time||(e.event.cause!==undefined&&!cause(e.event.cause))))return result('CONFLICT','invalid death event');
  if(entries.length>1)return result('CONFLICT','multiple death events');
  const row=entries[0];
  const fact=row?{day:dayOf(row.event.time),time:row.event.time,cause:row.event.cause??stored?.cause??null,eventId:row.event.id,revision:row.revision}:stored?{day:stored.day,time:null,cause:stored.cause,eventId:null,revision:null}:null;
  if(!fact)return result('INSUFFICIENT','no verified death evidence');
  if((stored&&(stored.day!==fact.day||stored.cause!==fact.cause))||(npc.birth&&(!int(npc.birth.day)||npc.birth.day<1||npc.birth.day>fact.day)))return result('CONFLICT','inconsistent death chronology');
  if(!row)return result('PARTIAL','exact event missing',fact);
  return result(fact.cause===null?'PARTIAL':'CONFIRMED',fact.cause===null?'cause unknown':'typed death confirmed',fact);
}
// All five completion outcomes must come from the authoritative transaction, not inferred from recordDeath's boolean.
export function inspectCompletion(state,npc,authority){
  const history=resolveDeath(state,npc,authority), f=history.fact;
  if(history.status==='CONFLICT'||!f||f.time===null)return history;
  const p=authority?.readCompletion?.(state.id,npc.id);
  if(p==null)return result('INSUFFICIENT','no committed lifecycle proof',f);
  if(!obj(p)||p.campaignId!==state.id||p.npcId!==npc.id||!id(p.operationId)||!int(p.expectedRevision)||!int(p.revision)||p.revision!==p.expectedRevision+1||(p.deathRevision??p.revision)!==f.revision||p.revision<f.revision||p.revision>state.revision||p.time!==f.time||p.cause!==f.cause||!uniqueIds(p.eventIds)||(p.deathEventId??f.eventId)!==f.eventId||!obj(p.outcomes))return result('CONFLICT','completion contradicts death',f);
  const keys=['family','household','estate','obligations','succession'];
  if(!keys.every(k=>['complete','pending','not-applicable'].includes(p.outcomes[k])))return result('CONFLICT','invalid completion outcomes',f);
  // Mandatory outcomes may be pending, but never silently N/A. Check transaction and journal first.
  if(keys.slice(0,4).some(k=>p.outcomes[k]==='not-applicable'))return result('INSUFFICIENT','mandatory outcome not confirmed',f);
  const deathOp=p.deathOperationId??p.operationId;
  if(!id(deathOp))return result('CONFLICT','invalid death operation ID',f);
  const deathTx=authority?.readCommittedTransaction?.(state.id,deathOp);
  if(!obj(deathTx)||deathTx.status!=='committed'||deathTx.campaignId!==state.id||deathTx.operationId!==deathOp||deathTx.revision!==f.revision||!uniqueIds(deathTx.eventIds)||!deathTx.eventIds.includes(f.eventId))return result('INSUFFICIENT','death transaction not durably confirmed',f);
  const original=authority?.readEvent?.(state.id,f.eventId);
  if(!eventValid(original,state.id)||original.revision!==f.revision||original.event.id!==f.eventId||original.event.type!=='death'||!sameIds(original.event.actors,[npc.id])||original.event.time!==f.time||(original.event.cause!==undefined&&original.event.cause!==f.cause))return result('CONFLICT','death event mismatch',f);
  const tx=authority?.readCommittedTransaction?.(state.id,p.operationId);
  if(!obj(tx)||tx.status!=='committed'||tx.campaignId!==state.id||tx.operationId!==p.operationId||tx.revision!==p.revision||!sameIds(tx.eventIds,p.eventIds))return result('INSUFFICIENT','transaction not durably confirmed',f);
  if(p.revision===f.revision&&(deathOp!==p.operationId||!p.eventIds.includes(f.eventId)))return result('CONFLICT','same-revision completion must be in death transaction',f);
  for(const eventId of p.eventIds){
    const e=authority?.readEvent?.(state.id,eventId);
    if(!eventValid(e,state.id)||e.revision!==p.revision||e.event.id!==eventId||e.event.time>state.time)return result('CONFLICT','missing or inconsistent journal event',f);
    if(eventId===f.eventId&&(e.event.type!=='death'||!sameIds(e.event.actors,[npc.id])||e.event.time!==f.time||(e.event.cause!==undefined&&e.event.cause!==f.cause)))return result('CONFLICT','death event mismatch',f);
  }
  if(keys.some(k=>p.outcomes[k]==='pending'))return result('PENDING','committed death, unfinished lifecycle operation',f,structuredClone(p));
  return result('COMPLETE','committed lifecycle verified',f,structuredClone(p));
}
// Conservative debt/estate inventory. Never transfers assets or assigns heirs.
export function retainedEstate(state,npc){
  check(npc?.alive===false&&id(npc.id)&&int(npc.money)&&obj(npc.inventory)&&Object.values(npc.inventory).every(n=>int(n)&&n>0),'invalid deceased estate');
  const equipment=npc.equipment??[];check(Array.isArray(equipment)&&equipment.every(x=>typeof x==='string'),'invalid equipment');
  const obligations=(state.obligations??[]).filter(o=>o.status==='open'&&((o.actorId??'hero')===npc.id||o.npc===npc.id)).map(o=>o.id);
  return {npcId:npc.id,money:npc.money,inventory:structuredClone(npc.inventory),equipment:structuredClone(equipment),obligationIds:obligations};
}
export function hasRetainedEstate(e){return e.money!==0||Object.keys(e.inventory).length>0||e.equipment.length>0||e.obligationIds.length>0;}
