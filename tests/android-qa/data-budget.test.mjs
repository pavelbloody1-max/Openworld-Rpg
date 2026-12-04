import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PAGE_LIMITS,boundedItems,boundedJSON,inspectPage,boundedCursor,boundedQuery} from '../../dist/ui/android-qa/data-budget.js';
test('valid Unicode records, detached page, cursor and revision',()=>{
  const items=[{id:'one',text:'狐 🦊\n'.repeat(100)}];const result=inspectPage({contextId:'h',revision:7,items,nextCursor:'opaque'},{contextId:'h',revision:7,limit:50});assert.equal(result.status,'ready');items[0].text='changed';assert.notEqual(result.items[0].text,'changed');assert.equal(result.nextCursor,'opaque');
});
test('oversize field, record and total page explicitly rejected, no truncation',()=>{
  assert.equal(boundedItems([{text:'x'.repeat(PAGE_LIMITS.stringUnits+1)}]),false);assert.equal(boundedItems([{text:'狐'.repeat(30000)}]),false);
  const page=Array.from({length:50},()=>({text:'x'.repeat(20000)}));assert.equal(boundedItems(page),false);assert.deepEqual(inspectPage({contextId:'h',items:page},{contextId:'h',limit:50}),{status:'error',code:'page_budget'});
});
test('sparse arrays, cycles, deep nesting, getters and malformed objects rejected',()=>{
  const circular={};circular.self=circular;let deep={};for(let i=0;i<10;i++)deep={x:deep};let read=0;const getter={get x(){read++;return 'secret'}};
  for(const x of [Array(2),[circular],[deep],[getter],[new Date()],[{a:Array(4)}],[{a:Infinity}],[{a:undefined}],[JSON.parse('{"__proto__":{}}')]])assert.equal(boundedItems(x),false);
  assert.equal(read,0);assert.equal(boundedJSON(Object.fromEntries(Array.from({length:65},(_,i)=>['k'+i,i]))),false);
});
test('invalid cursors, search size, cross context and revision mismatch',()=>{
  for(const c of ['',{},'x'.repeat(1025),undefined])assert.equal(boundedCursor(c),false);assert.equal(boundedQuery('x'.repeat(513)),false);
  for(const p of [{contextId:'other',items:[]},{contextId:'h',revision:6,items:[]},{contextId:'h',revision:7,items:[],nextCursor:{}},{contextId:'h',revision:7,items:Array(51).fill({})}])assert.deepEqual(inspectPage(p,{contextId:'h',revision:7,limit:50}),{status:'error'});
});
test('non-enumerable array fields and accessor cursors rejected without reading them',()=>{
  const row=[{id:'one'}];Object.defineProperty(row,'metadata',{value:'not JSON',enumerable:false});
  assert.equal(boundedItems(row),false);
  const nested=['one'];Object.defineProperty(nested,'metadata',{value:'not JSON',enumerable:false});
  assert.equal(boundedJSON({nested}),false);
  const unusual=[{id:'one'}];Object.setPrototypeOf(unusual,Object.create(Array.prototype));
  assert.equal(boundedItems(unusual),false);
  let reads=0;const page={contextId:'h',items:[],get nextCursor(){reads++;return 'opaque'}};
  assert.deepEqual(inspectPage(page,{contextId:'h',limit:50}),{status:'error'});assert.equal(reads,0);
});
