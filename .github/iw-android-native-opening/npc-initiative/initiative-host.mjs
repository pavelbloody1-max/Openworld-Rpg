import assert from 'node:assert/strict';
import {execFile,execFileSync} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {createCampaign,playTurn} from './game/session.js';
import {encodeSave,decodeSave} from './game/save.js';

const [cli,model]=process.argv.slice(2).map(p=>resolve(p));
assert.ok(cli&&model);
assert.equal(execFileSync('sha256sum',[model],{encoding:'utf8'}).split(' ')[0],
  'ab27b9bfa375a178d6cba48f3ad892b94b7739659dcc7aae8058ce0ffed6b328');
const work=mkdtempSync(join(tmpdir(),'iw-npc-initiative-')), run=promisify(execFile);
const premise='Мирный договор скрепили браком. Утром генерал в общих покоях насторожена. О тайнике знает только герой.';
const line='Мира Ларен спрашивает: «Ваше обещание ещё в силе?»';
try {
  let calls=0, selected=null, hostMs;
  const npcInitiative=async(packet,{signal})=>{
    calls++;
    assert.deepEqual(packet,{event:'npc-initiative',options:['quiet','ask-promise']});
    const p=join(work,'prompt'),g=join(work,'choice.gbnf');
    writeFileSync(g,'root ::= '+packet.options.map(x=>JSON.stringify(x)).join(' | ')+'\n');
    const system='Choose one ID for the non-player character. An unresolved promise was made directly to this character, in private. The speaker and the promise are verified by the game. The hero is waiting, has not spoken, and chooses their own replies. quiet: let the moment pass. ask-promise: the character cautiously checks whether the promise still stands. Do not write dialogue or facts. Output only an ID.';
    writeFileSync(p,'<|im_start|>system\n'+system+'<|im_end|>\n<|im_start|>user\n'+JSON.stringify(packet)+'<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n');
    const start=performance.now();
    const {stdout}=await run(cli,['-m',model,'-ngl','0','-t','4','-tb','4','-c','512','-n','16','--no-conversation',
      '--no-warmup','--no-display-prompt','--simple-io','--temp','0','--grammar-file',g,'-f',p],
      {encoding:'utf8',timeout:17500,maxBuffer:1024*1024,signal});
    selected=stdout.trim().replace(/ \[end of text\]$/u,'');
    hostMs=Math.round(performance.now()-start);
    console.log(JSON.stringify({checkpoint:'candidate',offered:packet.options,selected,hostMs}));
    return selected;
  };
  for (const heard of [false,true]) {
    const {state,entry}=await createCampaign({genre:'fantasy',seed:42,authoredStart:true,
      location:'Общие покои',description:premise},null,{openingResident:()=>({name:'Мира Ларен'})});
    const npc=state.npcs.find(n=>n.name==='Мира Ларен'&&n.location===state.hero.location);
    assert.ok(npc);
    const start=await playTurn(state,heard?'Обещаю «Мира Ларен» оставить дверь незапертой':'Осматриваюсь',{history:[entry]});
    assert.equal(start.entry.results[0].ok,true);
    const cold=await decodeSave(await encodeSave(start.state,[entry,start.entry]));
    assert.equal(cold.state.world.description,premise);
    assert.equal(cold.state.npcs.find(n=>n.id===npc.id).memories.some(m=>m.text.startsWith('Обещание: ')&&m.actorId===cold.state.hero.id),heard);
    const input='Жду';
    const base=await playTurn(cold.state,input,{history:cold.history});
    const actual=await playTurn(cold.state,input,{history:cold.history,npcInitiative,npcInitiativeTimeoutMs:20000});
    assert.equal(calls,heard?1:0);
    if(heard)assert.ok(['quiet','ask-promise'].includes(selected),'Actual local model must produce one allowed ID');
    const volunteered=heard&&selected==='ask-promise';
    assert.deepEqual(actual.state,base.state);
    assert.deepEqual(actual.entry,{...base.entry,flavor:volunteered?line:'',engine:volunteered?'model':'rules'});
    const saved=await encodeSave(actual.state,[...cold.history,actual.entry]), restored=await decodeSave(saved);
    assert.equal(await encodeSave(restored.state,restored.history),saved);
    console.log(JSON.stringify({checkpoint:heard?'heard':'unaware',scope:'host-linux-not-android',calls,
      outcome:volunteered?'grounded-initiative':heard?'selected-silence':'unaware-no-model',
      exactRulesState:true,exactCold:true,saveSha256:createHash('sha256').update(saved).digest('hex')}));
  }
} finally {rmSync(work,{recursive:true,force:true});}
