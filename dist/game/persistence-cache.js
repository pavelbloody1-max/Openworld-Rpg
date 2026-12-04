import {canonicalPersistenceBytes,persistenceLimit} from './persistence-serializer.js';
// Derived cache only. Byte accounting is encoded bytes, NOT process heap/RSS.
export function createPersistenceCache({maxBytes=2*1024*1024,maxEntries=128}={}){
  persistenceLimit(maxBytes,'cache bytes');persistenceLimit(maxEntries,'cache entries');let scope=null,used=0;const items=new Map();
  const clear=()=>{items.clear();used=0;};
  return {select(campaignId,revision){if(typeof campaignId!=='string'||!Number.isSafeInteger(revision)||revision<0)throw Error('invalid cache scope');const next=JSON.stringify([campaignId,revision]);if(next!==scope){clear();scope=next;}},
    get(key){if(scope===null)throw Error('cache scope required');if(typeof key!=='string')throw Error('invalid cache key');const b=items.get(key);if(!b)return undefined;items.delete(key);items.set(key,b);return JSON.parse(new TextDecoder().decode(b));},
    set(key,value){if(scope===null||typeof key!=='string')throw Error('invalid cache key or scope');let b;try{b=canonicalPersistenceBytes(value,{maxBytes});}catch(e){if(e instanceof RangeError){const old=items.get(key);if(old){used-=old.length;items.delete(key);}return false;}throw e;}const old=items.get(key);if(old){used-=old.length;items.delete(key);}while(items.size>=maxEntries||used+b.length>maxBytes){const k=items.keys().next().value;used-=items.get(k).length;items.delete(k);}items.set(key,b.slice());used+=b.length;return true;},clear,stats:()=>({entries:items.size,encodedBytes:used})};
}
// Explicit policy: never infer available device memory from compressed bytes or deviceMemory.
export function selectPersistenceMode({exportMode='legacy',importMode='strict'}={}){
  if(!['legacy','gzip-optimized','strict'].includes(exportMode)||!['legacy','strict'].includes(importMode))throw Error('unknown transport mode');return {exportMode,importMode};
}
