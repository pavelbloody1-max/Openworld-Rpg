# World Simulation benchmarks
Node.js v22.16.0, local isolated test run: 25 pass, 0 fail; TAP duration 128.760219 ms. Synthetic archive test: 120 historical records, 1 living; restore 121 records; capacity accepts unique new ID, rejects archived duplicate. This is not a 100/300/500-year campaign. Baseline 0.6.0 is unchanged; comparable campaign metrics and RSS are not yet measured.

## Stage C actual measurements
Node v22.16.0, combined archive+adapter isolated tests: 37/37, 0 failures, TAP duration 123.803533 ms. Temporary V8 engine compatibility test (synthetic, 1 day): 120 historical, 3 living -> 4 living; original gate 0 births, proposed gate 1 birth; exact repeated state and events; 11 scenario assertions passed. Actual household regression V8 (suggest stub): money 48 -> 71, food 12 -> 19, shadow 0, death event count 1. No comparable long-term runtime, RSS, or SHA-256 journal measurements. Do not equate this stress fixture to campaign metrics.

## Stage D isolated Node verification
56/56 tests passed, zero failures; TAP duration 104.596756 ms, Node 22.16.0. Includes 19 staged-death cases with controlled dependencies. This is not a full campaign, production transaction, or 100/300/500-year benchmark.

## Lifecycle stabilization v2
116/116 own Node 22.16.0 tests pass (25 archive, 12 demography, 25 lifecycle, 32 history, 13 pending estate, 9 birth diagnostics). Original ZIP and 46 relevant Git blobs verified. Temporary real-engine V8 patch integration: ordinary/generation 120 historical, 3 living -> 4 living; old gate 0 births, patched 1; name cases 143 -> Риан Корн, 144/150 -> Риан Рэй, distinct ID resident-90. JSON legacy round trip and actual hero switch passed; no production coordinator or global save schema is integrated. 32/32 selected existing estate/lifespan/memory-generation tests passed on patched temporary V8 sources. No long-run campaign metrics yet.
