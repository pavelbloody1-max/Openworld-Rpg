import assert from 'node:assert/strict';
import {execFile,execFileSync} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {createCampaign,playTurn} from './game/session.js';
import {encodeSave,decodeSave} from './game/save.js';
import {parseAction} from './game/rules.js';

const [cli,model]=process.argv.slice(2).map(p=>resolve(p));
assert.ok(cli&&model);
assert.equal(execFileSync('sha256sum',[model],{encoding:'utf8'}).split(' ')[0],
  'ab27b9bfa375a178d6cba48f3ad892b94b7739659dcc7aae8058ce0ffed6b328');
const work=mkdtempSync(join(tmpdir(),'iw-quest-advice-')), run=promisify(execFile);
try {
  const premise='У дальнего узла нужна новая дорога. Зашифрованный журнал спрятан; где именно, знает только герой.';
  const {state,entry}=await createCampaign({genre:'space',seed:42,authoredStart:true,
    description:premise,location:'Северный шлюз'});
  const npc=state.npcs.find(n=>n.location===state.hero.location);
  const input='Говорю с «'+npc.name+'»: Как продолжить это дело?';
  const base=await playTurn(state,input,{history:[entry]});
  assert.equal(base.entry.results[0].ok,true);
  assert.deepEqual(base.state.quests[0].evidence,[npc.id]);
  let calls=0, selected;
  const questAdvice=async(packet,{signal})=>{
    calls++;
    assert.deepEqual(packet,{task:'choose-quest-clue',options:['inspect','explore']});
    assert.doesNotMatch(JSON.stringify(packet),/журнал|герой|шлюз|Ида|npc-/iu);
    const p=join(work,'prompt'),g=join(work,'choice.gbnf');
    writeFileSync(g,'root ::= '+packet.options.map(x=>JSON.stringify(x)).join(' | ')+'\n');
    const system='Выбери только ID. Открытое дело: найти новую дорогу. inspect — осмотр текущего места, explore — поиск новой дороги. Не выполняй действие, только предложи его.';
    writeFileSync(p,'<|im_start|>system\n'+system+'<|im_end|>\n<|im_start|>user\n'+JSON.stringify(packet)+'<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n');
    const start=performance.now();
    const {stdout}=await run(cli,['-m',model,'-ngl','0','-t','4','-tb','4','-c','512','-n','16','--no-conversation',
      '--no-warmup','--no-display-prompt','--simple-io','--temp','0','--grammar-file',g,'-f',p],
      {encoding:'utf8',timeout:17500,maxBuffer:1024*1024,signal});
    selected=stdout.trim().replace(/ \[end of text\]$/u,'');
    console.log(JSON.stringify({checkpoint:'candidate',offered:packet.options,selected,hostMs:Math.round(performance.now()-start)}));
    return selected;
  };
  const actual=await playTurn(state,input,{history:[entry],questAdvice});
  assert.equal(calls,1);
  assert.equal(selected,'explore');
  assert.deepEqual(actual.state,base.state);
  assert.deepEqual({...actual.entry,suggestions:base.entry.suggestions},base.entry);
  assert.deepEqual([...actual.entry.suggestions].sort(),[...base.entry.suggestions].sort());
  assert.equal(parseAction(actual.state,actual.entry.suggestions[0])[0].type,'explore');
  assert.equal(actual.state.quests[0].status,'open');
  const log=[entry,actual.entry];
  const saved=await encodeSave(actual.state,log), restored=await decodeSave(saved);
  assert.equal(await encodeSave(restored.state,restored.history),saved);
  assert.equal(restored.state.world.description,premise);
  // This is a separate manual engine action, never invoked by a suggestion itself.
  const explored=await playTurn(restored.state,restored.history.at(-1).suggestions[0],{history:restored.history});
  assert.equal(explored.entry.results[0].ok,true);
  assert.ok(explored.entry.results[0].discovered);
  assert.equal(explored.state.quests[0].status,'resolved');
  assert.deepEqual(explored.state.quests[0].evidence,[npc.id,'explore']);
  await playTurn(explored.state,input,{history:[...restored.history,explored.entry],questAdvice});
  assert.equal(calls,1,'Closed local quest must not call the model again');
  console.log(JSON.stringify({checkpoint:'accepted',scope:'host-linux-not-android',calls,exactRulesState:true,
    exactSave:true,saveSha256:createHash('sha256').update(saved).digest('hex'),
    manualAction:'explore',questResolvedAfterManualAction:true}));
} finally {rmSync(work,{recursive:true,force:true});}
