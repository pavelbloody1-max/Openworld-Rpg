# Persistence — 80-scenario coverage matrix (stage 2)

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
|23|Confirmed narrative operations|PARTIAL|S|opaque receipt atomicity, actual narrative adapter pending|
|24|Pending operations|INTEGRATION REQUIRED|S|host semantics|
|25|Processed operation IDs|PARTIAL|S|transaction IDs tested, owner operations pending|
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
|45|Safe new revision|PARTIAL|S|controlled atomic backend|
|46|Revision conflicts|PARTIAL|S,B|controlled CAS; real IndexedDB pending|
|47|Identical retry|VERIFIED|S|same receipt|
|48|Interrupted write recovery|PARTIAL|S|controlled failure, actual platform pending|
|49|Previous revision|PARTIAL|S|previous checkpoint tested, production recovery pending|
|50|Insufficient disk space|NOT TESTED|S|simulated backend failure is not ENOSPC|
|51|Quota|PARTIAL|S|controlled error; actual platform pending|
|52|Backup|PARTIAL|S|previous checkpoint only, standalone backup pending|
|53|Restore backup|PARTIAL|S|previous checkpoint only|
|54|World isolation|VERIFIED|S|campaign keys|
|55|Restore technical indexes|NOT TESTED|—|no persisted metadata index|
|56|Lookup by record ID|NOT TESTED|—|no component record ID index|
|57|Page reading|PARTIAL|S,D|segment ranges, not semantic pagination|
|58|Bounded cache|NOT TESTED|—|cache not implemented|
|59|Cache invalidation|NOT TESTED|—|cache not implemented|
|60|Stream save|PARTIAL|C,I,D|bounded chunks, full digest buffer in v6|
|61|Stream restore|PARTIAL|I,D|segment iterator; full v6 parse remains|
|62|Stream failures|VERIFIED|I|reader failure/cleanup|
|63|Cancellation|VERIFIED|I|boundary semantics; synchronous work not preemptible|
|64|No partial commit|PARTIAL|S|controlled backend|
|65|Interrupted transaction|PARTIAL|S|controlled backend|
|66|Multi-component consistency|PARTIAL|S,D|synthetic atomic manifest only|
|67|Process restart|VERIFIED|D|separate disk workers; not Android|
|68|Deterministic restore|PARTIAL|I,D,V8|synthetic and short actual plain game|
|69|Continuous vs resumed run|PARTIAL|V8,W|15/30 turns match; 100/300/500 pending|
|70|No duplicate events|PARTIAL|S,V8,W|receipt and short continuity; actual cross-component pending|
|71|No secrets in export|PARTIAL|I|key denylist only, trusted caller must sanitize|
|72|Unicode|VERIFIED|I,C|native canonical escaping and UTF-8|
|73|Browser APIs|ANDROID REQUIRED|B|real browser and WebView pending|
|74|Offline|PARTIAL|C,I,S,D|local runs no network; Android not tested|
|75|Large journals|PARTIAL|D,E,IP|synthetic data; actual world pending|
|76|RSS comparison|VERIFIED|E,IP|synthetic matched pairs|
|77|Export time|VERIFIED|E|synthetic matched pairs|
|78|Import time|VERIFIED|IP|synthetic matched pairs|
|79|Archive size comparison|VERIFIED|E,IP|synthetic matched sizes|
|80|Complete end-to-end scenario|INTEGRATION REQUIRED|P,W,B|full real engine and platform tests not executed|

Counts: VERIFIED 33; PARTIAL 28; INTEGRATION REQUIRED 13; NOT TESTED 5; ANDROID REQUIRED 1.
