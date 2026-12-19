import {execFile,execFileSync} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';
import {createCampaign,playTurn} from './game/session.js';
import {encodeSave,decodeSave} from './game/save.js';
const run=promisify(execFile), [cli,model]=process.argv.slice(2).map(p=>resolve(p));
assert.ok(cli&&model);
assert.equal(execFileSync('sha256sum',[model],{encoding:'utf8'}).split(' ')[0],
  'ab27b9bfa375a178d6cba48f3ad892b94b7739659dcc7aae8058ce0ffed6b328');
const work=mkdtempSync(join(tmpdir(),'iw-dialogue-'));
async function heard(state,history,npc,theme){
 const input='Говорю с «'+npc.name+'»: Сегодня я здесь ненадолго.';
 for(let i=0;i<4;i++){
  const baseline=await playTurn(state,input,{history});
  if(!baseline.entry.results[0].ok){
   state=baseline.state;history.push(baseline.entry);
   continue;
  }
  let witness, calls=0;
  const actual=await playTurn(state,input,{history,followupTimeoutMs:25000,followup:async(plan,{signal})=>{
   calls++;
   assert.equal(theme,'promise-recall','The plain fallback must not call a model');
   const expectedTopics=['local-news','promise-recall'];
   assert.deepEqual(plan,{event:'accepted-dialogue',topics:expectedTopics});
   const spec=JSON.stringify(plan);
   assert.doesNotMatch(spec,/Ивар|Мара|письмо|дверь|ненадолго/iu);
   const p=join(work,'prompt'),g=join(work,'topic.gbnf');
   writeFileSync(g,'root ::= '+plan.topics.map(x=>JSON.stringify(x)).join(' | ')+'\n');
   writeFileSync(p,'<|im_start|>system\nSelect one next dialogue topic. Prefer a confirmed shared promise, otherwise ask for local news. Output exactly the topic ID.<|im_end|>\n<|im_start|>user\n'+spec+'<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n');
   const now=performance.now();
   const {stdout}=await run(cli,['-m',model,'-ngl','0','-t','4','-tb','4','-c','512','-n','16','--no-conversation',
     '--no-warmup','--no-display-prompt','--simple-io','--temp','0','--grammar-file',g,'-f',p],
     {encoding:'utf8',timeout:24000,maxBuffer:1024*1024,signal});
   const choice=stdout.trim().replace(/ \[end of text\]$/u,'');
   witness={theme,plan,choice,hostMs:Math.round(performance.now()-now)};
   console.log(JSON.stringify(witness));
   return choice;
  }});
  if(theme==='promise-recall')assert.equal(witness?.choice,theme,JSON.stringify(witness));
  assert.equal(calls,theme==='promise-recall'?1:0);
  assert.deepEqual(actual.state,baseline.state);
  assert.deepEqual({...actual.entry,suggestions:baseline.entry.suggestions},baseline.entry);
  const desired=theme==='promise-recall'?'Напомни, что я тебе обещал.':'Что нового в этих местах?';
  assert.equal(actual.entry.suggestions[2],'Говорю с «'+npc.name+'»: '+desired);
  const encoded=await encodeSave(actual.state,[...history,actual.entry]);
  const restored=await decodeSave(encoded);
  assert.equal(await encodeSave(restored.state,restored.history),encoded);
  const manual=await playTurn(restored.state,actual.entry.suggestions[2],{history:restored.history});
  assert.equal(manual.entry.results[0].npc,npc.id);
  console.log(JSON.stringify({theme,modelCalls:calls,recipient:npc.id,rendered:actual.entry.suggestions[2],exactRoundTrip:true,manualTarget:manual.entry.results[0].npc}));
  return {state:actual.state,history:[...history,actual.entry]};
 }
 throw Error('Fixture had no accepted conversation');
}
try{
 const {state,entry}=await createCampaign({genre:'fantasy',seed:42,authoredStart:true,location:'Общие покои',
   description:'Мирный договор скрепили браком. Письмо известно только герою.'});
 const recipient=state.npcs.find(n=>n.location===state.hero.location);
 const other=state.npcs.find(n=>n.id!==recipient.id);
 const taught=await playTurn(state,'Обещаю «'+recipient.name+'» оставить дверь незапертой',{history:[entry]});
 assert.equal(taught.entry.results[0].ok,true);
 const dialog=await heard(taught.state,[entry,taught.entry],recipient,'promise-recall');
 const place=state.locations.find(p=>p.id===other.location);
 const moved=await playTurn(dialog.state,'Иду в «'+place.name+'»',{history:dialog.history});
 assert.equal(moved.state.hero.location,place.id);
 await heard(moved.state,[...dialog.history,moved.entry],other,'local-news');
}finally{rmSync(work,{recursive:true,force:true});}
