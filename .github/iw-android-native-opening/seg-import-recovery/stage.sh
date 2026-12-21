#!/bin/bash
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
suite="$root/seg-import-recovery"
base=$1
candidate=$2
bash "$root/seg-import-route/stage.sh" "$base" "$candidate"
assets="$candidate/assets"
cp "$root/seg-copy-v2/"{long-history,manual-copy,stage-batch,succession-copy}.test.mjs "$assets/"
for change in batch-stage manual-copy succession-copy; do
  patch --batch --forward --fuzz=0 -p1 -d "$assets" < "$root/seg-copy-v2/$change.patch"
done
cp "$suite/import-recovery.test.mjs" "$assets/"
node --test "$assets/"{route,import-recovery,segmented-import,long-history,manual-copy,stage-batch,succession-copy}.test.mjs
python3 "$suite/extend-witness.py" "$candidate/witness.mjs"
node --check "$candidate/witness.mjs"
