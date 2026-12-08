#!/usr/bin/env bash
set -euo pipefail
: "${ANDROID_SDK_ROOT:=${ANDROID_HOME:?Android SDK root missing}}"
export ANDROID_SDK_ROOT
bin="$ANDROID_SDK_ROOT/cmdline-tools/latest/bin"
image='system-images;android-35;google_apis;x86_64'
for path in "$bin/sdkmanager" "$bin/avdmanager"; do
  [[ -x "$path" ]] || { printf 'Missing Android command-line tool: %s\n' "$path" >&2; exit 127; }
done
java -version
javac -version
"$bin/sdkmanager" --version
test -c /dev/kvm
if [[ ! -r /dev/kvm || ! -w /dev/kvm ]]; then
  sudo chgrp "$(id -gn)" /dev/kvm
  sudo chmod g+rw /dev/kvm
fi
test -r /dev/kvm && test -w /dev/kvm
"$bin/sdkmanager" --sdk_root="$ANDROID_SDK_ROOT" 'platform-tools' emulator 'platforms;android-35' 'build-tools;35.0.0' "$image"
test -x "$ANDROID_SDK_ROOT/platform-tools/adb"
test -x "$ANDROID_SDK_ROOT/emulator/emulator"
test -x "$ANDROID_SDK_ROOT/build-tools/35.0.0/aapt2"
test -r "$ANDROID_SDK_ROOT/platforms/android-35/android.jar"
"$ANDROID_SDK_ROOT/emulator/emulator" -accel-check
printf '%s\n' "$bin" "$ANDROID_SDK_ROOT/platform-tools" "$ANDROID_SDK_ROOT/emulator" >> "${GITHUB_PATH:?}"
printf 'ANDROID_SDK_ROOT=%s\n' "$ANDROID_SDK_ROOT" >> "${GITHUB_ENV:?}"
