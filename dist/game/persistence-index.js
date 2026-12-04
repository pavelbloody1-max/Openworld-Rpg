import {persistenceLimit} from './persistence-serializer.js';
// A derived index, bound to the exact manifest. Caller supplies a trusted record ID extractor.
export async function buildPersistenceIndex(store,receipt,component,{idOf=x=>x.id,maxEntries=500000,signal}={}){
  persistenceLimit(maxEntries,'index entries');if(typeof idOf!=='function')throw Error('id extractor required');
  const snapshot=structuredClone(receipt),binding=snapshot.sha256;const positions=new Map();let segment=0;
  for await(const records of store.readComponent(snapshot,component,{signal})){
    if(!Array.isArray(records))throw Error('indexed component must contain record arrays');
    for(let offset=0;offset<records.length;offset++){signal?.throwIfAborted();const id=idOf(records[offset]);if(typeof id!=='string'||!id||id.length>256||positions.has(id)||positions.size>=maxEntries)throw Error('invalid or duplicate index identity');positions.set(id,[segment,offset]);}segment++;
  }
  return Object.freeze({size:positions.size,manifestSha256:binding,async get(current,id,{signal}={}){
    if(current.sha256!==binding)throw Error('stale index');const pos=positions.get(id);if(!pos)return null;
    for await(const records of store.readComponent(snapshot,component,{start:pos[0],end:pos[0]+1,signal})){const value=records[pos[1]];if(idOf(value)!==id)throw Error('index integrity');return value;}throw Error('index integrity');
  }});
}
// Technical page only; the engine's full history validation remains authoritative.
export function readPersistenceJournalPage(store,campaignId,{after=-1,revision,limit=128}={}){
  if(typeof campaignId!=='string'||!campaignId||!Number.isSafeInteger(after)||after<-1||!Number.isSafeInteger(revision)||revision<0||after>revision||!Number.isSafeInteger(limit)||limit<1||limit>128)throw Error('invalid journal range');
  if(after===revision)return Promise.resolve({records:[],next:null});
  return new Promise((resolve,reject)=>{const records=[],request=store.openCursor(IDBKeyRange.bound([campaignId,after],[campaignId,revision],true,false));let expected=after+1;
    request.onerror=()=>reject(request.error);request.onsuccess=()=>{try{const cursor=request.result;if(!cursor){if(expected<=revision)throw Error('journal gap');resolve({records,next:null});return;}
      const row=cursor.value;if(row.campaignId!==campaignId||row.revision!==expected||cursor.key[0]!==campaignId||cursor.key[1]!==expected)throw Error('journal gap or wrong revision');records.push(row);expected++;
      if(records.length===limit){resolve({records,next:expected<=revision?expected-1:null});return;}cursor.continue();
    }catch(error){reject(error);}};
  });
}
