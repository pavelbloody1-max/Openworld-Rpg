# Infinite Worlds — stabilization
Application version: 0.6.0 (unchanged).
Development branch: develop/0.6.1.
Protected recovery baseline: 6d57648286d81a95f5841e74c39cefc28a9a60b3.
Baseline CI commit: 91a7a45a6c37c1c73006cc747beec21e371fbb6d.
Scale workflow commit: 897d78a075abed280298d338b186a47b21b0cb24.
Baseline CI: https://github.com/pavelbloody1-max/Openworld-Rpg/actions/runs/46897514459 (success independently retrieved).
Reported baseline metrics: 97/97 tests, 19.57 s, 466636 KiB peak RSS; Node 22.16.0, npm 10.9.2.
Reported suite counts: engine 33, family 16, succession 11, estate 16, lifespan 9, memory-generation 7, archive 5.
Archive SHA-256: 949289a5ca5c6aeebefc7e89b62bd1b8e60364c472913dd88f63a2c76382bf7c; 75 files; CRC checks reported passed.
Scale workflow uses unchanged tests/scale.mjs. Fresh scale measurements pending; no engine changes yet.
Historical 500-year reference: gzip 4551427 bytes, payload 116.97 MiB, simulation RSS 356.65 MiB, IO peak RSS 1531.13 MiB, 12 living and 88 deceased NPCs, 97 births, 88 deaths, 68 marriages. Not fresh measurements.
Next: obtain scale results, investigate historical NPC cap, add regressions, profile save/import, test succession and interrupted replay, then Android.
Maximum simulation horizon: 500 years. Do not merge diagnostic PR #1 into archive branch.
