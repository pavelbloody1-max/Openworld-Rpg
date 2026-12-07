import {canonicalPersistenceBytes} from './dist/game/persistence-serializer.js';

export const ROWS_PER_AUDIT_PAGE = 64;
export const MAX_AUDIT_PAGE_BYTES = 1024 * 1024;
const LF = 10;
const hex = raw => Array.from(new Uint8Array(raw), x => x.toString(16).padStart(2, '0')).join('');

export async function auditJournal(history, reference, {digest = buffer => crypto.subtle.digest('SHA-256', buffer)} = {}) {
  const {rows, bytes, pages} = reference;
  if (!Array.isArray(history) || history.length !== rows || !Number.isSafeInteger(rows) || rows < 1 ||
      !Number.isSafeInteger(bytes) || bytes < rows || !Array.isArray(pages) ||
      pages.length !== Math.ceil(rows / ROWS_PER_AUDIT_PAGE)) throw Error('Wrong audit shape');
  // One bounded buffer for the whole audit, no aggregate Blob or journal-size copy.
  const buffer = new Uint8Array(MAX_AUDIT_PAGE_BYTES);
  let total = 0, peak = 0;
  for (let first = 0, page = 0; first < rows; first += ROWS_PER_AUDIT_PAGE, page++) {
    const end = Math.min(rows, first + ROWS_PER_AUDIT_PAGE);
    const expected = pages[page];
    if (!expected || expected.first !== first || expected.rows !== end - first ||
        !Number.isSafeInteger(expected.bytes) || expected.bytes < expected.rows ||
        expected.bytes > buffer.length || !/^[0-9a-f]{64}$/.test(expected.sha256))
      throw Error('Bad audit reference page ' + page);
    let used = 0;
    for (let i = first; i < end; i++) {
      if (history[i]?.revision !== i) throw Error('Wrong audit revision ' + i);
      const encoded = canonicalPersistenceBytes(history[i], {maxBytes: buffer.length - 1, rejectCredentials:true});
      if (used + encoded.length + 1 > buffer.length) throw Error('Audit page exceeds cap');
      buffer.set(encoded, used);
      used += encoded.length;
      buffer[used++] = LF;
    }
    if (used !== expected.bytes || hex(await digest(buffer.subarray(0, used))) !== expected.sha256)
      throw Error('Journal audit mismatch at page ' + page);
    total += used;
    peak = Math.max(peak, used);
  }
  if (total !== bytes) throw Error('Wrong audit byte count');
  return {rows, pages:pages.length, bytes:total, maxDigestBytes:peak};
}
