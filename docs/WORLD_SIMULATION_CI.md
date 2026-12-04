# HQ independent validation recipe (proposed; no workflow changed)
Run on authorized full checkout, Node 22.16.0, Git. WS_HEAD is the final verified World Simulation commit. Temporary detached worktrees only. Preserve logs, exact SHA, exit status, environment and output JSON. No simulation exceeds 500 years.

```bash
set -euo pipefail
: "${WS_HEAD:?Set verified World Simulation commit}"
BASE=c0f1f8e7b0c9b057b6e84b0e8581d712e7194195
root="$(mktemp -d)"
git worktree add --detach "$root/base" "$BASE"
git worktree add --detach "$root/patched" "$WS_HEAD"
mkdir -p "$root/results"
(cd "$root/base"; git rev-parse HEAD; node -v; npm test) | tee "$root/results/base.log"
cd "$root/patched"
git rev-parse HEAD
sha256sum docs/WORLD_SIMULATION_INTEGRATION.patch tests/world-simulation-scale.mjs
git apply --check docs/WORLD_SIMULATION_INTEGRATION.patch
git apply docs/WORLD_SIMULATION_INTEGRATION.patch
npm test | tee "$root/results/patched.log"
node --test tests/npc-archive.test.mjs tests/world-simulation-demography.test.mjs tests/world-simulation-lifecycle.test.mjs tests/world-simulation-history.test.mjs tests/world-simulation-pending-estate.test.mjs tests/world-simulation-birth-diagnostics.test.mjs | tee "$root/results/own.log"
node --test tests/world-simulation-estate.test.mjs | tee "$root/results/estate.log"
node --test tests/world-simulation-restart.test.mjs | tee "$root/results/restart.log"
node tests/world-simulation-legacy-integration.mjs | tee "$root/results/integration.log"
run() {
  local name="$1" options="$2"
  /usr/bin/time -v -o "$root/results/$name.time" node --expose-gc --input-type=module -e 'import {runWorldScale} from "./tests/world-simulation-scale.mjs"; console.log(JSON.stringify(await runWorldScale(JSON.parse(process.argv[1])),null,2));' -- "$options" > "$root/results/$name.json"
}
run A1 '{"years":500,"full":true}'
run A2 '{"years":500,"full":true}'
run B1 '{"years":500}'
run B2 '{"years":500}'
run C1 '{"years":500,"full":true,"generations":true}'
run C2 '{"years":500,"full":true,"generations":true}'
run D1 '{"years":500,"full":true,"restore":true}'
node --input-type=module -e '
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
const root=process.argv[1], keys=["stateSha256","archiveSha256","evidenceSha256","journalSha256"];
for(const [a,b] of [["A1","A2"],["B1","B2"],["C1","C2"],["A1","D1"]]){
 const x=JSON.parse(readFileSync(root+"/"+a+".json")),y=JSON.parse(readFileSync(root+"/"+b+".json"));
 assert.equal(x.stopped,y.stopped); assert.equal(x.results.length,y.results.length);
 for(let i=0;i<x.results.length;i++){assert.equal(x.results[i].year,y.results[i].year);assert.equal(x.results[i].days,y.results[i].days);for(const k of keys)assert.equal(x.results[i][k],y.results[i][k],a+"/"+b+" "+k);}
 if(a!=="C1"){assert.equal(x.stopped,null);assert.deepEqual(x.results.map(c=>c.year),[100,300,500]);assert.equal(x.results.at(-1).days,182500);}
 console.log(a+"/"+b+" MATCH");
}' -- "$root/results"
echo "Results: $root/results"
```
D1 uses in-process JSON restore, not full process restart. Separate native restart test covers component data only. Production coordinator/Persistence must implement durable checkpoint/close/reopen/rebind of state, archive, death evidence, cases and whole ordered journal; then repeat full campaign in separate processes, compare same four digests, actual journal bytes and per-operation conservation audit. /usr/bin/time provides process peak RSS and wall time; per-checkpoint current rss is not peak. Preserve separate metrics; generation natural stop valid if no eligible successor, don't invent heirs. Native CI and these commands are not claimed executed here.
