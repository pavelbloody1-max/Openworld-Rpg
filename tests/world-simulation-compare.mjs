// Strict comparison of three complete native campaign runs. Does not launch a game.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
const digests=['stateSha256','archiveSha256','evidenceSha256','journalSha256'];
export function compareNativeCampaigns(a,b,d,pre){
  assert.deepEqual(b.config,a.config,'A2 configuration mismatch');
  assert.deepEqual(d.config,a.config,'D configuration mismatch');
  assert.deepEqual(pre.config,a.config,'pre-restart configuration mismatch');
  assert.equal(a.config.seed,42);assert.equal(a.config.years,500);assert.equal(a.config.generations,false);
  assert.ok(pre.checkpointStop,'restart stage did not reach checkpoint');assert.equal(pre.stopped,null);
  assert.notEqual(pre.pid,d.pid,'expected distinct process IDs for stop/restart');
  assert.equal(pre.results.at(-1)?.year,300);assert.equal(pre.results.at(-1)?.days,109500);
  for(const x of [a,b,d]){
    assert.equal(x.mode,'full-turn');assert.equal(x.stopped,null);assert.equal(x.checkpointStop,false);
    assert.deepEqual(x.results.map(c=>c.year),[100,300,500]);
    for(const c of x.results){assert.equal(c.days,c.year*365);assert.ok(c.journalBytes>0);for(const k of digests)assert.match(c[k],/^[0-9a-f]{64}$/);}
    assert.ok(x.peakRSSBytes>0&&x.wallMs>0,'missing native measurements');
  }
  assert.equal(d.results.at(-1).restores,1,'expected one cross-process restore');
  const keys=[...digests,'days','turns','living','dead','total','archived','pending','deferred','households','bonds','switches','events','diagnostics','serializedBytes','journalBytes'];
  for(let i=0;i<3;i++)for(const other of [b,d])for(const key of keys)assert.deepEqual(a.results[i][key],other.results[i][key],`${a.results[i].year} ${key} differs`);
  for(let i=0;i<2;i++)for(const key of keys)assert.deepEqual(pre.results[i][key],a.results[i][key],`pre-restart ${key} differs`);
  return {status:'MATCH',years:[100,300,500],seed:42,config:a.config,restoredFrom:300,measurements:[a,b,pre,d].map(x=>({pid:x.pid,wallMs:x.wallMs,peakRSSBytes:x.peakRSSBytes})),checkpoints:a.results.map(c=>Object.fromEntries(['year',...keys].map(k=>[k,c[k]])))};
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const root=resolve(process.argv[2]??'.'),read=(dir,name='result.json')=>JSON.parse(readFileSync(join(root,dir,name),'utf8'));
  console.log(JSON.stringify(compareNativeCampaigns(read('A1'),read('A2'),read('D'),read('D','result-before-restart.json')),null,2));
}
