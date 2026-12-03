# 03 — Infinite Worlds | NPC Memory

Ветка `feature/061-npc-memory`. База: `c0f1f8e7b0c9b057b6e84b0e8581d712e7194195`. Последний проверенный коммит реализации: `74f634ed34cb6369fad9abd0401cffb68090077a` (5/5 файлов прочитаны обратно, Git blob SHA совпадают с локальными, diff содержит только файлы направления). SHA контрольного коммита испытаний определяется по git log / HEAD ветки; самоссылка внутри коммита невозможна. Общие файлы/ветки не изменяются.

## Аудит

`npc.js` ограничивает memories 36, knowledge 28; `households.js` также обрезает knowledge. `memory.js` выбирает 6 memories/5 knowledge для NPC и перебирает историю героя. `events.js` задаёт event-revision-index, игровое время/actors/scope. `family-context.js` проверяет видимость относительно текущего героя (включая witnessed), не индивидуальное получение знаний; `knowledge.js` читает только shared family notes. `relationships.js` уже авторитетен для relation; `avatars.js` и `succession.js` сохраняют индивидуальные знания/авторство. `session.js` формирует контекст для AI, `ai.js` ожидает JSON, `narrative.js` формирует видимые факты. `validation.js` ограничивает старые записи; `save.js` и `archive.js` реализуют общий формат и лимиты. `time.js`: минуты, год 365 дней. `character.js`, `world.js`, `estate.js`, `households.js`, `kinship.js`, `tests/memory-generation.test.mjs` изучены в части зависимостей памяти. Требуется подключение новой памяти через доверенную политику, не параллельный авторитетный источник. Старые удалённые записи не восстановлены.

## Файлы и функциональность

- `dist/game/npc-memory.js`: append-only индивидуальные записи, пул текста, исторические ID, знания/убеждения, типы намерений и статусы, источники, проверяемая передача, owner-only view, контекст, поиск, производная сводка, ревизии, JSON v1, legacy adapter.
- `tests/npc-memory.test.mjs`: 28 групп автоматических проверок, в том числе 1500 взаимодействий, политический брак, семейная тайна, конфликт убеждений, точный повтор, отказ доступа, сериализация/коррупция, реентрантность, миграция, архивированные ID и смена героя.
- `tests/npc-memory-performance.test.mjs`: пять воспроизводимых синтетических объёмов, 1000 get/search/denied запросов на объём и все записи измерены. Восстановление и проверка ссылок на каждом объёме.
- `docs/NPC_MEMORY_CONTRACT.md`: предварительный контракт и INTEGRATION REQUEST.
- `docs/NPC_MEMORY_STATUS.md`: этот документ.

## Фактические тесты

Node 22.16.0, локальный запуск `node --experimental-default-type=module --test tests/npc-memory.test.mjs`: 28/28, 0 failures. 28 групп с множественными утверждениями покрывают изолированные сценарии из задания; число групп не равно числу отдельных требований. Добавлены прямые тесты всех пяти категорий и пяти scope, актуализации сводки после восстановления и полный сквозной сценарий политического брака с 1000 последующими событиями, исполнением обещания, личным раскрытием супруге и семейным рассказом ребёнку. Реальная интеграция не заменяется тестовыми зависимостями. Исходные 97 тестов полного движка не запускались: прямой сетевой доступ к GitHub из контейнера завершился `Could not resolve host`; полный архив не обнаружен в доступных файлах. Тестовые зависимости подтверждают контракт, не интеграцию реального движка. Не заявляется полная 500-летняя игровая симуляция, Android тест или CI на основании синтетики. Общие workflow не изменены; существующий scale workflow запускается на develop/0.6.1 или archive PR, а доступная GitHub интеграция не предоставляет dispatch. Никаких merge/PR в чужие ветки.

## Итоговая нагрузка

AMD EPYC 9V74, лимит cgroup 4 GiB, Node 22.16.0, --expose-gc --max-old-space-size=2800. Время в ms, память/размер в байтах; измерения из одного итогового процесса на пяти наборах (peak RSS — high-water процесса, включает исходный и восстановленный компонент). 1000 lookup/search/denied на объём, равномерное распределение не более 500 записей на владельца (кроме малого набора). Не измерение Android, не прогноз полного мира. Фактические значения:

| N | Owners | write mean/p95/p99 | get mean/p95/p99 | search mean/p95/p99 | denied mean/p95/p99 |
|---:|---:|---|---|---|---|
|100|2|0.026/0.0709/0.1081|0.0026/0.0040/0.0071|0.0734/0.1484/0.2811|0.0011/0.0017/0.0034|
|1000|2|0.0088/0.0127/0.0358|0.0023/0.0030/0.0047|0.3932/0.5296/0.7799|0.0006/0.0009/0.0014|
|10000|20|0.0071/0.0093/0.0244|0.0031/0.0039/0.0068|0.4339/0.6543/0.9545|0.0010/0.0010/0.0024|
|100000|200|0.0070/0.0064/0.0137|0.0041/0.0053/0.0182|0.5439/0.8267/1.0801|0.0009/0.0011/0.0017|
|500000|1000|0.0072/0.0067/0.0194|0.0047/0.0061/0.0088|0.6749/0.9932/1.4546|0.0008/0.0010/0.0016|

| N | serialize ms | restore incl. JSON parse ms | heap delta bytes | RSS delta bytes | peak RSS bytes | JSON bytes |
|---:|---:|---:|---:|---:|---:|---:|
|100|0.45|1.15|310624|8769536|36495360|21818|
|1000|1.73|7.94|635600|6471680|44343296|205904|
|10000|20.22|49.81|5860224|34045952|88784896|2110773|
|100000|445.39|570.10|56717024|51261440|285216768|21879598|
|500000|1283.28|3055.53|279014088|158908416|1227116544|112496638|

Оптимизации после первичных тестов: выборка только по owner и отложенное создание публичных записей, без полного копирования при поиске; компактные снимки со значениями по умолчанию; структурная проверка по записи вместо повторной сериализации всего снимка. Первичный 500k: 209575805 байт, поиск mean 3.1086 ms, peak RSS 2838642688 байт. Финальный 500k: 112496638 байт, 0.6749 ms, 1227116544 байт. Исходные данные не удалены. Реализованы защита от устаревших ревизий, сравнение JSON независимо от порядка ключей, последовательность уточнений в один игровой момент, явная неопределённость legacy времени, отказ реентрантной записи. Синтетические группы прошли после исправлений.

## Ограничения / интеграция

Готовность касается только изолированной библиотеки. Внешняя политика authorize должна проверять подтверждённые события, получение знания, конфиденциальность всего сообщения и метаданных; UI/LLM не получают admin API. Проверка снимка структурная, не криптографическая. Требуется транзакция внешнего движка и безопасная миграция; старые кэши ещё не подключены. Лексический поиск без морфологии; owner index, нет вторичных индексов по каждой категории/времени. Распределение с одним огромным владельцем отдельно не измерено. Точное число токенов не заявляется. Контекст ограничен UTF-16 JSON. Суммарный payload базового 500-летнего мира (122649830 байт) + 500k памяти превышает 128 MiB текущего expanded save limit; 500k — стресс-ориентир, не требование типичного мира. Persistence должен согласовать способ хранения и мобильный RAM. См. контракт, INTEGRATION REQUEST. Никакой самостоятельной интеграции.

Статус изолированного компонента: READY FOR INTEGRATION после подтверждения HEAD данного контрольного коммита и повторного чтения обновлённых файлов. Интеграционные испытания остаются задачей главного штаба. Не разрешает автоматическое объединение веток или объявление готовности всего приложения.

## Матрица обязательных сценариев (§41 задания)

Номера тестов — порядок групп в `tests/npc-memory.test.mjs`; группы содержат несколько отдельных assert. Матрица подтверждает локальные проверки с контролируемыми зависимостями, не результаты интеграции.

| Сценарии задания | Тестовые группы / проверка |
|---|---|
| 1–10: инициализация, поля, владельцы | 1, 2, 6, 20 |
| 11–16: знакомства, разговоры, обещания, события, эмоции, разные интерпретации | 3, 8, 18, 23, 25, 28 |
| 17–19: дубликаты, повтор, конфликт | 3, 9, 10 |
| 20–24: передача и конфиденциальность | 5, 6, 11, 12, 26, 28 |
| 25–31: предположения, слухи, заблуждения и уточнения | 4, 13, 14, 25 |
| 32: знание из будущего | 2, 12 |
| 33–38: поиск по владельцу, участнику, событию, категории, времени, словам | 1, 7, 15, 25 |
| 39–42: релевантность, давность, обещания, стабильность | 7, 14, 16, 18, 27 |
| 43–45: бюджет, фильтрация, диагностика | 6, 7, 17, 26 |
| 46–48: сводка, источники, оригиналы, обновление после восстановления | 17, 27 |
| 49–54: умершие, смена героя, семейная передача, авторство | 5, 8, 12, 18, 24, 28 |
| 55–62: снимок, восстановление, права, индексы, повторы, повреждение, атомарность, детерминизм | 3, 9, 10, 12, 19, 20, 21, 24, 26, 28; нагрузочный тест |
| 63–64: длительное отсутствие и десятилетия взаимодействий | 8, 18, 28 |
| 65–67: отсутствие зависимостей, Unicode, лимиты | 2, 7, 17, 20 |
| 68: нагрузка | 100, 1000, 10000, 100000, 500000 — PASS |
| 69: миграция старых записей | 9, 22 |
| 70: основной сквозной сценарий | 28; дополнительные 8, 18, 23 |



# FINAL QUALITY GATE — 2026-12-03

This section supersedes earlier readiness/benchmark statements (retained above as implementation history).
Direction 03 — NPC Memory, feature/061-npc-memory; shared base c0f1f8e7b0c9b057b6e84b0e8581d712e7194195; gate input c090b5461010f827608d6ba04367e91bfb261a91. Verified exact original code/test/benchmark Git blobs locally. Final implementation commit eedb72cb8969d0bf2ab2e06c9a8d22c49c125f90 (blob 1e702e2eb5afd2b7ec6251687bcb1d7b1630a406), new regressions fe3fffbda15c86c432d7f0fcfe4ff28da800a818 (3767d516b13def2316ca896a45cef6475d650856), skew test da4cf9fedb0ac4ea72c6fe9989f7bba37861e2d6 (ee86ed593408a3f95b3a54cf94f11fd16e86fd8e), benchmarks 05d522df81c4dd39c4cff9820fbaaa2231fd9b1c, contract ee47f5ad9ef37cf538752825d0d85c77f6fe4028. Final documentation commit SHA determined by verified branch HEAD (a commit cannot contain its own SHA).

## Defects and fixes
- Confirmed: Array.every skips holes and Set turns holes into undefined, JSON turns undefined into null; Array(1) accepted then restore rejects. Also sparse sceneParticipants and legacy map holes. New tests red: 4/6 failed before fix. Dense own-index validation/copy before conversion for all four ingress paths, including snapshot records/texts. Does not trust caller's every or iterator. Correct empty and duplicate participants still accepted; v1 unchanged.
- Canonical numeric -0 normalized to 0; tested overridden caller iterator and JSON roundtrip. Structural validation rejects invalid/unknown participants, duplicates in canonical saved array, bad pool indexes, duplicate IDs, missing/cross-owner links, future time, corrupt arrays, without mutation of existing memory. check() is link check, not proof of authenticity.
- Measured hot owner query ~85.7ms mean at 100k before; bounded per-query hit cache, same ranking. Chronological correction history binary upper bound; unsorted history fallback preserves tie semantics. 300 parameter sets x 3 query methods (900 comparisons) identical old/new, including snapshot equality, in local differential harness; original source verified against Git blob.
- Identity/authorization: no cross-owner reads via get/canRead/search/context/summary, denied transfer, no summary revision change from hidden records, persistence and hero change. nm:opId is reversible by design; no secret-bearing ID allowed. Full metadata authorization and capability management remain mandatory integration work; timing side-channel proof not claimed.
- Migration: exact repeat and object key reorder idempotent, changed data/array order conflict, changed prefix can duplicate. External immutable batch receipt, fixed asOf and source order, authoritative atomic migration required. Explicit author preserved via migrate(author), legacy actorId treated as participant; no invented date/actor. See contract.

## Executed evidence

Node 22.16.0, AMD EPYC 9V74, cgroup 4 GiB. node --test tests/npc-memory.test.mjs tests/npc-memory-gate.test.mjs: 38/38 groups PASS (28 unchanged + 10 added), 0 fail; fixed seed 0x6d2b79f5, 250 generated write iterations, roundtrip after each. New test blob and original tests verified; original test SHA 10730c5444e44db5839b0a0c1139c96e2261a499 unchanged. No regression weakening. Balanced five scenarios 100..500000 PASS. Skew A 1000/10000/50000/100000, B/C/D 100000 each, 7/7 PASS, individual processes. C ancient rescue and pending promise retained, D 99999 correction history. Full metrics and exact commands in NPC_MEMORY_BENCHMARKS.md. Original vs final same skew harness A mean search 85.6999 ->20.8666 ms; D historical get 1.3469 ->0.0207 ms. Balanced 500k snapshot 112496638 bytes unchanged, heap delta 278999336, process peak RSS 1226059776 bytes. No Android or real 500-year simulation claim. Existing 97 whole-engine regressions/central CI not executed in this gate; full repo not locally mounted, earlier DNS issue not retried. Central CI owned by headquarters. Execution Guard manual, no matching plugin skill available.

## Updated coverage of original 70 scenarios
VERIFIED = directly executed with controlled dependencies in 28 baseline groups and 10 new groups or load harness; PARTIAL = only subset of requirement verified; INTEGRATION REQUIRED = real cross-component policy/world/save wiring; ANDROID REQUIRED = actual device; NOT TESTED = not executed. This matrix is not a claim of full application quality. No group count substitutes for assertions.

| Original IDs | Local status | Evidence / qualification |
|---|---|---|
|1–10|VERIFIED|empty, register, validation, IDs/time/source/participants, isolation; gate groups 1,4,6,7|
|11–16|VERIFIED|first meeting, conversations, commitments, emotions, interpretations; original 3,8,18,23,25,28|
|17–19|VERIFIED|idempotence, conflicting replay, revision; original 3,9,10; gate 6|
|20–24|VERIFIED|controlled grant/denial across scopes, source metadata, own-view only; original 5,6,11,12,26,28; gate 5. Real authorize/scene policy INTEGRATION REQUIRED|
|25–31|VERIFIED|claims, conflicts, historical status, tie/order; original 4,13,14,25; gate 8, skew D|
|32|VERIFIED|future event/acquisition rejected; original 2,12|
|33–38|VERIFIED|owner/participant/event/kind/time/keyword; original 1,7,15,25; gate 2|
|39–42|VERIFIED|retrieval, old significance, promise priority, stable order; original 7,14,16,18,27; skew C, local differential|
|43|VERIFIED|UTF-16 JSON budgets, record/count limits; original 7,17,20; gate 2. UTF-8 envelope INTEGRATION REQUIRED|
|44|VERIFIED|owner-only results before presentation; original 6,26; gate 5|
|45|PARTIAL|generic denial, no foreign counts/revisions/summary content, hidden metadata verified; no JS timing-channel proof; production logging/policy INTEGRATION REQUIRED|
|46–48|VERIFIED|source type/actor, originals preserved, regenerated summary; original 17,27|
|49–51|VERIFIED|controlled historical IDs and new hero own-view; original 8,18,24; gate 10. Actual registry/world succession INTEGRATION REQUIRED|
|52–54|VERIFIED|explicit family transfer, no auto inheritance, established author; original 5,8,12,24,28; gate 5,9|
|55–62|VERIFIED|JSON, restore, rights under controlled policy, index rebuild, idempotency, corruption/atomic rejection, deterministic replay; original 3,9,10,12,19,20,21,24,26,28; gate 1–8 and load. World+memory atomicity INTEGRATION REQUIRED|
|63–64|VERIFIED|controlled long absence and multi-decade historical events, original 8,18,28, skew C. Not full world simulation|
|65|VERIFIED|missing required dependencies rejected, controlled dependencies used; original 2|
|66–67|VERIFIED|Cyrillic, Unicode codepoints, input and context limits; original 7,17,20; gate 6,7|
|68|VERIFIED|5 balanced + 7 skew scenarios; ANDROID REQUIRED for target device|
|69|PARTIAL|known old data, exact replay, key order, conflict, actor/time/source, explicit author; original 9,22; gate 3,9; batch receipt/whole-world migration INTEGRATION REQUIRED|
|70|VERIFIED|full controlled political marriage scenario original 28; real narrative integration INTEGRATION REQUIRED|

Separate gates: whole-engine regressions 97 NOT TESTED in this gate; centralized CI NOT TESTED; real save/archive, registry, world, AI Narrative and multi-audience integration INTEGRATION REQUIRED; mobile RAM/latency/UI ANDROID REQUIRED. No claim of whole-app readiness.

## Freeze
No new feature expansion, no save-schema/version changes, no merge/force push. Only NPC Memory files changed/added. Production module and both new tests read back byte-for-byte; old functional and balanced tests unchanged. The required documentation now includes audience mapping, opaque IDs and metadata policy, migration receipt, Persistence size/atomicity and streaming/chunking proposal. See NPC_MEMORY_CONTRACT.md and NPC_MEMORY_BENCHMARKS.md.
Status of isolated component: READY FOR INTEGRATION — FROZEN, conditional on final documentation commit readback and branch diff verification. Stop expansion; only defect fixes or compatibility changes requested by headquarters. Integration remains explicitly unperformed.
