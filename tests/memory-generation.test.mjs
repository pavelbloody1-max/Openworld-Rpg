import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerAvatar } from '../dist/game/avatars.js';
import { ensureFamily } from '../dist/game/households.js';
import { rememberFamilyArchive, shareFamilyNote } from '../dist/game/knowledge.js';
import { contextForNPC, modelMemory, recall } from '../dist/game/memory.js';
import { suggest, visibleFacts } from '../dist/game/narrative.js';
import { decodeSave, encodeSave } from '../dist/game/save.js';
import { createCampaign, playTurn } from '../dist/game/session.js';
import { switchHero } from '../dist/game/succession.js';

const campaign=()=>createCampaign({genre:'fantasy',seed:42,difficulty:'story',character:{name:'Ана'}});

async function newGeneration() {
  const {state,entry}=await campaign();
  const [successor,witness]=state.npcs;
  const former=state.hero;
  state.succession={mode:'free',policy:'designated'};
  state.lineage=[{id:former.id,revision:3,time:state.time,profile:former,successorId:successor.id}];
  state.hero={...structuredClone(former),id:successor.id,name:successor.name,notes:[],knowledge:[]};
  state.revision=4;
  return {state,entry,former,successor,witness};
}

test('successors recall public world events without receiving the preceding hero’s private turn',async()=>{
  const {state,entry,former,successor}=await newGeneration();
  const prior={...entry,revision:1,actorId:former.id,title:'Тайный манёвр',action:'Прячу обсидиановый дневник',
    story:'Скрытый сюжет',flavor:'Неизвестный рассказ',
    results:[{type:'note',ok:true,text:'Код цитадели',minutes:5}],
    events:[
      {type:'economy',text:'Янтарный караван пополнил местные запасы.',location:state.hero.location,actors:[]},
      {type:'family-conflict',text:'Семейная ссора',scope:'private',witnessed:true,location:state.hero.location,actors:[former.id]},
      {type:'death',text:'Отдалённая весть',scope:'local',location:state.locations[2].id,actors:[]},
      {type:'condition',text:'Тайная рана',location:state.hero.location,actors:[former.id]},
      {type:'secret',text:'Тайна пещеры',location:state.hero.location,actors:[]}
    ]};
  const current={...entry,revision:4,actorId:successor.id,action:'Отмечаю серебряные узоры'};
  const history=[entry,prior,current];
  state.quests[0].evidence=['secret-contact'];
  const memory=JSON.stringify(modelMemory(state,history,'янтарный караван'));
  assert.match(memory,/Янтарный караван/);
  assert.match(memory,/серебряные узоры/);
  assert.doesNotMatch(memory,/Тайный манёвр|обсидиановый дневник|Скрытый сюжет|Неизвестный рассказ|Код цитадели|Семейная ссора|Отдалённая весть|Тайная рана|Тайна пещеры|secret-contact/);
  assert.deepEqual(recall(history,'обсидиановый дневник',5,state),[]);
  const [publicRecall]=recall(history,'янтарный караван',5,state);
  assert.match(JSON.stringify(publicRecall),/Янтарный караван/);
  assert.doesNotMatch(JSON.stringify(publicRecall),/обсидиановый дневник|Код цитадели/);
});

test('a witness remembers the former actor while the current hero is absent from the NPC list',async()=>{
  const {state,former,successor,witness}=await newGeneration();
  witness.memories.push({actorId:former.id,text:'Ана показала медный жетон.',time:state.time});
  witness.location=state.hero.location;
  const bystander=state.npcs.at(-1);
  assert.equal(contextForNPC(witness,state).memory[0].hero,'Ана');
  assert.equal(contextForNPC(witness,state).interlocutor.id,successor.id);
  assert.deepEqual(contextForNPC(bystander,state).memory,[]);
  assert.ok(visibleFacts(state).people.some(person=>person.id===witness.id));
  assert.ok(visibleFacts(state).people.every(person=>person.id!==successor.id));
  assert.equal(contextForNPC(successor,state),null);
});

test('family archives require explicit sharing, an eligible reader and a deliberate read',async()=>{
  const {state,former,successor}=await newGeneration();
  const active=state.hero;
  state.hero=former;
  former.notes.push({text:'Личный секрет автора.',time:state.time});
  former.notes.push({text:'Янтарный ключ лежит в дубовой шкатулке.',time:state.time});
  assert.equal(shareFamilyNote(state).ok,true);
  const sharedId=former.notes[1].shared;
  assert.ok(sharedId);
  assert.equal(former.notes[0].shared,undefined);
  assert.equal(shareFamilyNote(state).ok,false);
  assert.equal(former.notes[1].shared,sharedId);
  state.hero=active;
  assert.equal(rememberFamilyArchive(state).ok,false);
  assert.deepEqual(active.knowledge,[]);
  const family=ensureFamily(state);
  family.people[successor.id].adoptive=[former.id];
  assert.doesNotMatch(JSON.stringify(modelMemory(state,[],'янтарный ключ')),/Янтарный ключ/);
  assert.ok(suggest(state).includes('Читаю семейный архив'));
  const read=rememberFamilyArchive(state);
  assert.equal(read.ok,true);
  assert.match(read.text,/Янтарный ключ/);
  assert.deepEqual(active.knowledge,[{id:sharedId,text:'Янтарный ключ лежит в дубовой шкатулке.'}]);
  const memory=JSON.stringify(modelMemory(state,[],'янтарный ключ'));
  assert.match(memory,/Янтарный ключ/);
  assert.doesNotMatch(memory,/Личный секрет/);
  assert.equal(rememberFamilyArchive(state).ok,false);
  assert.equal(active.knowledge.length,1);
  assert.ok(!suggest(state).includes('Читаю семейный архив'));
  for(let i=0;i<5;i++)active.knowledge.push({id:'supply-'+i,text:'В поселении можно пополнить припасы.'});
  assert.match(JSON.stringify(modelMemory(state,[],'Где янтарный ключ?')),/Янтарный ключ/);
});

test('an inherited notebook grants access to the author’s explicitly shared record',async()=>{
  const {state,former,successor}=await newGeneration();
  former.notes.push({text:'Письмо семьи.',time:state.time,shared:'family-note-1-0'});
  state.lineage[0].estate={shares:[{id:successor.id,inventory:{note:1}}]};
  assert.equal(rememberFamilyArchive(state).ok,true);
  assert.deepEqual(state.hero.knowledge,[{id:'family-note-1-0',text:'Письмо семьи.'}]);
});

test('ordinary turns require the player to share and preserve learned records through save and control changes',async()=>{
  const opening=await createCampaign({genre:'fantasy',seed:42,difficulty:'story',generations:true,character:{name:'Ана',age:60}});
  const successor=opening.state.npcs[0];
  registerAvatar(opening.state);
  const people=ensureFamily(opening.state).people;
  people[successor.id][people[opening.state.hero.id].profile.parentRole]=opening.state.hero.id;
  const story=[opening.entry];
  const play=async(state,action,ai)=>{
    const turn=await playTurn(state,action,{history:story,ai});
    story.push(turn.entry);
    return turn;
  };
  const move=(state,targetId)=>{
    const turn=switchHero(state,{targetId,reason:'choice',confirmed:true});
    story.push(turn.entry);
    return turn;
  };
  const note=await play(opening.state,'Записываю адрес старой мельницы');
  const generated=await play(note.state,'Слежу за тенями',{
    interpret:async()=>({intents:[{type:'shareNote'}]}),
    narrate:async()=>({atmosphere:'В переулке тихо.',dialogue:'',facts:[],suggestions:[]})
  });
  assert.equal(generated.state.hero.notes[0].shared,undefined);
  const shared=await play(generated.state,'Оставляю последнюю запись в семейном архиве');
  assert.ok(shared.state.hero.notes[0].shared);
  const next=move(shared.state,successor.id);
  assert.doesNotMatch(JSON.stringify(modelMemory(next.state,story,'адрес старой мельницы')),/адрес старой мельницы/);
  const read=await play(next.state,'Читаю семейный архив');
  assert.match(read.entry.results[0].text,/адрес старой мельницы/);
  const retired=move(read.state,opening.state.hero.id);
  assert.doesNotMatch(JSON.stringify(modelMemory(retired.state,[],'адрес старой мельницы')),/адрес старой мельницы/);
  const returned=move(retired.state,successor.id);
  const restored=await decodeSave(await encodeSave(returned.state,story));
  assert.match(JSON.stringify(restored.state.hero.knowledge),/адрес старой мельницы/);
});

test('writing a quoted archive command leaves the note private',async()=>{
  const {state}=await createCampaign({genre:'fantasy',seed:42,difficulty:'story',generations:true});
  const turn=await playTurn(state,'Пишу «Личная запись. Оставляю последнюю запись в семейном архиве.»');
  assert.equal(turn.state.hero.notes[0].shared,undefined);
  assert.ok(turn.entry.results.every(result=>result.type!=='shareNote'));
});

test('legacy history still supports the existing narrative recall contract',async()=>{
  const {state,entry}=await campaign();
  delete state.succession;
  const first=await playTurn(state,'Записываю следы на дороге',{history:[entry]});
  assert.match(JSON.stringify(modelMemory(first.state,[entry,first.entry],'следы на дороге')),/следы на дороге/);
});
