#!/usr/bin/env bash
set -euo pipefail
: "${ANDROID_SDK_ROOT:?}" "${RUNNER_TEMP:?}" "${GITHUB_ENV:?}"
export ANDROID_USER_HOME="$RUNNER_TEMP/iw-android-home"
export ANDROID_EMULATOR_HOME="$ANDROID_USER_HOME"
export ANDROID_AVD_HOME="$ANDROID_USER_HOME/avd"
name=iw-webview-storage
avd_path="$ANDROID_AVD_HOME/$name.avd"
avdm="$ANDROID_SDK_ROOT/cmdline-tools/latest/bin/avdmanager"
emu="$ANDROID_SDK_ROOT/emulator/emulator"
mkdir -p "$ANDROID_AVD_HOME"
printf 'AVD home: %s\n' "$ANDROID_AVD_HOME"
# A predefined profile also avoids the custom-hardware prompt.
timeout 35s "$avdm" create avd --name "$name" --package 'system-images;android-35;google_apis;x86_64' --device pixel_6 --path "$avd_path" </dev/null
test -s "$ANDROID_AVD_HOME/$name.ini"
test -s "$avd_path/config.ini"
tr -d '\r' < "$ANDROID_AVD_HOME/$name.ini" | grep -Fx "path=$avd_path"
list=$("$emu" -list-avds)
printf '%s\n' "$list"
printf '%s\n' "$list" | tr -d '\r' | grep -Fx "$name"
printf 'ANDROID_USER_HOME=%s\nANDROID_EMULATOR_HOME=%s\nANDROID_AVD_HOME=%s\n' "$ANDROID_USER_HOME" "$ANDROID_EMULATOR_HOME" "$ANDROID_AVD_HOME" >> "$GITHUB_ENV"
echo 'PASS: avdmanager and emulator resolve the same named virtual device'
