#!/bin/bash
# Tested source composition, not a release or a change to default storage.
set -euo pipefail
suite=$(cd "$(dirname "$0")" && pwd)
root=$(realpath "${2:-$suite/..}")
stage=$(realpath -m "$1")
bash "$root/unified-candidate/prepare-source.sh" "$stage"
cd "$stage/assets"
for p in wedding-continuity/agency.patch retained-recall/memory-window.patch \
  author-opening-profile/profile.patch author-opening-opinion/opinion-role.patch; do
  patch --batch --forward --fuzz=0 -p1 -i "$root/$p"
done
cp "$root/wedding-continuity/model-agency.test.mjs" "$root/retained-recall/memory-window.test.mjs" \
  "$root/author-opening-profile/author-profile.test.mjs" "$root/author-opening-opinion/opinion-author.test.mjs" \
  "$suite/coupled.test.mjs" .
node --test ./*.test.mjs
find . -maxdepth 1 -type f -name '*.mjs' -delete
cd "$stage"
# Keep the original allowlist; recalculate only after applying exact named overlays.
awk '{print $2}' SOURCE.sha256 | grep -vE '^\./assets/.*\.mjs$' | while IFS= read -r name; do sha256sum "$name"; done > SOURCE.candidate.sha256
mv SOURCE.candidate.sha256 SOURCE.sha256
sha256sum -c SOURCE.sha256 >/dev/null
node "$suite/manifest.mjs" "$stage" > INTEGRATION-EVIDENCE.json
cat INTEGRATION-EVIDENCE.json
