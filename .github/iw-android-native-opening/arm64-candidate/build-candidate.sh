#!/bin/bash
set -euo pipefail
stage=$(realpath "$1")
out=$(realpath "$2")
verify=$(realpath "$(dirname "$0")/verify-candidate.py")
cd "$stage"
sha256sum -c SOURCE.sha256
sdk=${ANDROID_SDK_ROOT:-${ANDROID_HOME:?}}
ndk="$sdk/ndk/27.3.13750724"
tools="$sdk/build-tools/35.0.0"
if [[ ! -x "$tools/aapt2" || ! -f "$sdk/platforms/android-35/android.jar" || ! -f "$ndk/build/cmake/android.toolchain.cmake" ]]; then
  timeout 10m sdkmanager --sdk_root="$sdk" 'platforms;android-35' 'build-tools;35.0.0' 'ndk;27.3.13750724'
fi
android="$sdk/platforms/android-35/android.jar"
src=36a7a6589cf5ea15ae936cd840d4600608eb0e1e
curl --proto '=https' -fLsS --max-time 120 "https://codeload.github.com/ggml-org/llama.cpp/tar.gz/$src" -o source.tgz
printf '%s  %s\n' 05f142dd73744c0c4e677136d0868d5eedd92de03ee455d7623c72ff96e275ef source.tgz | sha256sum -c
tar -xzf source.tgz --no-same-owner
cmake -S . -B build-arm64 -G Ninja -DCMAKE_BUILD_TYPE=Release \
  -DCMAKE_TOOLCHAIN_FILE="$ndk/build/cmake/android.toolchain.cmake" -DANDROID_ABI=arm64-v8a \
  -DANDROID_PLATFORM=android-28 -DANDROID_STL=c++_static -DCMAKE_POSITION_INDEPENDENT_CODE=ON \
  -DLLAMA_ROOT="$stage/llama.cpp-$src" -DBUILD_SHARED_LIBS=OFF -DGGML_NATIVE=OFF \
  -DGGML_OPENMP=OFF -DGGML_LLAMAFILE=OFF -DGGML_BACKEND_DL=OFF \
  -DLLAMA_CURL=OFF -DLLAMA_OPENSSL=OFF -DLLAMA_BUILD_TESTS=OFF -DLLAMA_BUILD_EXAMPLES=OFF -DLLAMA_BUILD_TOOLS=OFF
cmake --build build-arm64 --target iwprobe -j 4
mkdir -p app/lib/arm64-v8a classes checks dex
binary=app/lib/arm64-v8a/libiwprobe.so
"$ndk/toolchains/llvm/prebuilt/linux-x86_64/bin/llvm-strip" --strip-debug -o "$binary" build-arm64/libiwprobe.so
readelf -hW "$binary" | tee "$out/elf.txt"
grep -Eq 'Machine:.*AArch64' "$out/elf.txt"
readelf -lW "$binary" | tee "$out/segments.txt" | python3 verify_alignment.py
readelf -dW "$binary" > "$out/deps.txt"
javac --release 8 -encoding UTF-8 -classpath "$android" -d classes PortActivity.java OfflineSession.java SceneChoice.java
javac --release 8 -encoding UTF-8 -cp classes -d checks OfflineSessionCheck.java SceneChoiceCheck.java SustainedSessionCheck.java
for name in OfflineSessionCheck SceneChoiceCheck SustainedSessionCheck; do java -cp classes:checks "com.infiniteworlds.portprobe.$name"; done
node verify-save-port.mjs
"$tools/d8" --min-api 28 --lib "$android" --output dex classes/com/infiniteworlds/portprobe/*.class
sed -e 's/com.infiniteworlds.offlinepreview/com.infiniteworlds.offlinecandidate/' \
  -e 's/0.6.1-offline-preview/0.6.1-arm64-preview/' -e 's/minSdkVersion="26"/minSdkVersion="28"/' \
  -e 's/Офлайн-тест/ARM64-тест/' AndroidManifest.xml > CandidateManifest.xml
"$tools/aapt2" link -I "$android" --manifest CandidateManifest.xml -o unsigned.apk
cp dex/classes.dex app/
# Select only assets that the packaged origin actually uses; exclude all mjs/QA files.
mkdir -p app/assets
cp assets/{app.js,index.html,manifest.webmanifest,icons.js,style.css,sw.js,views.js} app/assets/
cp -r assets/{assets,game,ui} app/assets/
if grep -R -n --exclude-dir=android-qa android-qa assets/game assets/ui assets/app.js assets/index.html assets/views.js; then exit 1; fi
rm -rf app/assets/ui/android-qa
(cd app; zip -q -0 -r "$stage/unsigned.apk" classes.dex lib assets)
"$tools/zipalign" -P 16 -f 4 unsigned.apk aligned.apk
"$tools/zipalign" -P 16 -c 4 aligned.apk
keytool -genkeypair -keystore candidate-ci.jks -storetype PKCS12 -storepass qa-only-keystore \
  -keypass qa-only-keystore -alias qa -keyalg RSA -keysize 2048 -validity 365 -dname 'CN=Infinite Worlds disposable ARM64 QA'
# Disposable test signature only. No signing key is exported and no existing app is upgraded.
"$tools/apksigner" sign --ks candidate-ci.jks --ks-pass pass:qa-only-keystore --out signed.apk aligned.apk
"$tools/apksigner" verify --verbose --print-certs signed.apk > "$out/signature.txt"
"$tools/zipalign" -P 16 -c 4 signed.apk
"$tools/aapt2" dump badging signed.apk | tee "$out/badging.txt"
python3 "$verify" signed.apk "$out/badging.txt" > "$out/apk-sha256.txt"
cp signed.apk "$out/Infinite-Worlds-0.6.1-ARM64-QA.apk"
