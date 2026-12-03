import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createPersistenceMigrations} from '../dist/game/persistence-migration.js';
const original={version:1,payload:{id:'npc-1',unknown:{birth:null},history:[{id:'event-1'}]}};
const validate=(payload,version)=>{if(payload.id!=='npc-1'||!Array.isArray(payload.history)||version<1||version>3)throw Error('invalid migration state');};
const steps=[{from:1,to:2,transform:p=>({...p,revision:0})},{from:2,to:3,transform:p=>({...p,operations:[]})}];
test('synthetic sequential migration preserves identifiers, unknowns and source',()=>{const m=createPersistenceMigrations({steps,validate});const copy=structuredClone(original);const result=m.migrate(original,3);assert.deepEqual(result,{version:3,payload:{...original.payload,revision:0,operations:[]}});assert.deepEqual(original,copy);assert.deepEqual(m.migrate(result,3),result);assert.notEqual(m.migrate(result,3).payload,result.payload);});
test('unsupported future version, missing step and downgrade rejected',()=>{const m=createPersistenceMigrations({steps,validate});assert.throws(()=>m.migrate({...original,version:4},3),/downgrade|unsupported/);assert.throws(()=>m.migrate(original,4),/missing/);assert.throws(()=>m.migrate({...original,version:2},1),/downgrade/);});
test('failure after mutation or validation leaves original intact',()=>{for(const transform of [p=>{p.id='broken';throw Error('failure');},p=>{p.id='broken';return p;}]){const m=createPersistenceMigrations({steps:[{from:1,to:2,transform}],validate});const copy=structuredClone(original);assert.throws(()=>m.migrate(original,2));assert.deepEqual(original,copy);}});
test('duplicate and nonconsecutive steps rejected',()=>{for(const s of [[steps[0],steps[0]],[{from:1,to:3,transform:p=>p}]])assert.throws(()=>createPersistenceMigrations({steps:s,validate}),/step/);});

test('false or asynchronous validator cannot silently approve migration',()=>{for(const validate of [()=>false,async()=>true]){const m=createPersistenceMigrations({steps,validate});assert.throws(()=>m.migrate(original,3),/validation rejected|synchronous/);}});
