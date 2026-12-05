# World Simulation benchmarks
Node.js v22.16.0, local isolated test run: 25 pass, 0 fail; TAP duration 128.760219 ms. Synthetic archive test: 120 historical records, 1 living; restore 121 records; capacity accepts unique new ID, rejects archived duplicate. This is not a 100/300/500-year campaign. Baseline 0.6.0 is unchanged; comparable campaign metrics and RSS are not yet measured.

## Stage C actual measurements
Node v22.16.0, combined archive+adapter isolated tests: 37/37, 0 failures, TAP duration 123.803533 ms. Temporary V8 engine compatibility test (synthetic, 1 day): 120 historical, 3 living -> 4 living; original gate 0 births, proposed gate 1 birth; exact repeated state and events; 11 scenario assertions passed. Actual household regression V8 (suggest stub): money 48 -> 71, food 12 -> 19, shadow 0, death event count 1. No comparable long-term runtime, RSS, or SHA-256 journal measurements. Do not equate this stress fixture to campaign metrics.

## Stage D isolated Node verification
56/56 tests passed, zero failures; TAP duration 104.596756 ms, Node 22.16.0. Includes 19 staged-death cases with controlled dependencies. This is not a full campaign, production transaction, or 100/300/500-year benchmark.

## Lifecycle stabilization v2
116/116 own Node 22.16.0 tests pass (25 archive, 12 demography, 25 lifecycle, 32 history, 13 pending estate, 9 birth diagnostics). Original ZIP and 46 relevant Git blobs verified. Temporary real-engine V8 patch integration: ordinary/generation 120 historical, 3 living -> 4 living; old gate 0 births, patched 1; name cases 143 -> Риан Корн, 144/150 -> Риан Рэй, distinct ID resident-90. JSON legacy round trip and actual hero switch passed; no production coordinator or global save schema is integrated. 32/32 selected existing estate/lifespan/memory-generation tests passed on patched temporary V8 sources. No long-run campaign metrics yet.

## Full campaign validation — measured results
Original ZIP SHA-256 949289a5ca5c6aeebefc7e89b62bd1b8e60364c472913dd88f63a2c76382bf7c; base c0f1f8e7b0c9b057b6e84b0e8581d712e7194195; start 8c8f95b01c71acb893bdeb8741926a0b1adf19f3; correction 31c16f6030aebd29ee401e429367478a3329ae64; patch SHA-256 57ef58ba03face4a7c2d358ac34e846f7157be7cc542090643f776884e3a29ae; recovered runner blob 3d3376d7cfd631793a14dd19850a096e60d2acd3. Seed 42, fantasy/story, hero Элин, fixed campaign ID, six-day steps, no AI. Full mode uses real playTurn with repeated explicit wait actions. V8 test authority from observed postconditions, not production coordinator. State hash exact JSON order; journal hash newline-delimited JSON. All actual measurements and full digests in WORLD_SIMULATION_VALIDATION_RESULTS.json.

| Run | Year | Turns | Living | Dead | Total | Archive | Pending | Deferred | Births | Marriage | Divorce | Houses | Switches |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| B2 | 100 | 6084 | 16 | 6 | 22 | 3 | 3 | 0 | 19 | 12 | 9 | 10 | 0 |
| B2 | 300 | 18251 | 20 | 46 | 66 | 43 | 3 | 0 | 63 | 50 | 31 | 12 | 0 |
| B2 | 500 | 30418 | 20 | 88 | 108 | 85 | 3 | 0 | 105 | 68 | 50 | 14 | 0 |
| A1-100 | 100 | 6084 | 16 | 6 | 22 | 3 | 3 | 0 | 19 | 12 | 9 | 10 | 0 |
| D1-100 | 100 | 6084 | 16 | 6 | 22 | 3 | 3 | 0 | 19 | 12 | 9 | 10 | 0 |
| D2-100-post-fix | 100 | 6084 | 16 | 6 | 22 | 3 | 3 | 0 | 19 | 12 | 9 | 10 | 0 |
| C1-100 | 100 | 6085 | 19 | 4 | 23 | 3 | 1 | 0 | 19 | 16 | 14 | 13 | 2 |

B1/B2 match all four hashes at 100/300/500; B-extra-300 also matches. B2 cumulative step timing: mean 2.776/4.556/5.790 ms, p95 5/11/15 ms, p99 7/18/28 ms. Serialized state+archive+evidence: 165141/938882/1684015 bytes, not full journal/save. At 500 years diagnostics 1607 no-eligible-settlement, 315 living-limit; no reported historical-record-budget refusal. No production performance improvement or RSS claimed. A1/D1 full continuous/restored at 100 years identical; D2 corrected adapter identical, mean 9.634 ms, p95 16 ms, p99 19 ms. C1 generations 100 years: 2 switches, 3 inheritance events, mean 10.128 ms, p95 18 ms, p99 22 ms. Full 300/500 attempts timed out. Native 116 pre-fix, 117 post-fix and 1 separate native restart; V8 84 selected original tests per base and patch. Native 97 full suite remains outstanding.

## Cycle 3 supplemental evidence
Current native specialized run 117/117 (372.681599 ms); previous isolated restart 1/1 (264.027689 ms); disk I/O synthetic tests 8/8 (184.31757 ms). Real patched engine V8 with new runner: two-year ordinary playTurn pair with fresh V8 loader resume at 1 year, all four hashes match at both checkpoints. Generation audit 60 years: 3650 turns, 1 archived, 1 inheritance, journal 12487205 bytes. Generation audit 100 years: 6085 turns, revision 6087, 19 living, 4 dead, 3 archived, 1 pending, 2 switches, 3 inheritance events, journal 22032343 bytes, state/archive/evidence 174245 bytes, mean 11.965 ms, p95 19 ms, p99 24 ms. Both immediate hero-switch balances preserved; full history/archived proof audit passed. V8 RSS unavailable. All four hashes match prior C1; see WORLD_SIMULATION_CYCLE3_RESULTS.json. Native full 300/500 and process-resumed real game still blocked; no measured values asserted. Launcher adds native wall time, process peak RSS and complete journal bytes on actual execution.
