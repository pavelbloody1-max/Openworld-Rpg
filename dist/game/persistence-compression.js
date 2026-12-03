// Experimental v6 wire-compatible exporter. The caller must validate the game state
// and history using the existing validators before invoking this transport layer.
const encoder = new TextEncoder();
const chunkBytes = 64 * 1024;

export async function encodePersistenceGzip(payload, {
  maxExpandedBytes = 128 * 1024 * 1024,
  maxCompressedBytes = 32 * 1024 * 1024,
  signal
} = {}) {
  for (const limit of [maxExpandedBytes, maxCompressedBytes]) {
    if (!Number.isSafeInteger(limit) || limit < 1) throw new RangeError('Invalid byte limit');
  }
  signal?.throwIfAborted();
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new TypeError('Expected payload object');
  const bytes = encoder.encode(JSON.stringify(payload));
  const prefix = '{"format":"infinite-worlds","version":6,"sha256":"';
  const suffix = '","payload":';
  if (bytes.length + prefix.length + 64 + suffix.length + 1 > maxExpandedBytes) throw new RangeError('expanded size limit');
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  signal?.throwIfAborted();
  const hash = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
  const header = encoder.encode(prefix + hash + suffix);
  let offset = -1;
  const input = new ReadableStream({pull(controller) {
    signal?.throwIfAborted();
    if (offset === -1) { controller.enqueue(header); offset = 0; }
    else if (offset < bytes.length) {
      const end = Math.min(offset + chunkBytes, bytes.length);
      controller.enqueue(bytes.subarray(offset, end)); offset = end;
    } else { controller.enqueue(Uint8Array.of(125)); controller.close(); }
  }});
  const reader = input.pipeThrough(new CompressionStream('gzip')).getReader();
  const chunks = [];
  let total = 0;
  const abort = () => { reader.cancel(signal.reason).catch(() => {}); };
  signal?.addEventListener('abort', abort, {once:true});
  try {
    for (;;) {
      signal?.throwIfAborted();
      const {done, value} = await reader.read();
      signal?.throwIfAborted();
      if (done) break;
      total += value.byteLength;
      if (total > maxCompressedBytes) throw new RangeError('compressed size limit');
      chunks.push(value);
    }
    return new Blob(chunks, {type:'application/gzip'});
  } finally {
    signal?.removeEventListener('abort', abort);
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
