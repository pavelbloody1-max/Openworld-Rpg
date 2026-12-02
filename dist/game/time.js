import { clamp } from './util.js';
import { difficulties } from './catalog.js';

export const daysInYear=365;

const seasons=['Весна','Лето','Осень','Зима'];
export const dayOf = time => Math.floor(time/1440)+1;

export function clock(time) {
  const hour=Math.floor(time%1440/60);
  const mins=time%60;
  return {
    day:dayOf(time), season:seasons[Math.floor((dayOf(time)-1)/28)%4],
    label:hour>=6&&hour<11?'Утро':hour>=11&&hour<17?'День':hour>=17&&hour<22?'Вечер':'Ночь',
    hour:String(hour).padStart(2,'0')+':'+String(mins).padStart(2,'0')
  };
}

export function waiting(input,time,fallback=30) {
  if(/до утра|до рассвета/i.test(input)){
    const gap=(1440+360-time%1440)%1440;
    return gap||1440;
  }
  const hours=input.match(/(?:^|\s)(\d{1,3})\s*(?:час\p{L}*|ч(?=\s|$))/iu);
  if(hours)return clamp(Number(hours[1])*60,15,1440);
  return /час/i.test(input)?60:fallback;
}

export function passTime(state, minutes, energyCost = 0) {
  const from=state.time;
  state.time+=minutes;
  const hero=state.hero;
  const drain=difficulties[state.rules.difficulty].drain;
  hero.energy=clamp(hero.energy-energyCost,0,100);
  if(state.rules.enabled.includes('survival')&&drain){
    hero.hunger=clamp(hero.hunger+Math.floor(state.time*drain/30)-Math.floor(from*drain/30),0,100);
    hero.thirst=clamp(hero.thirst+Math.floor(state.time*drain/22)-Math.floor(from*drain/22),0,100);
    if(hero.hunger>=95||hero.thirst>=95)hero.hp=clamp(hero.hp-Math.min(24,Math.ceil(minutes/50)),0,100);
    hero.alive=hero.hp>0;
  }
  return from;
}
