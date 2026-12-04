// Limits apply to projections supplied by the trusted host, not to persistent history.
export const PAGE_LIMITS=Object.freeze({rows:50,recordBytes:65536,pageBytes:524288,stringUnits:32768,depth:8,nodes:8192,fields:64,cursorUnits:1024,queryUnits:512,contextUnits:256});
const plain=x=>x!==null&&typeof x==='object'&&(Object.getPrototypeOf(x)===Object.prototype||Object.getPrototypeOf(x)===null);
const own=(x,k)=>Object.prototype.hasOwnProperty.call(x,k);
const encoder=new TextEncoder();
const bytes=x=>encoder.encode(JSON.stringify(x)).length;
export const boundedCursor=x=>x===null||(typeof x==='string'&&x.length>0&&x.length<=PAGE_LIMITS.cursorUnits);
export const boundedQuery=x=>typeof x==='string'&&x.length<=PAGE_LIMITS.queryUnits;
export const boundedContext=x=>typeof x==='string'&&x.length>0&&x.length<=PAGE_LIMITS.contextUnits;
// Reject non-JSON, sparse arrays, accessors, cycles, excessive depth and size before stringifying.
// This is an interface budget, not a streaming parser for untrusted network bytes.
export function boundedJSON(value,{maxBytes=PAGE_LIMITS.recordBytes}={}) {
  if (!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>PAGE_LIMITS.pageBytes) return false;
  let nodes=0, estimate=0;const ancestors=new Set();
  function walk(x,depth) {
    if (++nodes>PAGE_LIMITS.nodes||depth>PAGE_LIMITS.depth) return false;
    if (x===null||typeof x==='boolean'||typeof x==='number'&&Number.isFinite(x)) {estimate+=bytes(x);return estimate<=maxBytes;}
    if (typeof x==='string') {if(x.length>PAGE_LIMITS.stringUnits)return false;estimate+=bytes(x);return estimate<=maxBytes;}
    if (!Array.isArray(x)&&!plain(x)||ancestors.has(x)) return false;
    ancestors.add(x);estimate+=2;
    if (Array.isArray(x)) {
      if(Object.getPrototypeOf(x)!==Array.prototype||x.length>PAGE_LIMITS.nodes)return false;
      for(let i=0;i<x.length;i++){const d=Object.getOwnPropertyDescriptor(x,String(i));if(!d||!own(d,'value')||!walk(d.value,depth+1))return false;estimate++;}
      if(Object.keys(x).length!==x.length||Object.getOwnPropertyNames(x).length!==x.length+1||Object.getOwnPropertySymbols(x).length)return false;
    } else {
      let count=0;
      for(const k in x){if(!own(x,k))continue;if(++count>PAGE_LIMITS.fields||k.length>256||['__proto__','constructor','prototype'].includes(k))return false;const d=Object.getOwnPropertyDescriptor(x,k);if(!d||!own(d,'value'))return false;estimate+=bytes(k)+2;if(!walk(d.value,depth+1))return false;}
      if(Object.getOwnPropertyNames(x).length!==count||Object.getOwnPropertySymbols(x).length)return false;
    }
    ancestors.delete(x);return estimate<=maxBytes+PAGE_LIMITS.nodes;
  }
  try {return walk(value,0)&&bytes(value)<=maxBytes;}catch{return false;}
}
export function boundedItems(items) {
  if (!Array.isArray(items)||Object.getPrototypeOf(items)!==Array.prototype||items.length>PAGE_LIMITS.rows) return false;
  let sum=2;
  for(let i=0;i<items.length;i++){
    const d=Object.getOwnPropertyDescriptor(items,String(i));
    if(!d||!own(d,'value')||!plain(d.value)||!boundedJSON(d.value))return false;
    sum+=bytes(d.value)+1;if(sum>PAGE_LIMITS.pageBytes)return false;
  }
  return Object.keys(items).length===items.length && Object.getOwnPropertyNames(items).length===items.length+1 && Object.getOwnPropertySymbols(items).length===0;
}
export function inspectPage(result,{contextId,limit,revision}) {
  try {
    if(!plain(result))return {status:'error'};
    const field=k=>{const d=Object.getOwnPropertyDescriptor(result,k);if(d&&!own(d,'value'))throw new TypeError('Invalid page field');return d?.value;};
    const items=field('items'),nextCursor=field('nextCursor')??null,previousCursor=field('previousCursor')??null;
    if(field('contextId')!==contextId||!Array.isArray(items)||items.length>limit||!boundedCursor(nextCursor)||!boundedCursor(previousCursor)||revision!==undefined&&field('revision')!==revision)return {status:'error'};
    if(!boundedItems(items))return {status:'error',code:'page_budget'};
    // Detach from provider objects; project only the contract envelope.
    return {status:'ready',items:JSON.parse(JSON.stringify(items)),nextCursor,previousCursor};
  }catch{return {status:'error'};}
}
