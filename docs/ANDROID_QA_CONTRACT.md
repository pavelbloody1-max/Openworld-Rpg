# Android & QA — draft contract 0.1
PROPOSED ONLY; headquarters must approve, other directions are not bound. All requests carry authorized world/hero context. Producers must enforce access before serialization; UI cannot grant access. No secrets in diagnostics, exports or raw errors. All asynchronous calls have typed outcome; no assumed success.
## Implemented isolated helpers
- createActionController({submit,newId}): edit(text), send({retry=false}), reconcile(result), snapshot(). submit receives frozen {operationId,text}; supplier ensures globally unique IDs and backend idempotence. States idle/pending/confirmed/rejected/retryable/unknown. Confirmation must match ID and imply durable committed result. Exceptions and mismatches are unknown; preserve draft, disable resend. Explicit retry only when backend confirms safeToRetry, with same operation ID. Reconcile only trusted operation status. No persisted draft or operation state yet; app lifecycle recovery needs Persistence agreement.
- createPageReader({read,limit=50}): load({cursor,contextId,query}), invalidate(). Reader receives limit <=50, authorized context and opaque cursor; returns {contextId,items,nextCursor,previousCursor}. Results ready/error/stale; reject oversize and mismatched context, invalidate when switching hero/world/view. No raw technical error output. Cursor/search and authorization handled by supplier.
- renderNarrativePage(container,items): <=50 already-authorized entries; status confirmed, kind narration/hero/npc/event/notice, text, optional speaker. Uses textContent; ignores other fields. Returns count. No full authorization guarantee; supplier must never send private entries.
## Proposed service interfaces
Each read is side-effect-free, repeatable, cursor-paged where applicable, bounded by limit; stable IDs instead of names. Error states: unavailable/forbidden/notFound/invalid/timeout; do not reveal existence of forbidden entries. Mutations use caller/backend operation identity, progress and terminal result; do not retry ambiguous operations without reconciliation.
| Service | Input | Result / constraints |
|---|---|---|
| createWorld | scenario text, optional hero details, operationId | durable world ID and scene or rejected/unknown; preserve scenario on errors |
| currentScene | world/hero context | authorized confirmed scene, revision |
| submitAction / actionStatus | context, text, operationId / ID | confirmed durable entry or rejected/retryable/unknown; preliminary text separate |
| getNPC / searchNPC | context, stable npcId / query, cursor, limit | authorized profile / page; never hidden fields or counts |
| family / interactions | context, npcId, cursor, limit | authorized edges and history; no inferred relatives |
| journal | context, filters, cursor, limit | authorized confirmed page, opaque cursor, no secret totals |
| currentHero | context | confirmed active hero ID and allowed profile |
| save / load / restore | context, slot, operationId | progress and durable result; no replacement on error |
| import / export | user-selected handle, operationId | progress, validation result, durable completion; no destructive failed import |
| operationStatus | operationId, context | typed status and progress, safe retry flag |
| diagnostics | explicit request | allowlisted platform/build/status/timings only; no key, prompt or save content |
| modelStatus | selected supported provider | availability/typed error only; never key |
No invented producer implementation. Proposed performance target: one page per read, <=50 DOM rows; measure latency separately for UI, storage and model. All service names and payloads subject to integration approval.
