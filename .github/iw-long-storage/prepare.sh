#!/usr/bin/env bash
set -euo pipefail
repo="$1"
pkg="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
root="$2"
mode="${3:-materialize}"
base=c0f1f8e7b0c9b057b6e84b0e8581d712e7194195
world=6720accd639d3faa7e33de0c3c47fc4e3a8ef8ae
mkdir -p "$root/fixture" "$root/input"
git -C "$repo" archive "$base" | tar -xf - -C "$root/fixture"
mapfile -t refs < <(awk '$1~/^(npc-registry|ai-narrative|npc-memory|world-simulation|persistence)$/{print $2}' "$pkg/refs.tsv")
[[ "${#refs[@]}" = 5 ]]
for sha in "${refs[@]}"; do
  git -C "$repo" merge-base --is-ancestor "$base" "$sha"
  [[ -z "$(git -C "$repo" diff --name-only --diff-filter=DMRTUXB "$base" "$sha")" ]]
  git -C "$repo" diff --name-only --diff-filter=A "$base" "$sha" >> "$root/added"
done
[[ -z "$(sort "$root/added" | uniq -d)" ]]
for sha in "${refs[@]}"; do
  mapfile -t files < <(git -C "$repo" diff --name-only --diff-filter=A "$base" "$sha")
  [[ "${#files[@]}" -gt 0 ]]
  git -C "$repo" archive "$sha" "${files[@]}" | tar -xf - -C "$root/fixture"
done
rm "$root/added"
(
  cd "$root/fixture"
  printf '%s\n' '57ef58ba03face4a7c2d358ac34e846f7157be7cc542090643f776884e3a29ae  docs/WORLD_SIMULATION_INTEGRATION.patch' | sha256sum -c
  git apply --check docs/WORLD_SIMULATION_INTEGRATION.patch
  git apply docs/WORLD_SIMULATION_INTEGRATION.patch
  printf '%s\n' '743db2ba5222ba1434252f6a2199c6e0dc8a31a9a2209ede25255b3d22464b78  dist/game/persistence-storage.js' | sha256sum -c
  git apply --check "$pkg/patches/persistence-prefix-reuse.patch"
  git apply "$pkg/patches/persistence-prefix-reuse.patch"
  printf '%s\n' 'b71be455b9263d8eb87938b75edda574520c26c69185b882ae9f0538b07c75ad  dist/game/persistence-storage.js' | sha256sum -c
  cp "$pkg/save-history-pages.js" dist/game/
)
cp "$pkg/runner.mjs" "$root/"
cp "$pkg/"{atomic-prototype,qa-browser}.mjs "$root/fixture/"
cp "$pkg/reference.json" "$root/input/"
if [[ "$mode" == 'prepare-only' ]]; then exit 0; fi
git -C "$repo" worktree add --detach "$root/world" "$world"
(
  cd "$root/world"
  test "$(git rev-parse HEAD)" = "$world"
  git apply --check docs/WORLD_SIMULATION_INTEGRATION.patch
  git apply docs/WORLD_SIMULATION_INTEGRATION.patch
  timeout --kill-after=5s 1100s node --max-old-space-size=3072 --expose-gc tests/world-simulation-campaign.mjs --dir "$root/campaign" --years 500
)
for year in 300 500; do cp "$root/campaign/checkpoint-$year.json" "$root/input/"; done
mv "$root/campaign/journal.ndjson" "$root/input/"
