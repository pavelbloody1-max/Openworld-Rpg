// Infinite Worlds: isolated NPC identity/profile registry, contract 1.
const fail = code => { throw Object.assign(new Error(code), {code}); };
const check = (ok, code='INVALID_DATA') => { if (!ok) fail(code); };
const obj = x => x !== null && typeof x === 'object' && [Object.prototype,null].includes(Object.getPrototypeOf(x));
const idOK = x => typeof x === 'string' && /^[a-z0-9-]{1,80}$/i.test(x);
const PROFILE_TEXT_MAX = 400, FULL_NAME_MAX = 2 * PROFILE_TEXT_MAX + 1;
const textOK = (x,n=PROFILE_TEXT_MAX) => typeof x === 'string' && x.length<=n && x.trim().length>0 && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(x);
const int = (x,min=0,max=Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(x)&&x>=min&&x<=max;
const own = (o,k) => Object.hasOwn(o,k);
const cmp = (a,b) => a<b?-1:a>b?1:0;
const clone = x => JSON.parse(JSON.stringify(x));
const norm = x => x.normalize('NFKC').toLowerCase().replaceAll('ё','е').trim().replace(/\s+/gu,' ');
const keys = (x,allowed) => check(obj(x)&&Object.keys(x).every(k=>allowed.includes(k)));
const canonical = x => Array.isArray(x)?'['+x.map(canonical).join(',')+']':obj(x)?'{'+Object.keys(x).sort(cmp).map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}':JSON.stringify(x);
const single = ['name','surname','sex','race','origin','height','build','hair','eyes','face','clothing','voice','temperament','occupation','title','position','status','stateId','peopleId','clanId','organizationId','factionId','roleKey','education','upbringing','personality','motivation','appearance','biography'];
const multi = ['nicknames','aliases','scars','marks','traits','beliefs','principles','habits','preferences','fears','weaknesses','strengths','motives','desires','goals','biographyFacts','achievements','losses','formerOccupations'];
const fields = [...single,...multi];
const refs = new Set(['stateId','peopleId','clanId','organizationId','factionId']);
const immutable = new Set(['sex','race','origin','roleKey']);
const appendOnly = new Set(['biographyFacts','achievements','losses','formerOccupations']);
// These fields already have owners in the baseline engine/hero/family records.
const externalOwned = new Set(['name','surname','race','origin','appearance','personality','motivation','biography','goals','beliefs','occupation','status','factionId','strengths','weaknesses']);
const indexValue=(k,v)=>k==='id'||k==='locationId'||refs.has(k)?String(v):norm(String(v));
const searchKeys = ['id','name','surname','nickname','alias','occupation','stateId','peopleId','clanId','organizationId','factionId','roleKey','significance','locationId'];
const reasonKinds = ['event','discovery','profession','personality','appearance','correction'];
function profile(x,requireName=false){
  keys(x,fields); if(requireName)check(own(x,'name'),'NAME_REQUIRED');
  for(const [k,v] of Object.entries(x)){
    if(multi.includes(k))check(Array.isArray(v)&&v.length<=40&&Array.from(v).every(t=>textOK(t))&&new Set(v.map(norm)).size===v.length);
    else check(refs.has(k)?idOK(v):textOK(v,k==='biography'?2400:PROFILE_TEXT_MAX)&&(!['name','surname'].includes(k)||!/[\r\n\t]/u.test(v)));
  }
  return JSON.parse(canonical(x));
}
function reason(x){keys(x,['kind','eventId']);check(reasonKinds.includes(x.kind)&&idOK(x.eventId),'INVALID_REASON');return {kind:x.kind,eventId:x.eventId};}
function proposal(x){
  keys(x,['operationId','profile','significance','locationId','distinctFrom','reason','initialAge']);
  check(idOK(x.operationId),'INVALID_OPERATION_ID');
  const p={operationId:x.operationId,profile:profile(x.profile,true),significance:own(x,'significance')?x.significance:1};
  check(int(p.significance,1,3));
  if(own(x,'locationId')){check(idOK(x.locationId));p.locationId=x.locationId;}
  if(own(x,'initialAge')){check(int(x.initialAge,0,100000));p.initialAge=x.initialAge;}
  if(own(x,'distinctFrom')){check(Array.isArray(x.distinctFrom)&&x.distinctFrom.length<=10000&&Array.from(x.distinctFrom).every(idOK)&&new Set(x.distinctFrom).size===x.distinctFrom.length);p.distinctFrom=[...x.distinctFrom].sort(cmp);}
  p.reason=reason(x.reason); return p;
}
function updateProposal(x){
  keys(x,['operationId','id','expectedRevision','patch','significance','reason']);
  check(idOK(x.operationId)&&idOK(x.id)&&int(x.expectedRevision),'INVALID_OPERATION');
  const p={operationId:x.operationId,id:x.id,expectedRevision:x.expectedRevision,patch:profile(own(x,'patch')?x.patch:{}),reason:reason(x.reason)};
  if(own(x,'significance')){check(int(x.significance,1,3));p.significance=x.significance;}
  check(Object.keys(p.patch).length||own(p,'significance'),'EMPTY_UPDATE');return p;
}
function applyPatch(record,p){
  check(record.revision===p.expectedRevision,'STALE_REVISION');check(record.revision<Number.MAX_SAFE_INTEGER,'REVISION_EXHAUSTED');
  const next=clone(record);
  for(const [k,v] of Object.entries(p.patch)){
    check(!record.external||!externalOwned.has(k),'EXTERNAL_FIELD');
    const old=record.profile[k];
    if(old!==undefined&&immutable.has(k)&&canonical(old)!==canonical(v))check(p.reason.kind==='correction','IMMUTABLE_FIELD');
    if(old!==undefined&&k==='biography'&&old!==v)check(p.reason.kind==='correction','BIOGRAPHY_REWRITE');
    if(old!==undefined&&appendOnly.has(k)&&p.reason.kind!=='correction')check(old.every(t=>v.includes(t)),'BIOGRAPHY_REWRITE');
    if(old!==undefined&&p.reason.kind==='discovery'&&canonical(old)!==canonical(v))check(Array.isArray(old)&&old.every(t=>v.includes(t)),'KNOWN_FIELD');
    next.profile[k]=v;
  }
  next.significance=p.significance??record.significance;next.revision++;return next;
}
function values(view,k){
  const p=view.profile;
  if(k==='id'||k==='significance'||k==='locationId')return view[k]===undefined?[]:[String(view[k])];
  if(k==='nickname')return p.nicknames??[];
  if(k==='alias')return p.aliases??[];
  if(k==='name'&&p.name&&p.surname){const suffix=' '+norm(p.surname), full=norm(p.name);return full.endsWith(suffix)?[p.name,full.slice(0,-suffix.length)]:[p.name,p.name+' '+p.surname];}
  return p[k]===undefined?[]:[p[k]];
}
function query(q){keys(q,searchKeys);check(Object.keys(q).length>0,'EMPTY_QUERY');for(const [k,v] of Object.entries(q))check(k==='significance'?int(v,1,3):textOK(v,k==='name'?FULL_NAME_MAX:PROFILE_TEXT_MAX));return q;}
function match(view,q){return Object.entries(q).every(([k,v])=>values(view,k).some(s=>indexValue(k,s)===indexValue(k,v)));}
function limitOK(n){check(int(n,1,100),'INVALID_LIMIT');return n;}
function reputationOK(v){return obj(v)&&Object.keys(v).length<=64&&Object.entries(v).every(([k,n])=>idOK(k)&&int(n,-100,100));}
function pageAfter(id,afterId){return afterId===undefined||cmp(id,afterId)>0;}
function cursorOK(afterId){check(afterId===undefined||idOK(afterId),'INVALID_CURSOR');}

// The engine supplies a read-only identity snapshot and explicit policy callbacks.
// External records are references with supplemental fields only; no life/estate data.
export function createNPCRegistry(deps={},saved=null){
  check(obj(deps),'INVALID_DEPENDENCIES');
  const records=new Map(), operations=new Map(), external=new Map(), index=new Map(), views=new Map();
  let next=1, callbackDepth=0;
  const notInCallback=()=>check(callbackDepth===0,'REENTRANT_OPERATION');
  const invoke=(fn,...args)=>{callbackDepth++;try{return fn.apply(deps,args);}finally{callbackDepth--;}};
  const call=(k,...args)=>{check(typeof deps[k]==='function','MISSING_DEPENDENCY');return invoke(deps[k],...args);};
  const viewOf=(r,e)=>{
    if(r?.external&&!e)return null;
    if(r&&!r.external&&e)fail('OWNERSHIP_CONFLICT');
    if(!r&&!e)return null;
    const context=e??(typeof deps.getContext==='function'?(call('getContext',r.id)??{}):{locationId:r.initialLocationId});
    if(!e)keys(context,['locationId','age','birthDay','reputation']);
    const {locationId,age,birthDay,reputation}=context;
    check(locationId===undefined||idOK(locationId),'INVALID_LOCATION');
    check(age===undefined||int(age),'INVALID_AGE');check(birthDay===undefined||int(birthDay,1),'INVALID_BIRTH');check(reputation===undefined||reputationOK(reputation),'INVALID_REPUTATION');
    return {id:r?.id??e.id,revision:r?.revision??0,significance:r?.significance??1,profile:{...e?.profile,...r?.profile},...(locationId===undefined?{}:{locationId}),...(age===undefined?{}:{age}),...(birthDay===undefined?{}:{birthDay}),...(reputation===undefined?{}:{reputation:clone(reputation)})};
  };
  const indexView=(v,add)=>{if(!v)return;for(const k of searchKeys)for(const raw of new Set(values(v,k).map(x=>indexValue(k,x)))){const key=k+'\u0000'+raw;let ids=index.get(key);if(add){if(!ids)index.set(key,ids=new Set());ids.add(v.id);}else if(ids){ids.delete(v.id);if(!ids.size)index.delete(key);}}};
  const install=(r)=>{const v=viewOf(r,external.get(r.id));indexView(views.get(r.id),false);records.set(r.id,r);if(v){views.set(r.id,v);indexView(v,true);}else views.delete(r.id);};
  function refresh(){
    notInCallback();
    const list=typeof deps.listExisting==='function'?call('listExisting'):[];
    check(Array.isArray(list),'INVALID_EXTERNAL');const staged=new Map();
    for(const e of list){keys(e,['id','profile','locationId','age','birthDay','reputation']);check(idOK(e.id)&&!staged.has(e.id),'EXTERNAL_ID_CONFLICT');if(own(e,'locationId'))check(idOK(e.locationId));check(!records.has(e.id)||records.get(e.id).external,'OWNERSHIP_CONFLICT');if(own(e,'age'))check(int(e.age));if(own(e,'birthDay'))check(int(e.birthDay,1));if(own(e,'reputation'))check(reputationOK(e.reputation));staged.set(e.id,{...e,profile:profile(e.profile),...(own(e,'reputation')?{reputation:clone(e.reputation)}:{})});}
    for(const r of records.values())if(r.external){const e=staged.get(r.id);check(e,'EXTERNAL_UNAVAILABLE');check(Object.keys(r.profile).every(k=>!own(e.profile,k)),'OWNERSHIP_CONFLICT');}
    const stagedViews=new Map();
    for(const [k,e] of staged)stagedViews.set(k,viewOf(records.get(k),e));
    for(const r of records.values())if(!r.external)stagedViews.set(r.id,viewOf(r));
    external.clear();views.clear();index.clear();for(const [k,v] of staged)external.set(k,v);
    for(const [k,v] of stagedViews){views.set(k,v);indexView(v,true);}
  }
  const get=id=>views.has(id)?clone(views.get(id)):null;
  function candidates(q){
    query(q);const sets=Object.entries(q).map(([k,v])=>index.get(k+'\u0000'+indexValue(k,v))??new Set()).sort((a,b)=>a.size-b.size);
    return [...sets[0]].filter(id=>sets.every(s=>s.has(id))).sort(cmp);
  }
  function searchAdmin(q,{limit=20,afterId}={}){cursorOK(afterId);return candidates(q).filter(id=>pageAfter(id,afterId)).slice(0,limitOK(limit)).map(get);}
  function visible(id,context){
    const v=views.get(id);if(!v||typeof deps.canRead!=='function')return null;
    const allow=(field,value)=>call('canRead',{id,field,value:clone(value),context})===true;
    if(!allow('id',id))return null;
    const result={id,profile:{}};
    for(const k of ['significance','locationId','age','birthDay','reputation'])if(own(v,k)&&allow(k,v[k]))result[k]=clone(v[k]);
    for(const [k,value] of Object.entries(v.profile))if(allow(k,value))result.profile[k]=clone(value);
    return result;
  }
  function search(q,{limit=20,context,afterId}={}){limitOK(limit);cursorOK(afterId);const out=[];for(const id of candidates(q)){if(!pageAfter(id,afterId))continue;const v=visible(id,context);if(v&&match(v,q)){out.push(v);if(out.length===limit)break;}}return out;}
  function duplicateCandidates(input){
    keys(input,['id','profile','locationId']);const p=profile(input.profile??{});if(own(input,'id'))check(idOK(input.id));if(own(input,'locationId'))check(idOK(input.locationId));
    const hits=new Map();const add=(q,why)=>{for(const id of candidates(q)){if(!hits.has(id))hits.set(id,new Set());hits.get(id).add(why);}};
    if(input.id)add({id:input.id},'id');
    if(p.name){add({name:p.name},'name');add({nickname:p.name},'alias');add({alias:p.name},'alias');}
    if(p.name&&p.surname){add({name:p.name+' '+p.surname},'full-name');add({name:p.name,surname:p.surname},'full-name');}
    for(const a of [...p.nicknames??[],...p.aliases??[]])for(const k of ['name','nickname','alias'])add({[k]:a},'alias');
    if(p.roleKey)add({roleKey:p.roleKey},'role');
    if(p.occupation&&input.locationId)add({occupation:p.occupation,locationId:input.locationId},'occupation-location');
    for(const [id,why] of hits){const v=views.get(id);for(const k of refs)if(p[k]&&p[k]===v.profile[k])why.add(k);}
    return [...hits].sort(([a],[b])=>cmp(a,b)).map(([id,why])=>({id,reasons:[...why].sort(cmp),kind:why.has('id')?'exact':why.has('role')||why.has('full-name')||why.has('occupation-location')?'possible':'name-or-alias'}));
  }
  function findDuplicates(input,{limit=100,afterId}={}){cursorOK(afterId);return duplicateCandidates(input).filter(x=>pageAfter(x.id,afterId)).slice(0,limitOK(limit));}
  function replay(kind,p){const old=operations.get(p.operationId);if(!old)return null;check(old.kind===kind&&canonical(old.input)===canonical(p),'OPERATION_CONFLICT');return clone(old.result);}
  function commit(kind,p,r){install(r);const result={id:r.id,revision:r.revision};operations.set(p.operationId,{kind,input:clone(p),result});return clone(result);}
  function approve(kind,p){check(call('validate',{kind,input:clone(p)})===true,'WORLD_REJECTED');}
  function register(input){
    notInCallback();
    const p=proposal(input), old=replay('register',p);if(old)return old;
    const {profile,locationId}=p;const hits=duplicateCandidates({profile,...(locationId===undefined?{}:{locationId})});
    check(hits.length<=10000,'TOO_MANY_CANDIDATES');
    if(canonical(hits.map(x=>x.id))!==canonical(p.distinctFrom??[]))throw Object.assign(new Error('DUPLICATE_REVIEW'),{code:'DUPLICATE_REVIEW',candidates:hits.slice(0,100),totalCandidates:hits.length,nextAfterId:hits.length>100?hits[99].id:null});
    approve('register',p);let n=next,id,available=false;
    for(let i=0;i<10000;i++){check(int(n,1,Number.MAX_SAFE_INTEGER-1),'ID_EXHAUSTED');id='registry-'+n++;const reserved=call('isReserved',id);check(typeof reserved==='boolean','INVALID_DEPENDENCY_RESULT');if(!reserved&&!views.has(id)&&!records.has(id)){available=true;break;}}
    check(available,'ID_EXHAUSTED');
    const r={id,external:false,revision:0,significance:p.significance,profile,...(locationId===undefined?{}:{initialLocationId:locationId})};
    const result=commit('register',p,r);next=n;return result;
  }
  function attach(input){
    notInCallback();
    keys(input,['operationId','id','reason']);check(idOK(input.operationId)&&idOK(input.id));const p={operationId:input.operationId,id:input.id,reason:reason(input.reason)};
    const old=replay('attach',p);if(old)return old;
    check(external.has(p.id),'UNKNOWN_EXTERNAL');approve('attach',p);
    const r=records.get(p.id)??{id:p.id,external:true,revision:0,significance:1,profile:{}};return commit('attach',p,r);
  }
  function update(input){
    notInCallback();
    const p=updateProposal(input),old=replay('update',p);if(old)return old;
    const r=records.get(p.id);check(r,'UNKNOWN_NPC');
    if(r.external)check(Object.keys(p.patch).every(k=>!own(external.get(r.id)?.profile??{},k)),'EXTERNAL_FIELD');
    const revised=applyPatch(r,p);approve('update',p);return commit('update',p,revised);
  }
  function serialize(){return {version:1,next,records:[...records.values()].map(clone),operations:[...operations.values()].map(clone)};}
  function restore(data){
    keys(data,['version','next','records','operations']);check(data.version===1&&int(data.next,1)&&Array.isArray(data.records)&&Array.isArray(data.operations),'INVALID_SNAPSHOT');
    const rebuilt=new Map(), receipts=new Map();let highest=0;
    for(const o of data.operations){keys(o,['kind','input','result']);keys(o.result,['id','revision']);check(idOK(o.result.id)&&int(o.result.revision));let p,r;
      if(o.kind==='register'){p=proposal(o.input);const id=o.result.id;check(/^registry-[1-9][0-9]*$/.test(id)&&int(Number(id.slice(9)),1,data.next-1)&&Number(id.slice(9))>highest&&!rebuilt.has(id),'INVALID_ID_SEQUENCE');highest=Number(id.slice(9));r={id,external:false,revision:0,significance:p.significance,profile:p.profile,...(own(p,'locationId')?{initialLocationId:p.locationId}:{})};}
      else if(o.kind==='attach'){keys(o.input,['operationId','id','reason']);p={operationId:o.input.operationId,id:o.input.id,reason:reason(o.input.reason)};check(idOK(p.operationId)&&idOK(p.id)&&external.has(p.id),'UNKNOWN_EXTERNAL');r=rebuilt.get(p.id)??{id:p.id,external:true,revision:0,significance:1,profile:{}};check(r.external);}
      else if(o.kind==='update'){p=updateProposal(o.input);check(rebuilt.has(p.id),'UNKNOWN_NPC');r=applyPatch(rebuilt.get(p.id),p);}
      else fail('INVALID_OPERATION');
      check(!receipts.has(p.operationId)&&canonical(p)===canonical(o.input)&&r.id===o.result.id&&r.revision===o.result.revision,'INVALID_RECEIPT');rebuilt.set(r.id,r);receipts.set(p.operationId,clone(o));
    }
    check(data.next===highest+1&&canonical([...rebuilt.values()])===canonical(data.records),'INVALID_SNAPSHOT');
    for(const r of rebuilt.values()){if(!r.external){check(!external.has(r.id),'OWNERSHIP_CONFLICT');check(call('isReserved',r.id)===false,'ID_RESERVED');}else check(Object.keys(r.profile).every(k=>!own(external.get(r.id).profile,k)),'OWNERSHIP_CONFLICT');}
    for(const r of rebuilt.values())install(r);for(const [k,v] of receipts)operations.set(k,v);next=data.next;
  }
  refresh();if(saved!==null)restore(saved);
  function validate(){notInCallback();invoke(()=>createNPCRegistry(deps,serialize()));return true;}
  return Object.freeze({register,attach,update,get,has:id=>views.has(id),search,searchAdmin,findDuplicates,getVisible:visible,refresh,serialize,validate});
}

// Baseline adapter: read existing authoritative structures without mutating them.
export function baselineNPCSnapshot(state){
  const result=new Map();const add=(n,family={})=>{if(!n||!idOK(n.id))return;const p={},prior=result.get(n.id);
    const set=(k,v)=>{if(textOK(v,k==='biography'?2400:PROFILE_TEXT_MAX))p[k]=['name','surname'].includes(k)?v.replace(/\s+/gu,' ').trim():v;};
    for(const k of ['name','origin','biography','personality','motivation','occupation','status','appearance','race'])set(k,n[k]??family[k]);
    if(family.surname!=='Без фамилии')set('surname',family.surname);
    if(!p.occupation&&!prior?.profile.occupation)set('occupation',n.role);if(idOK(n.faction))p.factionId=n.faction;
    for(const k of ['goals','beliefs','strengths','weaknesses'])if(Array.isArray(n[k]))p[k]=[...new Map(n[k].filter(v=>textOK(v)).map(v=>[norm(v),v])).values()].slice(0,40);
    const explicitRace=state.hero?.id===n.id?state.hero.race:state.avatars?.[n.id]?.profile?.race;
    if(textOK(explicitRace))p.race=explicitRace;
    result.set(n.id,{id:n.id,profile:{...prior?.profile,...p},...(idOK(n.location)?{locationId:n.location}:prior?.locationId?{locationId:prior.locationId}:{}),...(int(n.age)?{age:n.age}:prior?.age===undefined?{}:{age:prior.age}),...(int(n.birth?.day,1)?{birthDay:n.birth.day}:prior?.birthDay===undefined?{}:{birthDay:prior.birthDay}),...(reputationOK(n.reputation)?{reputation:clone(n.reputation)}:prior?.reputation===undefined?{}:{reputation:clone(prior.reputation)})});};
  for(const past of state.lineage??[])add(past.profile??past);
  for(const past of Object.values(state.avatars??{}))add(past.profile);
  for(const n of state.npcs??[])add(n,state.family?.people?.[n.id]?.profile);
  add(state.hero,state.family?.people?.[state.hero?.id]?.profile);
  return [...result.values()].sort((a,b)=>cmp(a.id,b.id));
}
