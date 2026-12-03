# NPC Memory — Final Quality Gate benchmarks

Base c090b5461010f827608d6ba04367e91bfb261a91; code eedb72cb8969d0bf2ab2e06c9a8d22c49c125f90, verified Git blob 1e702e2eb5afd2b7ec6251687bcb1d7b1630a406.
Node 22.16.0, AMD EPYC 9V74, cgroup 4 GiB, --expose-gc --max-old-space-size=2800. No Android, no full-world simulation, no CI. Game time in minutes, <=500 years. All timings in ms, all memory and JSON sizes in bytes. No external dependencies. Skew tests each ran in an independent process, 200 samples per get/denied/search/context/summary, all writes timed. Balanced test runs its five sizes in one process, 1000 samples per read operation. RSS is process high-water including serialization and simultaneous restored instance; heap is after GC, before serialization; heapDelta is measured relative to process baseline. Timing variation, GC and scheduling are not controlled. Synthetic texts deliberately repeat (100 unique texts); do not generalize cache gains to completely unique text. No historical data deleted.

## Existing balanced benchmark, repeated on final module

| N | Owners | write mean/p95/p99 | get mean/p95/p99 | search mean/p95/p99 | denied mean/p95/p99 |
|---:|---:|---|---|---|---|
|100|2|0.0263/0.0553/0.1175|0.0026/0.0032/0.0059|0.0738/0.1325/0.2668|0.0014/0.0014/0.0032|
|1000|2|0.0106/0.0131/0.0443|0.0024/0.0033/0.0069|0.1427/0.2816/0.4640|0.0006/0.0011/0.0017|
|10000|20|0.0075/0.0079/0.0267|0.0054/0.0062/0.0885|0.2017/0.6443/1.5835|0.0029/0.0017/0.0120|
|100000|200|0.0075/0.0093/0.0209|0.0036/0.0044/0.0215|0.2337/0.4314/0.5524|0.0006/0.0010/0.0020|
|500000|1000|0.0085/0.0075/0.0287|0.0054/0.0062/0.0301|0.3828/0.6306/1.4267|0.0009/0.0012/0.0033|

| N | serialize | restore incl parse | heapDelta | rssDelta | peakRSS | JSON |
|---:|---:|---:|---:|---:|---:|---:|
|100|0.43|1.17|322936|8548352|36474880|21818|
|1000|1.63|7.42|632304|6131712|44335104|205904|
|10000|20.95|53.92|5856816|32583680|86077440|2110773|
|100000|205.95|619.01|56714672|51929088|285892608|21879598|
|500000|1891.39|3896.42|278999336|159219712|1226059776|112496638|

5/5 completed, assertions passed, exit 0. Existing benchmark unchanged, blob cfffdf49290897cce77422d83fecc9e5ec21c0bd. It does not record max/context/summary; the additional independent benchmark does.

## Skew benchmark

A: all records one owner. B: 80% across 5 key owners (16000 each), remaining 20% across 95 others. C: ancient highly significant rescue and open promise, recent mundane episodes, all one owner; rescue and promise explicitly asserted. D: 99999 corrections to one target with status chronology and historical cutoffs asserted. Roundtrip includes JSON parse, check(), identical serialization, equivalent query results. 7/7 completed, exit 0. Each tuple mean/p95/p99/max.

| scenario N | owners | maxOwner | search | get | context | summary |
|---|---:|---:|---|---|---|---|
|A 1000|1|1000|0.2279/0.4568/1.0443/1.1707|0.0041/0.0070/0.0168/0.0555|0.2313/0.3782/1.2165/1.6839|0.2748/0.4860/1.2721/1.6315|
|A 10000|1|10000|1.5055/1.8389/4.9388/25.0125|0.0067/0.0124/0.0751/0.1325|1.4323/1.8111/6.4231/9.0098|1.3816/1.7034/4.2618/6.4099|
|A 50000|1|50000|9.6478/13.7261/21.2965/34.5254|0.0166/0.0278/0.1102/0.1771|9.4531/13.3979/17.6824/22.3044|9.4852/12.5291/19.2344/35.8373|
|A 100000|1|100000|20.8666/28.1166/36.0213/39.4736|0.0184/0.0368/0.0941/0.1875|21.1828/28.8881/44.9596/51.7612|21.3788/30.0034/37.7227/55.5628|
|B 100000|100|16000|3.5622/4.7742/6.5179/9.8795|0.0108/0.0213/0.0666/0.0920|3.5719/4.9537/6.4762/10.6299|3.7314/4.7741/8.9499/29.9052|
|C 100000|1|100000|2.1882/2.5148/3.5667/5.6703|0.0128/0.0149/0.0439/0.1210|2.2762/2.5071/5.2801/14.5164|2.3090/2.6268/3.2244/23.6522|
|D 100000|1|100000|20.9500/26.1598/37.5981/42.3866|0.0207/0.0236/0.0591/0.0869|21.2902/27.0697/39.6413/87.0706|21.1653/27.0421/38.6130/45.7645|

| scenario N | write mean/p95/p99/max | denied mean/p95/p99/max | serialize | restore | JSON | heap | heapDelta | peakRSS |
|---|---|---|---:|---:|---:|---:|---:|---:|
|A 1000|0.0126/0.0190/0.0788/1.1842|0.0024/0.0054/0.0131/0.0367|2.01|9.95|205004|5032816|872728|48201728|
|A 10000|0.0091/0.0126/0.0398/2.0393|0.0034/0.0074/0.0157/0.0374|16.36|60.58|2091773|9843040|5682952|105074688|
|A 50000|0.0069/0.0103/0.0217/3.3415|0.0108/0.0127/0.0282/0.0543|105.26|280.77|10717473|29558072|25397984|326373376|
|A 100000|0.0072/0.0076/0.0322/2.5115|0.0119/0.0183/0.0307/0.0931|313.76|619.00|21499598|55610400|51450240|508805120|
|B 100000|0.0067/0.0074/0.0228/4.8238|0.0081/0.0105/0.0282/0.0877|214.71|576.80|21518538|59029800|54869712|443432960|
|C 100000|0.0071/0.0076/0.0276/7.3557|0.0077/0.0125/0.0270/0.1798|179.05|612.79|20551673|56466464|52306376|421593088|
|D 100000|0.0068/0.0075/0.0200/3.0732|0.0107/0.0136/0.0319/0.2469|364.26|674.12|25649958|56540136|52380048|536190976|

## Before / after, same skew harness

| scenario | original search mean/p95/p99/max | final search mean/p95/p99/max | original get mean/p95/p99/max | final get mean/p95/p99/max |
|---|---|---|---|---|
|A 100000|85.6999/100.7475/112.6842/117.4274|20.8666/28.1166/36.0213/39.4736|0.0209/0.0335/0.1321/0.1821|0.0184/0.0368/0.0941/0.1875|
|D 100000|88.5797/108.4421/123.8966/132.5982|20.9500/26.1598/37.5981/42.3866|1.3469/1.5539/2.0321/11.0571|0.0207/0.0236/0.0591/0.0869|

A original context/summary mean 86.1732/85.8282, restore 628.09, heap 55593448, peakRSS 455159808, JSON 21499598. D original context/summary mean 88.4028/89.2130, restore 728.59, heap 56524000, peakRSS 489238528, JSON 25649958. Final JSON sizes identical. Improvement trades some process peak RSS for speed in these runs; not a claim of lower RAM. Per-query lexical hit cache capped at 4096 text IDs and discarded; owner-only candidates, same score and ordering. Chronological correction history uses binary upper bound, non-monotonic history uses previous linear scan; tie by insertion sequence. No persistent secondary index added. Worst-case unique text/large owner remains O(k log k) ranking, unsorted corrections O(m). 300 deterministic parameter sets x search/context/summary matched old implementation with identical snapshot in a local differential harness using the verified base source (not a committed test file).

## Commands (repository root)

node --test tests/npc-memory.test.mjs tests/npc-memory-gate.test.mjs
node --expose-gc --max-old-space-size=2800 tests/npc-memory-performance.test.mjs
for case in 'A 1000' 'A 10000' 'A 50000' 'A 100000' 'B 100000' 'C 100000' 'D 100000'; do node --expose-gc --max-old-space-size=2800 tests/npc-memory-skew.test.mjs $case 200 || exit 1; done

All should exit 0. Run in separate processes as above, not concurrently on a memory-constrained device. Requires only Node ESM; no network/API keys. Local copy verified Git blobs of all original test/module files. Local package.json was a disposable ESM marker, not a repository modification.
