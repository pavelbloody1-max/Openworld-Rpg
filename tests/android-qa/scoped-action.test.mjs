import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openScopedActionController,adaptNarrativeResult} from '../../dist/ui/android-qa/scoped-action.js';
const base={campaignId:'world-a',heroId:'hero-a',sceneId:'bedchamber',revision:7};
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve}};
const envelope=(op,result,extra={})=>({...op,result,...extra});
const receipt=op=>envelope(op,{status:'committed',turnId:op.turnId,revision:op.revision+1,events:[{text:'Подтверждённое событие'}]},{durable:true});
function memoryStore(){const map=new Map();const key=s=>JSON.stringify([s.campaignId,s.heroId]);return {async read(s){return structuredClone(map.get(key(s))??null)},async write(s,v,r){const old=map.get(key(s));if((old?.version??0)!==v)throw Error('conflict');map.set(key(s),{version:v+1,record:structuredClone(r)});return {version:v+1}}}}
function fixture(extra={}){let live=base,serial=0;const store=extra.store??memoryStore();let calls=0;const deps={context:base,store,lookup:async()=>null,submit:async op=>{calls++;return receipt(op)},newId:()=>`turn-${++serial}`,getContext:()=>live,...extra};return {deps,store,move:ctx=>{live=ctx},calls:()=>calls,open:()=>openScopedActionController(deps)}}
test('persist original campaign/hero/revision/scene and same turn ID before dispatch',async()=>{
  const f=fixture();f.deps.submit=async op=>{const s=await f.store.read(base);assert.equal(s.record.status,'pending');assert.deepEqual(s.record.operation,op);assert.equal(op.turnId,op.operationId);assert.equal(op.text,'  Доброе утро!\n狐 🦊 ');return receipt(op)};
  const c=await f.open();await c.edit('  Доброе утро!\n狐 🦊 ');const s=await c.send();assert.equal(s.status,'confirmed');assert.equal(s.draft,'');assert.equal(s.displayable,true);
});
for(const [name,next] of [['campaign',{...base,campaignId:'world-b'}],['hero',{...base,heroId:'hero-b'}],['revision',{...base,revision:8}],['scene',{...base,sceneId:'garden'}]]) test('late result after '+name+' change not displayable, still durable',async()=>{
  const d=deferred(),started=deferred();const f=fixture({submit:async op=>{started.resolve(op);return d.promise}});const c=await f.open();await c.edit('Спросить о договоре');const pending=c.send();const op=await started.promise;f.move(next);d.resolve(receipt(op));const s=await pending;assert.equal(s.status,'confirmed');assert.equal(s.displayable,false);assert.equal(s.draft,'');assert.equal((await f.store.read(base)).record.status,'confirmed');assert.equal((await c.send()).displayable,false);
});
test('detach during committed turn does not cancel engine and returning view loads technical state',async()=>{
  const d=deferred(),started=deferred();const f=fixture({submit:async op=>{started.resolve(op);return d.promise}});const c=await f.open();await c.edit('Говорю');const p=c.send();const op=await started.promise;c.detach();d.resolve(receipt(op));assert.equal((await p).displayable,false);const restored=await f.open();assert.equal(restored.snapshot().status,'confirmed');assert.equal(restored.snapshot().displayable,true);
});
test('wrong envelope, stale revision, forged receipt, sparse events rejected',()=>{
  const op={...base,operationId:'t1',turnId:'t1',text:'ход'},good=receipt(op);
  for(const x of [{...good,campaignId:'other'},{...good,heroId:'other'},{...good,sceneId:'other'},{...good,revision:6},{...good,turnId:'wrong'},{...good,durable:false},{...good,result:{...good.result,revision:9}},{...good,result:{...good.result,turnId:'wrong'}},{...good,result:{...good.result,events:Array(1)}}])assert.equal(adaptNarrativeResult(op,x).status,'unknown');
  assert.equal(adaptNarrativeResult(op,good).status,'confirmed');
});
test('clarification is not a turn, rejected not success, error requires explicit safe no-commit',async()=>{
  const f=fixture({submit:async op=>envelope(op,{status:'clarification',events:[],question:'Какой договор?'},{noCommit:true})});const c=await f.open();await c.edit('Уточняю');const s=await c.send();assert.equal(s.status,'clarification');assert.equal(s.question,'Какой договор?');assert.equal(s.draft,'Уточняю');
  const op={...base,turnId:'x',operationId:'x',text:'x'};
  for(const status of ['error','unknown','rejected','clarification'])assert.equal(adaptNarrativeResult(op,envelope(op,{status,events:[],question:'?'},{safeToRetry:true})).status,'unknown');
  assert.equal(adaptNarrativeResult(op,envelope(op,{status:'rejected',events:[]},{noCommit:true})).status,'rejected');
  assert.equal(adaptNarrativeResult(op,envelope(op,{status:'error',events:[]},{noCommit:true,safeToRetry:true})).status,'retryable');
});
test('committed but response lost: lookup after restart, no duplicate NPC/property/event in fixture',async()=>{
  const counts={npc:0,property:0,event:0};let saved,opId,submits=0;const f=fixture({submit:async op=>{submits++;counts.npc++;counts.property++;counts.event++;saved=receipt(op);opId=op.operationId;throw Error('lost response')},lookup:async op=>{assert.equal(op.operationId,opId);return saved}});
  const c=await f.open();await c.edit('Я начинаю разговор с генералом');assert.equal((await c.send()).status,'unknown');const restored=await f.open();assert.equal(restored.snapshot().status,'confirmed');assert.equal(restored.snapshot().draft,'');await restored.send();assert.equal(submits,1);assert.deepEqual(counts,{npc:1,property:1,event:1});
});
test('lookup after pending checkpoint, no automatic dispatch',async()=>{
  const store=memoryStore();const op={...base,operationId:'lost',turnId:'lost',text:'ход'};await store.write(base,0,{version:1,context:base,draft:op.text,operation:op,status:'pending',question:null});const f=fixture({store,lookup:async x=>receipt(x),submit:()=>assert.fail('automatic dispatch')});const c=await f.open();assert.equal(c.snapshot().status,'confirmed');
});
test('retry uses identical ID and context; no retry on revised world',async()=>{
  const seen=[];const safe=op=>envelope(op,{status:'error',events:[]},{safeToRetry:true,noCommit:true});const f=fixture({submit:async op=>{seen.push(op);return seen.length===1?safe(op):receipt(op)},lookup:async op=>safe(op)});const c=await f.open();await c.edit('ход');assert.equal((await c.send()).status,'retryable');await c.send();assert.equal(seen.length,1);assert.equal((await c.send({retry:true})).status,'confirmed');assert.deepEqual(seen[0],seen[1]);
  const g=fixture({submit:async op=>safe(op),lookup:async op=>safe(op)});const old=await g.open();await old.edit('ход');await old.send();const next={...base,revision:8};g.move(next);assert.equal((await old.send({retry:true})).displayable,false);const restored=await openScopedActionController({...g.deps,context:next});assert.equal(restored.snapshot().status,'unknown');assert.equal(restored.snapshot().displayable,false);assert.equal((await restored.send({retry:true})).status,'unknown');
});
test('technical CAS failure blocks dispatch and preserves draft',async()=>{
  const store=memoryStore();let writes=0;const broken={read:store.read,write:async(...a)=>{if(++writes===2)throw Error('KEY');return store.write(...a)}};const f=fixture({store:broken,submit:()=>assert.fail()});const c=await f.open();await c.edit('draft');const s=await c.send();assert.equal(s.storageError,true);assert.equal(s.status,'unknown');assert.equal(s.draft,'draft');assert.equal(s.busy,false);assert.ok(!JSON.stringify(s).includes('KEY'));
});
test('concurrent controllers cannot both reserve from same stored version',async()=>{
  const f=fixture();const a=await f.open();const b=await f.open();await a.edit('one');await b.edit('two');assert.equal(b.snapshot().storageError,true);await Promise.all([a.send(),b.send()]);assert.equal(f.calls(),1);
});
test('duplicate taps while pending and malformed persisted cross-hero state',async()=>{
  const d=deferred(),started=deferred();let count=0;const f=fixture({submit:async op=>{count++;started.resolve(op);return d.promise}});const c=await f.open();await c.edit('ход');const p=c.send();const op=await started.promise;await c.send();assert.equal(count,1);d.resolve(receipt(op));await p;
  const bad=fixture({store:{read:async()=>({version:1,record:{version:1,context:{...base,heroId:'other'},draft:'SECRET',operation:null,status:'idle',question:null}}),write:()=>assert.fail()},submit:()=>assert.fail()});const recovered=await bad.open();assert.equal(recovered.snapshot().storageError,true);assert.ok(!JSON.stringify(recovered.snapshot()).includes('SECRET'));
});
test('context change while pending record saved prevents dispatch',async()=>{
  const d=deferred(),started=deferred(),store=memoryStore();let writes=0;const f=fixture({store:{read:store.read,write:async(...args)=>{if(++writes===2){started.resolve();await d.promise}return store.write(...args)}},submit:()=>assert.fail()});const c=await f.open();await c.edit('ход');const p=c.send();await started.promise;f.move({...base,campaignId:'new'});d.resolve();const s=await p;assert.equal(s.status,'unknown');assert.equal(s.displayable,false);
});
test('new committed revision opens fresh controller without repeating turn',async()=>{
  const f=fixture();const c=await f.open();await c.edit('ход');await c.send();const next={...base,revision:8};f.move(next);const fresh=await openScopedActionController({...f.deps,context:next});assert.equal(fresh.snapshot().status,'idle');assert.equal(fresh.snapshot().displayable,true);assert.equal(fresh.snapshot().previousConfirmed,true);await fresh.edit('следующий ход');await fresh.send();assert.equal(f.calls(),2);
});
test('terminal prior draft may be explicitly carried to current scene, never sent automatically',async()=>{
  const f=fixture({submit:async op=>envelope(op,{status:'rejected',events:[]},{noCommit:true})});const c=await f.open();await c.edit('старый текст');await c.send();const next={...base,sceneId:'garden',revision:8};f.move(next);const fresh=await openScopedActionController({...f.deps,context:next});assert.equal(fresh.snapshot().displayable,false);assert.equal(fresh.snapshot().draft,'');const s=await fresh.startNewDraft({usePrevious:true});assert.equal(s.draft,'старый текст');assert.equal(s.status,'idle');assert.equal(s.displayable,true);
});
test('unknown outcome can become retryable only through trusted reconciliation',()=>{
  const op={...base,turnId:'x',operationId:'x',text:'ход'},x=envelope(op,{status:'unknown',events:[]},{noCommit:true,safeToRetry:true});assert.equal(adaptNarrativeResult(op,x).status,'unknown');assert.equal(adaptNarrativeResult(op,x,{reconciled:true}).status,'retryable');
});
