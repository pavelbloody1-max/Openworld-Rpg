# Android QA reproducible test plan

Node 22.16.0; JDK 21.0.12.1; Chromium 144.0.7559.96; Python Playwright 1.57.0. Exact source reconstructed via GitHub blob hashes for executed tests. No network restrictions bypassed.

Commands from repository root:

```sh
node --test tests/android-qa.test.mjs tests/android-qa/data-budget.test.mjs tests/android-qa/scoped-action.test.mjs
mkdir -p classes
javac --release 8 -d classes android/src/com/infiniteworlds/rpg/{WebPolicy,ExportSession}.java tests/android-qa/{WebPolicyTest,ExportSessionTest}.java
java -cp classes com.infiniteworlds.rpg.WebPolicyTest
java -cp classes com.infiniteworlds.rpg.ExportSessionTest
for t in csp browser composer screens performance; do python "tests/android-qa/$t.py"; done
bash -n android/build.sh
bash android/build.sh /tmp/iwqa-check.apk
```

Executed: Node 33/33, JVM 28+53 checks, five Chromium scripts passed, 15 performance runs, shell syntax pass, build blocked exit 1. Exact code checkpoint 8efbd930d71da8240d4c29cd6e31c81802ea9fed. No Android runtime. The 87-item matrix distinguishes isolated evidence and pending integration. Fixture political-marriage campaign uses synthetic proposal, confirmed receipts, stable NPC identity and memory; no claim of real model, actual durable save or complete lifecycle. Controller recovery tested with test CAS store and authoritative fixtures, not Android process death.

Next HQ gates: install approved CI, run original npm test and full-app browser tests on exact SHA; apply startup patch in disposable checkout and update only authorized integration expectations; supply real trusted host per CONTRACT; execute scenario through real Narrative/Registry/Memory/Simulation/Persistence; verify rollback, duplicate side effects, actual kill/restart, corrupted/incompatible saves, permissions, and native export close/error/cancel/rotation. No production test stubs. Test actual device using DEVICE_TESTS. No freeze until critical integration/security checks resolved.
