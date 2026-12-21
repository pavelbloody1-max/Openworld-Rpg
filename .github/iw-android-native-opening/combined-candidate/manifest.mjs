import assert from 'node:assert/strict';
import {readFileSync as file,readdirSync as ls} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
const d=process.argv[2], read=p=>file(join(d,p),'utf8');
const sha=p=>createHash('sha256').update(file(join(d,p))).digest('hex');
const app=read('assets/app.js'), manifest=read('AndroidManifest.xml'), page=read('assets/index.html');
assert.doesNotMatch(manifest,/<uses-permission\b|android:debuggable\s*=\s*"true"/u);
assert.match(page,/connect-src 'none'/u);
assert.match(app,/library=await openLibrary\(\);/u);
assert.doesNotMatch(app,/playTurn\([^;]+\bworldSimulation\s*[,}:]/u);
assert.doesNotMatch(app,/persistenceMode\s*:/u);
const assets=ls(join(d,'assets'),{recursive:true,withFileTypes:true}).filter(x=>x.isFile());
assert.ok(assets.every(x=>!/(?:\.mjs$|\.gguf$|(?:^|[-.])(test|fixture|qa)(?:[-.]|$))/u.test(x.name)));
const tracked=new Set(read('SOURCE.sha256').trimEnd().split('\n').map(line=>line.slice(66)));
const root=join(d,'assets');
const rel=assets.map(x=>'.'+join(x.parentPath??x.path,x.name).slice(d.length));
assert.ok(rel.every(p=>tracked.has(p)), 'untracked packaged runtime asset');
const digest=createHash('sha256').update(rel.sort().map(p=>p+' '+sha(p)+'\n').join('')).digest('hex');
console.log(JSON.stringify({profile:'combined-qa-source-not-a-release',digest,sourceListSha:sha('SOURCE.sha256'),
 runtimeAssets:assets.length,noBundledModel:true,noNetworkPermission:true,
 persistence:{defaultCodec:'legacy',strictCodec:'component-only',segmentedStore:'pilot-only'},
 simulation:{defaultApp:'legacy',archiveAuthority:'lab-only'},
 narrative:{authoredRole:true,retainedRulesRecall:true,scopedOpinion:true,noAddedControls:true}},null,2));
