# NPC Registry — proposed integration contract 1.0

Final quality gate revision (backward-compatible contract 1.0; component snapshot v1 unchanged).

Owner: 01 — Infinite Worlds | NPC Registry. Branch: `feature/061-npc-registry`.
Baseline: `c0f1f8e7b0c9b057b6e84b0e8581d712e7194195` (app 0.6.0).
This is the tested component API, not an already approved cross-team interface. No existing game files are modified. ESM, no runtime dependencies, no platform-specific Node APIs in production.

## 1. Baseline audit and ownership

| Source | Existing data/mechanism | Registry integration |
|---|---|---|
| `dist/game/npc.js`, `world.js` | `state.npcs` array; initial `npc-0..2`; fixed catalog roles, name, biography, personality, goals, beliefs, motivation, faction, location, age, alive, hp, resources, memories, knowledge | Read-only adapter for existing NPCs; never import a second persistent copy. |
| `character.js`, `avatars.js`, `succession.js` | `state.hero.id` starts `hero`; legacy succession creates `heir-<revision>`; a controlled resident reuses its own ID; `state.avatars[id].profile`, `state.lineage[].profile`; hero/resident shadow must match | One logical identity per exact ID; preserve current/previous hero IDs; never reserve only current NPCs. |
| `households.js`, `kinship.js` | `state.family.people[id]` owns parents, adoptive parents, guardian and generated family profile (surname, race, appearance, status etc.); bonds, unions, households | Family references remain outside registry; read existing profile fields by ID. Do not infer sex from `parentRole`. |
| `lifecycle.js` | Births have `resident-<day>`, age from date of birth; `npcRecordLimit=100`; aging, mortality | Age/birth day and actual location are external context; no lifecycle implementation or population change. |
| `validation.js` | IDs match `[a-z0-9-]{1,80}` case-insensitively; exact ID equality, fixed NPC roles, faction references, birth restrictions; `validateTransition` prohibits existing NPC deletion, rename and non-birth introduction; `validateState` limits NPC count | Main must define explicit approved creation/rename transitions and ownership rules. No bypass or modification here. |
| `session.js`, `ai.js`, `narrative.js` | AI creates 3 initial NPC descriptions; turns interpret existing IDs; narration cannot introduce new names as facts; game clones and validates state before narration | Structured proposals must go through a trusted transaction; never parse a literary name directly into a persistent identity. |

Additional baseline consideration: `lifespan.js` interprets explicit race, avatar/hero biography and family race. The adapter exposes stored explicit race or existing family value, not its own lifespan inference. `archive.js`, saves, family rules, assets, health, relationships, memory and knowledge remain unchanged.

For **registry-native** identities the registry owns identity, significance, profile and operation receipts. The world must own lifecycle, family, resources, current location, reputation and memory. Before integration the initial location is a staging hint only. The eventual engine should use ID references/derived projections, not a second independently mutable copy of identity/profile. `listExisting` must exclude registry-native identities after integration; their live external facts come from `getContext`. The component deliberately rejects overlapping native/external ownership rather than silently merging. Main must approve this ownership boundary.

For **external** identities, `listExisting()` is authoritative. Attaching an existing identity stores only its ID, supplemental fields, revision and significance. Existing baseline fields (name, surname, race, origin, appearance, personality, motivation, biography, goals, beliefs, occupation, status, factionId, strengths, weaknesses) and any field supplied by the external source are not writable through the registry. Changes to these fields must be approved and executed by their original owner and followed by `refresh()`. Family and memory links always resolve through the same ID; they are not copied into profiles. External age, birthDay, current location and reputation are read-only dynamic context. Existing historical identities must remain discoverable through the adapter, including after archive migration. No archive is implemented here.

## 2. Data types and invariants

* IDs: exact case-sensitive ASCII alphanumeric/hyphen, 1–80 chars; new IDs `registry-<monotonic integer>`; scan at most 10,000 candidates per operation, skip external/reserved IDs. No delete/reuse API. `operationId` same syntax; assigned by trusted orchestration (stable across retries), not randomly by the LLM. No wall clock/RNG.
* `Profile`: name required on new registration; all remaining fields optional; absence means unknown. No null or fabricated defaults. Strings nonblank, max 400 UTF-16 code units (biography 2,400), no disallowed controls, name/surname single line. Lists max 40 unique normalized nonblank strings, each max 400. JSON objects only; unknown fields rejected. Name search normalizes NFKC, case, whitespace and Russian ё/е; original spelling remains. ID/reference fields use exact equality. No automatic fuzzy merge.
* String fields: `name`, `surname`, `sex`, `race`, `origin`, `height`, `build`, `hair`, `eyes`, `face`, `clothing`, `voice`, `temperament`, `occupation`, `title`, `position`, `status`, `stateId`, `peopleId`, `clanId`, `organizationId`, `factionId`, `roleKey`, `education`, `upbringing`, `personality`, `motivation`, `appearance`, `biography`. `height` text supports unknown units/species; `roleKey` is an explicit stable story-role descriptor, not a unique identity key. Social reference IDs checked syntactically; actual existence by world policy.
* List fields: `nicknames`, `aliases`, `scars`, `marks`, `traits`, `beliefs`, `principles`, `habits`, `preferences`, `fears`, `weaknesses`, `strengths`, `motives`, `desires`, `goals`, `biographyFacts`, `achievements`, `losses`, `formerOccupations`.
* `significance`: 1 background, 2 supporting, 3 major; defaults to 1. Promotion/demotion changes no other data. No mandatory expansion of unknown fields.
* `Reason`: `{kind,eventId}`. `kind`: `event`, `discovery`, `profession`, `personality`, `appearance`, `correction`. `eventId` stable reference to confirmed world event/evidence. Registry checks structure and calls trusted policy; does not decide event truth. `sex/race/origin/roleKey` once set can change only by approved correction; `id` can never change. `biography` is immutable once supplied except correction; append facts through `biographyFacts`, `achievements`, `losses`, `formerOccupations` (append-only except approved correction). Discovery fills unknown fields or extends existing arrays, never replaces known data. Other fields can change with an approved reason. Goal lists can be replaced, including with an empty list. No full profile copies per update.
* `NPCView` (internal): `{id,revision,significance,profile,locationId?,age?,birthDay?,reputation?}`. `age` integer >=0, `birthDay` integer >=1, `reputation` optional external map of up to 64 ID keys with integer scores -100..100. No inference of unknown birthday, sex or race. Values are defensive copies. An initial location hint is used only in isolated/staging mode when no `getContext` callback is configured; production must use authoritative external context. `initialAge` on a creation proposal is evidence for lifecycle policy, never a stored age field.
* Revision starts 0, increases by one per accepted update; cannot overflow. Replayed accepted operation returns original receipt `{id,revision}` without changing the state, even after subsequent profile updates. Same operation ID with different canonical input or kind throws `OPERATION_CONFLICT`. Order of object keys and distinct-candidate IDs does not affect replay; list order is significant. Independent identical confirmed operations and deterministic dependencies yield byte-identical JSON.

## 3. Dependencies (synchronous, pure, supplied by trusted engine)

| Callback | Input → output | Contract |
|---|---|---|
| `validate({kind,input})` | kind `register/attach/update`, cloned canonical input → strict boolean true | Required for every new mutation; approve evidence, permission, world rules, all social/location references, distinct-candidate review, event/transaction revision, restrictions and correction scope. False or non-true rejects. No mutation by callback. No default allow. |
| `isReserved(id)` | exact ID → boolean | Required on registration/restore of native records. Include existing residents, hero/lineage, family IDs that identify persons, historical archive and all other issued/reserved character IDs (excluding this registry's own native IDs on restore). Nonboolean fails. |
| `listExisting()` | no args → array of `{id,profile,locationId?,age?,birthDay?,reputation?}` | Authoritative read-only snapshot for identities external to registry; use `baselineNPCSnapshot(state)` plus archive adapter at integration. Must return one descriptor per exact ID. Missing callback means explicitly empty external world for isolated tests only. |
| `getContext(id)` | native ID → `{locationId?,age?,birthDay?,reputation?}` or null/undefined | Read current externally owned facts; when supplied, no fallback to initial location. Must be deterministic within transaction, no mutation. In live world required to avoid stale staging hints. |
| `canRead({id,field,value,context})` | candidate field and trusted access context → strict true for allowed | Missing/false denies; must authorize `id` before any public data. A list or reputation map is treated as one field; return true only when all values may be disclosed. Do not pass an untrusted LLM-supplied context as authority. |

Use a single writer/transaction; do not call mutators recursively from callbacks. A same-instance callback attempting `register`, `attach`, `update`, `refresh` or `validate` is rejected with `REENTRANT_OPERATION` before any mutation; the guard is released on exceptions. It also guards callbacks made by `validate()` during reconstruction. Callbacks remain trusted: this guard does not coordinate multiple registry instances or undo external side effects. External descriptors, including reputation, are captured by value during successful refresh; later mutation of the supplied descriptor cannot affect the captured snapshot. Refresh external snapshots at every confirmed world change before any new operation, not on every lookup. If the external source fails or conflicts, `refresh()` throws before changing cached state. Previous view then remains available only as a stale snapshot; caller must stop the transaction rather than continuing with stale data. Callbacks must not make nondeterministic decisions or asynchronous network requests. Registry does not mutate external state. Caller must include registry snapshot and world changes in the same commit/rollback boundary.

## 4. Public API of the component

`import {createNPCRegistry, baselineNPCSnapshot} from './npc-registry.js'`.

The object returned by `createNPCRegistry` exposes engine-only/admin and restricted game methods. **Never send admin results, duplicate diagnostics, receipts or serialized data directly to player/LLM.** Only `search` and `getVisible` are restricted APIs. This is a module contract, not an OS security boundary; timing of denied queries is not promised constant-time.

| Operation | Input | Return / effects / errors |
|---|---|---|
| `createNPCRegistry(deps={},saved=null)` | callbacks above, optional snapshot v1 | New independent frozen API; refreshes external data and, if supplied, validates/rebuilds snapshot. Throws on malformed state/dependencies/collision. No external mutation. Empty registry allowed. |
| `register(input)` | `{operationId,profile,significance?,locationId?,initialAge?,distinctFrom?,reason}` | `{id,revision:0}`; atomic registration after review, `validate`, allocation. `initialAge` range 0–100000; `locationId` must refer to a verified place. Retries return prior receipt. `DUPLICATE_REVIEW` reports first 100 candidate IDs/reasons, `totalCandidates`, `nextAfterId`; no mutation. Caller can confirm new distinct identity using exact current sorted-equivalent `distinctFrom` list (max 10,000) and approved evidence. Use existing candidate ID rather than register when identity matches. `TOO_MANY_CANDIDATES` beyond bound. |
| `attach(input)` | `{operationId,id,reason}` | Attaches existing external identity with no copy of profile; `{id,revision}`; repeated attach under different confirmed operation returns same current record, no new identity. `UNKNOWN_EXTERNAL` if absent; `validate` required. External identity is already searchable before attach. |
| `get(id)` | exact ID | Internal `NPCView` defensive copy or `null`. No state change; trusted only. |
| `has(id)` | exact ID | Boolean existence in current snapshot; trusted only. |
| `searchAdmin(q,{limit=20,afterId}={})` | nonempty exact criteria | Internal views ordered by exact lexical ID. `limit` 1–100, `afterId` exclusive cursor. Missing criteria value does not match; malformed query throws. |
| `search(q,{limit=20,context,afterId}={})` | same criteria + trusted access context | Restricted views only; candidate must match criteria after field redaction, so secret attributes cannot be confirmed by results. No result count for denied identities, no full-registry dump. Empty result if no right/unknown. |
| `findDuplicates({id?,profile?,locationId?},{limit=100,afterId}={})` | candidate descriptor, optional exact ID, bounded page | Trusted candidate page `[{id,kind,reasons}]`. Reasons: ID, name/full-name/alias, roleKey, occupation+location, matching social refs. Kinds: `exact`, `possible`, `name-or-alias`. Stable lexical order, no merging. Matching name alone is not identity proof. No side effects. |
| `update(input)` | `{operationId,id,expectedRevision,patch?,significance?,reason}` | `{id,revision}`. Requires an attached or native record. Atomic revision check, field policy and world evidence validation. `STALE_REVISION`, `IMMUTABLE_FIELD`, `KNOWN_FIELD`, `BIOGRAPHY_REWRITE`, `EXTERNAL_FIELD`, `UNKNOWN_NPC` etc. Retry of same accepted operation returns original receipt. |
| Significance change | `update({...,significance:1/2/3,reason})` | Same identity/revision protocol; no extra API or field deletion. |
| `getVisible(id,context)` | exact ID, trusted access context | `null` unless `id` permitted; then `{id,profile,...allowedContext}`. Internal revision omitted. Lists/maps atomic; no denied fields. |
| `refresh()` | no args | Rebuild derived caches from current dependencies; no persisted changes; no random. Rejects duplicate external IDs, ownership collision, missing attached identities and invalid external context. |
| `serialize()` | no args | JSON-compatible defensive snapshot (see below). No state changes; trusted Persistence only. |
| `validate()` | no args | Returns true after reconstructing a fresh registry from current snapshot and dependencies; otherwise throws. No current state mutation. |
| `baselineNPCSnapshot(state)` | existing engine state | Read-only external descriptor array sorted by exact ID. Source precedence lineage → former avatars → current residents + family → current hero, deduplicated by ID. Retains former avatar occupation and explicit race, active hero age/name/location, birth day from resident shadow. Role code is fallback when no actual occupation; can be labeled by engine. No inferred missing facts or archive reads. |

Search text limits are measured before normalization in UTF-16 code units: `name` accepts up to 801 (400 + separator + 400) for a complete name, while every other text criterion retains its 400 limit. Individual name/surname profile fields remain limited to 400; registration and duplicate review use the same search contract.

Search criteria: `id`, `name` (given/full as supported by known surname), `surname`, `nickname`, `alias`, `occupation`, `stateId`, `peopleId`, `clanId`, `organizationId`, `factionId`, `roleKey`, `significance`, `locationId`. AND combination, exact match after appropriate normalization. Derived `Map` indexes for all criteria, ID lookup O(1) typical; candidate intersections start at smallest set. Common broad matches require sorting candidate IDs and may scan all *matching* records; public filtering can scan denied candidates. Indexes are never persisted. No arbitrary substring search or inferred alias.

`Error.code` values are stable for this version (ordinary JS callback exceptions propagate). Common structural errors: `INVALID_DATA`, `INVALID_OPERATION_ID`, `INVALID_OPERATION`, `NAME_REQUIRED`, `INVALID_REASON`, `INVALID_LIMIT`, `INVALID_CURSOR`, `EMPTY_QUERY`, `EMPTY_UPDATE`, `INVALID_DEPENDENCIES`, `MISSING_DEPENDENCY`, `INVALID_DEPENDENCY_RESULT`, `WORLD_REJECTED`, `ID_EXHAUSTED`, `ID_RESERVED`, `EXTERNAL_ID_CONFLICT`, `EXTERNAL_UNAVAILABLE`, `INVALID_EXTERNAL`, `INVALID_LOCATION`, `INVALID_AGE`, `INVALID_BIRTH`, `INVALID_REPUTATION`, `OWNERSHIP_CONFLICT`, `INVALID_SNAPSHOT`, `INVALID_ID_SEQUENCE`, `INVALID_RECEIPT`, `REVISION_EXHAUSTED`, `REENTRANT_OPERATION`. Error messages are machine codes; UI localization belongs to caller. Failed operations create no receipt and may be corrected/retried. Successful receipts must be retained for lifetime of world unless a future approved Persistence protocol preserves exact idempotence equivalently.

Example (engine-side; dependencies supplied by integration):

```js
const registry = createNPCRegistry({listExisting, isReserved, validate, getContext, canRead}, savedRegistry);
const proposal = {operationId:'turn-25-npc-1',profile:{name:'Мира',occupation:'Трактирщик',roleKey:'inn-17-host'},locationId:'place-0',reason:{kind:'event',eventId:'event-25-1'}};
// Trusted world decides whether the proposed person is existing or new, then validates it.
const candidates = registry.findDuplicates({profile:proposal.profile, locationId:proposal.locationId});
// Never blindly confirm candidates; if approved as distinct, provide all reviewed IDs.
const receipt = registry.register({...proposal, distinctFrom:approvedDistinctIds});
const publicProfile = registry.getVisible(receipt.id, trustedAccessContext);
```

## 5. Component snapshot (not the world save format)

`{version:1,next,records:[{id,external,revision,significance,profile,initialLocationId?}],operations:[{kind,input,result:{id,revision}}]}`. `records` stores current native profiles and external attachments (supplemental only). Operations retain normalized proposals/patch deltas/evidence and receipts for deterministic exact replay. Initial creation payload is retained once in ledger for conflict detection; no full historical profile copies after each change. Insertion order is operation order. No cached views/indexes or external facts in serialized records. A snapshot is validated by replaying the structural ledger, checking unique operation IDs, revision/ID sequence, canonical final records, reserved/external collisions and restoration of indexes. This verifies consistency, not authenticity of a maliciously rewritten entire snapshot; Persistence owns integrity/authenticity and migration. Historical evidence is not re-authorized during restore (it was authorized at commit); current external reservations and ownership must be supplied. Version mismatch rejects; global save format and migrations unchanged. Future compaction must preserve stable receipts and canonical conflict detection; registry does not compress.

## 6. Integration requests — proposed to 00 Главный штаб

Final quality gate: all four requests reviewed and remain proposed, not integrated. Native/external ownership, exact case-sensitive IDs, stable operation IDs, atomic world+registry transaction, default-deny field access and restoration of historical attachments/receipts are unchanged. Only the derived full-name query bound and same-instance callback guard are clarified above.

### INTEGRATION REQUEST — world transaction and identity ownership

* Direction: NPC Registry. Required components: game state/validation, AI Narrative, World Simulation.
* Reason: baseline `validateTransition` accepts only newborn additions and rejects rename; baseline NPC schema requires catalog role, faction, location, living state, etc. Direct insertion of a registry proposal is invalid.
* Proposed interface: trusted synchronous `validate({kind,input})`, `isReserved(id)`, `listExisting()`, `getContext(id)`; game transaction uses registry receipt to create an approved native shell/derived projection and owns world attributes. Same registry-native ID must be excluded from external identity list; use external context. No independent duplicate identity data. Main decides field ownership and controlled changes of existing NPC profile; a native profile can be projected to legacy UI and logic only as derived data.
* Input: validated proposal + confirmed event/turn ID, current world revision; output: receipt and atomic committed world+registry state or failure with no state changes.
* Errors: missing/invalid dependency, duplicate review, stale revision, external ownership collision, world rejection, state validation failure. Caller must rollback both parts on any failure, including `REENTRANT_OPERATION`. Do not invoke registry mutations in policy/context callbacks.
* Required changes (not made): approve `dist/game/validation.js`, `session.js`/transaction, `npc.js`/state representation, family/lifecycle adaptation, catalog role mapping and NPC limit policy with owners. Preserve initial `npc-*`, `resident-*`, `hero`, `heir-*`, active shadow, lineage, legacy saves and birth/death restrictions. No forced migration of unknown profile details.
* Integration tests: AI-introduced NPC appears exactly once, same operation retried across restart; repeated tavern visit returns same ID; confirmed replacement creates different ID; rename/promotion/movement, family refs, controlled hero succession, external archive lookup, no asset loss; run original 97 tests and paired scale tests within 500 years if main approves.

### INTEGRATION REQUEST — NPC Memory and visibility

* Direction: NPC Registry. Required: NPC Memory / trusted game access context.
* Reason: objective profile is not player knowledge; secret fields, aliases, reputation must not leak.
* Proposed interface: `canRead({id,field,value,context}) => boolean`, context from engine actor/session. Input: exact NPC ID, field and candidate value; output true only for permitted field (all values for lists/maps). Errors: missing/denied access, stale actor context; default deny. Required changes: Memory/AI Narrative must call only `search`/`getVisible`, never forward internal receipts/duplicate diagnostics/full snapshots. No new knowledge system in registry.
* Compatibility and tests: same ID across hero switch, a secret name/alias/role cannot be inferred by public result filtering, authorized disclosure after confirmed knowledge event, lists/maps partially known need Memory-provided redaction design before enabling them.

### INTEGRATION REQUEST — Persistence & Performance

* Direction: NPC Registry. Required: Persistence, historical external identity provider.
* Reason: component receipts/profile revisions must survive app restarts and archive migration.
* Proposed interface: store versioned `serialize()` as component payload within atomic world save; `createNPCRegistry(deps,payload)` restore. External list/reserved IDs must cover historical identities; dynamic data owned outside. Input/output above. Errors: invalid snapshot, version mismatch, reserved/ownership collisions, missing historical attachment. No silent reset of bad data. Changes required: save/restore and migration contract approved by owner; do not modify current global format from this branch.
* Integration tests: crash/retry, exact round-trip, corrupted payload rejection, migration from existing save with no registry data, archive lookup, no duplicate external profile, operation conflict after restart, memory budget on target Android. No new compression or archive implementation in registry.

### INTEGRATION REQUEST — Android & QA / CI

* Direction: NPC Registry. Required: QA and workflow owner.
* Reason: baseline CI triggers only develop push or archive PR; feature branch tests are not included. Need approved CI coverage without changing workflows here.
* Proposed commands: `node tests/npc-registry.test.mjs`; `node --expose-gc tests/npc-registry-load.test.mjs 100`; repeat 1000, 10000; `npm test` original suite on integrated checkout. Load results environment-dependent, not a pass/fail latency threshold.
* Required changes: main-approved test script/workflow wiring only after merge; Android UI must consume redacted views, not raw snapshot. Integration tests: mobile browser/Android memory and UI, save/restart, legacy functionality, approved CI evidence. No APK work in registry branch.

## 7. Independent quality-gate commands

From the repository root (existing `package.json` sets `type: module`), Node.js 22.16.0, no npm installation, external services, credentials or input files needed. Tests use synthetic deterministic fixtures and built-in Node modules. Each command must exit 0. A nonzero exit is a failure; the functional runner must report 73 tests passed, zero failed/skipped. Benchmark commands each emit one JSON object with the requested `n`, 10,000 samples for each lookup/search, memory/time/size measurements and byte-identical restore assertions. No fixed latency threshold; benchmark values depend on host.

```sh
node --version
node --test tests/npc-registry.test.mjs
node --expose-gc tests/npc-registry-load.test.mjs 100
node --expose-gc tests/npc-registry-load.test.mjs 1000
node --expose-gc tests/npc-registry-load.test.mjs 10000
```

For the standalone five-file patch without the repository `package.json`, prepend `--experimental-default-type=module` after `node` to the four test commands. After authorized integration run the existing `npm test` and approved Android/CI checks separately. No CI workflow or global save schema is changed in this direction.
