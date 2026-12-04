# Android & QA — 87-requirement coverage

Source checkpoint: 8efbd930d71da8240d4c29cd6e31c81802ea9fed. VERIFIED means only the stated isolated mechanism passed; it never certifies production integration. PARTIAL means a narrower fixture/source check exists. Pending rows have no claimed end-to-end pass.

Test keys (all under tests/android-qa/ unless stated): A scoped-action.test.mjs (Node, test CAS store and receipts); D data-budget.test.mjs (Node); B browser.py (isolated Chromium); C composer.py; S screens.py (synthetic host); L performance.py (synthetic arrays, 5 runs per case); K csp.py (Chromium meta-CSP); W WebPolicyTest.java (JVM); E ExportSessionTest.java (JVM); G android/build.sh and manifest (source inspection/build attempt); U actual Android/device test pending; F original full-app browser/regressions pending.

- INTEGRATION REQUIRED: 7
- PARTIAL: 40
- VERIFIED: 30
- ANDROID REQUIRED: 9
- PHYSICAL DEVICE REQUIRED: 1

| # | Requirement | Status | Mechanism/test | Evidence / limitation |
|---:|---|---|---|---|
| 1 | Existing application startup | INTEGRATION REQUIRED | F | Not run; legacy app unchanged |
| 2 | Main menu | PARTIAL | S | Empty-library fixture; production wiring absent |
| 3 | Continue campaign | PARTIAL | S | Selected campaign fixture only |
| 4 | No saves | PARTIAL | S | No auto creation in shell; patch not installed |
| 5 | Free scenario input | PARTIAL | S | Fixture proposal and explicit confirmation |
| 6 | Long scenario | PARTIAL | S | Long text fixture; real provider pending |
| 7 | Scenario retained after error | PARTIAL | S | In-memory draft, not process persistence |
| 8 | Cyrillic and Unicode | VERIFIED | B,S,D | Passed component tests |
| 9 | Free action | PARTIAL | A,S | Fixture not real engine |
| 10 | Multiline action | VERIFIED | S | Passed DOM fixture |
| 11 | Duplicate action submission | VERIFIED | A | CAS fixture |
| 12 | Pending state | VERIFIED | A,S | Fixture only |
| 13 | Confirmed response | PARTIAL | A,S | Authoritative provider pending |
| 14 | Reject unconfirmed response | VERIFIED | A | Controller fail-closed |
| 15 | Model error | VERIFIED | A,S | Mock error |
| 16 | Safe retry | VERIFIED | A,S | Authoritative fixture, not real journal |
| 17 | Long narrative | VERIFIED | S,L | Fixture |
| 18 | Paragraph rendering | PARTIAL | B,S | DOM fixture, rich renderer integration pending |
| 19 | Distinct speakers | PARTIAL | S | No real multispeaker scene |
| 20 | Scrolling | VERIFIED | S | DOM fixture |
| 21 | Restore scroll | VERIFIED | S | DOM fixture |
| 22 | Return to latest | PARTIAL | S | Isolated navigation |
| 23 | Soft keyboard | ANDROID REQUIRED | U | Reduced viewport not actual IME |
| 24 | Small screen | VERIFIED | B,C,S | 320 CSS px |
| 25 | Resize | VERIFIED | S | Eight viewport sizes |
| 26 | Large fonts | VERIFIED | S | 150 percent |
| 27 | No horizontal overflow | VERIFIED | B,C,S | Tested viewports |
| 28 | Accessibility | PARTIAL | C,S | Focus and targets; TalkBack pending |
| 29 | NPC list | PARTIAL | S,L | Synthetic provider |
| 30 | NPC search | PARTIAL | S,L | Authorized adapter pending |
| 31 | Same-name NPCs | VERIFIED | S | Distinct ID fixture |
| 32 | NPC card | PARTIAL | S | Projection fixture |
| 33 | Partial NPC profile | PARTIAL | S | Fixture only |
| 34 | Unknown NPC fields | PARTIAL | S | No full registry integration |
| 35 | Secret NPC fields | PARTIAL | S | DOM allowlist; upstream authorization pending |
| 36 | Reopen same NPC | PARTIAL | S | Stable fixture identity |
| 37 | Family tree | PARTIAL | S,L | Synthetic graph |
| 38 | Multiple generations | PARTIAL | S | No real simulation |
| 39 | Historical NPC | PARTIAL | S | Fixture; archive authorization pending |
| 40 | Interaction history | PARTIAL | S,L | Synthetic data |
| 41 | Promises | PARTIAL | S | Fixture |
| 42 | Journal | PARTIAL | S,L | Synthetic data |
| 43 | Journal filters | VERIFIED | S | Fixture |
| 44 | Pagination | VERIFIED | D,S,L | Bounded fixture |
| 45 | Hidden events | PARTIAL | S | Upstream auth not proven |
| 46 | Active hero | PARTIAL | S | Fixture |
| 47 | Hero change | VERIFIED | A,S | Stale response and DOM reset |
| 48 | No mixed hero profiles | VERIFIED | A,S | Scope check fixture |
| 49 | Manual save | PARTIAL | S | No durable real save |
| 50 | Autosave | INTEGRATION REQUIRED | F | Real coordinator pending |
| 51 | Confirmed save completion | INTEGRATION REQUIRED | F | Durable persistence pending |
| 52 | Save error | PARTIAL | S | Fixture import failure |
| 53 | Export | PARTIAL | E,S | JVM state machine; actual SAF pending |
| 54 | Import | PARTIAL | S | Fixture; actual SAF pending |
| 55 | Picker cancel | ANDROID REQUIRED | E,U | JVM cancellation only |
| 56 | Corrupted archive | INTEGRATION REQUIRED | F | Legacy integration pending |
| 57 | Incompatible archive | INTEGRATION REQUIRED | F | Legacy integration pending |
| 58 | Restore save | INTEGRATION REQUIRED | F | Durable real save pending |
| 59 | Offline | PARTIAL | S | Mock network failure |
| 60 | Reconnect | PARTIAL | S,A | Mock safe retry |
| 61 | Draft after error | VERIFIED | A,S | Fixture |
| 62 | Background | ANDROID REQUIRED | U | Actual lifecycle pending |
| 63 | Resume | ANDROID REQUIRED | U | Actual lifecycle pending |
| 64 | Restart | PARTIAL | A | Controller recovery simulated |
| 65 | Kill process | ANDROID REQUIRED | A,E,U | Technical recovery simulated |
| 66 | HTML injection | VERIFIED | B,K | Isolated DOM/CSP |
| 67 | JavaScript injection | PARTIAL | W,K | Policy and Chromium only |
| 68 | Keys and diagnostics | PARTIAL | S | Key cleared; full diagnostics audit pending |
| 69 | External links | PARTIAL | W,K | Native navigation not executed |
| 70 | Bounded DOM | VERIFIED | B,S,L | 50-row budget |
| 71 | 100 messages | VERIFIED | L | Synthetic arrays |
| 72 | 1000 messages | VERIFIED | L | Synthetic arrays |
| 73 | 10000 messages | VERIFIED | L | Synthetic arrays |
| 74 | Large NPC list | VERIFIED | L | 1000 records |
| 75 | Large family tree | VERIFIED | L | Synthetic graph |
| 76 | Large journal | VERIFIED | L | 100000 records |
| 77 | Startup timing | PARTIAL | L | Shell only |
| 78 | Scroll performance | PARTIAL | L | Long gaps; actual device pending |
| 79 | NPC card timing | VERIFIED | L | Fixture timing |
| 80 | Memory measurement | PARTIAL | L | JS heap; no Android RSS |
| 81 | Android configuration | VERIFIED | W,G | Source and shell inspection |
| 82 | APK build | ANDROID REQUIRED | G | Exit 1 missing SDK |
| 83 | APK integrity | ANDROID REQUIRED | G | No APK |
| 84 | APK signature | ANDROID REQUIRED | G | No APK |
| 85 | Installation | ANDROID REQUIRED | U | No APK/device |
| 86 | Android launch | PHYSICAL DEVICE REQUIRED | U | Physical validation pending |
| 87 | End-to-end campaign | INTEGRATION REQUIRED | S,A,F | Fixture only; complete integration pending |
