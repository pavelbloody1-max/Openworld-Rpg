import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ensureFamily } from '../dist/game/households.js';
import { createNPC } from '../dist/game/npc.js';
import { worldState } from '../dist/game/world.js';
import { applyEstate, estateCandidates, estatePreview, planResidentWill, setObligationKind, setWill,
  settleResidentEstate, validateEstateState } from '../dist/game/estate.js';

function campaign(policy='equal') {
  const state=worldState({name:'Долина',genre:'fantasy',seed:42});
  state.succession={mode:'heir',policy};
  state.hero.money=11;
  state.hero.inventory={tool:1,food:5};
  state.hero.equipment=['tool'];
  return state;
}

function add(state,name,age,parent) {
  const npc=createNPC('scout',state.npcs.length,state,{name});
  Object.assign(npc,{age,location:'place-0',money:0,inventory:{}});
  state.npcs.push(npc);
  if(parent)ensureFamily(state).people[npc.id].father=parent;
  return npc;
}

function kill(person) {
  person.alive=false;
  person.hp=0;
}

test('equal succession gives an adopted minor an owned share and keeps their guardian separate',()=>{
  const state=campaign();
  const elder=add(state,'Старшая',30,state.hero.id);
  const child=add(state,'Младший',10);
  ensureFamily(state).people[child.id].adoptive=[state.hero.id];
  state.family.people[child.id].guardian=elder.id;
  kill(state.hero);
  const candidate=estateCandidates(state).find(item=>item.id===child.id);
  assert.equal(candidate.kinship,'adopted-child');
  assert.equal(candidate.guardianId,elder.id);
  const preview=estatePreview(state,{recipientId:elder.id,reason:'death'});
  assert.deepEqual(preview.shares.map(({id,money,inventory,equipment,guardianId})=>({id,money,inventory,equipment,guardianId})),[
    {id:elder.id,money:6,inventory:{food:3,tool:1},equipment:['tool'],guardianId:null},
    {id:child.id,money:5,inventory:{food:2},equipment:[],guardianId:elder.id}
  ]);
  applyEstate(state,preview);
  assert.equal(child.money,5);
  assert.deepEqual(child.inventory,{food:2});
  assert.equal(elder.money,6);
  assert.equal(state.hero.money,0);
  assert.deepEqual(state.hero.inventory,{});
  assert.deepEqual(state.hero.equipment,[]);
});

test('a late spouse remains eligible after death closes the family union',()=>{
  const state=campaign();
  const spouse=state.npcs[0];
  ensureFamily(state).unions.push({a:spouse.id,b:state.hero.id,start:1,end:1,cause:'death'});
  kill(state.hero);
  assert.equal(estateCandidates(state).find(item=>item.id===spouse.id).kinship,'spouse');
  assert.deepEqual(estatePreview(state).shares.map(({id,money})=>[id,money]),[[spouse.id,11]]);
});

test('lineage preserves a deceased elder child’s branch',()=>{
  const state=campaign('lineage');
  const eldest=add(state,'Старший ребёнок',45,state.hero.id);
  const living=add(state,'Живой ребёнок',40,state.hero.id);
  const first=add(state,'Первый внук',20,eldest.id);
  const second=add(state,'Второй внук',18,eldest.id);
  kill(eldest);
  kill(state.hero);
  assert.deepEqual(estatePreview(state).shares.map(({id,money})=>[id,money]),[[first.id,3],[second.id,3],[living.id,5]]);
  state.succession.policy='seniority';
  assert.deepEqual(estatePreview(state).shares.map(({id,money})=>[id,money]),[[first.id,11]]);
});

test('a descendant adopted into a closer branch inherits once in that branch',()=>{
  const state=campaign('lineage');
  const eldest=add(state,'Старший ребёнок',50,state.hero.id);
  const adopted=add(state,'Усыновлённый внук',23,eldest.id);
  const grandchild=add(state,'Внук',20,eldest.id);
  state.family.people[adopted.id].adoptive=[state.hero.id];
  kill(eldest);
  kill(state.hero);
  assert.deepEqual(estatePreview(state).shares.map(({id,money})=>[id,money]),[[grandchild.id,6],[adopted.id,5]]);
});

test('birth order preserves an elder branch when the elder died young',()=>{
  const state=campaign('seniority');
  const eldest=add(state,'Старший ребёнок',20,state.hero.id);
  const youngest=add(state,'Младший ребёнок',35,state.hero.id);
  const grandchild=add(state,'Внук',18,eldest.id);
  eldest.birth={day:365};
  youngest.birth={day:1095};
  kill(eldest);
  kill(state.hero);
  assert.deepEqual(estatePreview(state).shares.map(item=>item.id),[grandchild.id]);
});

test('custom rules can prioritize a sibling and forbid a testamentary non-relative',()=>{
  const state=campaign('custom');
  const parent=add(state,'Родитель',70);
  const sibling=add(state,'Сестра',33,parent.id);
  const child=add(state,'Дочь',12,state.hero.id);
  const unrelated=state.npcs[0];
  state.family.people[state.hero.id]={father:parent.id};
  state.succession.custom={order:['sibling','child'],split:'equal',testament:true,allowNonKin:false};
  assert.throws(()=>setWill(state,{heirs:[{id:unrelated.id}]}),/родств/i);
  kill(state.hero);
  const preview=estatePreview(state);
  assert.deepEqual(preview.shares.map(({id,money})=>[id,money]),[[sibling.id,11]]);
  assert.ok(estateCandidates(state).find(item=>item.id===child.id).eligible);
});

test('custom rules can designate someone in their highest available class',()=>{
  const state=campaign('custom');
  const elder=add(state,'Старший ребёнок',36,state.hero.id);
  const adopted=add(state,'Усыновлённый ребёнок',14);
  ensureFamily(state).people[adopted.id].adoptive=[state.hero.id];
  state.succession.designated=adopted.id;
  state.succession.custom={order:['spouse','adoptive','child'],split:'designated',testament:false,allowNonKin:false};
  kill(state.hero);
  assert.deepEqual(estatePreview(state,{recipientId:elder.id}).shares.map(({id,money})=>[id,money]),[[adopted.id,11]]);
});

test('a fallback inherits a declining heir’s weighted share and specific bequest',()=>{
  const state=campaign('testament');
  const [first,second,backup]=state.npcs;
  setWill(state,{heirs:[{id:first.id,weight:3,items:{tool:1}},{id:second.id,weight:1}],fallback:[backup.id],wishes:'Завершить экспедицию.'});
  kill(state.hero);
  const preview=estatePreview(state,{declined:[first.id]});
  assert.deepEqual(preview.shares.map(({id,money,inventory})=>[id,money,inventory]),[
    [backup.id,8,{food:4,tool:1}],[second.id,3,{food:1}]
  ]);
  assert.equal(preview.wishes,'Завершить экспедицию.');
  assert.equal(state.willHistory.length,1);
  assert.equal(state.wills[state.hero.id].actorId,state.hero.id);
});

test('malformed wills leave the current will and its history unchanged',()=>{
  const state=campaign('testament');
  const [first,second]=state.npcs;
  const original=setWill(state,{heirs:[{id:first.id}]});
  const before=structuredClone(state);
  assert.throws(()=>setWill(state,{heirs:[{id:first.id},{id:first.id}]}),/повтор/i);
  assert.throws(()=>setWill(state,{heirs:[{id:first.id,items:{tool:1}},{id:second.id,items:{tool:1}}]}),/недостаточно/i);
  assert.throws(()=>setWill(state,{heirs:[{id:'unknown'}]}),/наследник/i);
  assert.deepEqual(state,before);
  state.revision++;
  setWill(state,{heirs:[],fallback:[],wishes:''});
  assert.deepEqual(state.wills[state.hero.id].heirs,[]);
  assert.deepEqual(state.willHistory[0],original);
  assert.equal(validateEstateState(state),true);
  state.wills[state.hero.id].heirs.push({id:second.id,weight:1,items:{}});
  assert.throws(()=>validateEstateState(state),/завещан/i);
});

test('a spent bequest transfers only the items still in the estate',()=>{
  const state=campaign('testament');
  const [heir]=state.npcs;
  setWill(state,{heirs:[{id:heir.id,items:{food:5,tool:1}}]});
  state.hero.inventory={food:1};
  state.hero.equipment=[];
  kill(state.hero);
  const preview=estatePreview(state);
  assert.deepEqual(preview.shares[0].inventory,{food:1});
  applyEstate(state,preview);
  assert.equal(heir.inventory.food,13);
  assert.equal(heir.inventory.tool,undefined);
});

test('designated inheritance transfers marked obligations and preserves personal authorship',()=>{
  const state=campaign('designated');
  const [creditor,heir]=state.npcs;
  state.obligations=[
    {id:'promise-1',npc:creditor.id,actorId:state.hero.id,detail:'Отправить письмо',status:'open',time:state.time},
    {id:'promise-2',npc:creditor.id,actorId:state.hero.id,detail:'Вернуть долг',status:'open',time:state.time},
    {id:'promise-3',npc:creditor.id,actorId:state.hero.id,detail:'Оплатить заказ',status:'fulfilled',time:state.time,kind:'debt'}
  ];
  setObligationKind(state,'promise-2','debt');
  assert.throws(()=>setObligationKind(state,'promise-3','family'),/открыт/i);
  kill(state.hero);
  state.revision=1;
  const preview=estatePreview(state,{recipientId:heir.id,reason:'death'});
  assert.equal(preview.obligations.find(item=>item.id==='promise-1').recipientId,null);
  assert.equal(preview.obligations.find(item=>item.id==='promise-2').recipientId,heir.id);
  assert.equal(preview.obligations.some(item=>item.id==='promise-3'),false);
  applyEstate(state,preview);
  assert.equal(state.obligations[0].actorId,'hero');
  assert.equal(state.obligations[1].actorId,heir.id);
  assert.deepEqual(state.obligations[1].transfers,[{from:'hero',to:heir.id,revision:1,time:state.time}]);
  assert.equal(validateEstateState(state),true);
});

test('voluntary and office obligations remain personal while explicit inheritable and property obligations transfer',()=>{
  const state=campaign('designated');
  const [creditor,heir]=state.npcs;
  for(const kind of ['voluntary','office','inheritable','property']){
    const id='promise-'+kind;
    state.obligations.push({id,npc:creditor.id,actorId:state.hero.id,detail:'Дело',status:'open',time:state.time});
    setObligationKind(state,id,kind);
  }
  const preview=estatePreview(state,{recipientId:heir.id,reason:'transfer'});
  assert.deepEqual(preview.obligations.map(item=>item.recipientId),[null,null,heir.id,heir.id]);
  applyEstate(state,preview);
  assert.equal(validateEstateState(state),true);
});

test('a stale preview and an overflowing recipient cannot partially debit the estate',()=>{
  const state=campaign('designated');
  const [heir]=state.npcs;
  kill(state.hero);
  const preview=estatePreview(state,{recipientId:heir.id});
  const tampered=structuredClone(preview);
  tampered.shares[0].money++;
  assert.throws(()=>applyEstate(state,tampered),/изменил/i);
  state.revision++;
  assert.throws(()=>applyEstate(state,preview),/изменил/i);
  const refreshed=estatePreview(state,{recipientId:heir.id});
  heir.money=Number.MAX_SAFE_INTEGER;
  const before=structuredClone(state);
  assert.throws(()=>applyEstate(state,refreshed),/предел/i);
  assert.deepEqual(state,before);
});

test('a living retirement preserves the estate and a dead estate with no heirs stays unallocated',()=>{
  const state=campaign('equal');
  const child=add(state,'Дочь',18,state.hero.id);
  const before=structuredClone(state);
  const retirement=estatePreview(state,{recipientId:child.id,reason:'retirement'});
  assert.equal(retirement.transfer,false);
  applyEstate(state,retirement);
  assert.deepEqual(state,before);
  kill(state.hero);
  const preview=estatePreview(state,{declined:[child.id]});
  assert.deepEqual(preview.shares,[]);
  assert.deepEqual(preview.unallocated,{money:11,inventory:{tool:1,food:5},equipment:['tool']});
  applyEstate(state,preview);
  assert.equal(state.hero.money,11);
});

test('a resident’s plan is private, family-based and stable on repeated scheduling',()=>{
  const state=campaign('testament');
  const resident=state.npcs[0];
  resident.age=75;
  const child=add(state,'Дочь жителя',42,resident.id);
  const first=planResidentWill(state,resident.id);
  assert.equal(first.actorId,resident.id);
  assert.deepEqual(first.heirs.map(heir=>heir.id),[child.id]);
  assert.equal(planResidentWill(state,resident.id),null);
  assert.equal(state.willHistory.length,1);
  assert.equal(validateEstateState(state),true);
});

test('a late resident can leave property to the active hero without duplicating it in the resident register',()=>{
  const state=campaign('testament');
  const resident=state.npcs[0];
  const heroRecord={...createNPC('scout',state.npcs.length,state,{name:state.hero.name}),
    id:state.hero.id,money:0,inventory:{}};
  state.npcs.push(heroRecord);
  ensureFamily(state).people[state.hero.id].father=resident.id;
  assert.deepEqual(planResidentWill(state,resident.id).heirs.map(item=>item.id),[state.hero.id]);
  kill(resident);
  const emit=[];
  const preview=settleResidentEstate(state,resident.id,(...event)=>emit.push(event));
  assert.deepEqual(preview.shares.map(item=>item.id),[state.hero.id]);
  assert.equal(state.hero.money,59);
  assert.equal(state.hero.inventory.food,17);
  assert.equal(resident.money,0);
  assert.deepEqual(resident.inventory,{});
  assert.equal(heroRecord.money,0);
  assert.deepEqual(heroRecord.inventory,{});
  assert.equal(emit[0][4],'local');
  assert.equal(validateEstateState(state),true);
});
