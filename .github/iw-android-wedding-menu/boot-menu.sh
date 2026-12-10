#!/usr/bin/env bash
set -euo pipefail
: "${ANDROID_SDK_ROOT:?}" "${ANDROID_AVD_HOME:?}"
[[ $# == 2 ]] || exit 64
apk=$1 out=$2
emu="$ANDROID_SDK_ROOT/emulator/emulator"
adb="$ANDROID_SDK_ROOT/platform-tools/adb"
export IW_QA_EMULATOR_SERIAL=emulator-5554
test -s "$ANDROID_AVD_HOME/iw-webview-storage.ini"
test -s "$ANDROID_AVD_HOME/iw-webview-storage.avd/config.ini"
"$emu" -avd iw-webview-storage -port 5554 -accel on -gpu swiftshader -memory 3072 -no-window -no-audio -no-snapshot -no-boot-anim > "$out/emulator.txt" 2>&1 &
emu_pid=$!
cleanup(){
  local rc=$?
  trap - EXIT
  if [[ $rc != 0 ]]; then
    tail -n 120 "$out/emulator.txt" >&2 || true
  fi
  kill "$emu_pid" 2>/dev/null || true
  wait "$emu_pid" 2>/dev/null || true
  exit "$rc"
}
trap cleanup EXIT
deadline=$((SECONDS+240))
while true; do
  if ! kill -0 "$emu_pid" 2>/dev/null; then
    echo 'Emulator exited before Android finished booting' >&2
    exit 1
  fi
  state=$(timeout 5s "$adb" -s "$IW_QA_EMULATOR_SERIAL" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r' || true)
  [[ $state != 1 ]] || break
  (( SECONDS < deadline )) || { echo 'Timed out before Android finished booting' >&2; exit 124; }
  sleep 2
done
"$adb" -s "$IW_QA_EMULATOR_SERIAL" shell input keyevent KEYCODE_WAKEUP
"$adb" -s "$IW_QA_EMULATOR_SERIAL" shell wm dismiss-keyguard
timeout --kill-after=5s 8m node --experimental-websocket .github/iw-android-wedding-menu/payload/qa/run-native.mjs "$apk" "$out/run"
