import assert from 'node:assert/strict';
import {execFile,execFileSync} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {createCampaign,playTurn} from './game/session.js';
import {encodeSave,decodeSave} from './game/save.js';
import {createScopedAdvice} from './game/scoped-advice.js';

const [cli,model]=process.argv.slice(2).map(p=>resolve(p));
assert.ok(cli&&model);
assert.equal(execFileSync('sha256sum',[model],{encoding:'utf8'}).split(' ')[0],
  'ab27b9bfa375a178d6cba48f3ad892b94b7739659dcc7aae8058ce0ffed6b328');
const work=mkdtempSync(join(tmpdir(),'iw-advice-')), run=promisify(execFile);
const cases=[
 {fact:'replacement-ready',publicNote:'В мастерской есть запасная линза.',want:'replace',label:/заменить линзу запасной из мастерской/u},
 {fact:'optician-present',publicNote:'На месте есть оптик, запасной линзы в мастерской нет.',want:'ask-optician',label:/позвать оптика/u}
];
try {
 for(const [i,{fact,publicNote,want,label}] of cases.entries()){
   const premise='Обсерватория закрыта до ремонта. '+publicNote+' Старый журнал в тайнике за картой; знает только герой.';
   const {state,entry}=await createCampaign({genre:'fantasy',seed:42,authoredStart:true,
     name:'Обсерватория на холме',description:premise,location:'Северная башня'});
   const npc=state.npcs.find(n=>n.location===state.hero.location);
   const history=[entry], input='Говорю с «'+npc.name+'»: Что ты думаешь о ремонте линзы?';
   const baseline=await playTurn(state,input,{history});
   assert.equal(baseline.entry.results[0].ok,true);
   assert.equal(baseline.entry.results[0].npc,npc.id);
   let count=0, selected;
   const npcReply=createScopedAdvice({issue:'broken-observatory-lens',publicRepairs:[fact]},async(packet,{signal})=>{
     count++;
     assert.deepEqual(packet.options.map(x=>x.id),['inspect',want]);
     assert.doesNotMatch(JSON.stringify(packet),/журнал|тайник|картой|Ивар|Северная башня/iu);
     // Reverse prompt and grammar ordering for the second case.
     const options=i?[...packet.options].reverse():packet.options;
     const p=join(work,'prompt'),g=join(work,'out.gbnf');
     writeFileSync(g,'root ::= '+options.map(x=>JSON.stringify(x.id)).join(' | ')+'\n');
     const system='Трещина уже обнаружена. Выбери из предложенных вариантов конкретный шаг к ремонту до открытия, а не повторный осмотр. Верни только ID.';
     writeFileSync(p,'<|im_start|>system\n'+system+'<|im_end|>\n<|im_start|>user\n'+JSON.stringify({task:packet.task,options})+'<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n');
     const start=performance.now();
     const {stdout}=await run(cli,['-m',model,'-ngl','0','-t','4','-tb','4','-c','512','-n','16','--no-conversation',
       '--no-warmup','--no-display-prompt','--simple-io','--temp','0','--grammar-file',g,'-f',p],
       {encoding:'utf8',timeout:35000,maxBuffer:1024*1024,signal});
     selected=stdout.trim().replace(/ \[end of text\]$/u,'');
     console.log(JSON.stringify({checkpoint:'candidate',fact,offered:options.map(x=>x.id),selected,hostMs:Math.round(performance.now()-start)}));
     return selected;
   });
   assert.equal(typeof npcReply,'function');
   const actual=await playTurn(state,input,{history,npcReply});
   assert.equal(count,1);
   assert.deepEqual(actual.state,baseline.state);
   assert.deepEqual({...actual.entry,engine:baseline.entry.engine,flavor:baseline.entry.flavor},baseline.entry);
   assert.equal(selected,want,'Model must choose a useful and available repair path');
   assert.equal(actual.entry.engine,'model');
   assert.match(actual.entry.flavor,label);
   assert.match(actual.entry.flavor,/до открытия/u);
   const saved=await encodeSave(actual.state,[...history,actual.entry]);
   const restored=await decodeSave(saved);
   assert.equal(await encodeSave(restored.state,restored.history),saved);
   assert.equal(restored.state.world.description,premise);
   console.log(JSON.stringify({checkpoint:'accepted',scope:'host-linux-not-android',fact,exactRulesState:true,exactSave:true,
     saveSha256:createHash('sha256').update(saved).digest('hex'),opinion:restored.history.at(-1).flavor}));
 }
} finally {rmSync(work,{recursive:true,force:true});}
