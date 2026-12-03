# Android & QA benchmarks — first checkpoint
Node v22.16.0; Chromium 144.0.7559.96 (Debian), javac 21.0.12.1. Node 10/10, isolated Chromium DOM fixture. Single run, performance.now timing includes controlled page creation and DOM replacement; excludes layout/paint, network, real storage, model and engine.
| Declared synthetic total | Rows requested/rendered | Descendant DOM nodes | elapsed ms |
|---:|---:|---:|---:|
|100|50|150|0.8|
|1000|50|150|0.5|
|10000|50|150|0.5|
|100000|50|150|0.4|
Only 50 records generated per read. Not a real 100k-record dataset benchmark. No UI heap, Android memory, scrolling frame-rate, real NPC/family/interaction timing, first paint or startup measurement yet. Rerun on full checkout and target WebView. No simulation horizon increased.
