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
