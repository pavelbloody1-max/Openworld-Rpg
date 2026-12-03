#!/usr/bin/env bash
set -euo pipefail

project_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
sdk_root="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-}}"
android_jar="${IW_ANDROID_JAR:-$sdk_root/platforms/android-35/android.jar}"
tools_dir="${IW_ANDROID_BUILD_TOOLS:-$sdk_root/build-tools/35.0.0}"
output_arg="${1:-$project_root/Infinite-Worlds-0.6.0.apk}"
key_path="${IW_ANDROID_KEYSTORE:-$project_root/android/.signing/infinite-worlds-debug.jks}"
stage="$(mktemp -d)"
trap 'rm -rf "$stage"' EXIT

if [[ ! -f "$android_jar" || ! -x "$tools_dir/aapt2" ]]; then
  echo 'Установите Android API 35 и Build Tools 35.0.0, затем задайте ANDROID_SDK_ROOT.' >&2
  exit 1
fi

mkdir -p "$stage/res/drawable" "$stage/assets/game" "$stage/classes" "$stage/dex" "$(dirname "$output_arg")" "$(dirname "$key_path")"
cp -R "$project_root/android/res/." "$stage/res/"
cp -R "$project_root/dist/." "$stage/assets/game/"
cp "$project_root/dist/assets/icon-192.png" "$stage/res/drawable/app_icon.png"
"$tools_dir/aapt2" compile --dir "$stage/res" -o "$stage/resources.zip"
"$tools_dir/aapt2" link -I "$android_jar" --manifest "$project_root/android/AndroidManifest.xml" \
  -A "$stage/assets" -R "$stage/resources.zip" --auto-add-overlay -o "$stage/resources.apk"

mapfile -d '' -t src < <(find "$project_root/android/src" -name '*.java' -print0)
if [[ ${#src[@]} -eq 0 ]]; then echo 'Android Java sources missing' >&2; exit 1; fi
if [[ -n "${IW_ANDROID_ECJ:-}" ]]; then
  java -jar "$IW_ANDROID_ECJ" -source 8 -target 8 -bootclasspath "$android_jar" -d "$stage/classes" "${src[@]}"
else
  javac -source 8 -target 8 -bootclasspath "$android_jar" -d "$stage/classes" "${src[@]}"
fi
mapfile -d '' -t class_files < <(find "$stage/classes" -name '*.class' -print0)
"$tools_dir/d8" --min-api 26 --lib "$android_jar" --output "$stage/dex" "${class_files[@]}"
zip -q -j "$stage/resources.apk" "$stage/dex/classes.dex"
"$tools_dir/zipalign" -f -p 4 "$stage/resources.apk" "$stage/aligned.apk"
if [[ ! -f "$key_path" ]]; then
  keytool -genkeypair -keystore "$key_path" -storepass android -keypass android \
    -alias infiniteworlds -dname 'CN=Infinite Worlds Development' -keyalg RSA -keysize 2048 -validity 10000
fi
"$tools_dir/apksigner" sign --v4-signing-enabled false --ks "$key_path" --ks-key-alias infiniteworlds \
  --ks-pass pass:android --key-pass pass:android --out "$output_arg" "$stage/aligned.apk"
"$tools_dir/apksigner" verify --verbose "$output_arg"
"$tools_dir/zipalign" -c -p 4 "$output_arg"
echo "APK: $output_arg"
