const gzipType='application/gzip';
const compressedChunkBytes=8*1024;

export async function isGzipSave(blob) {
  const [first,second]=new Uint8Array(await blob.slice(0,2).arrayBuffer());
  return first===0x1f&&second===0x8b;
}

async function* boundedChunks(stream,maxBytes,limitError,readError) {
  const reader=stream.getReader();
  let bytes=0;
  try{
    while(true){
      const {done,value}=await reader.read().catch(()=>{throw Error(readError);});
      if(done)return;
      bytes+=value.byteLength;
      if(bytes>maxBytes)throw Error(limitError);
      yield value;
    }
  }finally{
    await reader.cancel().catch(()=>{});
    reader.releaseLock();
  }
}

export async function gzipSave(text,maxCompressedBytes) {
  const stream=new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  const chunks=[];
  for await(const chunk of boundedChunks(stream,maxCompressedBytes,
    'Размер сжатого архива превышает допустимый предел.','Не удалось сжать архив.')){
    chunks.push(chunk);
  }
  return new Blob(chunks,{type:gzipType});
}

function compressedInput(blob) {
  // Limit how much the native inflater can process before the next byte check.
  return blob.stream().pipeThrough(new TransformStream({
    transform(chunk,controller){
      for(let offset=0;offset<chunk.byteLength;offset+=compressedChunkBytes){
        controller.enqueue(chunk.subarray(offset,offset+compressedChunkBytes));
      }
    }
  }));
}

function decode(decoder,chunk) {
  try{return decoder.decode(chunk,{stream:chunk!==undefined});}
  catch{throw Error('Текст сжатого архива не читается.');}
}

export async function gunzipSave(blob,maxDecompressedBytes) {
  const stream=compressedInput(blob).pipeThrough(new DecompressionStream('gzip'));
  const decoder=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
  const parts=[];
  for await(const chunk of boundedChunks(stream,maxDecompressedBytes,
    'Размер распакованного архива превышает допустимый предел.','Сжатый архив не читается.')){
    parts.push(decode(decoder,chunk));
  }
  parts.push(decode(decoder));
  return parts.join('');
}
