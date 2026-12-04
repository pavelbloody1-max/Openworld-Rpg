# 06 — Android & QA: checkpoint recovery

Status: TESTING / ANDROID BUILD PENDING / PHYSICAL DEVICE VALIDATION PENDING. Not frozen; not release-ready.

- Original checkpoint: c1ed095e82e863dacb4fafe068767f8cbb334667.
- Tested code checkpoint: 8efbd930d71da8240d4c29cd6e31c81802ea9fed (subsequent documentation commit does not change code).
- Data-budget fix: 447a1eeb0d5af063c327092d28898e800ccd6f0c. Reject non-enumerable array properties, altered array prototypes and accessor cursors. Regression reproduced before fix; 33/33 Node tests after fix, 0 fail/skip/cancel/todo, exit 0. Prior checkpoint 32/32.
- WebPolicy fix: reserved application origin must not fall through to network on rejected asset URI; includes case/trailing-dot variants and missing host. Four added denial assertions; 28/28 policy and 53/53 export JVM checks after fix. No native Activity execution.
- Five browser scripts passed on exact reconstructed source: csp, browser, composer, screens, performance. 15 workload runs; see BENCHMARKS. Chromium is not Android WebView.
- Existing screens isolated, no production wiring. Partial startup/export patch in ANDROID_QA_INTEGRATION.patch generated and context-applied against exact source in temporary memory, not installed or runtime-tested. Existing legacy list filters corrupt campaigns; load may recover destructively; explicit safe recovery needs coordinator. Full app and original 97 regressions not executed.
- Build attempted: missing SDK API35/Build Tools35.0.0, exit 1, no APK. No signature/install/run. CI proposal is not installed or run.
- Remaining integration gates: trusted authorized read projections, persistent CAS, authoritative Narrative 1.1 journal v2 lookup, scenario proposal identity/confirmation, integration of screens and offline recovery, actual WebView and SAF lifecycle tests, original regressions, physical TLR-LX9.
- Branch isolated. No changes to protected app.js/views.js/index.html, engine, package.json, shared workflows, version, application ID or other branches. Patch is documentation only.

See CONTRACT, SECURITY, BUILD, TEST_PLAN, BENCHMARKS, DEVICE_TESTS, TEST_COVERAGE and CI proposal. No release or integration-ready claim.
