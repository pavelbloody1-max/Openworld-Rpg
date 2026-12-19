import {execFile,execFileSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {promisify} from 'node:util';
import assert from 'node:assert/strict';
import {createCampaign,playTurn} from './game/session.js';
import {encodeSave,decodeSave} from './game/save.js';
const run=promisify(execFile);
const [cli,model]=process.argv.slice(2).map(p=>resolve(p));
assert.ok(cli&&model,'Usage: node consequence-host.mjs /path/llama-completion /path/pinned.gguf');
const digest=execFileSync('sha256sum',[model],{encoding:'utf8'}).split(' ')[0];
assert.equal(digest,'ab27b9bfa375a178d6cba48f3ad892b94b7739659dcc7aae8058ce0ffed6b328');
const work=mkdtempSync(join(tmpdir(),'iw-consequence-'));
const grammar=join(work,'form.gbnf');
const variants=['actor','effect'].flatMap(order=>['and','pause'].map(link=>JSON.stringify({order,link})));
writeFileSync(grammar,'root ::= '+variants.map(v=>JSON.stringify(v)).join(' | ')+'\n');
const cases=[
 {location:'Общие покои',description:'Мирный договор скрепили браком. Женщина-генерал опасается, что её считают заложницей.',action:s=>'Обещаю «'+s.npcs.find(n=>n.location===s.hero.location).name+'» оставить дверь незапертой',event:'promise-recorded'},
 {location:'Архив над рекой',description:'Ключ лежит на подоконнике. Герой выбирает следующий маршрут.',action:s=>'Иду в «'+s.locations.find(p=>p.id===s.locations.find(q=>q.id===s.hero.location).links[0]).name+'»',event:'travel-completed'}
];
try{
 for(const c of cases){
  const {state,entry}=await createCampaign({genre:'fantasy',seed:42,authoredStart:true,location:c.location,description:c.description});
  const input=c.action(state), history=[entry];
  const baseline=await playTurn(state,input,{history});
  let witness;
  const result=await playTurn(state,input,{history,consequenceBeatTimeoutMs:25000,consequenceBeat:async(plan,{signal})=>{
   assert.equal(plan.event,c.event);
   const payload=JSON.stringify(plan);
   assert.doesNotMatch(payload,/Ивар|поко|ключ|незаперт|тракт/iu);
   const file=join(work,'prompt');
   writeFileSync(file,'<|im_start|>system\nChoose how to phrase this confirmed event: actor or effect first; and or pause. JSON only.<|im_end|>\n<|im_start|>user\n'+payload+'<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n');
   const {stdout}=await run(cli,['-m',model,'-ngl','0','-t','4','-tb','4','-c','512','-n','40',
     '--no-conversation','--no-warmup','--no-display-prompt','--simple-io','--temp','0','--grammar-file',grammar,'-f',file],
     {encoding:'utf8',timeout:24000,maxBuffer:1024*1024,signal});
   const raw=stdout.trim().replace(/ \[end of text\]$/u,'');
   assert.ok(variants.includes(raw),raw);
   witness={plan,raw};
   return raw;
  }});
  assert.equal(result.entry.engine,'model',JSON.stringify(witness));
  assert.deepEqual(result.state,baseline.state);
  assert.deepEqual({...result.entry,engine:baseline.entry.engine,flavor:baseline.entry.flavor},baseline.entry);
  const bytes=await encodeSave(result.state,[entry,result.entry]);
  const restored=await decodeSave(bytes);
  assert.equal(await encodeSave(restored.state,restored.history),bytes);
  console.log(JSON.stringify({event:c.event,...witness,flavor:result.entry.flavor,exactRoundTrip:true}));
 }
}finally{rmSync(work,{recursive:true,force:true});}
