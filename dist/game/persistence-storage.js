import {canonicalPersistenceBytes,persistenceLimit} from './persistence-serializer.js';
const MiB=1024*1024;
const id=x=>typeof x==='string'&&/^[a-zA-Z0-9._-]{1,128}$/.test(x);
const hashPattern=/^[a-f0-9]{64}$/;
const hash=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');
const revision=x=>Number.isSafeInteger(x)&&x>=0;
// Experimental physical layout, NOT a new global save format. Backend commit must
// atomically compare the head, publish the manifest and persist the receipt.
export function createSegmentStore(backend,{maxSegmentBytes=4*MiB,maxTotalBytes=512*MiB,maxSegments=2048,maxManifestBytes=4*MiB}={}){
  for(const [x,n] of [[maxSegmentBytes,'segment'],[maxTotalBytes,'total'],[maxSegments,'segments'],[maxManifestBytes,'manifest']])persistenceLimit(x,n);
  for(const method of ['putChunk','getChunk','getHead','lookup','commit'])if(typeof backend?.[method]!=='function')throw new TypeError('backend '+method);
  function identity(m){if(!id(m.campaignId)||!id(m.transactionId)||!revision(m.revision)||!(m.expectedRevision===null?m.revision===0:revision(m.expectedRevision)&&m.revision===m.expectedRevision+1))throw Error('invalid revision or identity');}
  async function check(record){
    if(!record?.manifest||typeof record.sha256!=='string')throw Error('manifest format');
    const expected=record.sha256,encoded=canonicalPersistenceBytes(record.manifest,{maxBytes:maxManifestBytes});
    const m=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(encoded));
    if(m.format!=='iw-segment-experiment'||m.version!==1)throw Error('manifest format');identity(m);
    if(!Array.isArray(m.components)||!m.components.length||m.components.length>maxSegments)throw Error('component list');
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
      const m={format:'iw-segment-experiment',version:1,campaignId:input.campaignId,transactionId:input.transactionId,expectedRevision:input.expectedRevision,revision:input.revision,components:[],totalBytes:0};
      const names=new Set();let count=0;
      for(const c of input.components){if(!id(c.name)||names.has(c.name)||!Number.isSafeInteger(c.version)||c.version<1)throw Error('invalid component');names.add(c.name);
        const descriptor={name:c.name,version:c.version,segments:[]};m.components.push(descriptor);
        for await(const value of c.segments){signal?.throwIfAborted();if(++count>maxSegments)throw Error('segment count limit');
          const bytes=canonicalPersistenceBytes(value,{maxBytes:maxSegmentBytes,rejectCredentials:true,signal});m.totalBytes+=bytes.length;if(m.totalBytes>maxTotalBytes)throw Error('total size limit');
          const sha256=await hash(bytes);signal?.throwIfAborted();await backend.putChunk(m.campaignId,sha256,bytes);descriptor.segments.push({sha256,bytes:bytes.length});}}
      const record={manifest:m,sha256:await hash(canonicalPersistenceBytes(m,{maxBytes:maxManifestBytes}))};signal?.throwIfAborted();
      // Once commit begins cancellation cannot imply rollback; use lookup on uncertain acknowledgement.
      return backend.commit(record);
    },
    async checkpoint(campaignId,{previous=false}={}){if(!id(campaignId))throw Error('invalid campaign');const h=await backend.getHead(campaignId),r=(previous?h?.previous:h?.current)??null;if(r){if((await check(r)).campaignId!==campaignId)throw Error('campaign mismatch');}return r;},
    async lookup(campaignId,transactionId){if(!id(campaignId)||!id(transactionId))throw Error('invalid identity');const r=await backend.lookup(campaignId,transactionId)??null;if(r){const m=await check(r);if(m.campaignId!==campaignId||m.transactionId!==transactionId)throw Error('receipt mismatch');}return r;},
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
function completed(tx){return new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error??Error('transaction aborted'));tx.onerror=()=>reject(tx.error??Error('transaction failed'));});}
export async function openPersistenceIndexedDB(name='iw-segments-experiment-v1',factory=globalThis.indexedDB){
  if(typeof name!=='string'||!name.startsWith('iw-segments-experiment-'))throw Error('experimental database name required');
  if(!factory||typeof factory.open!=='function')throw Error('IndexedDB unavailable');
  const open=factory.open(name,1);open.onupgradeneeded=()=>{const db=open.result;db.createObjectStore('chunks');db.createObjectStore('heads');db.createObjectStore('receipts');};
  const db=await new Promise((resolve,reject)=>{let blocked=false;open.onblocked=()=>{blocked=true;reject(Error('database open blocked'));};open.onerror=()=>reject(open.error);open.onsuccess=()=>{if(blocked)open.result.close();else resolve(open.result);};});db.onversionchange=()=>db.close();
  async function transaction(stores,mode,operation){const tx=db.transaction(stores,mode),done=completed(tx);done.catch(()=>{});
    try{const result=await operation(Object.fromEntries(stores.map(x=>[x,tx.objectStore(x)])));await done;return result;}catch(e){try{tx.abort();}catch{}await done.catch(()=>{});throw e;}}
  return {
    close:()=>db.close(),
    putChunk:(campaignId,sha,bytes)=>transaction(['chunks'],'readwrite',async({chunks})=>{const key=[campaignId,sha];if(await request(chunks.getKey(key))===undefined)await request(chunks.add(bytes.slice(),key));}),
    getChunk:(campaignId,sha)=>transaction(['chunks'],'readonly',({chunks})=>request(chunks.get([campaignId,sha]))),
    getHead:campaignId=>transaction(['heads'],'readonly',({heads})=>request(heads.get(campaignId))),
    lookup:(campaignId,txId)=>transaction(['receipts'],'readonly',({receipts})=>request(receipts.get([campaignId,txId]))),
    commit:record=>transaction(['chunks','heads','receipts'],'readwrite',async({chunks,heads,receipts})=>{
      const m=record.manifest,key=[m.campaignId,m.transactionId],receipt=await request(receipts.get(key));
      if(receipt){if(receipt.sha256!==record.sha256)throw Error('transaction conflict');return receipt;}
      const head=await request(heads.get(m.campaignId));if((head?.current.manifest.revision??null)!==m.expectedRevision)throw Error('revision conflict');
      for(const c of m.components)for(const s of c.segments)if(await request(chunks.getKey([m.campaignId,s.sha256]))===undefined)throw Error('missing chunk');
      await request(heads.put({current:record,previous:head?.current??null},m.campaignId));await request(receipts.add(record,key));return record;
    })
  };
}
