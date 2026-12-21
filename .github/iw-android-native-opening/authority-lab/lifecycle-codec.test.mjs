import test from 'node:test';
import assert from 'node:assert/strict';
import {createCampaign,playTurn} from './game/session.js';
import {ensureFamily} from './game/households.js';
import {encodeSaveFile,decodeSaveFile} from './game/save.js';
import {emptyArchive} from './game/npc-archive.js';
import {familyContextFor} from './game/family-context.js';
import {prepareLabResidentDeath} from './lifecycle-outcomes.js';

test('strict GZIP transport retains authoritative inheritance and next ordinary turn',async()=>{
 const {state,entry}=await createCampaign({genre:'fantasy',seed:42,generations:true,character:{name:'Ана'}});
 const [parent,heir]=state.npcs, people=ensureFamily(state).people;
 Object.assign(parent,{age:66,money:17,inventory:{}});
 heir.age=28;
 people[heir.id][people[parent.id].profile.parentRole]=parent.id;
 const source=JSON.stringify(state);
 const command={npcId:parent.id,operationId:'lab-death',expectedRevision:0,cause:'old-age'};
 const {prepared}=prepareLabResidentDeath({state,archive:emptyArchive(),receipts:[]},command);
 const after=prepared.snapshot.state;
 const deathEntry={...entry,revision:1,time:after.time,action:'',title:'Жизненный цикл',
   story:'',events:prepared.events,results:[],suggestions:[],engine:'rules'};
 const history=[entry,deathEntry];
 const checkpoint=JSON.stringify({state:after,history});
 const before=await encodeSaveFile(after,history,{compressed:true});
 const legacy=await decodeSaveFile(before,{persistenceMode:'strict'});
 const afterFile=await encodeSaveFile(legacy.state,legacy.history,{compressed:true,persistenceMode:'strict'});
 const restored=await decodeSaveFile(afterFile);
 assert.equal(JSON.stringify(restored),checkpoint);
 const a=await playTurn(after,'Жду',{history});
 const b=await playTurn(restored.state,'Жду',{history:restored.history});
 assert.deepEqual(b,a);
 const kin=familyContextFor(b.state,heir.id);
 assert.equal([kin?.mother,kin?.father].find(n=>n?.id===parent.id)?.alive,false);
 assert.equal(b.state.npcs.find(n=>n.id===heir.id).money,heir.money+17);
 assert.equal([...restored.history,b.entry].flatMap(e=>e.events).filter(e=>e.type==='inheritance'&&e.actors[0]===parent.id).length,1);
 assert.equal(JSON.stringify(state),source);
});
