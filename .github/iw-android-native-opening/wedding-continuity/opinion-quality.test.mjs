import test from 'node:test';
import assert from 'node:assert/strict';
import {checkOpinion} from './opinion-quality.mjs';
import {witness} from './wedding-continuity.mjs';
// Exact local-Qwen observation from Linux Actions 50660286121.
const actual='Мирный договор не гарантирует верности, но я не могу отказаться от возможностей сотрудничества.';
test('recorded live opinion survives the unchanged ordinary game guard',async()=>{
 const result=await witness(packet=>{
  assert.doesNotMatch(JSON.stringify(packet),/НЕФРИТ|941|Мара Рун|оставить дверь/iu);
  checkOpinion(actual);
  return {kind:'opinion',reply:actual};
 });
 assert.ok(result.modelLine.includes(actual));
 assert.equal(result.privateRecall,true);
 assert.equal(result.unawareNoModel,true);
 assert.equal(result.exactRulesState,true);
});
test('unrelated caution or automatic agreement is not a positive quality witness',()=>{
 assert.throws(()=>checkOpinion('Пока в коридоре тихо.'),/does not address trust/);
 assert.throws(()=>checkOpinion('Конечно, мирного договора достаточно, я полностью доверяю вам.'),/cautious stance/);
 assert.doesNotThrow(()=>checkOpinion('Чтобы доверять, нужны поступки.'));
});
