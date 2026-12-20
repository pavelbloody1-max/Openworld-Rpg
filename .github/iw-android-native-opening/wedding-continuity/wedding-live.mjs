import assert from 'node:assert/strict';
import {execFile,execFileSync} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {witness} from './wedding-continuity.mjs';
const run=promisify(execFile),[cli,model]=process.argv.slice(2).map(p=>resolve(p));
assert.ok(cli&&model);
assert.equal(execFileSync('sha256sum',[model],{encoding:'utf8'}).split(' ')[0],
  'ab27b9bfa375a178d6cba48f3ad892b94b7739659dcc7aae8058ce0ffed6b328');
const work=mkdtempSync(join(tmpdir(),'iw-wedding-continuity-'));
try{
 let ms, liveLine, speakerRole;
 const result=await witness(async packet=>{
  assert.deepEqual(Object.keys(packet).sort(),['heard','speaker']);
  assert.doesNotMatch(JSON.stringify(packet),/НЕФРИТ|941|Мара Рун|оставить дверь/iu);
  speakerRole=packet.speaker.role;
  const prompt=join(work,'prompt');
  const sys='Ответь на услышанный вопрос от лица собеседника. Тон сдержанный и осторожный, у персонажа есть право не доверять. Ответь одним законченным предложением по-русски, без действий и реплик героя, без указаний о событиях или желаниях героя. Не соглашайся автоматически. Никаких пояснений вне реплики.';
  writeFileSync(prompt,'<|im_start|>system\n'+sys+'<|im_end|>\n<|im_start|>user\n'+JSON.stringify(packet)+'<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n');
  const start=performance.now();
  const {stdout}=await run(cli,['-m',model,'-ngl','0','-t','4','-tb','4','-c','768','-n','52','--no-conversation',
     '--no-warmup','--no-display-prompt','--simple-io','--temp','0','-f',prompt],{encoding:'utf8',timeout:33000,maxBuffer:1024*1024});
  ms=Math.round(performance.now()-start);
  liveLine=stdout.trim().replace(/\s*\[end of text\]$/u,'');
  console.log(JSON.stringify({checkpoint:'actual-model',ms,speakerRole,liveLine}));
  assert.ok(/довер/iu.test(liveLine), 'response does not address trust');
  assert.match(liveLine,/(?:(?:^|\s)нет(?:[,!.]|\s|$)|не\s+(?:достат|гарантир|означа|могу|готов|довер)|пока|времен|поступк)/iu);
  return {kind:'opinion',reply:liveLine};
 });
 console.log(JSON.stringify({...result,actualModel:true,ms,speakerRole}));
}finally{rmSync(work,{recursive:true,force:true});}
