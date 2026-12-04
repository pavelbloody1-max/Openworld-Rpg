# Persistence transport benchmark — experiment 1

Base: c0f1f8e7b0c9b057b6e84b0e8581d712e7194195 (0.6.0).
Run: node --expose-gc tests/persistence-scale.mjs
Environment: Linux x64, Node 22.16.0, AMD EPYC 9V74 80-Core Processor, container memory limit 4 GiB.
Synthetic records, not game years. One fresh subprocess for each implementation/size; explicit GC before export; process.resourceUsage().maxRSS (Linux KiB) captured before verification. Both paths use the same synthetic payload, GZIP CompressionStream defaults and SHA-256 over JSON.stringify(payload). Game validation is excluded equally. Baseline transport reproduces save.js encode and archive.js gzipSave, with phase snapshots; it is not the full game engine. Payload verification decompresses, parses, checks SHA-256 and deep equality after capturing export metrics.

| Records | Expanded envelope bytes | GZIP bytes (both) | Baseline peak MiB | Experiment peak MiB | Baseline ms | Experiment ms |
|---:|---:|---:|---:|---:|---:|---:|
|10000|2309250|123666|59.48|48.39|105.71|45.76|
|100000|23390806|1230079|271.09|184.73|463.55|301.50|
|250000|58925806|3072582|642.87|423.29|856.19|701.44|
|500000|118150806|6143282|1234.61|788.96|2125.20|1455.26|

Repeat at 500000: baseline 1232.86 MiB / 2723.94 ms; experiment 790.01 MiB / 1387.24 ms. Both GZIP sizes 6143282 bytes, identical payload SHA-256 b0f7e517daa4b66ada06d2375ae4409896b63b1605e6bbc9427cf58aef32e706. Each pair verified content; equality of compressed bytes was not asserted.

First 500000 run, baseline phase cumulative process peak (MiB): before 204.99, stringify 780.57, UTF-8 780.57, digest 791.23, wrapper 791.23, Blob 1234.61, export complete 1234.61. Instantaneous RSS is a different metric. Reproduction records heapUsed, heapTotal, external and arrayBuffers at phase boundaries; it does not sample the exact peak of each individual metric or GC duration. The optimized exporter eliminates the full wrapper string and full uncompressed Blob but still creates a full JSON string/UTF-8 buffer and uses nonincremental WebCrypto. Native Blob materialization and serialization are confirmed contributors in this synthetic experiment; allocation attribution to actual 500-year import/validation/IndexedDB remains unproven.

Peak improvement at 500000 in the first pair: 36.10%; elapsed time improvement 31.52%. Repeat: approximately 35.92% and 49.07%. Two runs do not support p95/p99 estimates. No evidence of meeting 768 or 512 MiB at 500000. No direct comparison with BASELINE_061.md game RSS or import times.

Historical baseline source and method checked: docs/BASELINE_061.md, tests/scale.mjs, GitHub Actions run 46902987419 (job 143537388815) and 46903047973 (job 143537605619), both success, Node 22.16.0, /usr/bin/time -v node --expose-gc tests/scale.mjs. The original process high-water is cumulative through simulation and import. New actual 100/300/500-year simulation, optimized import, interrupted continuation and full 97-test regression have not run. Direct repository checkout blocked by DNS. Chromium file and localhost navigation both blocked by administrator; no browser compatibility claim.

## Stage 2: import and strict serialization

Same Node 22.16.0, Linux x64, AMD EPYC 9V74, 4 GiB cgroup. Fresh process per method and size, explicit GC; baseline reproduces transport, not complete game validation. Inputs identical within pairs, output SHA verified. One run at each size and independent 500k repeat; no meaningful p95/p99. Metrics before deep verification; phases are cumulative process high-water, not exclusive allocation attribution.

|Records|Import legacy MiB|Import optimized MiB|Legacy ms|Optimized ms|
|---:|---:|---:|---:|---:|
|10000|57.52|64.21|97.49|82.50|
|100000|290.24|220.85|602.31|580.30|
|250000|613.50|350.79|1256.52|1481.95|
|500000|1175.14|765.20|2277.68|2691.85|
|500000 repeat|1173.96|765.80|1918.42|3373.57|

|Records|Legacy export MiB|Stage1 MiB|Strict MiB|Legacy ms|Stage1 ms|Strict ms|
|---:|---:|---:|---:|---:|---:|---:|---:|
|10000|59.41|48.47|51.42|74.52|76.43|80.43|
|100000|271.52|184.57|174.83|857.69|296.02|578.63|
|250000|647.76|425.50|342.07|1115.04|928.69|1533.36|
|500000|1231.05|790.05|613.02|1767.99|1504.03|3054.38|
|500000 repeat|1229.88|789.25|614.63|2219.87|1486.45|3175.04|

Sizes as experiment 1 (same expanded and GZIP lengths); 500k payload SHA b0f7e517daa4b66ada06d2375ae4409896b63b1605e6bbc9427cf58aef32e706. No full compressed-byte equality asserted across platforms. Import phase sample 500k initial baseline-only (MiB peak): before 39.61, decoded parts 298.30, join 513.17, parse 735.55, stringify 1159.75, UTF8 1159.75, digest 1173.87. Optimized pair: before 39.62, read 187.16, decode 402.04, preflight 402.29, parse 639.66, canonical 653.07, digest 765.20. End instantaneous RSS 760.41, heap used 433.42, external 130.26, ArrayBuffer 133.89 MiB. Strict export 500k: before 202.32, canonical 501.70, digest 612.14, complete 613.02. Buffer reuse and removal of large intermediate strings reduce high-water; native parse/digest still expensive. Measurements taken before final minor guards; final functional suite rerun.
 
500k import improvement 34.88% (repeat about 34.77%), time +18.18% (repeat +75.85%); strict export about 50.20% RSS saving (repeat 50.03%), time +72.76% (repeat +43.03%). 768 MiB achieved synthetically; no 512 MiB monolithic proof. For small inputs legacy import has smaller peak. 

## Segmented physical layout experiment

243248950 bytes (231.98 MiB), 60 segments, 120000 synthetic records. Separate writer/reader disk workers, matching data and manifest SHA 4d4ecc4c87e0bbd333cacebcaa85d056b7ff9e9e80340a8e5021b173caed4de7. Write 3058.44 ms, peak 158.32 MiB; read 1464.97 ms, peak 178.90 MiB. No full-world materialization, compression, real IndexedDB or fsync/power-loss claim. Not comparable directly with monolithic full-object import. This exceeds 128 MiB without changing the v6 limit.
 
Commands: node --expose-gc tests/persistence-import-profile.mjs; node --expose-gc tests/persistence-scale.mjs; node --expose-gc tests/persistence-segment-scale.mjs. See script flags for individual sizes. Real 100/300/500-year CI supplied but not executed. Actual world/combined memory, platform storage cost, large multi-campaign cursor and journal read benchmarks remain pending.


## Stage 3 native Node repeat (not game years)

Node 22.16.0 Linux x64, AMD EPYC 9V74, 4 GiB cgroup. tests/persistence-repeat-profile.mjs: 500000 identical synthetic records, original archive.js and reproduced legacy envelope/digest, game validators excluded equally; fresh child per mode, maxRSS cumulative, time excludes final verification. Before/after memory snapshots include RSS/heap/external/ArrayBuffer. All rows same canonical payload SHA b0f7e517daa4b66ada06d2375ae4409896b63b1605e6bbc9427cf58aef32e706 and GZIP bytes 6143282.
|Mode|First repeat RSS MiB|First repeat ms|Final repeat RSS MiB|Final repeat ms|
|---|---:|---:|---:|---:|
|Export legacy|1233.70|1740.05|1234.85|1876.44|
|Export gzip-optimized|788.86|1580.18|790.27|1426.62|
|Export strict|612.41|3263.13|614.49|3435.20|
|Import legacy|1191.30|2043.52|1188.10|1857.34|
|Import strict|763.58|2880.50|763.89|3314.88|

Segmented disk repeat, tests/persistence-segment-scale.mjs: 120000 records, 60 segments, 243248950 bytes, manifest SHA 4d4ecc4c87e0bbd333cacebcaa85d056b7ff9e9e80340a8e5021b173caed4de7 matched prior and separate reader. Write 138.01 MiB/2207.29 ms, read 197.93 MiB/1343.98 ms (prior RSS 158.32/178.90). No causal claim on variation; not IndexedDB. No new real game phase measurements or mobile performance. WebCrypto still needs contiguous input, not full streaming SHA.

Policy: no automatic memory threshold from compressed bytes or deviceMemory. Explicit export legacy/gzip-optimized/strict and import legacy/strict; patch defaults legacy to preserve compatibility, selector recommends explicit strict import and legacy export, user/host may select constrained profile only after validation. Strict may reject legacy-accepted unusual keys, never silently retry after validation failure. Segment storage is experimental physical backend, not replacement global archive format. Cache bound counts encoded bytes, not JS heap. No actual cursor/metadata/index memory measurement.
