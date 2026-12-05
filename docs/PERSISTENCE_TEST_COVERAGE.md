# Persistence — 80-scenario coverage matrix (stage 3)

VERIFIED means the isolated mechanism was exercised, not whole application certification. PARTIAL means limited fixture/platform. INTEGRATION REQUIRED requires authoritative game components. ANDROID REQUIRED needs actual browser/WebView. NOT TESTED means no direct test. Scope and limitations shown per row. No inferred passes.

Test references: C=tests/persistence-compression.test.mjs; I=tests/persistence-import.test.mjs; S=tests/persistence-storage.test.mjs (controlled backend); M=tests/persistence-migration.test.mjs (synthetic); D=tests/persistence-segment-scale.mjs (Node disk workers); E=tests/persistence-scale.mjs (synthetic export); IP=tests/persistence-import-profile.mjs (synthetic import); P=tests/persistence-integration.test.mjs; W=tests/persistence-world-scale.mjs; B=tests/persistence-browser.mjs. C/I/S/M executed Node 22.16.0 Linux x64; 41/41; D/E/IP executed in fresh Node subprocesses. P/W/B syntax checked, NOT executed. V8=actual baseline modules verified by Git blob SHA, isolated JS harness with platform shims (plain save, 15/30 turns; no Node GZIP/IndexedDB). All files in tests/ are independent of protected tests.

|#|Requirement|Status|Test / environment ref|Mechanism, result and limits|
|---:|---|---|---|---|
|1|Empty storage initialization|VERIFIED|S|controlled backend|
|2|Save valid state|PARTIAL|S|synthetic components; game validation pending|
|3|Load saved state|PARTIAL|S,D,V8|isolated checkpoint and actual short plain game|
|4|Serialization|VERIFIED|I,V8|strict JSON and actual short canonical digest|
|5|Deserialization|VERIFIED|I|transport; authoritative game validation pending|
|6|JSON export|PARTIAL|V8|original short plain export; unchanged production|
|7|JSON import|VERIFIED|I|transport|
|8|GZIP export|VERIFIED|C,I|v6 canonical transport|
|9|GZIP import|VERIFIED|I|synthetic v6|
|10|Legacy GZIP|PARTIAL|I,P|synthetic envelope; original historical files absent|
|11|Permanent IDs|PARTIAL|S,M,V8|synthetic plus short game; all components pending|
|12|Revision|VERIFIED|S|CAS and conflict|
|13|Game time|PARTIAL|V8,W|short run only|
|14|NPC profiles|INTEGRATION REQUIRED|P|owner validator and actual snapshot|
|15|Individual memories|INTEGRATION REQUIRED|S|opaque component only|
|16|Privacy|INTEGRATION REQUIRED|S|host access controls absent|
|17|Knowledge sources|INTEGRATION REQUIRED|S|owner validation|
|18|Family relations|INTEGRATION REQUIRED|W|actual family continuation|
|19|Historical characters|INTEGRATION REQUIRED|W|actual archive adapter|
|20|Property|INTEGRATION REQUIRED|W|actual estate adapter|
|21|Inheritance|INTEGRATION REQUIRED|W|actual estate continuation|
|22|Hero history|INTEGRATION REQUIRED|W|actual succession|
|23|Confirmed narrative operations|PARTIAL|D3|atomic narrative v2 receipt in controlled backend, owner pending|
|24|Pending operations|INTEGRATION REQUIRED|S|host semantics|
|25|Processed operation IDs|PARTIAL|D3|durable migration and narrative receipt IDs, owner pending|
|26|Invalid JSON|VERIFIED|I|rejected|
|27|Corrupt GZIP|VERIFIED|I|rejected|
|28|Truncated archive|VERIFIED|I|rejected|
|29|Unknown version|VERIFIED|I,M|rejected|
|30|Unsupported types|VERIFIED|I|strict serializer|
|31|Invalid numeric values|VERIFIED|I|non-finite rejected|
|32|Duplicate IDs|INTEGRATION REQUIRED|P|authority validates semantic IDs|
|33|Invalid references|INTEGRATION REQUIRED|P|authority validates semantic references|
|34|Excessive nesting|VERIFIED|I|preflight/serializer|
|35|Oversize field|VERIFIED|I|string cap|
|36|Expanded size limit|VERIFIED|I,C|bounded output|
|37|Prototype pollution|VERIFIED|I|dangerous keys rejected|
|38|Checksum validation|VERIFIED|I,C,S|canonical payload and segments|
|39|Corrupt checksum|VERIFIED|I,S|reject|
|40|Old format migration|PARTIAL|M,I|synthetic versions only|
|41|Migration sequence|VERIFIED|M|explicit steps|
|42|Repeated migration|VERIFIED|M|target/version semantics|
|43|Preserve unknown fields|VERIFIED|M|synthetic fields|
|44|Original on migration error|VERIFIED|M|source unchanged|
|45|Safe new revision|PARTIAL|S,D3|controlled staging CAS + atomic metadata|
|46|Revision conflicts|PARTIAL|S,D3,B3|controlled concurrent writers; browser pending|
|47|Identical retry|VERIFIED|S,D3|same receipt and response-loss replay|
|48|Interrupted write recovery|PARTIAL|D3|controlled transaction failure and orphan rollback|
|49|Previous revision|PARTIAL|D3|readonly recovery preview, production recovery pending|
|50|Insufficient disk space|NOT TESTED|S|simulated backend failure is not ENOSPC|
|51|Quota|PARTIAL|D3|simulated QuotaExceededError rollback; actual quota untested|
|52|Backup|PARTIAL|D3|confirmed pins; no standalone backup|
|53|Restore backup|PARTIAL|D3|pinned manifest, physical restore pending|
|54|World isolation|VERIFIED|S|campaign keys|
|55|Restore technical indexes|PARTIAL|D3|derived index rebuilt and metadata revision checked; persistent index pending|
|56|Lookup by record ID|VERIFIED|D3|revision-bound derived ID lookup and duplicates|
|57|Page reading|PARTIAL|D3|bounded journal and metadata pages in controlled model, real integration pending|
|58|Bounded cache|VERIFIED|D3|encoded byte and entry bound, not physical RAM|
|59|Cache invalidation|VERIFIED|D3|campaign and revision invalidation|
|60|Stream save|PARTIAL|C,I,D|bounded chunks, full digest buffer in v6|
|61|Stream restore|PARTIAL|I,D|segment iterator; full v6 parse remains|
|62|Stream failures|VERIFIED|I|reader failure/cleanup|
|63|Cancellation|VERIFIED|I|boundary semantics; synchronous work not preemptible|
|64|No partial commit|PARTIAL|D3|controlled abort including cleanup rollback|
|65|Interrupted transaction|PARTIAL|D3|stage roots and explicit abandonment; unknown stages retained|
|66|Multi-component consistency|PARTIAL|D3,D|controlled manifest, cross-component fixtures, owner validators pending|
|67|Process restart|VERIFIED|D,D3|separate disk workers and controlled reopen; not browser|
|68|Deterministic restore|PARTIAL|I,D,V8|synthetic and short actual plain game|
|69|Continuous vs resumed run|PARTIAL|V8,W|prior short tests; stage3 100-year loops not complete; 100/300/500 gate open|
|70|No duplicate events|PARTIAL|D3,V8,W|controlled replay prevention; actual owner continuity pending|
|71|No secrets in export|PARTIAL|I|key denylist only, trusted caller must sanitize|
|72|Unicode|VERIFIED|I,C|native canonical escaping and UTF-8|
|73|Browser APIs|ANDROID REQUIRED|B,B3|original browser run blocked by administrator; no real IDB assertions|
|74|Offline|PARTIAL|C,I,S,D|local runs no network; Android not tested|
|75|Large journals|PARTIAL|D,E,IP|synthetic data; actual world pending|
|76|RSS comparison|VERIFIED|E,IP,RP|synthetic matched pairs repeated|
|77|Export time|VERIFIED|E,RP|synthetic matched pairs repeated|
|78|Import time|VERIFIED|IP,RP|synthetic matched pairs repeated|
|79|Archive size comparison|VERIFIED|E,IP,RP|same archive bytes and canonical digest|
|80|Complete end-to-end scenario|INTEGRATION REQUIRED|P,W,B3|full engine and actual platform tests pending|

Counts: VERIFIED 36; PARTIAL 29; INTEGRATION REQUIRED 13; NOT TESTED 1; ANDROID REQUIRED 1.

Stage 3 references: D3=tests/persistence-durable.test.mjs (17 tests with controlled IndexedDB, not actual browser); PT=tests/persistence-patch-transport.test.mjs (3 real Node stream cross-read with controlled game validator); RP=tests/persistence-repeat-profile.mjs; B3=tests/persistence-browser-durable.mjs (prepared, syntax checked, not executed). Final combined 61/61, original archive.test.mjs separately 5/5 native Node. Original B attempted, blocked at localhost navigation. Restricted V8 attempt 86 PASS/5 FAIL/1 SKIP, previous patch; not full native regressions. All original historical saves and actual 100/300/500-year complete round trips unverified.


## Cycle 4 evidence supplement

No promotion of physical storage coverage: real IndexedDB browser test blocked at navigation; no revisions/hashes obtained from actual browser. Previous 61/61 and archive 5/5 not rerun. Targeted Node suite 25/25 (17 durability incl. updated required context fixture plus 8 migration scope tests). Migration scope tests add conflicts for source/array order/asOf/actorMap/sourceRevision, immutable capture, concurrent divergent attempts, exact retry after reopen, prior manifest/pin preservation, legacy v1/unknown reconciliation, pending scope and 4 MiB receipt limit. Rows 41–48, 64–70 remain subject to prior platform/owner limitations. V8 exact NPC Memory and actual persistence modules with controlled Map storage reproduced 6->9->12 old and 6->9->9->9 corrected, hashes and revision unchanged after rejection. No whole-engine/Android/real storage advancement. Counts unchanged.
