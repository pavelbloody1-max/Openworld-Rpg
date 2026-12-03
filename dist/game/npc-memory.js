// NPC Memory contract 1. Trusted game-engine boundary; no world mutations.
const kinds=['episode','semantic','social','emotional','intention'];
const claims=['observation','knowledge','report','assumption','rumor','belief','mistaken','lie','unknown'];
const sources=['observed','participated','conversation','letter','testimony','rumor','announcement','document','book','family','education','inference','legacy'];
const scopes=['private','participants','family','restricted','public'];
const intentionTypes=['promise','intention','request','agreement','unknown'];
const statuses=['active','open','fulfilled','broken','cancelled','outdated','refuted','confirmed','clarified'];
const relations=['clarifies','refutes','confirms','supersedes','resolves'];
const transferTypes=['conversation','letter','testimony','rumor','announcement','document','book','family','education'];
const transferClaims=['report','rumor','belief','assumption','lie','knowledge'];
const ok=x=>{if(!x)throw new Error('NPC_MEMORY_INVALID');};
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&(Object.getPrototypeOf(x)===Object.prototype||Object.getPrototypeOf(x)===null);
const id=x=>typeof x==='string'&&/^[\p{L}\p{N}_.:@-]{1,160}$/u.test(x);
const num=x=>Number.isSafeInteger(x)&&x>=0;
const str=(x,n)=>typeof x==='string'&&x.length>0&&x.length<=n;
const nullable=(x,f)=>x===null||f(x);
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const keys=(x,allowed)=>ok(obj(x)&&Object.keys(x).every(k=>allowed.includes(k)));
const words=s=>new Set(s.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu)||[]);
const copy=x=>JSON.parse(JSON.stringify(x));
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const equalJSON=(a,b)=>a===b||(Array.isArray(a)&&Array.isArray(b)?a.length===b.length&&a.every((x,i)=>equalJSON(x,b[i])):obj(a)&&obj(b)&&Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&equalJSON(a[k],b[k])));
const def=(x,d)=>x===undefined?d:x;
// Array.every/map skip holes; normalize from own indexed elements, not a caller iterator.
function denseArray(value,max,valid=()=>true){
  ok(Array.isArray(value)&&value.length<=max);
  const result=[];
  for(let i=0;i<value.length;i++){ok(Object.hasOwn(value,i));const item=value[i];ok(valid(item));result.push(item);}
  return result;
}
const fields=['opId','owner','eventId','eventTime','learnedAt','place','participants','kind','claim','text','source','scope','significance','emotion','confidence','status','related','relation','subject','transferFrom','author','learnedAtKnown','intentionType','obligationRef'];
const queryFields=['participant','eventId','place','kind','from','to','keywords','asOf','status','subject','limit','maxChars','maxRecordChars','related','eventFrom','eventTo','sourceType','claim','order','sceneParticipants','scenePlace','includePromises','intentionType'];
function normalize(raw,exists){
  keys(raw,fields);
  const r={opId:raw.opId,owner:raw.owner,eventId:raw.eventId??null,eventTime:raw.eventTime??null,learnedAt:raw.learnedAt,learnedAtKnown:def(raw.learnedAtKnown,true),place:raw.place??null,participants:def(raw.participants,[]),kind:raw.kind,claim:def(raw.claim,'unknown'),text:raw.text,source:raw.source,scope:def(raw.scope,'private'),significance:def(raw.significance,0),emotion:raw.emotion??null,confidence:raw.confidence??null,status:def(raw.status,'active'),related:raw.related??null,relation:raw.relation??null,subject:raw.subject??null,transferFrom:raw.transferFrom??null,author:def(raw.author,raw.owner),intentionType:def(raw.intentionType,raw.kind==='intention'?'unknown':null),obligationRef:raw.obligationRef??null};
  ok(id(r.opId)&&r.opId.length<=157&&id(r.owner)&&exists(r.owner)===true&&id(r.author)&&exists(r.author)===true);
  ok(nullable(r.eventId,id)&&nullable(r.eventTime,num)&&num(r.learnedAt)&&(r.eventTime===null||r.eventTime<=r.learnedAt)&&nullable(r.place,id));
  r.participants=[...new Set(denseArray(r.participants,64,x=>id(x)&&exists(x)===true))].sort(cmp);
  ok(kinds.includes(r.kind)&&claims.includes(r.claim)&&str(r.text,4096)&&scopes.includes(r.scope)&&statuses.includes(r.status));
  ok(r.kind==='intention'?intentionTypes.includes(r.intentionType)&&nullable(r.obligationRef,id):r.intentionType===null&&r.obligationRef===null&&!['open','fulfilled','broken','cancelled'].includes(r.status));
  ok(num(r.significance)&&r.significance<=100&&nullable(r.emotion,x=>str(x,160))&&nullable(r.confidence,x=>typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=1));
  ok(nullable(r.related,id)&&nullable(r.relation,x=>relations.includes(x))&&Boolean(r.related)===Boolean(r.relation)&&nullable(r.subject,id)&&nullable(r.transferFrom,id));
  keys(r.source,['type','actor','ref']);r.source={type:r.source.type,actor:r.source.actor??null,ref:r.source.ref??null};
  ok(typeof r.learnedAtKnown==='boolean'&&(r.learnedAtKnown||r.source.type==='legacy'));
  ok(sources.includes(r.source.type)&&nullable(r.source.actor,x=>id(x)&&exists(x)===true)&&nullable(r.source.ref,id));
  // JSON has no distinct negative zero; canonicalize before storage.
  for(const key of ['learnedAt','eventTime','significance','confidence'])if(r[key]===0)r[key]=0;
  return r;
}
function packed(r){
  const out={opId:r.opId,id:r.id,owner:r.owner,learnedAt:r.learnedAt,kind:r.kind,text:r.text,source:{type:r.source.type}};
  for(const key of ['actor','ref'])if(r.source[key]!==null)out.source[key]=r.source[key];
  for(const key of ['eventId','eventTime','place','emotion','confidence','related','relation','subject','transferFrom','obligationRef'])if(r[key]!==null)out[key]=r[key];
  if(r.participants.length)out.participants=[...r.participants];
  if(r.claim!=='unknown')out.claim=r.claim;if(r.scope!=='private')out.scope=r.scope;if(r.significance!==0)out.significance=r.significance;if(r.status!=='active')out.status=r.status;if(r.author!==r.owner)out.author=r.author;if(!r.learnedAtKnown)out.learnedAtKnown=false;if(r.kind==='intention'&&r.intentionType!=='unknown')out.intentionType=r.intentionType;
  return out;
}
function validateQuery(q){
  keys(q,queryFields);
  for(const k of ['participant','eventId','place','subject','related','scenePlace'])if(q[k]!==undefined)ok(id(q[k]));
  for(const k of ['from','to','asOf','eventFrom','eventTo'])if(q[k]!==undefined)ok(num(q[k]));
  ok((q.from??0)<=(q.to??Number.MAX_SAFE_INTEGER)&&(q.eventFrom??0)<=(q.eventTo??Number.MAX_SAFE_INTEGER));
  if(q.intentionType!==undefined)ok(intentionTypes.includes(q.intentionType));
  if(q.includePromises!==undefined)ok(typeof q.includePromises==='boolean');
  if(q.sceneParticipants!==undefined)q={...q,sceneParticipants:denseArray(q.sceneParticipants,64,id)};
  if(q.sourceType!==undefined)ok(sources.includes(q.sourceType));if(q.claim!==undefined)ok(claims.includes(q.claim));if(q.order!==undefined)ok(['recent','relevance'].includes(q.order));
  if(q.kind!==undefined)ok(kinds.includes(q.kind));if(q.status!==undefined)ok(statuses.includes(q.status));
  if(q.keywords!==undefined)ok(typeof q.keywords==='string'&&q.keywords.length<=512);
  for(const [k,max] of [['limit',1000],['maxChars',1000000],['maxRecordChars',20000]])if(q[k]!==undefined)ok(num(q[k])&&q[k]<=max);
  return q;
}
export function createNPCMemory({exists,authorize,now}={},saved=null){
  ok(typeof exists==='function'&&typeof authorize==='function'&&typeof now==='function');
  const rows=new Map(),owners=new Map(),pools=new Map(),textIds=new Map(),corrections=new Map();
  const tick=()=>{const t=now();ok(num(t));return t;};
  const keyOf=op=>'nm:'+op;
  const hydrate=r=>({...r,text:pools.get(r.text)});
  const rawFor=r=>{const {id,...raw}=hydrate(r);return raw;};
  const verifyLinks=r=>{
    if(r.related){const old=rows.get(r.related);ok(old&&old.owner===r.owner&&old.learnedAt<=r.learnedAt&&old.subject===r.subject);if(r.relation==='resolves')ok(old.kind==='intention'&&r.kind==='intention'&&old.intentionType===r.intentionType&&old.obligationRef===r.obligationRef&&['fulfilled','broken','cancelled','outdated'].includes(r.status));}
    if(r.transferFrom){const old=rows.get(r.transferFrom);ok(old&&old.owner===r.source.actor&&old.owner!==r.owner&&old.learnedAt<=r.learnedAt&&old.eventId===r.eventId&&old.eventTime===r.eventTime&&old.subject===r.subject&&old.scope===r.scope&&old.author===r.author&&old.kind===r.kind&&old.intentionType===r.intentionType&&r.obligationRef===null&&transferTypes.includes(r.source.type)&&transferClaims.includes(r.claim)&&r.related===null&&r.status==='active'&&r.place===null&&r.significance===0&&r.emotion===null&&same(r.participants,[old.owner,r.owner].sort(cmp))&&pools.get(old.text)===r.text);}
  };
  function insert(r){
    const mid=keyOf(r.opId);ok(!rows.has(mid)&&rows.size<2000000);verifyLinks(r);
    let t=textIds.get(r.text);if(t===undefined){t=pools.size;pools.set(t,r.text);textIds.set(r.text,t);}
    const row={...r,id:mid,text:t};rows.set(mid,row);
    if(!owners.has(r.owner))owners.set(r.owner,[]);Object.defineProperty(row,'seq',{value:owners.get(r.owner).length});owners.get(r.owner).push(row);
    if(r.related){if(!corrections.has(r.related))corrections.set(r.related,[]);const history=corrections.get(r.related);if(history.length&&history[history.length-1].learnedAt>row.learnedAt)history.unsorted=true;history.push(row);}
    return mid;
  }
  const revision=owner=>{ok(id(owner)&&exists(owner)===true);return owners.get(owner)?.length??0;};
  const checkRevision=(owner,expected)=>{if(expected!==undefined)ok(num(expected)&&expected===revision(owner));};
  function register(raw,expectedRevision){
    const r=normalize(raw,exists);ok(r.transferFrom===null&&r.learnedAt<=tick());
    const mid=keyOf(r.opId),old=rows.get(mid);if(old){ok(same(rawFor(old),r));return mid;}
    checkRevision(r.owner,expectedRevision);verifyLinks(r);ok(authorize({action:'record',record:copy(r)})===true);return insert(r);
  }
  function transfer(input,expectedRevision){
    keys(input,['opId','from','to','memoryId','learnedAt','type','ref','confidence','claim']);
    const {opId,from,to,memoryId,learnedAt,type,ref=null,confidence=null,claim='report'}=input;
    ok(id(from)&&id(to)&&from!==to&&id(memoryId)&&num(learnedAt)&&learnedAt<=tick()&&transferTypes.includes(type)&&transferClaims.includes(claim));
    const old=rows.get(memoryId);ok(old&&old.owner===from&&old.learnedAt<=learnedAt);
    const r=normalize({opId,owner:to,eventId:old.eventId,eventTime:old.eventTime,learnedAt,participants:[from,to],kind:old.kind,intentionType:old.intentionType,claim,text:pools.get(old.text),source:{type,actor:from,ref},scope:old.scope,confidence,subject:old.subject,transferFrom:old.id,author:old.author},exists);
    const mid=keyOf(opId),prior=rows.get(mid);if(prior){ok(same(rawFor(prior),r));return mid;}
    checkRevision(r.owner,expectedRevision);ok(authorize({action:'transfer',from,to,record:copy(hydrate(old)),received:copy(r)})===true);return insert(r);
  }
  function visible(r,asOf){return r.learnedAt<=asOf;}
  function statusAt(r,asOf){
    const history=corrections.get(r.id);let last=null;
    if(history&&!history.unsorted){
      // Chronological histories admit an upper bound; insertion order breaks ties.
      let lo=0,hi=history.length;while(lo<hi){const mid=lo+Math.floor((hi-lo)/2);if(history[mid].learnedAt<=asOf)lo=mid+1;else hi=mid;}if(lo)last=history[lo-1];
    }else if(history){for(const x of history)if(visible(x,asOf)&&(!last||x.learnedAt>last.learnedAt||(x.learnedAt===last.learnedAt&&x.seq>last.seq)))last=x;}
    return last?(last.relation==='resolves'?last.status:({refutes:'refuted',confirms:'confirmed',clarifies:'clarified',supersedes:'outdated'}[last.relation])):r.status;
  }
  function present(r,asOf){
    const {opId,transferFrom,source,text,...rest}=hydrate(r);
    return {...rest,participants:[...rest.participants],text,source:{type:source.type,actor:source.actor},effectiveStatus:statusAt(r,asOf)};
  }
  function retrieve(owner,query={}){
    const q=validateQuery(query),current=tick(),asOf=q.asOf??current;ok(asOf<=current);
    const tokens=words(q.keywords??''),scene=new Set(q.sceneParticipants??[]),matches=[],hitsByText=new Map();
    for(const r of owners.get(owner)||[]){
      if(!visible(r,asOf)||(q.participant&&!r.participants.includes(q.participant))||(q.eventId&&q.eventId!==r.eventId)||(q.place&&q.place!==r.place)||(q.kind&&q.kind!==r.kind)||(q.intentionType&&q.intentionType!==r.intentionType)||(q.subject&&q.subject!==r.subject)||(q.related&&q.related!==r.related&&q.related!==r.id)||(q.sourceType&&q.sourceType!==r.source.type)||(q.claim&&q.claim!==r.claim)||(q.eventFrom!==undefined&&(r.eventTime===null||r.eventTime<q.eventFrom))||(q.eventTo!==undefined&&(r.eventTime===null||r.eventTime>q.eventTo))||(q.from!==undefined&&r.learnedAt<q.from)||(q.to!==undefined&&r.learnedAt>q.to))continue;
      const status=statusAt(r,asOf);if(q.status&&q.status!==status)continue;
      let hit=0;if(tokens.size){const cached=hitsByText.get(r.text);if(cached!==undefined)hit=cached;else{const w=words(pools.get(r.text));for(const t of tokens)if(w.has(t))hit++;if(hitsByText.size<4096)hitsByText.set(r.text,hit);}if(!hit&&!(q.includePromises&&r.kind==='intention'&&status==='open'))continue;}
      const actorHits=r.participants.reduce((n,p)=>n+Number(scene.has(p)),0);
      const score=hit*100+actorHits*70+(status==='open'?250:0)+(q.scenePlace&&q.scenePlace===r.place?30:0)+r.significance+Math.round((r.confidence??0)*10)+Math.max(0,20-Math.floor((asOf-r.learnedAt)/525600));
      matches.push({r,score});
    }
    matches.sort((a,b)=>(q.order==='recent'?0:b.score-a.score)||b.r.learnedAt-a.r.learnedAt||b.r.seq-a.r.seq||cmp(a.r.id,b.r.id));
    const out=[],budget=q.maxChars??16000,per=q.maxRecordChars??5000;ok(budget>=2);
    let chars=2;
    for(const {r} of matches){if(out.length>=(q.limit??20))break;const p=present(r,asOf),size=JSON.stringify(p).length;if(size>per||chars+size+(out.length?1:0)>budget)continue;chars+=size+(out.length?1:0);out.push(p);}
    return out;
  }
  function bind(owner){
    ok(id(owner)&&exists(owner)===true);
    const read=(mid,asOf)=>{const current=tick(),t=def(asOf,current);ok(id(mid)&&num(t)&&t<=current);const r=rows.get(mid);return r&&r.owner===owner&&visible(r,t)?{r,t}:null;};
    const summary=(q={})=>{
      q=validateQuery(q);const records=retrieve(owner,{...q,maxChars:1000000,maxRecordChars:20000}),out={version:1,revision:'00000000',records:[]},budget=q.maxChars??16000;
      let chars=JSON.stringify(out).length;if(chars>budget)return null;
      for(const r of records){const text=Array.from(r.text).slice(0,240).join(''),entry={id:r.id,eventId:r.eventId,learnedAt:r.learnedAt,learnedAtKnown:r.learnedAtKnown,text,truncated:text!==r.text,claim:r.claim,source:r.source,status:r.effectiveStatus,intentionType:r.intentionType,significance:r.significance,emotion:r.emotion};const size=JSON.stringify(entry).length;if(size>(q.maxRecordChars??5000)||chars+size+(out.records.length?1:0)>budget)continue;chars+=size+(out.records.length?1:0);out.records.push(entry);}
      out.records.sort((a,b)=>a.learnedAt-b.learnedAt||rows.get(a.id).seq-rows.get(b.id).seq);
      let h=2166136261;for(const c of JSON.stringify(out.records))h=Math.imul(h^c.codePointAt(0),16777619);out.revision=(h>>>0).toString(16).padStart(8,'0');return out;
    };
    return Object.freeze({get:(mid,asOf)=>{const item=read(mid,asOf);return item?present(item.r,item.t):null;},canRead:(mid,asOf)=>Boolean(read(mid,asOf)),search:q=>retrieve(owner,q),context:(q={})=>retrieve(owner,{...q,includePromises:true}),recent:(q={})=>retrieve(owner,{...q,order:'recent'}),interactions:(participant,q={})=>retrieve(owner,{...q,participant}),promises:(q={})=>retrieve(owner,{...q,kind:'intention',status:'open'}),summary});
  }
  function serialize(){return {version:1,texts:[...pools.values()],records:Array.from(rows.values(),packed)};}
  function migrate(input,expectedRevision){
    keys(input,['opId','owner','text','learnedAt','learnedAtKnown','author','sourceRef','kind','participants']);
    return register({opId:input.opId,owner:input.owner,text:input.text,learnedAt:input.learnedAt,learnedAtKnown:input.learnedAtKnown,author:input.author,participants:input.participants,kind:input.kind??'episode',claim:'unknown',source:{type:'legacy',ref:input.sourceRef},scope:'private'},expectedRevision);
  }
  if(saved!==null){
    keys(saved,['version','texts','records']);ok(saved.version===1&&Array.isArray(saved.texts)&&Array.isArray(saved.records)&&saved.records.length<=2000000&&saved.texts.length<=saved.records.length);
    const texts=denseArray(saved.texts,saved.records.length,t=>str(t,4096));ok(new Set(texts).size===texts.length);
    const records=denseArray(saved.records,2000000,obj);
    for(const row of records){ok(obj(row)&&num(row.text)&&row.text<texts.length);const {id:mid,...raw}=row;const r=normalize({...raw,text:texts[row.text]},exists);ok(mid===keyOf(r.opId)&&r.learnedAt<=tick());insert(r);const rebuilt=rows.get(mid);ok(rebuilt.text===row.text&&equalJSON(packed(rebuilt),row));}
    ok(pools.size===texts.length);
  }
  let writing=false;const write=fn=>{ok(!writing);writing=true;try{return fn();}finally{writing=false;}};
  return Object.freeze({register:(...args)=>write(()=>register(...args)),transfer:(...args)=>write(()=>transfer(...args)),bind,serialize,migrate:(...args)=>write(()=>migrate(...args)),revision,check:()=>{for(const r of rows.values())verifyLinks(rawFor(r));return true;}});
}

// Read-only adapter for the capped legacy NPC caches. Prefix must identify a frozen migration batch.
export function legacyMemoryProposals({owner,memories=[],knowledge=[]},{asOf,prefix,resolveActor}={}){
  ok(id(owner)&&num(asOf)&&id(prefix)&&prefix.length<=100&&typeof resolveActor==='function');
  memories=denseArray(memories,1000,obj);knowledge=denseArray(knowledge,1000,obj);
  return [...memories.map((r,i)=>{
    ok(obj(r)&&str(r.text,4096));const known=num(r.time)&&r.time<=asOf,actor=r.actorId==null?null:resolveActor(r.actorId);
    ok(actor===null||actor===undefined||id(actor));if(r.time!=null)ok(known);
    return {opId:prefix+':memory:'+i,owner,text:r.text,learnedAt:known?r.time:asOf,learnedAtKnown:known,sourceRef:id(r.id)?r.id:undefined,kind:'episode',participants:actor?[actor]:[]};
  }),...knowledge.map((r,i)=>{
    ok(obj(r)&&str(r.text,4096));return {opId:prefix+':knowledge:'+i,owner,text:r.text,learnedAt:asOf,learnedAtKnown:false,sourceRef:id(r.id)?r.id:undefined,kind:'semantic'};
  })];
}
