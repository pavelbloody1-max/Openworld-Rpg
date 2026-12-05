# World Simulation — IN DEVELOPMENT
Branch: feature/061-world-simulation
Base: c0f1f8e7b0c9b057b6e84b0e8581d712e7194195

## Stage B
New implementation, not a reconstruction of the unavailable original ZIP.
Local Node v22.16.0: 25/25 isolated tests, 0 failures. Synthetic 120 historical records, 1 live record: capacity predicate accepts a fresh ID; rejects historical ID reuse. The engine is unchanged. No long-term campaign, full regression suite, or CI result is asserted.

## Stage A findings
- lifecycle.js: birth checks total NPC count (100), living count (20), local population (<5), shelter, supply >=4, tension <=4, annual birth interval per settlement; day tick every 90 days. Actual birth also registers family; uses resident-day identifier.
- validation.js and kinship.js require all historical references in state.npcs, including family.people, succession, lineage and birth history. Removing records without coordinated change breaks these invariants.
- recordDeath records death, closes family relations and calls settleResidentEstate for nonhero; settleResidentEstate does not record an explicit completed receipt.
- households.js handleFamilyDeath routes empty-home assets to state.hero when the deceased is the controlled hero. Specialized regression still required.
- archive.js is gzip transport, not NPC cold storage.
- time.js uses minute timestamps, 1440 minutes/day, 365 days/year.

## Remaining
Complete audit, real-engine adapter, authoritative finalized-operation receipt, integration patch to global validation and lifecycle, migration, estate regression, generation campaigns, all requested long-term checkpoints. No READY FOR INTEGRATION.

## Stage C — preliminary compatibility patch
- Added world-simulation-adapter.js and 12 isolated tests. Node v22.16.0: combined 37/37, duration 123.803533 ms, zero failures.
- WORLD_SIMULATION_INTEGRATION.patch contains only proposed changes to lifecycle.js, events.js, validation.js. All protected production files in this branch remain unchanged.
- Actual pinned engine sources were loaded in a temporary in-memory V8 runtime (JSON clone and fixed UUID; no Node filesystem). 120 synthetic completed historical records + 3 living: default validator rejects 123 records, default lifecycle blocks birth. Injected policy validates the full view and actual lifecycle creates resident-90, resulting in 124 records, one birth event and registered family record. Transition validation, supply, shelter, living cap, deterministic repeat and daily event forwarding passed. Unified hunks independently reapplied to exact source and compared to tested replacements.
- Node reproducer tests/world-simulation-legacy-integration.mjs was syntax checked only; requires full checkout with patch.
- Existing unmodified engine household regression: actual switchHero -> npc-0, then recordDeath. Hero money 48 -> 71 and food 12 -> 19, shadow zero, household removed, repeated death no change; validateState passes. V8 with narrative suggest stub; Node estate test syntax checked, not executed.
- Original 3237-byte ZIP metadata found in Library; raw materialization denied ("This Project file does not have an authorized raw-byte materialization path"). SHA-256 cannot be checked.
- Full checkout blocked by DNS (Could not resolve host: github.com); public codeload also inaccessible. GitHub connector read/write works; no CI trigger added.
- Baseline campaign has no succession/deaths registry; legacy recordDeath does not store confirmed death day/cause. Migration needs historical death journal evidence and explicit retained-asset policy. Unallocated estate remains deferred; no automatic deletion.
- Strict archive policy rejects changes to any archived NPC snapshot, including legitimate legacy succession relationship updates; integration needs an agreed immutable/objective record and historical reference model.
- Last verified preceding commit: 4ede507234d4d15dab4333c76b635f7a62cbb761. Current commit is the commit containing this status file; query branch ref for exact SHA.
- Status IN DEVELOPMENT. Full 97 regression tests, 100/300/500 campaigns, archival finalization provider, global persistence, and complete generation integration are NOT confirmed.

## Stage D — staged resident death
Implemented stageResidentDeath and validateDeathReceipts. Final local isolated Node suite: 56 passed, 0 failed (19 lifecycle tests added). Trusted dependency tests only; full production wiring not claimed. Source snapshot and event journal must be published atomically by host. Current hero, legacy campaigns without succession death registry, unallocated assets, and cross-component integration remain deferred. Status: IN DEVELOPMENT.

## Lifecycle stabilization — v2 trust boundary
Node.js 22.16.0: 92/92 local own tests passed, zero failures (archive 25, demography 12, lifecycle 25, history 30); controlled journal/transaction/validator dependencies, not full engine. Ordinary and generation campaigns supported by staged death; migration requires authoritative event, completion outcomes and committed transaction. No arbitrary isFinalized predicate. Old v1 remains readable, not budget-exempt without migration. Retained property is deferred unchanged; projection fields may change under validation. This is NOT a production transaction coordinator or long-term test. Full integration and protected-file patch update remain pending. IN DEVELOPMENT.

## Pending estates and diagnostics
114/114 own tests passed in Node 22.16.0, including 13 pending-estate and 9 diagnostic tests. Pending case references never copy or move assets; opt-in budget exclusion requires committed death, completed family and household, a trusted case reference and correct owner. Unconfirmed records still count. Policy branding rejects JSON/callback impostors. Birth diagnostics use injected original shelter/adulthood functions and do not mutate RNG. Production patch and trusted case persistence remain to be integrated.

## Delayed estate completion
116/116 own Node tests pass, zero failures. A later settlement can bind its own committed operation to the earlier independently verified death event and transaction. Existing v2 evidence may not be silently dropped on migration. Full production publication remains a coordinator requirement.

## Full legacy call-path proposal
Original ZIP (287496 bytes) verified SHA-256 949289a5ca5c6aeebefc7e89b62bd1b8e60364c472913dd88f63a2c76382bf7c; 75 members CRC checked, 46/46 relevant source/test/package blobs match baseline Git SHA. Patch covers lifecycle, events, rules, session, succession, validation and save. Independent unified hunk application exactly matches tested temporary V8 sources. Actual engine temporary integration reproducer passes ordinary and generation births (120 completed historical records, 123 -> 124 total), default rejects, trusted session, synthetic legacy JSON round trip, successor switch, typed death in both modes, name pool 143/144/150. Original inhabitantName returns undefined at 144 and createNPC fallback is Ивар Ветреный. Node syntax checks only for the reproducer; real engine V8 with local ESM and Web API shims, no IndexedDB/GZIP. No protected files changed. Full production coordinator, save sidecar/rebind and long runs remain pending.

## Full campaign validation — TESTING (current)
Start 8c8f95b01c71acb893bdeb8741926a0b1adf19f3; verified correction 31c16f6030aebd29ee401e429367478a3329ae64. Native Node 22.16.0 repeated 116/116, then 117/117 after reproducible archive-policy aliasing defect: caller mutation of archive.order could change canonical order check, and version was also read by reference. Private archive clone fixes both; regression rejects order reversal and version downgrade, still rejects lost authoritative proof. Final suite 248.195963 ms, zero failures. Separate native subprocess restart 1/1, 193.246271 ms: disk checkpoint, process exit, new process, restored authority, replay denied when transaction missing, identical continuous result and retained pending property. Synthetic test dependencies, not full campaign.
Recovered exact scale runner blob 3d3376d7cfd631793a14dd19850a096e60d2acd3; saved in correction commit. Verified original ZIP SHA and 36 hunks across 7 protected files, independent unified-hunk application. V8 84 selected original regressions pass per base and patch, 13 not run; separate estate and integration pass before and after fix. No native git apply/npm test full project.
B1/B2 actual background 500-year pair at start source matches all four SHA-256 at 100/300/500. Full A1/D1 at start source 100 years, 6084 turns, six in-process JSON restores in D1, all hashes match. D2 corrected adapter reproduces 100-year hashes exactly. C1 generations 100 years, 6085 turns, 2 genuine successor selections, 3 inheritance events; no invented successors. Full-turn 300 and 500 attempts timed out without completed checkpoints. No production full restart or cross-component atomicity claimed.
Evidence: WORLD_SIMULATION_VALIDATION_RESULTS.json, WORLD_SIMULATION_V8_TOOLS.json, native TAP logs, WORLD_SIMULATION_TEST_COVERAGE.md. CI recipe: WORLD_SIMULATION_CI.md. Raw full journal/checkpoint bytes, peak RSS and full conservation audit not available. Final status TESTING, not READY FOR INTEGRATION. No protected files/workflows changed.

## Cycle 3 — native long-campaign handoff (current)
Start HEAD 2c7efd56fc37af39d28e269d010c320fb4aa00b2. Native 117/117 isolated tests and 1/1 previous restart repeat passed, 15 source/test blobs match HEAD. New disk journal/checkpoint implementation passed 8/8 native synthetic tests including separate process resume. Native full source checkout remains unavailable (DNS no addresses, pinned ZIP download rejected, existing CI artifacts contain only metrics). No CI started. Actual patched engine V8: full-turn continuous vs restarted loader 1/2 years matches all four digests; new audit passed full generation 60 and 100 years with two balanced real hero switches at 100 and same hashes as prior C1. No native 300/500 result. New native launcher runs two 500-year full playTurn and a separate process stop at 300, resume to 500, with exact comparisons, full journal, source hashes and peak RSS. Read WORLD_SIMULATION_CYCLE3.md, WORLD_SIMULATION_CYCLE3_RESULTS.json and WORLD_SIMULATION_NATIVE_CAMPAIGN.sh. Production modules and integration patch unchanged. Status TESTING; no FROZEN.
