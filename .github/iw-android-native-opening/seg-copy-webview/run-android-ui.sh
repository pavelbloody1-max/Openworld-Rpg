#!/usr/bin/env bash
set -euo pipefail
: "${ANDROID_SDK_ROOT:?}" "${ANDROID_AVD_HOME:?}"
apk=$1 out=$2
sdk=$ANDROID_SDK_ROOT
app=com.infiniteworlds.rpg.storageuiqa
serial=emulator-5554
ad(){ timeout 12s "$sdk/platform-tools/adb" -s "$serial" "$@"; }
mkdir -p "$out"
aapt="$sdk/build-tools/35.0.0/aapt2"
"$aapt" dump badging "$apk" > "$out/package.txt"
grep -Fq "package: name='$app'" "$out/package.txt"
! grep -Eq 'uses-permission|application-debuggable' "$out/package.txt"
"$sdk/emulator/emulator" -avd iw-webview-storage -port 5554 -accel on -gpu swiftshader -memory 3072 -no-window -no-audio -no-snapshot -no-boot-anim > "$out/emulator.txt" 2>&1 &
emu=$!
trap 'kill "$emu" 2>/dev/null || true' EXIT
deadline=$((SECONDS+240))
until [[ $(ad shell getprop sys.boot_completed 2>/dev/null | tr -d '\r' || true) == 1 ]]; do
 kill -0 "$emu" && ((SECONDS<deadline)) || { tail -100 "$out/emulator.txt"; exit 1; }
 sleep 2
done
[[ $(ad shell getprop ro.kernel.qemu | tr -d '\r') == 1 || $(ad shell getprop ro.boot.qemu | tr -d '\r') == 1 ]]
if ad shell pm path "$app" | grep -q '^package:'; then echo 'Refusing to overwrite an existing QA app'; exit 1; fi
ad shell input keyevent KEYCODE_WAKEUP
ad shell wm dismiss-keyguard
ad shell dumpsys webviewupdate > "$out/webview.txt"
ad install "$apk"
previous=
for phase in seeded restored; do
 ad shell am force-stop "$app"
 [[ -z $(ad shell pidof "$app" | tr -d '\r') ]]
 ad shell am start -W -n "$app/com.infiniteworlds.rpg.MainActivity" | tee "$out/$phase-start.txt"
 pid=$(ad shell pidof "$app" | tr -d '\r')
 [[ $pid =~ ^[0-9]+$ && $pid != "$previous" ]]
 previous=$pid
 printf '%s\n' "$pid" > "$out/$phase-pid.txt"
 pass=false
 for i in {1..70}; do
  ad logcat -d --pid="$pid" -s IWStorageUI > "$out/$phase.txt"
  if grep -Fq '"phase":"failed"' "$out/$phase.txt"; then cat "$out/$phase.txt"; exit 1; fi
  if grep -Fq "\"phase\":\"$phase\"" "$out/$phase.txt"; then pass=true; break; fi
  [[ $(ad shell pidof "$app" | tr -d '\r') == "$pid" ]]
  sleep 1
 done
 "$pass" || { cat "$out/$phase.txt"; exit 1; }
 cat "$out/$phase.txt"
done
for expected in cold menuTurn manualRestore preSwitchRestore ordinaryUnchanged; do
 grep -Fq "\"$expected\":true" "$out/restored.txt"
done
