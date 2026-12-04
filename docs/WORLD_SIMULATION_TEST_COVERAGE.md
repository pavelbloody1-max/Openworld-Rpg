# World Simulation — 70-requirement coverage matrix
Evidence at 8c8f95b01c71acb893bdeb8741926a0b1adf19f3 and correction 31c16f6030aebd29ee401e429367478a3329ae64. VERIFIED means only the named scoped check passed, not production integration. PARTIAL/INTEGRATION REQUIRED and NOT TESTED remain open. Original regression tests executed in V8 with local module loader/assert/test/Web API shims; original 97 native npm test not run. N = native Node 22.16.0, controlled journal/validator fixtures; V8 = real engine with shim/test runner; SCALE = V8 actual game functions and synthetic in-memory authority; LEGACY = temporary patched V8 with historical fixtures.

File aliases under tests/: ARCH=npc-archive.test.mjs; DEM=world-simulation-demography.test.mjs; LC=world-simulation-lifecycle.test.mjs; HIST=world-simulation-history.test.mjs; PEND=world-simulation-pending-estate.test.mjs; DIAG=world-simulation-birth-diagnostics.test.mjs; RESTART=world-simulation-restart.test.mjs; EST-WS=world-simulation-estate.test.mjs; LEGACY=world-simulation-legacy-integration.mjs; SCALE=world-simulation-scale.mjs; ENGINE=engine.test.mjs; FAMILY=family.test.mjs; LIFE=lifespan.test.mjs; EST=estate.test.mjs; SUCC=succession.test.mjs.

| # | Requirement | Status | Test file / case | Actual result | Environment / dependencies | Remaining limit |
|---:|---|---|---|---|---|---|
| 1 | Game time | VERIFIED | SCALE/full-turn 100 | 6084 turns, 36500 days | V8 | native full run pending |
| 2 | Event sequence | PARTIAL | ENGINE/120 ходов, внешние события, сезоны, повторяемость симуляции; SCALE/hashes | PASS ordered stream | V8 | production coordinator not connected |
| 3 | Long absence | PARTIAL | SCALE/B1-B2; ENGINE/житель рождается за пределами текущей локации | PASS 500y background | V8 | explicit return after decades not run |
| 4 | Remote settlement | VERIFIED | FAMILY/офлайн-рождение в другом поселении попадает в журнал и сохраняет родство | PASS | V8 | legacy engine |
| 5 | Eligible birth | VERIFIED | LEGACY/ordinary and generation births | 1 birth per mode | V8 | synthetic historical fixture |
| 6 | Resource refusal | VERIFIED | LEGACY/supply; DIAG/diagnostic settlement resources | PASS | V8 + N | controlled fixture |
| 7 | Housing refusal | VERIFIED | LEGACY/shelter; DIAG/diagnostic settlement shelter | PASS | V8 + N | controlled fixture |
| 8 | Population limit | VERIFIED | LEGACY/living and settlement; DEM/new active NPC counts immediately | PASS | V8 + N | story NPC gate separate |
| 9 | Birth >100 historical | VERIFIED | LEGACY/120 historical; HIST/120 committed archived records do not block birth | PASS | V8 + N | trusted test evidence |
| 10 | No duplicate newborn registration | INTEGRATION REQUIRED | DEM/120 verified historical records exempt from budget, not from identity lookup; LEGACY/distinct ID | PASS ID collision | V8 + N | Registry atomic registration absent |
| 11 | Stable ID growing up | VERIFIED | ENGINE/взросление считается от дня рождения и открывает обычное поведение взрослых | PASS | V8 | legacy engine |
| 12 | Age stages | VERIFIED | LIFE/later stages use race thresholds in enhanced campaigns and keep legacy stage labels | PASS | V8 | legacy engine |
| 13 | Race lifespans | VERIFIED | LIFE/the same age is terminal for a human and still below old age for a forest resident | PASS | V8 | legacy engine |
| 14 | Natural death | VERIFIED | LIFE/death by old age uses the active resident’s own birthday and closes the family union | PASS | V8 | legacy engine |
| 15 | Single death registration | VERIFIED | LIFE/a combat death can be recorded after health reaches zero and emits only once; LC/replay after JSON restore cannot emit or distribute twice | PASS | V8 + N | trusted test journal |
| 16 | Create history | VERIFIED | HIST/migration in ordinary mode is lossless and idempotent; LC/stage death in generation mode, archive only after commit | PASS | N | synthetic journal |
| 17 | Reject live archival | VERIFIED | ARCH/living, current hero and missing death never moved | PASS | N | unit |
| 18 | Pending estate protection | VERIFIED | ARCH/defer money; HIST/estate, equipment and obligations remain attached to original owner, no duplication | PASS | N | unit |
| 19 | Repeat archival | VERIFIED | ARCH/idempotence and stable serialization | PASS | N | unit |
| 20 | Conflicting archive IDs | VERIFIED | ARCH/reject active/archive identifier collision; reject duplicate active identifiers | PASS | N | unit |
| 21 | Historical lookup | VERIFIED | ARCH/historical lookup is detached | PASS | N | unit |
| 22 | >100 historical storage | VERIFIED | ARCH/120 historical records do not block birth capacity | PASS | N | unit |
| 23 | Deceased genealogy | VERIFIED | HIST/migration in ordinary mode is lossless and idempotent; ARCH/family references are unchanged; archive retains birth and biography | PASS | N | family fixture |
| 24 | Historical marriage | PARTIAL | FAMILY/брак, развод, повторный брак и вдовство сохраняют хронологию супругов; HIST/migration in generation mode | PASS scoped | V8 + N | archived multi-union case pending |
| 25 | Descendants | PARTIAL | FAMILY/родословная включает полнородных и неполнородных детей и три поколения родни; SCALE/C1 | PASS scoped | V8 | archived descendant query audit pending |
| 26 | Reject genealogy cycles | VERIFIED | FAMILY/проверка семьи отклоняет отсутствующие и повторные ссылки и циклы происхождения | PASS | V8 | legacy engine |
| 27 | Family references | VERIFIED | HIST/migration rejects broken family reference and does not mutate; FAMILY/проверка семьи отклоняет отсутствующие и повторные ссылки и циклы происхождения | PASS | V8 + N | unit + V8 |
| 28 | Create household | VERIFIED | FAMILY/рождение связывает ребёнка с родителями и сохраняет запись в общем доме | PASS | V8 | legacy engine |
| 29 | Family move | VERIFIED | FAMILY/семейный переезд требует подходящего соседнего места и сохраняет общие ресурсы | PASS | V8 | legacy engine |
| 30 | Split household | PARTIAL | SCALE/B2 household-split, validateState | 149 events at 500y | V8 | focused accounting pending |
| 31 | Empty household | VERIFIED | EST-WS/last household stocks go to active hero after a real hero switch, exactly once | PASS | V8 | legacy engine |
| 32 | Guardianship | VERIFIED | FAMILY/опека и усыновление дополняют происхождение и не создают повторных записей | PASS | V8 | legacy engine |
| 33 | Adoption | VERIFIED | FAMILY/опека и усыновление дополняют происхождение и не создают повторных записей | PASS | V8 | legacy engine |
| 34 | Family after relative death | VERIFIED | FAMILY/после смерти опекуна ребёнок получает нового взрослого в своём поселении; LIFE/death by old age | PASS | V8 | legacy engine |
| 35 | Assets on move | VERIFIED | FAMILY/семейный переезд требует подходящего соседнего места и сохраняет общие ресурсы | PASS | V8 | legacy engine |
| 36 | Assets on membership change | PARTIAL | EST-WS/last household stocks go to active hero; FAMILY/birth and household | PASS scoped | V8 | full household audit pending |
| 37 | Legal inheritance | VERIFIED | EST/equal succession gives an adopted minor an owned share and keeps their guardian separate | PASS | V8 | legacy engine |
| 38 | Testament | VERIFIED | EST/custom rules can prioritize a sibling and forbid a testamentary non-relative; a spent bequest transfers only the items still in the estate | PASS | V8 | legacy engine |
| 39 | Dead branch inheritance | VERIFIED | EST/lineage preserves a deceased elder child’s branch | PASS | V8 | legacy engine |
| 40 | Minor inheritance | VERIFIED | EST/equal succession gives an adopted minor an owned share and keeps their guardian separate | PASS | V8 | legacy engine |
| 41 | Declined inheritance | VERIFIED | EST/a fallback inherits a declining heir’s weighted share and specific bequest | PASS | V8 | legacy engine |
| 42 | No repeat asset transfer | VERIFIED | EST-WS/last household stocks go to active hero ... exactly once; RESTART/native process restart | PASS | V8 + N | test journal on restart |
| 43 | No asset loss | PARTIAL | EST/a stale preview and an overflowing recipient cannot partially debit the estate; HIST/estate, equipment and obligations remain attached; RESTART | PASS focused | V8 + N | full conservation ledger pending |
| 44 | No asset duplication | PARTIAL | EST/a late resident can leave property to the active hero without duplicating it in the resident register; RESTART | PASS focused | V8 + N | full conservation audit pending |
| 45 | Hero inherits | VERIFIED | EST/a late resident can leave property to the active hero without duplicating it in the resident register; EST-WS | PASS | V8 | legacy engine |
| 46 | Voluntary switch | VERIFIED | SUCC/смена живого героя требует подтверждения и живого жителя; уход на покой сохраняет обоих жителей, их имущество и семью преемника | PASS | V8 | legacy engine |
| 47 | Death switch | VERIFIED | SUCC/после гибели активным становится живой местный житель; SCALE/C1 | PASS two real switches | V8 | 100y |
| 48 | Eligible successor | VERIFIED | SUCC/выбор и предварительный просмотр используют существующих жителей и не меняют мир | PASS | V8 | legacy engine |
| 49 | No successor | VERIFIED | SUCC/режим наследника допускает назначенного взрослого и сохраняет мир при отсутствии кандидатов | PASS | V8 | legacy engine |
| 50 | Control history | VERIFIED | SUCC/повторный выбор того же жителя сохраняет кошелёк и авторов хроники | PASS | V8 | legacy engine |
| 51 | Former hero identity | VERIFIED | SUCC/уход на покой сохраняет обоих жителей, их имущество и семью преемника | PASS | V8 | legacy engine |
| 52 | Correct historical events | PARTIAL | LC/forged or duplicated receipt is rejected; HIST/fail closed: wrong participant; SCALE/hashes | PASS scoped | V8 + N | durable journal absent |
| 53 | Apply event once | VERIFIED | LC/replay after JSON restore cannot emit or distribute twice; RESTART | PASS | V8 + N | native test journal |
| 54 | Reject contradictory AI | INTEGRATION REQUIRED | ENGINE/ошибка, неподдерживаемые намерения и противоречивый текст модели | PASS legacy scope | V8 | new Narrative not integrated |
| 55 | Stale operation | VERIFIED | LC/reject stale revision; EST/a stale preview and an overflowing recipient cannot partially debit the estate | PASS | V8 + N | native + V8 |
| 56 | Rollback on error | VERIFIED | LC/rollback throw after mutation; rollback invalid transition; ARCH/throwing finalization leaves original unchanged | PASS | N | unit |
| 57 | Serialize simulation | VERIFIED | ARCH/idempotence and stable serialization; RESTART; LEGACY/JSON export | PASS | V8 + N | not segmented global format |
| 58 | Restore state | VERIFIED | RESTART/native process restart; SCALE/D2 | PASS | V8 + N | own restart, full in-process |
| 59 | Restore history | VERIFIED | HIST/v1 history restores and migrates; no old proof bypass; RESTART | PASS | V8 + N | native fixture |
| 60 | Reject corruption | VERIFIED | ARCH/reject invalid archive, live record, duplicate id, malformed order; HIST/v2 migration with lost proof fails rather than silently dropping historical evidence | PASS | N | native |
| 61 | Persist pending ops | PARTIAL | RESTART/native process restart; PEND/120 committed pending estates are separate | PASS isolated | V8 + N | durable production case store required |
| 62 | Rebuild indexes | VERIFIED | DEM/archive JSON restoration preserves decisions; HIST/reordered active identities cannot silently change restored order; RESTART | PASS | V8 + N | derived maps, not persistent index |
| 63 | Deterministic replay | VERIFIED | SCALE/B1-B2 100/300/500 and A1/D1 100 | PASS four hashes | V8 | V8 test coordinator |
| 64 | Multi-generation history | PARTIAL | SCALE/C1; FAMILY/родословная включает полнородных и неполнородных детей и три поколения родни | PASS 100y | V8 | 300/500 generations pending |
| 65 | Missing dependencies | VERIFIED | LC/missing dependencies fail closed in both campaign modes; HIST/fail closed: lost transaction | PASS fail closed | N | native |
| 66 | Political marriage end-to-end | NOT TESTED | None | NOT TESTED | — | controlled scenario required |
| 67 | Load | PARTIAL | ARCH/120 historical; PEND/120 committed pending estates; SCALE/B2 | PASS scoped | V8 + N | RSS/full load pending |
| 68 | Long demography | PARTIAL | SCALE/B1-B2 500; A1/D1 100 | PASS scoped | V8 | full 300/500 missing |
| 69 | Long generations | PARTIAL | SCALE/C1 100 | PASS 2 switches, 3 inheritance | V8 | 300/500 missing |
| 70 | Continue after restore | PARTIAL | SCALE/D1-D2 100; RESTART | PASS six restores + native isolated restart | V8 + N | full restart with segmented persistence required |
