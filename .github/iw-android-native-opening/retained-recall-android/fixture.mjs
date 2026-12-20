import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {createCampaign,playTurn} from './game/session.js';
import {encodeSave,decodeSave} from './game/save.js';
const out=process.argv[2], secret='НЕФРИТ-941';
const all=[];
for(const known of [true,false]){
 let chosen;
 for(let seed=42;seed<62&&!chosen;seed++){
  const name=known?'Память Миры':'Разговор с Марой';
  let {state,entry}=await createCampaign({genre:'fantasy',seed,authoredStart:true,name,location:'Общие покои',
    description:'Договор скрепили браком. Генерал насторожена.'},null,{openingResident:()=>({name:'Мира Ларен'})});
  const history=[entry];
  async function act(action){
   const next=await playTurn(state,action,{history});
   state=next.state;history.push(next.entry);return next.entry.results[0].ok;
  }
  if(!await act('Говорю с «Мира Ларен»: Пароль: '+secret+'.'))continue;
  const revision=state.revision;
  let accepted=0;
  for(let i=0;i<10&&accepted<7;i++)accepted+=Number(await act('Говорю с «Мира Ларен»: Как идут переговоры?'));
  const mira=state.npcs.find(n=>n.name==='Мира Ларен');
  if(accepted!==7||!mira.memories.some(x=>x.text.includes(secret))||mira.memories.slice(-6).some(x=>x.text.includes(secret)))continue;
  if(!known&&!await act('Иду в «Старый тракт»'))continue;
  const npc=state.npcs.find(n=>n.name===(known?'Мира Ларен':'Мара Рун'));
  assert.ok(npc&&!(!known&&npc.memories.some(x=>x.text.includes(secret))));
  if(state.hero.location!==npc.location)continue;
  const action='Говорю с «'+npc.name+'»: Напомни, какой пароль я тебе назвал?';
  const save=await encodeSave(state,history), cold=await decodeSave(save);
  const next=await playTurn(cold.state,action,{history:cold.history});
  if(!next.entry.results[0].ok||next.entry.results[0].npc!==npc.id)continue;
  assert.equal(next.entry.flavor.includes(secret),known);
  const nameOnDisk='infinite-worlds-'+state.id.slice(0,8)+'-turn-'+state.revision+'.json';
  await writeFile(join(out,nameOnDisk),save);
  chosen={known,name,nameOnDisk,seed,privateAt:revision,priorRevision:state.revision,npcId:npc.id,action,
    flavor:next.entry.flavor,sha:createHash('sha256').update(save).digest('hex')};
 }
 assert.ok(chosen,'no deterministic authored world fixture');
 all.push(chosen);
}
await writeFile(join(out,'fixtures.json'),JSON.stringify(all)+'\n');
console.log(JSON.stringify({fixtureRows:all.map(({known,priorRevision,seed})=>({known,priorRevision,seed})),oldMemoryOutsideWindow:true}));
