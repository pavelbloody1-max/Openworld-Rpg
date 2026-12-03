# 01 — Infinite Worlds | NPC Registry

- Branch: `feature/061-npc-registry`
- Agreed baseline: `c0f1f8e7b0c9b057b6e84b0e8581d712e7194195`
- Application baseline: 0.6.0 (unchanged)
- Previous verified implementation checkpoint HEAD: `ce1807a05a1d3c7f94cb2423efd74a02bb01a830` (the subsequent status-only commit is identified by the branch HEAD; a commit cannot include its own hash).
- Status: READY FOR INTEGRATION — FROZEN (isolated component only; cross-direction integration and original full engine/Android regression remain pending).

## Audit (original implementation)

All 12 requested baseline sources were retrieved from the agreed SHA; also package.json, util.js, lifespan.js, baseline/scale workflow and BASELINE_061.md. Baseline has `state.npcs`, `npc-<index>`, birth `resident-<day>`, initial hero `hero`, legacy `heir-<revision>`, existing avatar/lineage/family structures. Current validation rejects rename, non-birth addition and removal and enforces a 100 resident record limit. No baseline file changed. See contract for ownership and proposed integration changes.

## Local implementation

- `dist/game/npc-registry.js` — dependency-injected registry, deterministic IDs, external identity adapter, structured validated proposals, canonical idempotency receipts, candidate review, three significance levels, revision-controlled patches and evidence, restricted views, exact Unicode indexes, JSON component snapshots and strict structural reconstruction.
- `tests/npc-registry.test.mjs` — 59 Node tests covering requested scenarios plus failure atomicity, pagination, confidentiality, canonical byte equality and baseline-shaped compatibility. All passed.
- `tests/npc-registry-load.test.mjs` — 3 measured synthetic sizes; 10,000 get and 10,000 search checks per size, round-trip byte equivalence.
- `docs/NPC_REGISTRY_CONTRACT.md` — proposed versioned API, ownership, errors, persistence and integration requests.
- `docs/NPC_REGISTRY_STATUS.md` — this document.

## Original test evidence (superseded by final quality gate below)

Node 22.16.0. Local command `node --experimental-default-type=module --test tests/npc-registry.test.mjs`: 59 passed, 0 failed, 0 skipped. The explicit local flag is only needed for a standalone patch outside the baseline `package.json` (`type: module`). In the repo use `node tests/npc-registry.test.mjs`. Includes load correctness at 100, 1,000, 10,000 records. Additional load command `node --experimental-default-type=module --expose-gc tests/npc-registry-load.test.mjs N`; separate process for each N, GC before/after registration, 10,000 samples each for get/search. Latest measured run:

| NPC | register ms | mean get µs | mean restricted search µs | heap delta bytes | RSS delta bytes | JSON bytes | serialize ms | restore ms |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 100 | 13.123 | 2.369 | 10.332 | 410632 | 4980736 | 54145 | 0.720 | 24.552 |
| 1000 | 81.665 | 2.023 | 8.666 | 2875616 | 17674240 | 547888 | 7.218 | 50.582 |
| 10000 | 536.142 | 2.382 | 10.073 | 29577008 | 70352896 | 5548291 | 119.239 | 448.508 |

Memory measurements are increments, not total process RSS or peak memory. Workload uses distinct names and aliases with shared profession/faction; exact indexed search, not full-text or real-world simulation. Timing is environment-specific; no hard performance threshold claimed. No simulation beyond 500 years was performed (no new world simulation was executed).

## Corrected issues during local development

- Canonicalized object field order for byte-identical replay; rejected sparse lists and null/invalid types.
- Exact ID/reference equality separated from normalized names; Russian ё/е and NFKC search; multiline biography preserved.
- Replaced external location/age assumptions with dynamic context; refresh is atomic on missing identity/collision/context error. Preserved birthday through active hero shadow, existing former avatar occupation and explicit race. Reputation external and protected.
- Added bound and explicit pagination for >100 duplicate candidates; reject stale/invented candidate lists; never auto-merge same name.
- Filter public search against redacted views to prevent confirming secret search predicates; external owned profile fields cannot be overwritten.

## Limits and pending integration

- Existing engine is unchanged. Current global validator cannot accept AI-introduced residents or rename without coordinated integration. Proposed ownership/transaction rules in contract; no claim of integration or APK.
- Existing NPC compatibility tested using representative fixtures with the actual audited baseline field layout; original engine tests and browser/Android integration not run in this environment. Direct terminal GitHub checkout failed (`Could not resolve host`); original baseline ZIP not accessible as a local file; connector reads confirmed actual code and original archive blob but not a local full checkout. Existing 97/97 and paired 100/300/500-year results are prior baseline results, not current test claims. Existing baseline workflow only triggers for `develop/0.6.1` push or archive PR; no changes or PR authorized. Scale dispatch not used (not component test). Main should add agreed CI commands and rerun full suite after integration.
- External adapters are trusted synchronous pure callbacks. World evidence, location/social-reference validity, reservation and access policy require real engine dependencies. Tests supply controlled fixtures only. Registry does not invent or enforce other systems' rules; default mutations without required policy fail, default access denies. No private data is returned through public results unless authorized. Timing side channels not covered; full trusted internal APIs must not be forwarded to the model.
- Baseline profile field lengths and role-code mapping may require coordinated UI/schema adaptation. External authoritative fields are not changed here; approved owner changes followed by refresh. Archived attached identities require external archive access.
- JSON component format v1 only; no global save/migration/compaction. Ledger grows with confirmed operations; 10,000 NPC synthetic size above is not a world population guarantee. More than 10,000 possible duplicate candidates requires approved alternate review protocol. Public search is exact indexed, limited to 100 results per page. Initial location is only a staging hint when no current context provider; production must supply `getContext`.
- Execution Guard plugin not exposed in available tools; principles applied manually. No Sol, Work, Codex, other branch writes, force push, merges, global workflow or version change.

## Main coordination

See `NPC_REGISTRY_CONTRACT.md`, section 6 for integration requests (world transaction/ownership, Memory/visibility, Persistence/archive, Android/QA/CI). No other direction's code is touched. Readiness is component-only; integration requests remain proposed, not executed.

## Remote verification

Implementation checkpoint `ce1807a05a1d3c7f94cb2423efd74a02bb01a830`: all 5/5 stored files re-read from GitHub using the commit SHA, exact base64 byte content and Git blob SHA matched the tested local files. Compare to baseline: 1 commit ahead, 0 behind, exactly 5 added files, zero changed/deleted baseline files. No push-triggered workflow runs returned for this checkpoint. The final status-only commit must be verified by a second read and baseline comparison; its SHA is reported in the handoff, not self-referentially embedded in this document. The original implementation, test code and contract are unchanged by this status update.

## FINAL QUALITY GATE

- Input HEAD: `7814878fd9a002b7343d29348740e8adf2e4151c`; all five local archive file blob hashes matched remote. Baseline `c0f1f8e7b0c9b057b6e84b0e8581d712e7194195` unchanged. The final gate commit hash is reported after writing the branch (cannot be embedded in its own content).
- Existing 59 tests unchanged. Added 14 tests (60–73). On the unmodified implementation with all 73 tests: 65 passed, 8 failed (60, 62, 63, 64, 65, 71, 72, 73), exit 1. On fixed implementation: 73 passed, 0 failed, 0 skipped, exit 0. Node.js v22.16.0.
- Defect 1: the combined 801-code-unit name query exceeded the 400 limit, rejecting valid profiles before registration. Derive a name-query-only bound of 801; leave all profile fields and other criteria unchanged. Tests cover Unicode, separate and full-name search, candidate review, confidential surname, round-trip replay and invalid bounds.
- Defect 2: the external snapshot kept the caller's reputation object by reference, allowing an attach to expose mutated data before refresh. Copy reputation at snapshot capture; tests verify old value until refresh.
- Defect 3: reentrant callbacks could write during registration/validation, including overwriting a receipt for the same operation ID, leaving an orphan record or reusing an allocated ID. All synchronous dependency calls now run under a same-instance guard; register/attach/update/refresh/validate reject recursive calls with `REENTRANT_OPERATION`. This does not replace the required single-writer atomic world transaction or protect against externally side-effecting callbacks or cross-instance concurrency.
- Audit coverage: reserved ID collisions, canonical replay, callback errors and atomic rollback of component changes, revision conflicts, tampered snapshots, index replacement and restoration, historical identity and external attachment recovery, restricted search, detached returned objects and external profile ownership. No additional reproducible defect found within the documented synchronous JSON/dependency contract; snapshot consistency is not cryptographic authenticity, and timing side channels remain outside the public search guarantee.
- Contract 1.0 and snapshot v1 remain compatible; four integration requests retained and reviewed. No external components, CI, application version, population limits or world simulation changed.

### Final load measurements

Each size ran in a separate Node 22.16.0 process with `--expose-gc`; 10,000 get and 10,000 restricted search assertions per size, exact JSON round trip. All exits 0. Memory values are post-GC deltas, not peak or total RSS.

| NPC | register ms | mean get µs | mean search µs | heap delta bytes | RSS delta bytes | JSON bytes | serialize ms | restore ms |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 100 | 15.408 | 2.121 | 14.042 | 416960 | 4980736 | 54145 | 0.861 | 7.948 |
| 1000 | 99.889 | 2.172 | 14.040 | 2888080 | 17326080 | 547888 | 9.328 | 58.269 |
| 10000 | 554.604 | 2.655 | 10.735 | 29582080 | 71086080 | 5548291 | 96.952 | 509.267 |

### Handoff

See contract section 7 for exact independent test commands, dependencies, expected exit codes and fixtures. Original full-engine regression and Android/CI are centrally owned and were not rerun here. No new game-world simulation; horizon unchanged. Execution Guard plugin not exposed; principles applied manually. The final gate changes only this module, its functional tests and the two owned documents. The load test is unchanged. Freeze after verified remote commit and comparison against baseline; further changes only on approved defect/compatibility request.
