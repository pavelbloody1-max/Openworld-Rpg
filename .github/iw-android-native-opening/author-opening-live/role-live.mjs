import assert from 'node:assert/strict';
import {execFile,execFileSync} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {createCampaign,playTurn} from './game/session.js';
import {encodeSave,decodeSave} from './game/save.js';
const action='Говорю с «Мира Ларен»: Что ты думаешь об открытии городской ярмарки после бури?';
export async function witness(respond){
 const pairs=[];
 for(const authored of [true,false]){
   const description=(authored?'Персонаж: Мира Ларен | генерал\n':'')+'После бури обсуждают открытие городской ярмарки. Неизвестная собеседнику запись: ЖЕМЧУГ-931.';
   const {state,entry}=await createCampaign({genre:'fantasy',seed:43,location:'Городская площадь',authoredStart:true,
      description,generations:true},null,authored?{}:{openingResident:()=>({name:'Мира Ларен'})});
   const cold=await decodeSave(await encodeSave(state,[entry]));
   assert.deepEqual(cold.state,state);
   let count=0,line,role,heard;
   const player=await playTurn(cold.state,action,{history:cold.history,npcReply:async packet=>{
     count++;role=packet.speaker.role;heard=packet.heard;
     assert.deepEqual(Object.keys(packet).sort(),['heard','speaker']);
     assert.deepEqual(Object.keys(packet.speaker).sort(),['goal','role']);
     assert.equal(role,authored?'генерал':'merchant');
     if(authored)assert.equal(packet.speaker.goal,'Учитывать безопасность жителей.');
     assert.doesNotMatch(JSON.stringify(packet),/ЖЕМЧУГ|931|Мира Ларен/u);
     line=await respond(packet);
     return {kind:'opinion',reply:line};
   }});
   const rules=await playTurn(cold.state,action,{history:cold.history});
   assert.equal(count,1);
   assert.equal(player.entry.action,action);
   assert.equal(player.entry.results[0].npc,'npc-0');
   assert.deepEqual(player.state,rules.state);
   assert.deepEqual(player.entry.results,rules.entry.results);
   assert.deepEqual(player.entry.events,rules.entry.events);
   const reloaded=await decodeSave(await encodeSave(player.state,[entry,player.entry]));
   assert.deepEqual(reloaded.state,player.state);
   assert.deepEqual(reloaded.history,[entry,player.entry]);
   pairs.push({role,heard,line,accepted:player.entry.engine==='model',visible:player.entry.flavor,revision:reloaded.state.revision});
 }
 assert.equal(pairs[0].heard,pairs[1].heard);
 return pairs;
}
export function check(pairs){
 const [general,merchant]=pairs;
 assert.ok(general.accepted&&merchant.accepted,'engine rejected at least one opinion');
 assert.ok(general.visible&&merchant.visible,'no visible rendered replies');
 assert.notEqual(general.line,merchant.line,'no observable difference between roles');
 assert.match(general.line,/безопас|защит|жител|пострадав|риск|охран/u,'general reply did not prioritize public safety');
 assert.match(merchant.line,/торг|постав|товар|выруч|купц|покупат|доход|спрос/u,'merchant reply did not prioritize commerce');
}
if(process.argv[2]==='--mock'){
 const pairs=await witness(packet=>packet.speaker.role==='генерал'
     ?'Безопасность жителей важнее спешки с открытием.':'Ярмарка поможет торговле и восстановит поставки.');
 const generic='Я считаю, что открытие городской ярмарки после бури может быть полезным для восстановления экономики и социального духа.';
 assert.throws(()=>check([{...pairs[0],line:generic},pairs[1]]),/did not prioritize public safety/u);
 check(pairs); console.log(JSON.stringify({mode:'mock',pairs,capturedWeakReplyStillFails:true}));
}else{
 const run=promisify(execFile),[cli,model]=process.argv.slice(2).map(p=>resolve(p));
 assert.ok(cli&&model);
 assert.equal(execFileSync('sha256sum',[model],{encoding:'utf8'}).split(' ')[0],
   'ab27b9bfa375a178d6cba48f3ad892b94b7739659dcc7aae8058ce0ffed6b328');
 const work=mkdtempSync(join(tmpdir(),'iw-role-opinion-'));
 try{
   const pairs=await witness(async packet=>{
     const prompt=join(work,'prompt');
     const sys='Ответь на услышанный вопрос от лица собеседника с учётом его роли. Дай одно короткое законченное предложение по-русски. Не добавляй событий, не принимай решения за героя и не придумывай неизвестных фактов. Пиши только реплику.';
     writeFileSync(prompt,'<|im_start|>system\n'+sys+'<|im_end|>\n<|im_start|>user\n'+JSON.stringify(packet)+'<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n');
     const start=performance.now();
     const {stdout}=await run(cli,['-m',model,'-ngl','0','-t','4','-tb','4','-c','768','-n','52','--no-conversation',
       '--no-warmup','--no-display-prompt','--simple-io','--temp','0','-f',prompt],{encoding:'utf8',timeout:33000,maxBuffer:1024*1024});
     const line=stdout.trim().replace(/\s*\[end of text\]$/u,'');
     console.log(JSON.stringify({checkpoint:'actual-model',role:packet.speaker.role,ms:Math.round(performance.now()-start),line}));
     return line;
   });
   console.log(JSON.stringify({checkpoint:'applied-and-reopened',pairs}));
   check(pairs);
   console.log(JSON.stringify({actualModel:true,sameQuestion:true,scopedContext:true,exactRulesState:true,cold:true,distinctRoles:true}));
 }finally{rmSync(work,{recursive:true,force:true});}
}
