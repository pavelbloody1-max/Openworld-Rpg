import {canonicalParsedPersistenceBytes,persistenceLimit} from './persistence-serializer.js';
const MiB=1024*1024;
// Pull one bounded compressed piece at a time; no TransformStream fan-out queue.
function compressedInput(blob,signal){let offset=0,cancelled=false;return new ReadableStream({async pull(controller){signal?.throwIfAborted();if(offset>=blob.size){controller.close();return;}const end=Math.min(offset+8192,blob.size);const bytes=new Uint8Array(await blob.slice(offset,end).arrayBuffer());if(cancelled)return;signal?.throwIfAborted();offset=end;controller.enqueue(bytes);},cancel(){cancelled=true;}});}
async function readBytes(blob,gzip,limit,signal){
  signal?.throwIfAborted();let used=0;
  let buffer=new Uint8Array(Math.min(limit,gzip?Math.max(65536,blob.size*32):blob.size));
  const stream=gzip?compressedInput(blob,signal).pipeThrough(new DecompressionStream('gzip')):blob.stream();
  const reader=stream.getReader();
  const abort=()=>{reader.cancel(signal.reason).catch(()=>{});};signal?.addEventListener('abort',abort,{once:true});
  try{for(;;){signal?.throwIfAborted();const {done,value}=await reader.read();signal?.throwIfAborted();if(done)break;
    if(value.byteLength>limit-used)throw new RangeError('expanded size limit');
    if(used+value.byteLength>buffer.length){const next=new Uint8Array(Math.min(limit,Math.max(used+value.byteLength,buffer.length*2)));next.set(buffer.subarray(0,used));buffer=next;}
    buffer.set(value,used);used+=value.byteLength;
  }return {buffer,used};}finally{signal?.removeEventListener('abort',abort);await reader.cancel().catch(()=>{});reader.releaseLock();}
}
// Scan structural depth before JSON.parse. JSON.parse remains the syntax authority.
function preflight(raw,maxDepth,maxStringUnits){
  let depth=0,start=-1,escaped=false;const maxToken=Math.max(64,maxStringUnits)*6+2;
  for(let i=0;i<raw.length;i++){const c=raw.charCodeAt(i);
    if(start>=0){if(i-start>maxToken)throw new RangeError('string limit');if(escaped)escaped=false;else if(c===92)escaped=true;else if(c===34)start=-1;continue;}
    if(c===34)start=i;else if(c===123||c===91){if(++depth>maxDepth+2)throw new RangeError('depth limit');}else if(c===125||c===93)depth--;
  }
}
function parse(buffer,used,gzip,onPhase,maxDepth,maxStringUnits){
  let raw;try{raw=new TextDecoder('utf-8',{fatal:true,ignoreBOM:gzip}).decode(buffer.subarray(0,used));}catch{throw Error('invalid UTF-8');}
  onPhase?.('decode');preflight(raw,maxDepth,maxStringUnits);onPhase?.('preflight');try{return JSON.parse(raw);}catch{throw Error('invalid JSON');}
}
// Caller supplies authoritative state/history validation. No storage side effects.
export async function decodePersistenceFile(blob,{
  validate,maxInputBytes=32*MiB,maxExpandedBytes=128*MiB,maxDepth=128,maxStringUnits=8*MiB,signal,onPhase
}={}){
  if(typeof validate!=='function')throw new TypeError('validate callback required');
  for(const [n,name] of [[maxInputBytes,'input'],[maxExpandedBytes,'expanded'],[maxDepth,'depth'],[maxStringUnits,'string']])persistenceLimit(n,name);
  if(maxInputBytes>32*MiB||maxExpandedBytes>128*MiB||maxStringUnits>8*MiB)throw new RangeError('v6 limit cannot be raised');
  if(maxDepth>256)throw new RangeError('depth limit maximum 256');
  signal?.throwIfAborted();if(!(blob instanceof Blob)||blob.size>maxInputBytes)throw new RangeError('input size limit');
  const magic=new Uint8Array(await blob.slice(0,2).arrayBuffer()),gzip=magic[0]===31&&magic[1]===139;
  const limit=gzip?maxExpandedBytes:Math.min(maxInputBytes,maxExpandedBytes);
  let {buffer,used}=await readBytes(blob,gzip,limit,signal);onPhase?.('read');signal?.throwIfAborted();
  const wrapper=parse(buffer,used,gzip,onPhase,maxDepth,maxStringUnits);onPhase?.('parse');signal?.throwIfAborted();
  if(wrapper?.format!=='infinite-worlds'||!Number.isInteger(wrapper.version)||wrapper.version<1||wrapper.version>6||!wrapper.payload||typeof wrapper.payload!=='object'||Array.isArray(wrapper.payload)||typeof wrapper.sha256!=='string'||!/^([a-f0-9]{64})$/.test(wrapper.sha256))throw Error('unsupported format');
  const bytes=canonicalParsedPersistenceBytes(wrapper.payload,{maxBytes:limit,maxDepth,maxStringUnits,signal,buffer});buffer=null;onPhase?.('canonical');signal?.throwIfAborted();
  const digest=await crypto.subtle.digest('SHA-256',bytes);onPhase?.('digest');signal?.throwIfAborted();
  const hash=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');if(hash!==wrapper.sha256)throw Error('integrity check failed');
  const payload=wrapper.payload;if(await validate(payload,wrapper.version)===false)throw Error('validation rejected');signal?.throwIfAborted();onPhase?.('validate');signal?.throwIfAborted();return payload;
}
