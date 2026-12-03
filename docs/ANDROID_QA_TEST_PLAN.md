# Android & QA test plan
Run independently: node --test tests/android-qa.test.mjs; python tests/android-qa/browser.py; python tests/android-qa/composer.py (Python Playwright + Chromium; IW_CHROMIUM optional). Existing npm test and browser suites unchanged. Current tests cover draft/Unicode, pending duplicate lock, confirmed/rejected/unknown, authorized retry identity, stale and oversize pages, literal DOM text and field allowlist, component widths and composer focus. Original app/browser navigation and engine suite pending.
## Integration gates (all pending until approved)
1. Original startup, no-save and damaged-save menu, scenario text, network failure, model retry/reconciliation, confirmed-only history, scrolling/keyboard/large fonts.
2. Registry + Narrative: newly proposed NPC appears under stable ID; same-name NPCs remain separate, partial profile, denied data absent.
3. Narrative + Memory: political-marriage morning scenario; actions, follow-up conversations/obligations and permitted relationship history; no private fields.
4. Registry + Simulation: ageing, family and relocation retain ID; death, hero succession and family navigation, authorized journal without hidden counts.
5. Simulation + Memory: historical relatives and permitted memories after succession.
6. All + Persistence: manual/autosave, confirmed write, export/import cancel/failure, corrupted/incompatible save, recovery, offline local access, relaunch/process death without duplicate action.
7. Full Android: creation, narrative, profiles, save, exit, relaunch and continuation; verify stable ID and data. Physical keyboard, rotation, background, connectivity, SAF, WebView isolation, signature, install/update, memory and large datasets. Do not equate fixture tests with these gates.
