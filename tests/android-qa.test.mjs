import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createActionController,createPageReader,MAX_PAGE_SIZE} from '../dist/ui/android-qa/interaction.js';
const deferred = () => { let resolve,reject; const promise = new Promise((a,b)=>{resolve=a;reject=b}); return {promise,resolve,reject}; };
const controller = submit => {let id=0;return createActionController({submit,newId:()=>String(++id)})};
test('Unicode, multiline, original draft and confirmation',async()=>{
  const text='  Доброе утро!\n狐 🦊  ';
  const c=controller(async op=>{assert.equal(op.text,text);return {operationId:op.operationId,status:'confirmed'}});
  c.edit(text); assert.equal((await c.send()).status,'confirmed'); assert.equal(c.snapshot().draft,'');
});
test('duplicate submit and edits while pending',async()=>{
  const d=deferred();let calls=0;const c=controller(()=>{calls++;return d.promise});
  c.edit('Иду');const result=c.send();assert.equal(c.snapshot().status,'pending');
  assert.equal((await c.send()).status,'pending');c.edit('другое');assert.equal(c.snapshot().draft,'Иду');
  d.resolve({operationId:'1',status:'confirmed'});await result;assert.equal(calls,1);
});
test('uncertain exception retains draft and blocks resend',async()=>{
  let calls=0;const c=controller(async()=>{calls++;throw Error('SECRET')});c.edit('текст');await c.send();
  assert.equal(c.snapshot().status,'unknown');assert.equal(c.snapshot().draft,'текст');assert.ok(!JSON.stringify(c.snapshot()).includes('SECRET'));
  await c.send();await c.send({retry:true});assert.equal(calls,1);assert.equal(c.reconcile({operationId:'wrong',status:'confirmed'}).status,'unknown');
  assert.equal(c.reconcile({operationId:'1',status:'confirmed'}).draft,'');
});
test('explicit safe retry uses same immutable operation',async()=>{
  const ops=[];const c=controller(async op=>{ops.push(op);return {operationId:op.operationId,status:ops.length===1?'retryable':'confirmed',safeToRetry:true}});
  c.edit('действие');await c.send();assert.equal(c.snapshot().status,'retryable');await c.send();assert.equal(ops.length,1);
  c.edit('замена');await c.send({retry:true});assert.equal(ops.length,2);assert.equal(ops[0],ops[1]);assert.ok(Object.isFrozen(ops[0]));
});
test('mismatched and unconfirmed results do not clear draft',async()=>{
  for(const result of [{status:'confirmed',operationId:'x'},{status:'streaming',operationId:'1'},{status:'retryable',operationId:'1',safeToRetry:false},null]){
    const c=controller(async()=>result);c.edit('текст');await c.send();assert.equal(c.snapshot().status,'unknown');assert.equal(c.snapshot().draft,'текст');
  }
});
test('rejected operation is editable, next request receives new ID',async()=>{
  const ids=[];const c=controller(async op=>{ids.push(op.operationId);return {operationId:op.operationId,status:'rejected'}});
  c.edit('текст');await c.send();assert.equal(c.snapshot().draft,'текст');c.edit('другой');await c.send();assert.deepEqual(ids,['1','2']);
});
test('blank input does not submit',async()=>{const c=controller(()=>assert.fail());c.edit(' \n ');assert.equal((await c.send()).status,'idle')});
test('cursor passed unchanged, size bound and context required',async()=>{
  const reader=createPageReader({read:async request=>{assert.equal(request.limit,MAX_PAGE_SIZE);assert.equal(request.cursor,'opaque');return {contextId:'h',items:[{id:'a'}],nextCursor:'next'}}});
  assert.deepEqual(await reader.load({contextId:'h',cursor:'opaque'}),{status:'ready',items:[{id:'a'}],nextCursor:'next',previousCursor:null});
  await assert.rejects(reader.load({}));assert.throws(()=>createPageReader({read:()=>{},limit:51}));
});
test('stale page discarded after a newer request or invalidation',async()=>{
  const d=deferred();const reader=createPageReader({read:({contextId})=>contextId==='old'?d.promise:Promise.resolve({contextId,items:[]})});
  const old=reader.load({contextId:'old'});assert.equal((await reader.load({contextId:'new'})).status,'ready');d.resolve({contextId:'old',items:[{id:'hidden'}]});assert.deepEqual(await old,{status:'stale'});
  const later=reader.load({contextId:'new'});reader.invalidate();assert.deepEqual(await later,{status:'stale'});
});
test('oversize, wrong context and errors are rejected without raw diagnostics',async()=>{
  for(const value of [{contextId:'h',items:Array(51).fill({})},{contextId:'wrong',items:[]},null]){
    const reader=createPageReader({read:async()=>value});assert.deepEqual(await reader.load({contextId:'h'}),{status:'error'});
  }
  const reader=createPageReader({read:async()=>{throw Error('API KEY')}});assert.deepEqual(await reader.load({contextId:'h'}),{status:'error'});
});
