import {canonicalPersistenceBytes,persistenceLimit} from './persistence-serializer.js';
const MiB=1024*1024;
const encoder=new TextEncoder();
const prefix='{"format":"infinite-worlds","version":6,"sha256":"',suffix='","payload":';
const overhead=prefix.length+64+suffix.length+1;
// v6 strict exporter, opt-in. The previous exporter is deliberately untouched.
// A trusted validator and immutable snapshot through synchronous serialization are required.
export async function encodePersistenceGzipStrict(payload,{
  validate,maxExpandedBytes=128*MiB,maxCompressedBytes=32*MiB,maxDepth=128,maxStringUnits=8*MiB,signal,onPhase
}={}){
  if(typeof validate!=='function')throw new TypeError('validate callback required');
  for(const [n,name] of [[maxExpandedBytes,'expanded'],[maxCompressedBytes,'compressed'],[maxDepth,'depth'],[maxStringUnits,'string']])persistenceLimit(n,name);
  if(maxExpandedBytes>128*MiB||maxCompressedBytes>32*MiB||maxStringUnits>8*MiB)throw new RangeError('v6 limit cannot be raised');
  if(maxDepth>256)throw new RangeError('depth limit maximum 256');
  if(maxExpandedBytes<=overhead)throw new RangeError('expanded size limit');
  signal?.throwIfAborted();if(!payload||typeof payload!=='object'||Array.isArray(payload))throw new TypeError('payload object required');
  if(await validate(payload,6)===false)throw Error('validation rejected');signal?.throwIfAborted();
  const maxBytes=maxExpandedBytes-overhead;
  // Reusable bounded destination avoids repeated growth copies. WebCrypto still needs a contiguous buffer.
  const bytes=canonicalPersistenceBytes(payload,{maxBytes,maxDepth,maxStringUnits,signal,rejectCredentials:true,buffer:new Uint8Array(maxBytes)});
  onPhase?.('canonical');signal?.throwIfAborted();
  const digest=await crypto.subtle.digest('SHA-256',bytes);onPhase?.('digest');signal?.throwIfAborted();
  const header=encoder.encode(prefix+Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('')+suffix);
  let offset=-1;
  const source=new ReadableStream({pull(c){signal?.throwIfAborted();if(offset<0){c.enqueue(header);offset=0;}else if(offset<bytes.length){const end=Math.min(offset+65536,bytes.length);c.enqueue(bytes.subarray(offset,end));offset=end;}else{c.enqueue(Uint8Array.of(125));c.close();}}});
  const reader=source.pipeThrough(new CompressionStream('gzip')).getReader();const chunks=[];let total=0;
  const abort=()=>{reader.cancel(signal.reason).catch(()=>{});};signal?.addEventListener('abort',abort,{once:true});
  try{for(;;){signal?.throwIfAborted();const {done,value}=await reader.read();signal?.throwIfAborted();if(done)break;
    total+=value.byteLength;if(total>maxCompressedBytes)throw new RangeError('compressed size limit');chunks.push(value);onPhase?.('chunk');signal?.throwIfAborted();}
    return new Blob(chunks,{type:'application/gzip'});
  }finally{signal?.removeEventListener('abort',abort);await reader.cancel().catch(()=>{});reader.releaseLock();}
}
