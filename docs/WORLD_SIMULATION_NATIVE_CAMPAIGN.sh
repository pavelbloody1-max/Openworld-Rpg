#!/usr/bin/env bash
# Independent local benchmark; never pushes, merges, edits production branches, or starts CI.
set -euo pipefail
: "${WS_HEAD:?Set WS_HEAD to the verified final World Simulation SHA}"
BASE=c0f1f8e7b0c9b057b6e84b0e8581d712e7194195
repo=$(git rev-parse --show-toplevel)
commit=$(git -C "$repo" rev-parse --verify "$WS_HEAD^{commit}")
git -C "$repo" merge-base --is-ancestor "$BASE" "$commit"
root=$(mktemp -d "${TMPDIR:-/tmp}/iw-world-simulation.XXXXXXXX")
echo "Evidence directory: $root"
git -C "$repo" worktree add --detach "$root/patched" "$commit"
cd "$root/patched"
mkdir "$root/results"
{
  git rev-parse HEAD; node -v; git --version
  sha256sum docs/WORLD_SIMULATION_INTEGRATION.patch tests/world-simulation-{scale,campaign,checkpoint-io,compare}.mjs
  git apply --check docs/WORLD_SIMULATION_INTEGRATION.patch
  git apply docs/WORLD_SIMULATION_INTEGRATION.patch
  git diff --name-only
} | tee "$root/results/environment.log"
node --test tests/npc-archive.test.mjs tests/world-simulation-demography.test.mjs tests/world-simulation-lifecycle.test.mjs tests/world-simulation-history.test.mjs tests/world-simulation-pending-estate.test.mjs tests/world-simulation-birth-diagnostics.test.mjs | tee "$root/results/own.log"
node --test tests/world-simulation-checkpoint-io.test.mjs tests/world-simulation-restart.test.mjs | tee "$root/results/restart.log"
node --test tests/world-simulation-estate.test.mjs | tee "$root/results/estate.log"
node tests/world-simulation-legacy-integration.mjs | tee "$root/results/integration.log"
run(){
  local name="$1"; shift
  /usr/bin/time -v -o "$root/results/$name.time" node --max-old-space-size="${WS_NODE_HEAP_MB:-4096}" --expose-gc tests/world-simulation-campaign.mjs "$@" 2>&1 | tee "$root/results/$name.log"
}
run A1 --dir "$root/results/A1" --years 500
run A2 --dir "$root/results/A2" --years 500
run D-before --dir "$root/results/D" --years 500 --stop-after 300
# D-before exits before the following process starts. Restore the exact disk checkpoint.
run D-after --dir "$root/results/D" --years 500 --resume 300
node tests/world-simulation-compare.mjs "$root/results" | tee "$root/results/comparison.json"
# Optional, separately measured generation campaign. No invented successors.
if [[ "${WS_GENERATIONS:-0}" == 1 ]]; then
  run G --dir "$root/results/G" --years 500 --generations
fi
printf 'Validated results: %s\nTemporary checkout: %s\n' "$root/results" "$root/patched"
printf 'The temporary checkout and logs are retained for independent inspection; no automatic deletion.\n'
