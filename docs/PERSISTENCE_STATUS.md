# 05 — Infinite Worlds | Persistence & Performance

Status: TESTING — ENVIRONMENT BLOCKED (Cycle 4 scoped migration correction; actual IndexedDB unavailable).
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


## Stage 3 — durable storage validation (2026-12-04)

Status: TESTING; NOT FROZEN. Starting HEAD 30c3aec2e559d3bbb2a1230eee8415f1a89a849b. Verified code checkpoint da7f020542c5e01b4a25f414f08e2314b1f151a3. Final documentation/patch commit verified separately.
- Initial exact four-file suite 41/41; durable additions 17; controlled patch transport 3; final combined 61/61, no failures or skips. Original archive.test.mjs separately 5/5 native Node. Node 22.16.0.
- Experimental DB v2 staging, conservative cleanup, pins, metadata, receipts, revision-bound index, bounded encoded LRU and read-only recovery preview implemented. No production DB upgrade or schema change.
- Real browser command attempted with Chromium/Playwright: localhost navigation blocked by administrator (ERR_BLOCKED_BY_ADMINISTRATOR). No real IndexedDB assertion executed. New browser-durable scenario prepared, syntax checked only. Controlled model cannot establish actual transaction scheduling, quotas or crash durability.
- Original save.js exact blob e11165a2e053e73dadb2dbd96e1d4b7a6b9fd491; old and updated patch checked/applied/reversed in temporary checkout. Three native GZIP cross-read tests with controlled validators, not the actual engine.
- Restricted V8 attempt using verified original 30 game modules and 6 test files and previous stage-2 patch: 86 PASS, 5 FAIL, 1 SKIP of 92. Missing URL/diagnostic context/CompressionStream; these are not npm test results. 100-year family/succession loops reached diagnostic or compression errors, not complete verified round trips. No new verified 100/300/500-year scenario. Full source tree not available to native Node in this environment; GitHub connector can inspect original archive, no complete native checkout. Existing 97-regression gate, persistence-integration.test.mjs and persistence-world-scale.mjs still required. No central CI run initiated. No real historical save found (three v0.1 source archives inspected, not save fixtures).
- Repeated 500k synthetic transport in separate processes; segmented disk experiment repeated in separate processes. See benchmarks, not Android or real game.
- All code within persistence namespace, no merge, force push, global format increase or protected changes. Execution Guard plugin unavailable; manual checks and Git blob equality. Local verified files transferred through user's native Library to connector.
- Outstanding: real IndexedDB upgrade/transaction/cleanup/quotas/reopen, real cross-component validation and snapshot authority, full game regression and scale, original historical saves, actual Android RAM/performance, permanent technical index and standalone backup, production recovery integration and retention/compaction policy. No automatic deletion of committed history or unresolved stages.


## Cycle 4 — scoped migration receipt correction (2026-12-05)

Status: TESTING — ENVIRONMENT BLOCKED. Starting HEAD e0bbaf6d654b11e1d2e4b7a6c0abef47a2829ffd. Browser attempt on exact unchanged test d9ef147eab48b40450c4e152a9f4c037bae6b567, Chromium 144.0.7559.96, Node 22.16.0, Playwright core 1.57.0-beta-1764944708000, Debian 13: local HTTP 200; page.goto ERR_BLOCKED_BY_ADMINISTRATOR, exit 1. Managed URLBlocklist ["*"], no allowlist. Zero actual IndexedDB assertions; no policy bypass. No new RSS benchmark or central CI. Original 97, real long-term restoration and physical Android remain open.
Defect: old migration prefix/transactionId derived from content hash alone; changed source yielded new prefix, asOf/actorMap not bound. New experimental receipt v2 separates stable source scope and full fingerprint; same scope + changed content/order/asOf/mapping/sourceRevision fails closed before prepare. Old v1 receipts require trusted reconciliation; exact old content-key receipts block automatic migration. New context required; no production wiring.
Node native targeted regression: 17/17 original durability tests after adapting migration fixture to required context (assertions preserved), plus 8/8 new migration-scope tests = 25/25 PASS, no skips. Controlled IndexedDB model only. 4 MiB limit unchanged. Earlier 61/61 and 5/5 not rerun or attributed to this checkpoint.
Additional exact-source V8 check: NPC Memory 9299c5e3195311f87406a6600f440188079357a9 (blob 1e702e2eb5afd2b7ec6251687bcb1d7b1630a406), original persistence-receipts blob af45fb1a411b5d30186f8a972ee45443c0deec3b, new blob 7e504985bc258420184b57d45987a56c32637a8a, actual serializer/storage, SHA/UTF-8 shims, controlled Map backend. Old counts 6->9->12; new 6->9->9->9 after exact retry/reopen and changed source/asOf/actorMap conflicts. Prepare once; current revision 1. Initial previous manifest 1eb1cd7654ad73bc43a38746d85af816feee8cdc64f1ec6f3b64530f0b583cd6 preserved and verified. Current manifest before/after 8d13af345987b3fa14d7ae87f366c12d93faf5bf723edb62d3b52db0309b2b3f. Memory SHA-256 before/after c581eb4ff7653dcedf3f9d72c69545bc02df755fd9775bad1457ef7f440e029e. This is not browser IndexedDB, native process restart or production integration.
No protected files changed. See migration/contract for mandatory host provenance and v1 reconciliation. Status remains TESTING, not frozen.
