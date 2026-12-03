# Persistence contract — draft 0.1 (transport experiment)

Not an approved cross-component interface. No changes to global save schema or application version.

## Implemented

`encodePersistenceGzip(payload, options = {}) -> Promise<Blob>` in dist/game/persistence-compression.js.

- Input: stable, validated JSON-compatible {state, history}, in that property order, supplied by the existing game engine. Caller must run existing validateState and validateHistory and exclude unsupported values/credentials. This transport does not perform those validations. Do not mutate payload during the operation.
- Output: standard GZIP Blob containing the same v6 infinite-worlds JSON envelope, SHA-256 over UTF-8 JSON.stringify(payload), and unchanged payload. No new format or compression dependencies.
- Options: maxExpandedBytes (default 128 MiB, full envelope); maxCompressedBytes (default 32 MiB); optional AbortSignal.
- Errors: invalid limit/root, expanded/compressed size limit, cancellation or platform/serialization failure. Byte-limit checks follow serialization/encoding; the function is NOT a hardened untrusted-import parser.
- No persistent side effects, no game-state mutation for ordinary JSON data. Idempotent payload semantics for identical inputs; no claim that compressed bytes are always identical on different platforms.
- Atomicity: no committed output is returned on failure; does not provide database transaction atomicity.
- Requirements: ES modules, TextEncoder, Web Crypto SHA-256, ReadableStream, CompressionStream, Blob, AbortSignal when used. Node 22.16.0 verified; Chromium and Android not verified.
- Limitations: complete JSON string and UTF-8 payload allocation still required; compressed chunks retained; cancellation cannot interrupt synchronous JSON serialization or an in-progress digest. Full uncompressed wrapper Blob is avoided; input to compressor is fed in 64 KiB slices.

## INTEGRATION REQUEST (draft, not applied)

Component: save.js encodeSaveFile compressed branch. Preserve public API, validateState(state) and validateHistory(state, history), existing error handling/localization, and existing MAX_SAVE_BYTES / MAX_EXPANDED_SAVE_BYTES. After approval, import encodePersistenceGzip and replace only the compressed branch's gzipSave(await encode(...)) call with validated encodePersistenceGzip({state,history}, {maxExpandedBytes:MAX_EXPANDED_SAVE_BYTES,maxCompressedBytes:MAX_SAVE_BYTES}). Do not remove archive.js or alter decodeSaveFile, JSON export, openLibrary or global schema. The experimental exporter still needs pre-encoding guard review and compatibility testing with real valid campaigns and legacy archives before production use.

Required integration tests: original validators and decodeSaveFile on new exports; original JSON and GZIP compatibility; complete 97-test suite; real seed 42 runs at 100/300/500 years including continuation after restore; resource profiles for export/import; browser/WebView and physical Android; localized failure messages. No database or multi-component interface is approved by this draft.

## Pending public contract areas

Storage initialization, adapter registration, revision/transaction checking, save/load, verified import and migration, record/page lookup, checkpoints/backups/recovery, progress and diagnostics. Existing openLibrary already provides IndexedDB transactions and snapshots; prefer extending it via approved adapters instead of creating another independent source of truth. No new production storage engine or data schema has been selected.
