import { itemInfo } from './catalog.js';
import { changeItem } from './character.js';
import { clamp } from './util.js';

export function unitPrice(state, location, item) {
  return Math.max(1,Math.round(itemInfo(state,item).price * clamp(1+(5-location.supply)*0.1,0.65,1.8)));
}

export function trade(state, npc, intent, location) {
  const hero=state.hero;
  const {item, offer, quantity = 1, mode = 'buy'}=intent;
  if(!itemInfo(state,item))return {ok:false,text:'Уточните, какой предмет вы хотите получить или продать.'};
  if(npc.role!=='merchant')return {ok:false,text:npc.name+' сейчас не ведёт торговлю.'};
  if(npc.relation<=-25)return {ok:false,text:npc.name+' отказывается заключать сделку.'};
  const source=mode==='sell'?hero:npc;
  const receiver=mode==='sell'?npc:hero;
  const name=itemInfo(state,item).name;
  if((source.inventory[item]??0)<quantity)return {ok:false,text:'Для сделки не хватает нужного предмета: '+name+'.'};
  if(mode==='barter'){
    if(!itemInfo(state,offer)||offer===item||!hero.inventory[offer])return {ok:false,text:'У героя нет подходящего предмета для обмена.'};
    if(unitPrice(state,location,offer)*1.25<unitPrice(state,location,item)*quantity)
      return {ok:false,text:'Торговец просит более ценное предложение.'};
    changeItem(hero,offer,-1); changeItem(npc,offer,1);
    changeItem(npc,item,-quantity); changeItem(hero,item,quantity);
    return {ok:true,text:'Обмен состоялся. Отдано: '+itemInfo(state,offer).name+'. Получено: '+name+' × '+quantity+'.'};
  }
  const cost=(mode==='sell'?Math.ceil(unitPrice(state,location,item)*0.6):unitPrice(state,location,item))*quantity;
  if(receiver.money<cost)return {ok:false,text:'Для сделки не хватает монет ('+cost+').'};
  receiver.money-=cost; source.money+=cost;
  changeItem(source,item,-quantity); changeItem(receiver,item,quantity);
  return {ok:true,text:(mode==='sell'?'Продано: ':'Куплено: ')+name+' × '+quantity+' за '+cost+' мон.'};
}

export function dailyEconomy(state, emit, place, shock) {
  if(!state.rules.enabled.includes('economy'))return;
  place.supply=clamp(place.supply+(shock?-2:1),0,10);
  const merchant=state.npcs.find(npc=>npc.id!==state.hero.id&&npc.role==='merchant'&&npc.alive);
  if(!shock&&merchant&&merchant.location===place.id){
    for(const id of ['food','water']) if((merchant.inventory[id]??0)<22)changeItem(merchant,id,1);
  }
  emit('economy',place.name+(shock?': задержка поставок сократила запасы.':': караван пополнил местные запасы.'),place.id);
}
