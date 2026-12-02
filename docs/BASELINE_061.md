# Baseline 0.6.0 (before demographic changes)
Both scale runs succeeded: [AMD](https://github.com/pavelbloody1-max/Openworld-Rpg/actions/runs/46902987419), [Intel](https://github.com/pavelbloody1-max/Openworld-Rpg/actions/runs/46903047973). Both downloaded ZIPs passed CRC; all four simulations have matching state and journal digests at every checkpoint. Seed 42, Node 22.16.0.
| Years | Turns | Living | Dead | Births | Deaths | Marriages | Households | Family people | Bonds | Events | Gzip bytes | Payload bytes |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
|100|6084|16|6|19|6|12|10|22|128|74528|768684|21751962|
|300|18251|20|46|63|46|50|12|66|787|255951|2669729|72256612|
|500|30418|12|88|97|88|68|12|100|1261|436771|4551427|122649830|

| Years | State SHA-256 | Journal SHA-256 |
|---|---|---|
|100|a7af8e39488bae7bf9d9e5eab6a9f9b968ec19cade699a48d9bb1e73d90abb31|6b0375c243ea287293067fe8aff0c1a91a51c187ce8c5825d37e82090f01c658|
|300|8077474f2d3271bb5c686ea0c827e479f7f83e958ec52781b6f69ef97a069507|c9da4349f89bf07593104aa3adf57004fe6e76de15e1fccbdd95e115c7309743|
|500|6c58d0c4881f073682bdccddf66e64139f94fd7f0f85f0a5bad23e88620a39ae|43a1efd33536997fbeb849a3ae75a1e47148bcaa83987e3f558b594cd4e68ef3|

AMD run, archive worker (ms; RSS MiB):
| Years | Mean | p95 | p99 | Gzip export | Gzip import | Process high-water through import |
|---|---:|---:|---:|---:|---:|---:|
|100|1.305|2.089|2.637|401.027|442.056|334.73|
|300|3.870|7.754|9.531|1335.343|1466.093|822.01|
|500|6.877|14.010|21.233|2279.162|2335.668|1599.71|

Intel archive worker:
| Years | Mean | p95 | p99 | Gzip export | Gzip import | Process high-water through import |
|---|---:|---:|---:|---:|---:|---:|
|100|0.873|1.454|1.830|305.883|279.558|329.61|
|300|2.714|5.605|6.600|974.239|1099.651|820.70|
|500|4.842|9.840|15.445|1686.929|1798.139|1593.56|

Repeat workers without archive IO peak RSS: AMD 382.29 MiB, Intel 449.38 MiB. JSON export correctly rejected at 300 and 500 years (32 MB limit); gzip round trips passed all checkpoints. Baseline hero mode, not succession mode. No interrupted continuation test.
Artifacts: [AMD](https://github.com/pavelbloody1-max/Openworld-Rpg/actions/runs/46902987419/artifacts/15617731346), [Intel](https://github.com/pavelbloody1-max/Openworld-Rpg/actions/runs/46903047973/artifacts/15616663501).
