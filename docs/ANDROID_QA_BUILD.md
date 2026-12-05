# Android build readiness

ANDROID BUILD PENDING. Source checkpoint 8efbd930d71da8240d4c29cd6e31c81802ea9fed. Bash syntax check exit 0. Actual command: bash android/build.sh /tmp/iwqa-check.apk. Exit 1: Установите Android API 35 и Build Tools 35.0.0, затем задайте ANDROID_SDK_ROOT. SDK env unset; SDK tools, adb, apksigner, zipalign and sdkmanager unavailable. Output APK absent. No compilation of MainActivity, APK, SHA256, signing, alignment, installation or runtime claimed.

Existing Bash script discovers all Java files recursively under android/src, including MainActivity.java, WebPolicy.java, ExportSession.java. Java source/target 8, AAPT2/d8/zipalign/apksigner, Android API35 and Build Tools35.0.0. Manifest minimum API26, target34, com.infiniteworlds.rpg, versionName 0.6.0/code6 unchanged. Pure Java tests compiled separately with javac --release 8 (JDK21), 81 checks; not Android compilation.

CI proposal: ANDROID_QA_CI.yml (documentation only; YAML parsed locally, not executed). HQ must install approved workflow and restrict SHA to reviewed source. Actions use version tags; HQ may pin immutable SHAs. The proposal checks exact checkout SHA, JS/JVM/browser/original tests, SDK setup, development build, ZIP entries, SHA256, badging, signature and alignment; publishes logs and development APK only on success. No release secrets; temporary debug/development key only. No run ID or CI result exists for this proposal. Full browser suite expects legacy startup and must be coordinated with the proposed startup patch. Do not publish a development APK as an update to a differently signed installation.

## Cycle 3 — build and device availability recheck

Requested and verified source HEAD: 62874327bb9bb9a483818a6b29c316720a51b230. No production changes. Exact build.sh and source manifest reconstructed from GitHub and verified by Git blob hashes 5dc20ebadc4ad36b44e5f90d5a68f676665dfe6b and fbff7bd210acd5b8a560c7aa07a3ba9de4e86900. Only these files were reconstructed for preflight; this is not a full checkout or compilation.

Actual local results:
- JDK 21.0.12.1; Node v22.16.0. ANDROID_SDK_ROOT, ANDROID_HOME, IW_ANDROID_JAR, IW_ANDROID_BUILD_TOOLS unset. android.jar, aapt2, d8, adb, emulator, sdkmanager, apksigner, zipalign not found; no /dev/kvm or /dev/bus/usb. No Android device or emulator available to test.
- getent ahosts dl.google.com and developer.android.com both exit 2. Official SDK acquisition through the available local network is blocked at name resolution. No administrative restriction bypass attempted.
- Source XML manifest parsed: com.infiniteworlds.rpg, 0.6.0/code 6, minSdk 26, targetSdk 34; not APK badging.
- bash -n android/build.sh exit 0. bash android/build.sh "$PWD/qa-output.apk" exit 1: Установите Android API 35 и Build Tools 35.0.0, затем задайте ANDROID_SDK_ROOT. Script stopped at SDK precondition before compilation. Output APK absent, no signing key generated.
- GitHub read-only check: no workflow runs on feature/061-android-qa; listed artifacts were eight scale-results artifacts from other commits, no APK; releases empty. No CI dispatched or integration performed.

Status remains TESTING / ANDROID BUILD PENDING / PHYSICAL DEVICE VALIDATION PENDING. APK SHA-256, certificate, ZIP integrity, installation, launch, Android WebView/SAF/IME/process recovery and device metadata unavailable; original regression and integrated testing remain pending. Historical 81 JVM and 33 JS checks were not repeated or represented as Android results. Next authorized environment must supply SDK 35, Build Tools 35.0.0, complete checkout and emulator or connected device; use the existing CI proposal only after explicit HQ approval.
