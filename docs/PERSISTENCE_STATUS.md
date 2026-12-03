# 05 — Infinite Worlds | Persistence & Performance

Status: IN DEVELOPMENT — independent transport and experimental storage tested; integration gates open.
Branch: feature/061-persistence
Base: c0f1f8e7b0c9b057b6e84b0e8581d712e7194195
Last verified HEAD before this status document: 5c79b24b322ce659dd7c7971e676c8d8a338414e. The commit containing this document is verified externally; it cannot embed its own SHA.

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

## Stage 2 update (supersedes earlier pending list where stated)

- Starting HEAD 73e84c9ae2a7ec47f376d96d38142f06a5a04d0c; verified code checkpoint 5c79b24b322ce659dd7c7971e676c8d8a338414e.
- 41/41 Node tests (compression 5, import 20, storage 11, migration 5); no skip/fail. Tests of real browser and actual game scale supplied, syntax checked only.
- Strict decoder fixes invalid UTF-8 acceptance in plain files, checks size/depth/types, retains SHA semantics, reuses expanded buffer for canonical payload bytes. Strict exporter avoids full JSON string, retains contiguous digest buffer and default v6 limits. Original experimental exporter remains unchanged.
- 500k synthetic import peak 1175.14 -> 765.20 MiB; repeat 1173.96 -> 765.80. Strict export 1231.05 -> 613.02; repeat 1229.88 -> 614.63. Time penalties documented; no 512 MiB monolithic result.
- Experimental segment store: 243248950 bytes, 60 segments, 120000 records; separate disk workers verified restart and equality, peak 158.32 MiB writing / 178.90 reading. Not a real combined game world or mobile DB measurement.
- Actual baseline source verified against Git tree: 30 game JS modules from exact ZIP blob 6be73754e69369a546b19135948a90de21340d33. Isolated V8 with platform shims compared 15/30 turns of seed 42 continuous vs original plain save/restore and strict serializer hashes. Turn 15: 9f4a64479dda449950742b0e833f9d62442ce89bb6d5e15a0a7f3f4b523aaf92. Turn 30: 67af8d71eb7fda8784c20c816cf1305b5eb320507cff75ae1ee9ccb543ddc01f. No actual Node GZIP or IndexedDB in that harness.
- Explicit migration runner, test-only fault backend, experimental separate IndexedDB backend and cursor metadata prototype. No production DB changes.
- PERSISTENCE_INTEGRATION.patch: proposal only, exact original source context; strict transport opt-in, fatal plain UTF-8 and cursor list proposed. Native git apply and full regression pending. Production UI/API errors need localization.
- Remaining gates: full original 97 tests, central CI real archive cross-read and seed 42 100/300/500 interrupted continuation, actual browser/physical Android, actual old saves, real transaction/quota/interruption and platform storage measurements, approved per-component adapters, streaming history validation, non-destructive recovery, metadata/index/cache/backup policies, secrets beyond denylist, orphan cleanup and migration plan. No freeze.
