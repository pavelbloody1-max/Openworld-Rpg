#!/bin/bash
# Build the same, isolated source composition exercised by the initiative emulator job.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
stage=$(realpath -m "$1")
mkdir -p "$stage"
test -z "$(find "$stage" -mindepth 1 -maxdepth 1 -print -quit)"
archive="$root/payload.tgz"
printf '%s  %s\n' a040247b7471e5704cb02e6813b0f383dfd78a32680901bc8983fb1af68399f2 "$archive" | sha256sum -c
tar --extract --gzip --no-same-owner --file="$archive" --directory="$stage"
(cd "$stage" && sha256sum -c SOURCE.sha256 >/dev/null)
for overlay in use-sync-export promise-qa scene-choice-qa sustained-session/sustained-session-qa \
  quest-transport/activate-quest-android initiative-android/activate-initiative; do
  python3 "$root/$overlay.py" "$stage"
done
cp "$root/unified-candidate/verify-source.mjs" "$stage/assets/"
(cd "$stage" && sha256sum -c SOURCE.sha256 >/dev/null)
(cd "$stage/assets" && node --test {scene-native-contract,quest-advice,quest-transport,initiative,initiative-port}.test.mjs)
node "$stage/assets/verify-source.mjs"
(cd "$stage" && sha256sum SOURCE.sha256)
