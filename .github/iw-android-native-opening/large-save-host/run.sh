#!/bin/bash
# Host-only regression. Requires Node 22+ and several GiB free RAM.
# Do not install the fixture or these scripts into an APK.
set -euo pipefail
root=$(cd "$(dirname "$0")" && pwd)
out=$(realpath -m "${1:?provide a new empty output directory}")
mkdir -p "$out"
test -z "$(find "$out" -mindepth 1 -maxdepth 1 -print -quit)"
bash "${root%/*}/unified-candidate/prepare-source.sh" "$out/stage"
for mode in legacy strict; do
  node "$root/transport.mjs" encode "$mode" "$out" "$out/stage/assets" | tee "$out/$mode.encode.json"
done
for mode in legacy strict; do
  for producer in legacy strict; do
    PRODUCER="$producer" node "$root/transport.mjs" decode "$mode" "$out" "$out/stage/assets" | tee "$out/$producer-$mode.decode.json"
  done
done
node -e 'const a=require(process.argv[1]), b=require(process.argv[2]); require("assert").deepStrictEqual(a.expanded,b.expanded); require("assert").strictEqual(a.witness,b.witness); console.log("Both GZIP modes decompress to byte-identical verified v6 envelopes")' "$out/legacy.encode.json" "$out/strict.encode.json"
node "$root/port.mjs" "$out" "$out/stage" | tee "$out/port.jsonl"
node "$out/stage/verify-save-port.mjs"
