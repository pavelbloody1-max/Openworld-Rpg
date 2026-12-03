# 05 — Infinite Worlds | Persistence & Performance

Status: IN DEVELOPMENT (experiment 1 validated locally, not READY FOR INTEGRATION).
Branch: feature/061-persistence
Base: c0f1f8e7b0c9b057b6e84b0e8581d712e7194195
Last verified HEAD before this status document: 82c724614d53758b981408a33c2a98de99fc9183. The commit containing this document is verified externally; it cannot embed its own SHA.

## Audit (partial)

save.js: global save format infinite-worlds v6, DB version 6; accepts envelope versions 1–6 with identity migration functions and existing game validators. SHA-256 over JSON.stringify(payload). Plain JSON and compressed input cap 32 MiB, expanded GZIP cap 128 MiB. archive.js uses bounded output reads, 8 KiB compressed input splitting, fatal UTF-8 decode and parts.join('') for decompression. No format changes.
openLibrary uses IndexedDB campaigns (current, previous, manual, preSwitch snapshots) and journal (campaignId, revision), readwrite transactions await completion and check expected revision. load reads full journal, validates candidates and may truncate journal when recovering to older state. importCopy intentionally creates new campaign ID and copies history entries with the new campaignId; it does not regenerate NPC IDs. This is existing behavior, not a new idempotent import API. list uses getAll on campaigns including full snapshots before mapping summaries; investigate its memory cost. app.js uses IndexedDB for campaigns and localStorage for preferences, appends confirmed turns and imports via decodeSaveFile + importCopy. session.js clones the current state via structuredClone. These are inspection findings, not proof of their contributions to the original peak.
Full audit of all referenced modules, actual Android configuration, original legacy fixtures, storage quota/recovery and end-to-end memory attribution remains open.

## Implemented and tested

- dist/game/persistence-compression.js: experimental v6 GZIP exporter, no full uncompressed wrapper Blob, 64 KiB input slices, SHA-256, byte caps, AbortSignal; caller validation required.
- tests/persistence-compression.test.mjs: five Node tests passed (5/5).
- tests/persistence-scale.mjs: separate-process synthetic export profile, four sizes and 500000-record repeat. Both paths matched payload hashes and deep equality at every size. See PERSISTENCE_BENCHMARKS.md for measurements.
- docs/PERSISTENCE_CONTRACT.md: draft contract and integration request; no protected files changed.
- docs/PERSISTENCE_BENCHMARKS.md: method and limitations.

Program and test blob SHA checks against locally executed files succeeded. First three commits: 84eb489f7926504f1429c9d4a4b70f94ea29dcab, f1c6afbba36e99d5a0103d45019199857a937f90, 8f1737bf3a91da220412124d2e941969d3a02f04.

## Measurements

500000 synthetic records, two pairs: 1234.61 -> 788.96 MiB and 1232.86 -> 790.01 MiB process peak. Actual 500-year world results are not measured by this experiment. Original CI jobs confirmed success and method; no new CI run claimed. No physical Android testing.

## Constraints / open gates

Direct git checkout failed DNS resolution; source inspection and writes succeeded through the GitHub connector, local testing used isolated copies of the new module and synthetic benchmark. Chromium file and localhost navigation failed ERR_BLOCKED_BY_ADMINISTRATOR. Do not bypass these restrictions. Execution Guard plugin not discovered; enforce manual evidence checks.
Pending: full source tree and existing 97 tests, optimized import profiling and safe bounded parsing, real seed-42 100/300/500-year runs, interrupted continuation, original legacy fixtures/migration, durable transactions/recovery/quota checks, technical index/cache, adapter contracts, security and secrets validation, browser/Android verification, integration patch test. No production wiring, storage replacement, global version bump, merge, or changes outside assigned files.
