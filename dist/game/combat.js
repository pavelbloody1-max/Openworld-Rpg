import { clamp, random } from './util.js';
import { beginCondition } from './health.js';
import { meet } from './npc.js';

export function combat(state, npc, success, emit) {
  const hero=state.hero;
  const protection=hero.equipment.includes('gear')?5:0;
  if(!success){
    const loss=Math.max(2,7+Math.floor(random(state)*11)-protection);
    hero.hp=clamp(hero.hp-loss,0,100);
    hero.alive=hero.hp>0;
    if(loss>=10)beginCondition(state,'injury','Сильный ответный удар.',emit);
    meet(npc,state,'Герой напал и получил отпор.',-16);
    return {ok:false,text:npc.name+' отбивает удар. Здоровье −'+loss+'.'};
  }
  const damage=9+hero.skills.might*3+(hero.equipment.includes('tool')?5:0);
  npc.hp=clamp(npc.hp-damage,0,100);
  npc.alive=npc.hp>0;
  meet(npc,state,'Герой нанёс удар.',-28);
  return {ok:true,text:npc.alive?npc.name+' ранен.':npc.name+' погиб.',death:!npc.alive};
}
