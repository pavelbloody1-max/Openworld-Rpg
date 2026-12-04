import {canonicalPersistenceBytes,persistenceLimit} from './persistence-serializer.js';
const MiB=1024*1024;
const id=x=>typeof x==='string'&&/^[a-zA-Z0-9._-]{1,128}$/.test(x);
const hashPattern=/^[a-f0-9]{64}$/;
const hash=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');
const revision=x=>Number.isSafeInteger(x)&&x>=0;
// Experimental physical layout, NOT a new global save format. Backend commit must
// atomically compare the head, publish the manifest and persist the receipt.
export function createSegmentStore(backend,{maxSegmentBytes=4*MiB,maxTotalBytes=512*MiB,maxSegments=2048,maxManifestBytes=4*MiB,componentVersions,requiredComponents=[]}={}){
  for(const [x,n] of [[maxSegmentBytes,'segment'],[maxTotalBytes,'total'],[maxSegments,'segments'],[maxManifestBytes,'manifest']])persistenceLimit(x,n);
  for(const method of ['putChunk','getChunk','getHead','lookup','commit'])if(typeof backend?.[method]!=='function')throw new TypeError('backend '+method);
  const allowed=componentVersions===undefined?null:new Map(Object.entries(componentVersions).map(([name,versions])=>{if(!id(name)||!Array.isArray(versions)||!versions.length||versions.some(v=>!Number.isSafeInteger(v)||v<1))throw Error('invalid component version policy');return [name,new Set(versions)];}));
  const required=new Set(requiredComponents);if(!Array.isArray(requiredComponents)||[...required].some(name=>!id(name)||allowed&&!allowed.has(name)))throw Error('invalid required components');
  function checkComponents(components){const seen=new Set();for(const c of components){if(!c||!id(c.name)||seen.has(c.name)||!Number.isSafeInteger(c.version)||c.version<1||allowed&&!allowed.get(c.name)?.has(c.version))throw Error('invalid component version or identity');seen.add(c.name);}for(const name of required)if(!seen.has(name))throw Error('missing required component');}
  if(Boolean(backend.beginStage)!==Boolean(backend.finishStage))throw new TypeError('incomplete staging contract');
  function identity(m){if(!id(m.campaignId)||!id(m.transactionId)||!revision(m.revision)||!(m.expectedRevision===null?m.revision===0:revision(m.expectedRevision)&&m.revision===m.expectedRevision+1))throw Error('invalid revision or identity');}
  async function check(record){
    if(!record?.manifest||typeof record.sha256!=='string')throw Error('manifest format');
    const expected=record.sha256,encoded=canonicalPersistenceBytes(record.manifest,{maxBytes:maxManifestBytes});
    const m=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(encoded));
    if(m.format!=='iw-segment-experiment'||m.version!==1)throw Error('manifest format');identity(m);
    if(!Array.isArray(m.components)||!m.components.length||m.components.length>maxSegments)throw Error('component list');
    checkComponents(m.components);
    let total=0,count=0;const names=new Set();
    for(const c of m.components){if(!id(c.name)||names.has(c.name)||!Number.isSafeInteger(c.version)||c.version<1||!Array.isArray(c.segments))throw Error('invalid component');names.add(c.name);
      for(const s of c.segments){if(!s||typeof s.sha256!=='string'||!hashPattern.test(s.sha256)||!Number.isSafeInteger(s.bytes)||s.bytes<1||s.bytes>maxSegmentBytes)throw Error('invalid segment');total+=s.bytes;if(++count>maxSegments||total>maxTotalBytes)throw Error('segment or total limit');}}
    if(total!==m.totalBytes||await hash(encoded)!==expected)throw Error('manifest integrity');return m;
  }
  async function* readChecked(m,name,{start=0,end,signal}={}){
    const c=m.components.find(x=>x.name===name);if(!c)throw Error('component not found');end??=c.segments.length;
    if(!revision(start)||!revision(end)||start>end||end>c.segments.length)throw RangeError('invalid range');
    for(let i=start;i<end;i++){signal?.throwIfAborted();const ref=c.segments[i],b=await backend.getChunk(m.campaignId,ref.sha256);signal?.throwIfAborted();
      if(!(b instanceof Uint8Array)||b.byteLength!==ref.bytes||await hash(b)!==ref.sha256)throw Error('segment integrity');signal?.throwIfAborted();yield JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(b));}
  }
  return {
    async save(input,{signal}={}){
      signal?.throwIfAborted();identity(input);if(!Array.isArray(input.components)||!input.components.length||input.components.length>maxSegments)throw Error('component list');
      checkComponents(input.components);
      const m={format:'iw-segment-experiment',version:1,campaignId:input.campaignId,transactionId:input.transactionId,expectedRevision:input.expectedRevision,revision:input.revision,components:[],totalBytes:0};
      const names=new Set();let count=0;
      const stage=backend.beginStage?await backend.beginStage(m.campaignId,m.transactionId):undefined;
      try{
      for(const c of input.components){if(!id(c.name)||names.has(c.name)||!Number.isSafeInteger(c.version)||c.version<1)throw Error('invalid component');names.add(c.name);
        const descriptor={name:c.name,version:c.version,segments:[]};m.components.push(descriptor);
        for await(const value of c.segments){signal?.throwIfAborted();if(++count>maxSegments)throw Error('segment count limit');
          const bytes=canonicalPersistenceBytes(value,{maxBytes:maxSegmentBytes,rejectCredentials:true,signal});m.totalBytes+=bytes.length;if(m.totalBytes>maxTotalBytes)throw Error('total size limit');
          const sha256=await hash(bytes);signal?.throwIfAborted();await backend.putChunk(m.campaignId,sha256,bytes,stage);descriptor.segments.push({sha256,bytes:bytes.length});}}
      const record={manifest:m,sha256:await hash(canonicalPersistenceBytes(m,{maxBytes:maxManifestBytes}))};signal?.throwIfAborted();
      // Once commit begins cancellation cannot imply rollback; use lookup on uncertain acknowledgement.
      return await backend.commit(record,stage);
      }finally{if(stage!==undefined)await backend.finishStage(m.campaignId,stage).catch(()=>{});}
    },
    async checkpoint(campaignId,{previous=false}={}){if(!id(campaignId))throw Error('invalid campaign');const h=await backend.getHead(campaignId),r=(previous?h?.previous:h?.current)??null;if(r){if((await check(r)).campaignId!==campaignId)throw Error('campaign mismatch');}return r;},
    async lookup(campaignId,transactionId){if(!id(campaignId)||!id(transactionId))throw Error('invalid identity');const r=await backend.lookup(campaignId,transactionId)??null;if(r){const m=await check(r);if(m.campaignId!==campaignId||m.transactionId!==transactionId)throw Error('receipt mismatch');}return r;},
    async lookupStatus(campaignId,transactionId){if(!id(campaignId)||!id(transactionId)||typeof backend.operationStatus!=='function')throw Error('operation status unavailable');const status=await backend.operationStatus(campaignId,transactionId);if(status?.status==='committed'){const m=await check(status.receipt);if(m.campaignId!==campaignId||m.transactionId!==transactionId)throw Error('receipt mismatch');return status;}if(status?.status==='pending'||status?.status==='absent')return status;throw Error('unknown operation status');},
    async *readComponent(record,name,options){yield* readChecked(await check(record),name,options);},
    async verify(record,{signal}={}){const m=await check(record);for(const c of m.components)for await(const _ of readChecked(m,c.name,{signal})){}return true;}
  };
}
// Equivalent summary selection, without materializing every campaign record in getAll().
// Caller must keep the original readonly transaction open until the cursor finishes.
export function readCampaignMetadata(store,validateState){return new Promise((resolve,reject)=>{
  const rows=[],request=store.openCursor();request.onerror=()=>reject(request.error);request.onsuccess=()=>{try{const cursor=request.result;if(!cursor){resolve(rows.sort((a,b)=>b.updated-a.updated));return;}
    const record=cursor.value;const state=[record.current,record.previous,record.preSwitch,record.manual].find(candidate=>{try{return validateState(candidate);}catch{return false;}});
    if(state)rows.push({id:record.id,name:state.world.name,genre:state.world.genre,hero:state.hero.name,revision:state.revision,updated:record.updated,manual:record.manual?.revision??null,preSwitch:record.preSwitch?.revision??null});cursor.continue();
  }catch(e){reject(e);}};
});}

// Experimental backend for a separate database. Never opens/migrates the existing campaign DB.
// Real browser/WebView transaction and quota tests are required before production integration.
function request(r){return new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
function scan(store,range,visit){return new Promise((resolve,reject)=>{const r=store.openCursor(range);r.onerror=()=>reject(r.error);r.onsuccess=()=>{try{const c=r.result;if(!c){resolve();return;}visit(c.value,c.key);c.continue();}catch(e){reject(e);}};});}
function markManifest(record,campaignId,live){const m=record?.manifest;if(!m||m.campaignId!==campaignId||!Array.isArray(m.components)||!m.components.length)throw Error('invalid committed root');for(const c of m.components){if(!Array.isArray(c?.segments))throw Error('invalid committed root');for(const ref of c.segments){if(typeof ref?.sha256!=='string'||!hashPattern.test(ref.sha256))throw Error('invalid committed root');if(live.has(ref.sha256))live.set(ref.sha256,true);}}}
function metadata(record){const m=record.manifest;return {campaignId:m.campaignId,revision:m.revision,transactionId:m.transactionId,manifestSha256:record.sha256,totalBytes:m.totalBytes,components:m.components.length};}
function completed(tx){return new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error??Error('transaction aborted'));tx.onerror=()=>reject(tx.error??Error('transaction failed'));});}
export async function openPersistenceIndexedDB(name='iw-segments-experiment-v1',factory=globalThis.indexedDB){
  if(typeof name!=='string'||!name.startsWith('iw-segments-experiment-'))throw Error('experimental database name required');
  if(!factory||typeof factory.open!=='function')throw Error('IndexedDB unavailable');
  const open=factory.open(name,2);open.onupgradeneeded=event=>{const db=open.result;for(const store of ['chunks','heads','receipts','stages','orphans','pins','metadata'])if(!db.objectStoreNames.contains(store))db.createObjectStore(store);if(event.oldVersion===1){const tx=open.transaction,rows=tx.objectStore('heads').openCursor();rows.onsuccess=()=>{try{const cursor=rows.result;if(!cursor)return;tx.objectStore('metadata').put(metadata(cursor.value.current),cursor.key);cursor.continue();}catch{tx.abort();}};}};
  const db=await new Promise((resolve,reject)=>{let blocked=false;open.onblocked=()=>{blocked=true;reject(Error('database open blocked'));};open.onerror=()=>reject(open.error);open.onsuccess=()=>{if(blocked)open.result.close();else resolve(open.result);};});db.onversionchange=()=>db.close();
  async function transaction(stores,mode,operation){const tx=db.transaction(stores,mode),done=completed(tx);done.catch(()=>{});
    try{const result=await operation(Object.fromEntries(stores.map(x=>[x,tx.objectStore(x)])));await done;return result;}catch(e){try{tx.abort();}catch{}await done.catch(()=>{});throw e;}}
  const range=(c)=>IDBKeyRange.bound([c,''],[c,'\uffff']);
  const stageLimit=128,chunkLimit=2048;
  function checkedId(c){if(!id(c))throw Error('invalid identity');}
  async function getStage(stages,c,t){checkedId(c);checkedId(t);const stage=await request(stages.get([c,t]));if(!stage)throw Error('missing stage');return stage;}
  return {
    close:()=>db.close(),
    beginStage:(campaignId,transactionId)=>transaction(['stages'],'readwrite',async({stages})=>{
      checkedId(campaignId);checkedId(transactionId);if(await request(stages.count(range(campaignId)))>=stageLimit)throw Error('too many pending stages');
      const token=crypto.randomUUID();await request(stages.add({transactionId,refs:[]}, [campaignId,token]));return token;
    }),
    // Explicit abandon also invalidates a live writer: subsequent stage writes/commit fail.
    // No automatic expiry; a crashed attempt remains protected until trusted host abandons it.
    finishStage:(campaignId,token)=>transaction(['stages'],'readwrite',({stages})=>{checkedId(campaignId);checkedId(token);return request(stages.delete([campaignId,token]));}),
    pendingStages:campaignId=>transaction(['stages'],'readonly',({stages})=>{checkedId(campaignId);return request(stages.getAllKeys(range(campaignId)));}),
    putChunk:(campaignId,sha,bytes,token)=>transaction(['chunks','stages','orphans'],'readwrite',async({chunks,stages,orphans})=>{
      const stage=await getStage(stages,campaignId,token),refs=stage.refs;if(!hashPattern.test(sha)||!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>4*MiB)throw Error('invalid chunk');
      const key=[campaignId,sha],old=await request(chunks.get(key));
      if(old===undefined){await request(chunks.add(bytes.slice(),key));await request(orphans.add(true,key));}
      else if(!(old instanceof Uint8Array)||old.length!==bytes.length||old.some((v,i)=>v!==bytes[i]))throw Error('existing chunk integrity');
      if(!refs.includes(sha)){if(refs.length>=chunkLimit)throw Error('stage segment limit');refs.push(sha);await request(stages.put(stage,[campaignId,token]));}
    }),
    // Only chunks created in v2 and NEVER committed are candidates. Old v1 data,
    // every committed receipt, all manual/preSwitch/historical pins remain retained.
    collectOrphans:(campaignId,{after='',limit=128}={})=>transaction(['chunks','stages','orphans','heads','receipts','pins'],'readwrite',async({chunks,stages,orphans,heads,receipts,pins})=>{
      checkedId(campaignId);if(typeof after!=='string'||(after!==''&&!hashPattern.test(after))||!Number.isSafeInteger(limit)||limit<1||limit>128)throw Error('invalid cleanup range');
      const pending=await request(stages.getAll(range(campaignId),stageLimit+1));if(pending.length>stageLimit)throw Error('incomplete stage inventory');
      const live=new Set();for(const stage of pending){const refs=stage?.refs;if(!id(stage?.transactionId)||!Array.isArray(refs)||refs.length>chunkLimit||refs.some(x=>typeof x!=='string'||!hashPattern.test(x)))throw Error('invalid stage inventory');for(const sha of refs)live.add(sha);}
      const keys=await request(orphans.getAllKeys(IDBKeyRange.bound([campaignId,after],[campaignId,'\uffff'],true,false),limit));let deleted=0;
      if(keys.length){
        const committed=new Map();for(const key of keys){if(!Array.isArray(key)||key[0]!==campaignId||!hashPattern.test(key[1]))throw Error('invalid cleanup key');committed.set(key[1],false);}
        // Defensive scan protects repaired/misclassified chunks as well as normal commits.
        const head=await request(heads.get(campaignId));if(head){markManifest(head.current,campaignId,committed);if(head.previous)markManifest(head.previous,campaignId,committed);}
        await scan(receipts,range(campaignId),record=>markManifest(record,campaignId,committed));
        const pinIds=await request(pins.getAll(range(campaignId)));for(const tx of pinIds){const record=await request(receipts.get([campaignId,tx]));markManifest(record,campaignId,committed);}
        for(const key of keys){if(committed.get(key[1])){await request(orphans.delete(key));continue;}if(live.has(key[1]))continue;await request(chunks.delete(key));await request(orphans.delete(key));deleted++;}
      }
      return {deleted,scanned:keys.length,next:keys.length===limit?keys.at(-1)[1]:null};
    }),
    pin:(campaignId,label,transactionId)=>transaction(['receipts','pins'],'readwrite',async({receipts,pins})=>{
      checkedId(campaignId);checkedId(label);checkedId(transactionId);const receipt=await request(receipts.get([campaignId,transactionId]));if(!receipt)throw Error('unconfirmed checkpoint');await request(pins.put(transactionId,[campaignId,label]));return receipt;
    }),
    readPin:(campaignId,label)=>transaction(['receipts','pins'],'readonly',async({receipts,pins})=>{checkedId(campaignId);checkedId(label);const tx=await request(pins.get([campaignId,label]));return tx===undefined?null:await request(receipts.get([campaignId,tx]));}),
    getMetadata:campaignId=>transaction(['heads','metadata'],'readonly',async({heads,metadata:meta})=>{checkedId(campaignId);const h=await request(heads.get(campaignId)),row=await request(meta.get(campaignId));if(!h){if(row)throw Error('orphan metadata');return null;}const expected=metadata(h.current);if(row&&JSON.stringify(row)!==JSON.stringify(expected))throw Error('stale metadata');return expected;}),
    metadataPage:({after='',limit=128}={})=>transaction(['metadata'],'readonly',async({metadata:meta})=>{if(typeof after!=='string'||(after!==''&&!id(after))||!Number.isSafeInteger(limit)||limit<1||limit>128)throw Error('invalid metadata range');const rows=await request(meta.getAll(IDBKeyRange.lowerBound(after,true),limit));return {rows,next:rows.length===limit?rows.at(-1).campaignId:null};}),
    getChunk:(campaignId,sha)=>transaction(['chunks'],'readonly',({chunks})=>request(chunks.get([campaignId,sha]))),
    getHead:campaignId=>transaction(['heads'],'readonly',({heads})=>request(heads.get(campaignId))),
    lookup:(campaignId,txId)=>transaction(['receipts'],'readonly',({receipts})=>request(receipts.get([campaignId,txId]))),
    operationStatus:(campaignId,transactionId)=>transaction(['receipts','stages'],'readonly',async({receipts,stages})=>{checkedId(campaignId);checkedId(transactionId);const receipt=await request(receipts.get([campaignId,transactionId]));if(receipt)return {status:'committed',receipt};const pending=await request(stages.getAll(range(campaignId),stageLimit+1));if(pending.length>stageLimit||pending.some(s=>!id(s?.transactionId)))throw Error('unknown stage inventory');return {status:pending.some(s=>s.transactionId===transactionId)?'pending':'absent'};}),
    commit:(record,token)=>transaction(['chunks','heads','receipts','stages','orphans','metadata'],'readwrite',async({chunks,heads,receipts,stages,orphans,metadata:meta})=>{
      const m=record.manifest,key=[m.campaignId,m.transactionId],stage=await getStage(stages,m.campaignId,token),refs=new Set(stage.refs);if(stage.transactionId!==m.transactionId)throw Error('stage transaction mismatch');
      const receipt=await request(receipts.get(key));if(receipt&&receipt.sha256!==record.sha256)throw Error('transaction conflict');
      const head=await request(heads.get(m.campaignId));if(!receipt&&(head?.current.manifest.revision??null)!==m.expectedRevision)throw Error('revision conflict');
      for(const c of m.components)for(const s of c.segments){if(!refs.has(s.sha256)||await request(chunks.getKey([m.campaignId,s.sha256]))===undefined)throw Error('missing staged chunk');await request(orphans.delete([m.campaignId,s.sha256]));}
      if(!receipt){await request(heads.put({current:record,previous:head?.current??null},m.campaignId));await request(receipts.add(record,key));await request(meta.put(metadata(record),m.campaignId));}
      await request(stages.delete([m.campaignId,token]));return receipt??record;
    })
  };
}
