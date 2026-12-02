import { clamp } from './util.js';

export function changeRelation(npc, amount) {
  npc.relation=clamp(npc.relation+amount,-100,100);
  npc.reputation.hero=npc.relation;
  npc.emotion=npc.relation>=25?'доверие':npc.relation<=-20?'враждебность':npc.mood;
  return npc.relation;
}

export const relationLabel = value => value>=40?'Союзник':value>=12?'Расположен':value<=-25?'Враждебен':value<0?'Насторожен':'Нейтрален';
