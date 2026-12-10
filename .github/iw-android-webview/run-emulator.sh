#!/usr/bin/env bash
# A fresh, disposable Android emulator is required. Never run on a phone.
set -euo pipefail
: "${IW_QA_EMULATOR_SERIAL:?Set a disposable emulator-#### serial}"
[[ $IW_QA_EMULATOR_SERIAL =~ ^emulator-[0-9]+$ ]]
[[ $# == 2 ]] || { echo "usage: $0 APK NEW_RESULTS_DIR" >&2; exit 64; }
apk=$1 out=$2
[[ -f "$apk" ]]
APK_PACKAGE=aapt2
if [[ -n ${ANDROID_SDK_ROOT:-} ]]; then APK_PACKAGE="$ANDROID_SDK_ROOT/build-tools/35.0.0/aapt2"; fi
app=com.infiniteworlds.rpg.storageqa
component="$app/com.infiniteworlds.rpg.MainActivity"
"$APK_PACKAGE" dump badging "$apk" | awk -v app="$app" 'NR==1 {gsub(/\047/,"",$2); ok=($2=="name=" app)} END {exit !ok}'
adbcmd=(adb -s "$IW_QA_EMULATOR_SERIAL")
ad(){ "${adbcmd[@]}" "$@"; }
[[ $(ad shell getprop ro.kernel.qemu | tr -d '\r') == 1 || $(ad shell getprop ro.boot.qemu | tr -d '\r') == 1 ]]
[[ $(ad shell getprop sys.boot_completed | tr -d '\r') == 1 ]]
if ad shell pm path "$app" | grep -q '^package:'; then
  echo 'Refusing to overwrite previous QA app; launch a fresh emulator.' >&2; exit 1
fi
mkdir "$out"
ad shell dumpsys webviewupdate > "$out/webview-version.txt"
ad shell getprop ro.build.fingerprint > "$out/android-build.txt"
ad shell cat /proc/meminfo > "$out/device-memory-before.txt"
ad install "$apk" > "$out/install.txt"
prev_pid=
sample=
profile_failed=0
trap 'if [[ -n "$sample" ]]; then kill "$sample" 2>/dev/null || true; wait "$sample" 2>/dev/null || true; fi' EXIT
for state in seed-300 restore-300 seed-500 restore-500 complete; do
  ad shell am force-stop "$app"
  # Force-stop should have exited the previous Activity host.
  [[ -z $(ad shell pidof "$app" | tr -d '\r') ]]
  if [[ $state == restore-* ]]; then
    # Arm sampling before launch. The ready handshake guarantees we observed
    # the stopped state; later samples discover the new host and renderer PIDs.
    ready="$out/$state-sampler.ready"
    python3 "$(dirname "$0")/sample.py" --capture "$IW_QA_EMULATOR_SERIAL" "$app" "$ready" > "$out/$state-samples.txt" 2>&1 &
    sample=$!
    for ((i=0;i<200;i++)); do
      [[ ! -f $ready ]] || break
      kill -0 "$sample" 2>/dev/null || break
      sleep 0.05
    done
    [[ -f $ready ]] || { echo "Sampler did not arm: $state" >&2; exit 1; }
  fi
  ad shell am start -W -n "$component" > "$out/$state-start.txt"
  pid=$(ad shell pidof "$app" | tr -d '\r')
  [[ $pid =~ ^[0-9]+$ && $pid != "$prev_pid" ]]
  prev_pid=$pid
  if [[ $state == restore-* ]]; then
    ad shell dumpsys activity services > "$out/$state-services.txt"
  fi
  marker='"phase":"complete"'
  if [[ $state == seed-* ]]; then marker="\"phase\":\"seeded\",\"year\":${state#seed-}"; fi
  if [[ $state == restore-* ]]; then marker="\"phase\":\"verified\",\"year\":${state#restore-}"; fi
  finish=false
  for ((i=0;i<180;i++)); do
    ad logcat -d --pid="$pid" -s IWStorageQA > "$out/$state-log.txt"
    if grep -Eq 'RENDERER_GONE|"phase":"failed"' "$out/$state-log.txt"; then
      cat "$out/$state-log.txt" >&2; exit 1
    fi
    if grep -Fq "$marker" "$out/$state-log.txt"; then finish=true; break; fi
    [[ $(ad shell pidof "$app" | tr -d '\r') == "$pid" ]] || { echo "App exited at $state" >&2; exit 1; }
    sleep 1
  done
  "$finish" || { echo "Timed out: $state" >&2; exit 1; }
  [[ $state != restore-* ]] || ad shell dumpsys activity services > "$out/$state-services-after.txt"
  if [[ -n "$sample" ]]; then kill "$sample" 2>/dev/null || true; wait "$sample" 2>/dev/null || true; sample=; fi
  if [[ $state == restore-* ]]; then
    ad logcat -d -v epoch --pid="$pid" -s IWStorageQA > "$out/$state-epoch.txt"
    if ! python3 "$(dirname "$0")/sample.py" --summarize "$out/$state-epoch.txt" "$out/$state-samples.txt" "${state#restore-}" |& tee "$out/$state-paired-pss.txt"; then
      echo "Profiling incomplete for $state; continuing to capture the other checkpoint." >&2
      profile_failed=1
    fi
  fi
  if [[ $state == seed-* || $state == restore-* ]]; then sleep 2; fi
done

if [[ $profile_failed != 0 ]]; then exit 1; fi
