// Journal v2 limits of Persistence e0bbaf6. Pure accounting; no storage or world writes.
export const JOURNAL_LIMIT=4*1024*1024;
export const JOURNAL_RESERVE=Object.freeze({proposal:48000,matches:8192,result:1048576,wrapper:1024,entry:512});
export const JOURNAL_INPUT_LIMIT=JOURNAL_LIMIT-Object.values(JOURNAL_RESERVE).reduce((a,b)=>a+b,0);
const encoder=new TextEncoder();
const forbidden=new Set(['__proto__','constructor','prototype']);
const credentials=new Set(['apikey','accesstoken','refreshtoken','authorization','password','secretkey','githubtoken']);
const fail=code=>{throw Object.assign(Error(code),{code})};
export const journalErrorCode=e=>e?.code==='journal_oversize'?'journal_oversize':'invalid_journal_data';
// Count the strict JSON subset accepted by Persistence, including escaping, without
// allocating a second copy of the complete serialized journal. Property ordering
// does not affect the byte count; array order and all values remain unchanged.
export function journalJsonBytes(value,{maxBytes=JOURNAL_LIMIT,maxDepth=128}={}){
  if(!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>JOURNAL_LIMIT||!Number.isInteger(maxDepth)||maxDepth<0||maxDepth>128)fail('invalid_journal_data');
  let bytes=0;const ancestors=new WeakSet();
  const add=n=>{bytes+=n;if(bytes>maxBytes)fail('journal_oversize')};
  const token=x=>{if(typeof x==='string'&&x.length>8*1024*1024)fail('invalid_journal_data');if(typeof x==='string'&&x.length>maxBytes-bytes)fail('journal_oversize');add(encoder.encode(JSON.stringify(x)).length)};
  function visit(x,depth){
    if(depth>maxDepth)fail('invalid_journal_data');
    if(x===null||typeof x==='boolean'||typeof x==='string'){token(x);return}
    if(typeof x==='number'){if(!Number.isFinite(x))fail('invalid_journal_data');token(x);return}
    if(typeof x!=='object'||ancestors.has(x))fail('invalid_journal_data');
    const array=Array.isArray(x),proto=Object.getPrototypeOf(x);
    if(array?proto!==Array.prototype:proto!==Object.prototype&&proto!==null)fail('invalid_journal_data');
    ancestors.add(x);add(2);
    if(array){
      if(x.length>maxBytes)fail('journal_oversize');
      if(Reflect.ownKeys(x).length!==x.length+1)fail('invalid_journal_data');
      for(let i=0;i<x.length;i++){if(i)add(1);const d=Object.getOwnPropertyDescriptor(x,String(i));if(!d?.enumerable||!Object.hasOwn(d,'value'))fail('invalid_journal_data');visit(d.value,depth+1)}
    }else{
      let first=true;
      for(const key of Reflect.ownKeys(x)){
        if(typeof key!=='string'||forbidden.has(key)||credentials.has(key.toLowerCase().replace(/[_-]/g,'')))fail('invalid_journal_data');
        const d=Object.getOwnPropertyDescriptor(x,key);if(!d?.enumerable||!Object.hasOwn(d,'value'))fail('invalid_journal_data');
        if(!first)add(1);first=false;token(key);add(1);visit(d.value,depth+1);
      }
    }
    ancestors.delete(x);
  }
  visit(value,0);return bytes;
}
export function checkJournalInput(input){
  // The input will be nested under record.entry.input (depth +2).
  const inputBytes=journalJsonBytes(input,{maxBytes:JOURNAL_INPUT_LIMIT,maxDepth:126});
  return {inputBytes,reservedBytes:JOURNAL_LIMIT-JOURNAL_INPUT_LIMIT,limit:JOURNAL_LIMIT};
}
export function checkJournalCampaignId(campaignId){
  if(typeof campaignId!=='string'||!/^[a-zA-Z0-9._-]{1,128}$/.test(campaignId))fail('invalid_journal_data');
  return campaignId;
}
export function measureJournalEntry(entry,{campaignId='x'.repeat(128)}={}){
  checkJournalCampaignId(campaignId);
  // Same wrapper as createNarrativeJournal.save. The actual SHA-256 transaction
  // ID has a fixed ASCII width, so this placeholder has exactly the same bytes.
  const record={kind:'narrative-v2',version:2,campaignId,transactionId:'narrative-'+'0'.repeat(64),revision:entry.result.revision,entry};
  const entryBytes=journalJsonBytes(entry),recordBytes=journalJsonBytes(record);
  return {entryBytes,recordBytes,limit:JOURNAL_LIMIT};
}
