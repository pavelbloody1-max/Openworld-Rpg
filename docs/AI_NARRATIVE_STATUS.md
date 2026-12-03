# 02 — Infinite Worlds | AI Narrative

Status: TESTING — not yet READY FOR INTEGRATION.
Branch: feature/061-ai-narrative.
Baseline: c0f1f8e7b0c9b057b6e84b0e8581d712e7194195.
Last verified code/test HEAD: bdf912e794468c684574d8ea60ad4a98f31ac68b.
Contract documentation HEAD: 91ab040be10f272c72a3b1fbaf9b25a90338978b. The commit containing this status document will be verified separately (a Git commit cannot contain its own final SHA).
Existing version 0.6.0 unchanged.

## Implementation
- dist/game/ai-narrative-engine.js: versioned proposal boundary, bounded context, strict operation validation, grounded user action spans, temporary IDs and permanent receipts, dependency checks, retry and timeout policy, replay and fail-closed output.
- dist/game/ai-narrative-context.js: separate audience context, scoped knowledge, beliefs and memories, observable action, speaker constraints.
- dist/game/ai-narrative-scenario.js: proposal request, exact source spans, separation of given facts and suggestions, conflict reporting, timeout/error path.
- dist/game/ai-narrative-provider.js: Ollama/llama.cpp/cloud adapters, bounded response, HTTPS, no credentials in state.
- dist/game/ai-narrative-consistency.js: revision-bound context and advisory candidate/semantic checks through injected read adapters, no production registry/storage.
- tests/ai-narrative-contract.test.mjs, ai-narrative.test.mjs, ai-narrative-dialogue.test.mjs, ai-narrative-consistency.test.mjs, ai-narrative-integration.test.mjs, ai-narrative-scenario.test.mjs, ai-narrative-load.test.mjs.
- docs/AI_NARRATIVE_CONTRACT.md and this status document.

## Fresh verification
Node 22.16.0, command node --test tests/ai-narrative*.test.mjs. 70/70 passed, 0 failed, 0 cancelled/skipped, exit 0. 67 functional tests + 3 paired load tests. Tests use controlled model outputs and test adapters only, including a political marriage scenario with stable NPC ID, gradual trust and replay after test state restore. No claim of actual model creativity or production integration.
Discovered and fixed: missing rejection of a temporary actor in a receipt, invalid persisted receipt accepted on replay, private speaker clarification bypass. Regression tests initially failed and then passed.

## Load tests
100/1000/10000 turns each twice; 22200 attempted turns across six runs, with additional replay calls. No simulated in-game time advance; no horizon beyond 500 years.
| Turns | Committed | Injected model errors | Replays | NPCs | Events | Max request B | Max response B |
|---:|---:|---:|---:|---:|---:|---:|---:|
|100|94|6|8|1|103|1507|421|
|1000|941|59|73|4|1027|1842|423|
|10000|9411|589|725|38|10267|5681|427|

Paired state+ledger SHA-256:
100: 18920643bf8119e3ed9ffdd17f99dfb90c430776f55b309a23d7c877c9be6b4d
1000: a4f86aa4b6034c0c140f81c3e3706a8efc88a3bd9d6696a04236de4ecb36c84b
10000: ad4952b760777e4f3dfe70d613d1ba7358a5b7fdf53cc01f3c3d2f557d40d3c2
Each pair matched. Fixture serializes/restores state halfway; failed model responses leave revision unchanged; replay does not call provider or reapply operations.
10000 first/repeat: 8492.18/7867.66 ms total (includes fixture and separately measured functions); context preparation 3472.84/3336.33 ms summed; validation 167.64/138.21 ms summed; request total 35853716 B, successful response total 2123260 B each; sampled process heap peak 81.68/110.63 MiB including fixture ledger, not standalone production memory. No real model latency measurement.

## Limitations and remaining work
- No real LLM endpoint or authorized cloud credentials tested. Semantic understanding, style variation and detection of arbitrary natural-language contradictions are not established by controlled responses. Scenario extraction retains original source and validates spans, but the model must identify semantic conflicts.
- Real NPC Registry, NPC Memory, World Simulation, Persistence and Android integration deliberately absent. Actual atomic transaction, permission enforcement, law/chronology checks and concurrent durability remain external requirements. No fake production implementation.
- Multi-speaker scoped calls in one atomic turn require agreed orchestration; current scoped call is for one speaker. Public profiles/facts must be filtered by trusted external adapters before they enter the context. Name collision handling is conservative and requires registry clarification.
- Existing 97 baseline tests not re-executed: direct git access failed DNS; no full 0.6.0 repository snapshot in mounted files or available ZIP listing. The prior baseline is historical evidence only. Existing workflows and package.json unchanged. No CI results claimed for this branch.
- Contract proposals must be reviewed by HQ; see AI_NARRATIVE_CONTRACT.md. Run real adapter integration, coverage review against the required 56 scenarios (test count is not proof of full coverage), real model if available, regression suite and QA before READY FOR INTEGRATION.
- Only own namespace files added, no merge or force push, no app version increment. Writes made sequentially through GitHub connector, each preceded by HEAD check and followed by readback. Final diff verification separately reported.
