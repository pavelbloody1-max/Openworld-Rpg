# Android QA benchmark checkpoint

Chromium 144.0.7559.96, Linux x86_64, AMD EPYC 9V74, five visible CPUs, ~5947 MiB available environment memory. Synthetic in-memory provider, no real model latency or Persistence IO. 5 independent runs per case (15 total). Actual arrays allocated, not declared totals. Values are median ms except noted.

| Metric | Normal | Long | Stress |
|---|---:|---:|---:|
| Messages | 100 | 1000 | 10000 |
| NPCs | 100 | 100 | 1000 |
| Journal records | 1000 | 10000 | 100000 |
| Narrative rows rendered | 50 | 50 | 50 |
| Menu | 6.1 | 5.4 | 5.4 |
| Narrative | 20 | 16.6 | 17.5 |
| NPC list | 12.2 | 10.4 | 11.4 |
| NPC card | 10 | 9.4 | 10 |
| Family | 6.1 | 6.3 | 5.9 |
| Memory | 8.3 | 8.2 | 12.8 |
| Journal | 9.4 | 9.4 | 9.4 |
| Next page | 14 | 10.9 | 12.4 |
| NPC search | 3.4 | 3 | 3.6 |
| Input dispatch | 0.2 | 0.2 | 0.2 |
| Provider narrative read | 0.2 | 0.3 | 0.2 |
| Provider next-page read | 0.2 | 0.2 | 0.2 |
| Provider search read | 0.3 | 0.3 | 0.7 |
| JS heap bytes including fixture | 4910040 | 6336768 | 19828640 |
| Long task max ms | 124 | 91 | 108 |
| Median maximum scroll frame gap ms | 66.7 | 66.634 | 83.268 |

Peak DOM across cases: narrative 175, NPC list 564, card 35, family 314, memory 517, journal 573. All 15 runs completed. Six target widths plus 640x320 and 320x320, 150% font scale, focus and 44px target passed isolated screen checks. Reduced viewport does not simulate actual Android keyboard. Long tasks and scroll gaps remain; no real phone performance conclusion. JS heap not RSS. Re-run performance.py for raw per-run JSON; actual smartphone and integrated storage profiling pending.
