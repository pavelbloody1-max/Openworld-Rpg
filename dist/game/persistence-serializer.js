// Strict JSON data subset. Native JSON.stringify is used for individual tokens,
// retaining ECMAScript property order, number formatting and surrogate escaping.
const encoder=new TextEncoder();
const forbidden=new Set(['__proto__','constructor','prototype']);
const credentials=new Set(['apikey','accesstoken','refreshtoken','authorization','password','secretkey','githubtoken']);
export function persistenceLimit(n,name){if(!Number.isSafeInteger(n)||n<1)throw new RangeError(`invalid ${name} limit`);return n;}
function serialize(value,{
  maxBytes=128*1024*1024,maxDepth=128,maxStringUnits=8*1024*1024,signal,buffer,rejectCredentials=false
}={},parsed=false){
  persistenceLimit(maxBytes,'byte');persistenceLimit(maxDepth,'depth');persistenceLimit(maxStringUnits,'string');
  if(maxDepth>256)throw new RangeError('depth limit maximum 256');
  signal?.throwIfAborted();
  let out=buffer instanceof Uint8Array&&buffer.length<=maxBytes?buffer:new Uint8Array(Math.min(65536,maxBytes));
  let used=0,units=0,parts=[];const ancestors=new WeakSet();
  function flush(){
    if(!parts.length)return;signal?.throwIfAborted();
    const bytes=encoder.encode(parts.join(''));parts=[];units=0;
    if(bytes.length>maxBytes-used)throw new RangeError('canonical size limit');
    if(used+bytes.length>out.length){const next=new Uint8Array(Math.min(maxBytes,Math.max(used+bytes.length,out.length*2)));next.set(out.subarray(0,used));out=next;}
    out.set(bytes,used);used+=bytes.length;
  }
  function emit(s){if(s.length>maxBytes-used-units)throw new RangeError('canonical size limit');parts.push(s);units+=s.length;if(units>=65536)flush();}
  function string(s){if(s.length>maxStringUnits)throw new RangeError('string limit');if(s.length>maxBytes-used-units)throw new RangeError('canonical size limit');emit(JSON.stringify(s));}
  function visit(x,depth){
    if(depth>maxDepth)throw new RangeError('depth limit');
    if(x===null){emit('null');return;}
    switch(typeof x){
      case 'string':string(x);return;
      case 'number':if(!Number.isFinite(x))throw new TypeError('invalid number');emit(JSON.stringify(x));return;
      case 'boolean':emit(x?'true':'false');return;
      case 'object':break;
      default:throw new TypeError('unsupported JSON value');
    }
    if(!parsed){if(ancestors.has(x))throw new TypeError('cyclic JSON value');ancestors.add(x);}
    const proto=Object.getPrototypeOf(x),array=Array.isArray(x);
    if(array?proto!==Array.prototype:proto!==Object.prototype&&proto!==null)throw new TypeError('unsupported JSON object');
    if(array&&x.length>maxBytes)throw new RangeError('array size limit');
    if(array){
      if(!parsed&&Reflect.ownKeys(x).length!==x.length+1)throw new TypeError('sparse or extended array');
      emit('[');
      for(let i=0;i<x.length;i++){if(i)emit(',');if(parsed){visit(x[i],depth+1);continue;}const d=Object.getOwnPropertyDescriptor(x,String(i));if(!d||!d.enumerable||!Object.hasOwn(d,'value'))throw new TypeError('unsupported array element');visit(d.value,depth+1);}
      emit(']');
    }else{
      emit('{');let first=true;
      for(const k of (parsed?Object.keys(x):Reflect.ownKeys(x))){
        if(typeof k!=='string'||forbidden.has(k))throw new TypeError('unsafe property');
        if(rejectCredentials&&credentials.has(k.toLowerCase().replace(/[_-]/g,'')))throw new TypeError('credential property');
        if(!first)emit(',');first=false;string(k);emit(':');
        if(parsed){visit(x[k],depth+1);continue;}const d=Object.getOwnPropertyDescriptor(x,k);if(!d.enumerable||!Object.hasOwn(d,'value'))throw new TypeError('unsupported property');visit(d.value,depth+1);
      }
      emit('}');
    }
    if(!parsed)ancestors.delete(x);
  }
  visit(value,0);flush();return out.subarray(0,used);
}

export const canonicalPersistenceBytes=(value,options)=>serialize(value,options);
// INTERNAL: only for values returned directly by native JSON.parse, never caller objects.
export const canonicalParsedPersistenceBytes=(value,options)=>serialize(value,options,true);
