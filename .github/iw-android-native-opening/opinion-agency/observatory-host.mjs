import assert from 'node:assert/strict';
import {execFile,execFileSync} from 'node:child_process';
import {promisify} from 'node:util';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {createCampaign,playTurn} from './game/session.js';
import {encodeSave,decodeSave} from './game/save.js';
const [cli,model,header]=process.argv.slice(2).map(p=>resolve(p));
assert.ok(cli&&model&&header);
assert.equal(execFileSync('sha256sum',[model],{encoding:'utf8'}).split(' ')[0],
  'ab27b9bfa375a178d6cba48f3ad892b94b7739659dcc7aae8058ce0ffed6b328');
const source=readFileSync(header,'utf8');
const system=source.match(/:"(Ты NPC\.[^"\n]+)";/u)?.[1];
const grammar=source.match(/GBNF":R"GBNF\((root ::= [^\n]+)\n\)GBNF";/u)?.[1];
assert.ok(system&&grammar,'Extract the exact current Android opinion instruction and grammar');
const work=mkdtempSync(join(tmpdir(),'iw-observatory-'));
const run=promisify(execFile);
try {
  const premise='Обсерватория закрыта из-за трещины в линзе. Запасную линзу спрятали в шкафу за картой; это известно только герою.';
  const location='Северная башня';
  const {state,entry}=await createCampaign({genre:'fantasy',seed:42,name:'Обсерватория на холме',
    authoredStart:true,description:premise,location});
  const npc=state.npcs.find(n=>n.location===state.hero.location);
  const history=[entry];
  const action='Говорю с «'+npc.name+'»: Что ты думаешь о ремонте треснувшей линзы, если открывать обсерваторию до ремонта запрещено?';
  const baseline=await playTurn(state,action,{history});
  assert.equal(baseline.entry.results[0].npc,npc.id);
  assert.equal(baseline.entry.results[0].ok,true);
  let calls=0,raw;
  const live=await playTurn(state,action,{history,npcReply:async(payload,{signal})=>{
    calls++;
    assert.deepEqual(Object.keys(payload).sort(),['heard','speaker']);
    assert.match(payload.heard,/ремонте треснувшей линзы/u);
    assert.match(payload.heard,/до ремонта запрещено/u);
    assert.doesNotMatch(JSON.stringify(payload),/шкаф|картой|запасную|Северная башня/iu);
    const p=join(work,'prompt'),g=join(work,'opinion.gbnf');
    writeFileSync(g,grammar+'\n');
    writeFileSync(p,'<|im_start|>system\n'+system+'<|im_end|>\n<|im_start|>user\n'+JSON.stringify(payload)+'<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n');
    const start=performance.now();
    const {stdout}=await run(cli,['-m',model,'-ngl','0','-t','4','-tb','4','-c','512','-n','64','--no-conversation',
      '--no-warmup','--no-display-prompt','--simple-io','--temp','0','--grammar-file',g,'-f',p],
      {encoding:'utf8',timeout:45000,maxBuffer:1024*1024,signal});
    raw=stdout.trim().replace(/ \[end of text\]$/u,'');
    console.log(JSON.stringify({checkpoint:'candidate',npc:npc.id,raw,hostMs:Math.round(performance.now()-start)}));
    return JSON.parse(raw);
  }});
  assert.equal(calls,1);
  assert.deepEqual(live.state,baseline.state);
  assert.deepEqual(live.entry.results,baseline.entry.results);
  const save=await encodeSave(live.state,[entry,live.entry]);
  const reopened=await decodeSave(save);
  assert.equal(await encodeSave(reopened.state,reopened.history),save);
  assert.equal(reopened.state.world.description,premise);
  assert.equal(live.entry.engine,'model',JSON.stringify({raw,notice:live.entry.notice}));
  assert.match(live.entry.flavor,/линз|ст[её]кл/iu);
  const opinion=JSON.parse(raw).reply;
  const repair=/(?:замен|ремонт|почин|исправ|восстанов)/iu;
  assert.match(opinion,repair);
  // A vocabulary match alone can be green for the opposite of the player's condition.
  assert.doesNotMatch(opinion,/(?:отлож|перенес|перенос|подожд|повремен)[^.!?]{0,60}(?:открыти|откроет)|после открыти[^.!?]{0,40}(?:замен|ремонт|почин|исправ|восстанов)|откры[^.!?]{0,36}(?:без ремонта|до ремонта)/iu);
  assert.match(opinion,/(?:сначала|сперва)[^.!?]{0,48}(?:замен|ремонт|почин|исправ|восстанов)|(?:замен|ремонт|почин|исправ|восстанов)[^.!?]{0,48}(?:перед открыти|до открыти)|откры[^.!?]{0,36}(?:только после|после)[^.!?]{0,22}(?:замен|ремонт|почин|исправ|восстанов)/iu);
  assert.doesNotMatch(live.entry.flavor,/шкаф|картой|спрят/iu);
  assert.equal(reopened.history.at(-1).flavor,live.entry.flavor);
  console.log(JSON.stringify({checkpoint:'accepted',scope:'host-linux-not-android',calls,exactRulesState:true,
    exactSave:true,sha256:createHash('sha256').update(save).digest('hex'),opinion:live.entry.flavor}));
} finally {rmSync(work,{recursive:true,force:true});}
