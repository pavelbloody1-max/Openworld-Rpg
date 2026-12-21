#!/bin/bash
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
suite="$root/seg-import-route"
base=$1
candidate=$2
bash "$root/combined-candidate/prepare.sh" "$base"
cp -a "$base" "$candidate"
assets="$candidate/assets"
patch --batch --forward --fuzz=0 -p1 -d "$assets" < "$root/strict-codec-pilot/strict-app.patch"
cp "$root/seg-copy-host/segmented-import"{.js,.test.mjs} "$assets/"
cp "$root/seg-copy-v2/history-blocks.js" "$assets/game/"
patch --batch --forward --fuzz=0 -p1 -d "$assets" < "$root/seg-copy-v2/history-layout-v2.patch"
cp "$suite/"{import-pilot.js,route.test.mjs} "$assets/"
python3 "$suite/prepare.py" "$assets" "$root/strict-codec-pilot/browser-strict.mjs" "$candidate/witness.mjs"
node --check "$candidate/witness.mjs"
node --check "$assets/app.js"
node --test "$assets/"{route,segmented-import}.test.mjs
