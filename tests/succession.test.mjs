import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ensureFamily, mergeHouseholds } from '../dist/game/households.js';
import { decodeSave, decodeSaveFile, encodeSave, encodeSaveFile } from '../dist/game/save.js';
import { createCampaign, playTurn } from '../dist/game/session.js';
import * as succession from '../dist/game/succession.js';
import { dayOf } from '../dist/game/time.js';
import { validateState, validateTransition } from '../dist/game/validation.js';

const campaign=(input={})=>createCampaign({genre:'fantasy',seed:42,difficulty:'story',generations:true,
  character:{name:'Ана'},...input});

function npc(state,id) {
  const person=state.npcs.find(person=>person.id===id);
  assert.ok(person,`отсутствует житель ${id}`);
  return person;
}

function switchTo(state,targetId,reason='choice') {
  return succession.switchHero(state,{targetId,reason,confirmed:true});
}

test('выбор и предварительный просмотр используют существующих жителей и не меняют мир',async()=>{
  const {state}=await campaign();
  const [merchant,scout,warden]=state.npcs;
  warden.hp=0;
  warden.alive=false;
  const original=structuredClone(state);
  assert.equal(typeof succession.successorCandidates,'function');
  assert.deepEqual(succession.successorCandidates(state).map(candidate=>candidate.id).sort(),[merchant.id,scout.id]);
  const preview=succession.previewSuccession(state,{targetId:scout.id,reason:'retirement'});
  assert.equal(preview.from.id,'hero');
  assert.equal(preview.to.id,scout.id);
  assert.equal(preview.reason,'retirement');
  assert.deepEqual(state,original);
});

test('смена живого героя требует подтверждения и живого жителя',async()=>{
  const {state}=await campaign();
  const [merchant,scout]=state.npcs;
  scout.hp=0;
  scout.alive=false;
  const original=structuredClone(state);
  assert.equal(typeof succession.switchHero,'function');
  assert.throws(()=>succession.switchHero(state,{targetId:merchant.id,reason:'retirement'}),Error);
  assert.throws(()=>switchTo(state,'unknown-person'),Error);
  assert.throws(()=>switchTo(state,scout.id),Error);
  assert.throws(()=>switchTo(state,merchant.id,'death'),Error);
  assert.deepEqual(state,original);
});

test('уход на покой сохраняет обоих жителей, их имущество и семью преемника',async()=>{
  const {state}=await campaign();
  const [merchant,scout]=state.npcs;
  merchant.location=scout.location;
  merchant.hp=41;
  const family=ensureFamily(state);
  const home=mergeHouseholds(state,merchant.id,scout.id,dayOf(state.time));
  assert.ok(home);
  const original=structuredClone(state);
  assert.equal(typeof succession.switchHero,'function');

  const next=switchTo(state,merchant.id,'retirement');

  assert.deepEqual(state,original);
  assert.equal(next.state.id,state.id);
  assert.equal(next.state.time,state.time);
  assert.equal(next.state.revision,state.revision+1);
  assert.equal(next.state.hero.id,merchant.id);
  for(const key of ['name','age','location','hp','money','inventory'])assert.deepEqual(next.state.hero[key],merchant[key]);
  assert.deepEqual(npc(next.state,merchant.id).inventory,{});
  assert.equal(npc(next.state,merchant.id).money,0);
  const retired=npc(next.state,'hero');
  assert.equal(retired.alive,true);
  assert.equal(retired.name,state.hero.name);
  assert.equal(retired.money,state.hero.money);
  assert.deepEqual(retired.inventory,state.hero.inventory);
  assert.deepEqual(next.state.family.people[merchant.id],family.people[merchant.id]);
  assert.deepEqual(next.state.family.households[home.id],home);
  assert.deepEqual(next.state.lineage[0].profile,state.hero);
  assert.equal(next.state.lineage[0].reason,'retirement');
  assert.equal(next.state.lineage[0].successorId,merchant.id);
  assert.equal(next.state.lineage[0].startedAt,state.time);
  assert.equal(next.entry.actorId,merchant.id);
  assert.deepEqual(next.entry.events.find(event=>event.type==='succession')?.actors,['hero',merchant.id]);
  assert.equal(validateTransition(state,next.state),true);
});

test('повторный выбор того же жителя сохраняет кошелёк и авторов хроники',async()=>{
  const opening=await campaign();
  const history=[opening.entry];
  assert.equal(typeof succession.switchHero,'function');
  const first=await playTurn(opening.state,'Обещаю торговцу принести письмо',{history});
  history.push(first.entry);
  const merchant=first.state.npcs[0];
  const second=switchTo(first.state,merchant.id,'transfer');
  history.push(second.entry);
  const third=await playTurn(second.state,'Записываю следы на дороге',{history});
  history.push(third.entry);
  const fourth=switchTo(third.state,'hero');
  history.push(fourth.entry);
  const fifth=switchTo(fourth.state,merchant.id,'story');
  history.push(fifth.entry);

  assert.equal(fifth.state.hero.id,merchant.id);
  assert.equal(fifth.state.hero.money,third.state.hero.money);
  assert.deepEqual(fifth.state.hero.inventory,third.state.hero.inventory);
  assert.deepEqual(fifth.state.hero.notes,third.state.hero.notes);
  assert.equal(fifth.state.obligations.find(item=>item.npc===merchant.id)?.actorId,'hero');
  assert.ok(npc(fifth.state,merchant.id).memories.some(memory=>memory.actorId==='hero'));
  assert.deepEqual(fifth.state.lineage.map(record=>[record.id,record.successorId]),
    [['hero',merchant.id],[merchant.id,'hero'],['hero',merchant.id]]);
  assert.deepEqual(history.map(entry=>entry.actorId),['hero','hero',merchant.id,merchant.id,'hero',merchant.id]);
  assert.deepEqual(await decodeSave(await encodeSave(fifth.state,history)),{state:fifth.state,history});
});

test('проверка сохранений отклоняет подмену преемника, автора и дублирование имущества',async()=>{
  const opening=await campaign();
  assert.equal(typeof succession.switchHero,'function');
  const targetId=opening.state.npcs[0].id;
  const next=switchTo(opening.state,targetId);
  const history=[opening.entry,next.entry];

  const wrongSuccessor=structuredClone(next.state);
  wrongSuccessor.lineage[0].successorId='npc-2';
  assert.throws(()=>validateState(wrongSuccessor),Error);

  const duplicateOwnership=structuredClone(next.state);
  npc(duplicateOwnership,targetId).inventory.food=1;
  assert.throws(()=>validateState(duplicateOwnership),Error);

  const wrongActor=structuredClone(history);
  wrongActor.at(-1).actorId='hero';
  await assert.rejects(encodeSave(next.state,wrongActor),Error);

  const wrongEvent=structuredClone(history);
  wrongEvent.at(-1).events.find(event=>event.type==='succession').actors.reverse();
  await assert.rejects(encodeSave(next.state,wrongEvent),Error);
});

test('завершённая история сохраняется и возобновляется с тем же героем',async()=>{
  const opening=await campaign();
  assert.equal(typeof succession.closeStory,'function');
  const closed=succession.closeStory(opening.state);
  const history=[opening.entry,closed.entry];
  assert.equal(closed.state.revision,1);
  assert.equal(closed.state.time,opening.state.time);
  assert.deepEqual(closed.state.hero,opening.state.hero);
  const restored=await decodeSave(await encodeSave(closed.state,history));
  await assert.rejects(playTurn(restored.state,'Осматриваюсь',{history}),Error);

  const reopened=succession.resumeStory(restored.state);
  history.push(reopened.entry);
  assert.equal(reopened.state.revision,2);
  assert.equal(reopened.state.time,opening.state.time);
  assert.deepEqual(reopened.state.hero,opening.state.hero);
  assert.deepEqual(reopened.state.lineage,opening.state.lineage);
  const next=await playTurn(reopened.state,'Осматриваюсь',{history});
  assert.equal(next.entry.actorId,'hero');
  assert.equal(next.state.revision,3);
});

test('после гибели активным становится живой местный житель',async()=>{
  const opening=await campaign({difficulty:'hard'});
  opening.state.hero.hp=1;
  opening.state.hero.thirst=100;
  const history=[opening.entry];
  const fallen=await playTurn(opening.state,'Жду до утра',{history});
  history.push(fallen.entry);
  assert.equal(fallen.state.hero.alive,false);
  assert.deepEqual(fallen.entry.events.find(event=>event.type==='death')?.actors,['hero']);
  assert.equal(typeof succession.switchHero,'function');
  const target=fallen.state.npcs.find(person=>person.alive);
  const next=succession.switchHero(fallen.state,{targetId:target.id,reason:'death'});
  history.push(next.entry);
  assert.equal(next.state.hero.id,target.id);
  assert.equal(next.state.hero.alive,true);
  assert.equal(next.state.time,fallen.state.time);
  assert.equal(next.state.lineage[0].profile.alive,false);
  assert.equal(next.state.lineage[0].reason,'death');
  assert.deepEqual(await decodeSave(await encodeSave(next.state,history)),{state:next.state,history});
});

test('настройка и завещание записываются с текущим героем и временем',async()=>{
  const opening=await campaign();
  assert.equal(typeof succession.configureSuccession,'function');
  const configured=succession.configureSuccession(opening.state,{mode:'free',policy:'testament'});
  const heir=opening.state.npcs[0];
  const original=structuredClone(configured.state);
  const written=succession.writeWill(configured.state,{heirs:[{id:heir.id,weight:2,items:['tool']}],
    fallback:[],wishes:'Сохранить письмо для семьи'});

  assert.deepEqual(configured.state,original);
  assert.equal(written.state.revision,opening.state.revision+2);
  assert.equal(written.state.time,opening.state.time);
  assert.deepEqual(written.state.hero,opening.state.hero);
  assert.equal(written.entry.actorId,'hero');
  assert.deepEqual(await decodeSave(await encodeSave(written.state,[opening.entry,configured.entry,written.entry])),
    {state:written.state,history:[opening.entry,configured.entry,written.entry]});
});

test('режим наследника допускает назначенного взрослого и сохраняет мир при отсутствии кандидатов',async()=>{
  const {state}=await campaign();
  const [merchant,scout]=state.npcs;
  const pending=succession.configureSuccession(state,{mode:'heir',policy:'designated'});
  assert.ok(succession.successorCandidates(pending.state).every(choice=>!choice.eligible));
  assert.throws(()=>switchTo(pending.state,merchant.id),/доступного/);
  const appointed=succession.configureSuccession(pending.state,{designated:scout.id});
  assert.deepEqual(succession.successorCandidates(appointed.state).filter(choice=>choice.eligible).map(choice=>choice.id),[scout.id]);
  const end=succession.configureSuccession(appointed.state,{mode:'end'});
  assert.throws(()=>switchTo(end.state,scout.id),/доступного/);
  const closed=succession.closeStory(end.state);
  assert.equal(closed.state.succession.closed,true);
  assert.deepEqual(closed.state.npcs,state.npcs);
});

test('унаследованные вещи сохраняются в сжатом архиве, повреждение отклоняется',async()=>{
  const opening=await campaign();
  const target=opening.state.npcs[0];
  const configured=succession.configureSuccession(opening.state,{policy:'designated',designated:target.id});
  const switched=switchTo(configured.state,target.id,'transfer');
  const history=[opening.entry,configured.entry,switched.entry];
  const file=await encodeSaveFile(switched.state,history,{compressed:true});
  assert.equal(file.type,'application/gzip');
  assert.deepEqual(await decodeSaveFile(file),{state:switched.state,history});
  assert.equal(switched.state.hero.money,target.money+opening.state.hero.money);
  const damaged=new Uint8Array(await file.arrayBuffer());
  damaged[damaged.length-5]^=1;
  await assert.rejects(decodeSaveFile(new Blob([damaged])),/архив/i);
  const altered=structuredClone(switched.state);
  altered.lineage[0].estate.shares[0].money++;
  assert.throws(()=>validateState(altered),/архив предыдущего героя/);
});

test('столетняя кампания с живым выбором и естественными смертями сохраняет историю управления',async(t)=>{
  const {state:opening,entry}=await campaign({character:{name:'Ана',age:30,race:'Человек'}});
  let state=opening;
  const history=[entry];
  const start=state.time;
  const lastDay=dayOf(start)+36500;
  const action=Array(6).fill('Жду 24 часа').join('. ');
  let turns=0,peakLiving=0;
  const switches=[];
  while(dayOf(state.time)<lastDay){
    if(!state.hero.alive||turns===120||turns===360){
      const candidates=succession.successorCandidates(state).filter(candidate=>candidate.eligible);
      const candidate=(turns===360&&candidates.find(item=>item.id==='hero'))||candidates[0];
      assert.ok(candidate,'Доступен живой взрослый преемник');
      const reason=state.hero.alive?'retirement':'death';
      const next=switchTo(state,candidate.id,reason);
      switches.push({reason,id:next.state.hero.id,day:dayOf(state.time)});
      state=next.state;
      history.push(next.entry);
    }
    const next=await playTurn(state,action);
    turns++;
    state=next.state;
    peakLiving=Math.max(peakLiving,state.npcs.filter(person=>person.alive).length);
    history.push(next.entry);
  }
  assert.ok(switches.length>=3);
  assert.ok(switches.some(item=>item.reason==='death'));
  assert.equal(switches[1].id,'hero');
  assert.ok(history.flatMap(turn=>turn.events).some(event=>event.type==='movement'&&event.actors.includes('hero')));
  const archive=await encodeSaveFile(state,history,{compressed:true});
  const restored=await decodeSaveFile(archive);
  assert.deepEqual(restored.state,state);
  assert.deepEqual(restored.history.at(-1),history.at(-1));
  t.diagnostic(JSON.stringify({turns,days:dayOf(state.time)-dayOf(start),switches,
    residents:state.npcs.length,peakLiving,compressedBytes:archive.size}));
});
