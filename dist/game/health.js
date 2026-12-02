import { clamp } from './util.js';

export const exposureLimit=180;
export const conditions={
  injury:{label:'Травма',recovery:960,medicine:480,detail:'Дольше идти, труднее выполнять силовые действия.'},
  fever:{label:'Лихорадка',recovery:1440,medicine:720,detail:'Ниже шансы на проверки и слабее восстановление сил.'}
};

export const newHealth=()=>({exposure:0,conditions:{}});

export function activeConditions(hero) {
  return Object.entries(hero.health?.conditions??{}).map(([id,{since,remaining}])=>({id,...conditions[id],since,remaining}));
}

export function travelBurden(hero) {
  return hero.health?.conditions.injury?{minutes:18,energy:4}:{minutes:0,energy:0};
}

export function checkPenalty(hero, skill) {
  const active=hero.health?.conditions;
  return (active?.fever?10:0)+(active?.injury&&skill==='might'?12:0);
}

export function beginCondition(state, id, reason, emit) {
  if(!state.hero.alive)return;
  const health=state.hero.health??=newHealth();
  if(health.conditions[id])return;
  health.conditions[id]={since:state.time,remaining:conditions[id].recovery};
  emit('condition',conditions[id].label+' · '+reason,state.hero.location,[state.hero.id]);
}

function reduceRecovery(state,id,minutes,emit) {
  const active=state.hero.health.conditions;
  active[id].remaining-=minutes;
  if(active[id].remaining>0)return;
  delete active[id];
  const text=id==='injury'?'Травма зажила.':'Лихорадка прошла.';
  emit('recovery',text,state.hero.location,[state.hero.id]);
}

export function advanceHealth(state,{minutes,sheltered,resting},emit) {
  const {hero,rules}=state;
  if(!hero.alive)return;
  const health=hero.health??=newHealth();
  if(sheltered&&resting){
    for(const id of Object.keys(health.conditions))reduceRecovery(state,id,minutes,emit);
  }

  const canFallIll=rules.enabled.includes('survival')&&rules.difficulty!=='story';
  if(!canFallIll||health.conditions.fever){
    health.exposure=0;
    return;
  }
  const harshWeather=/дождь|ветер/i.test(state.weather);
  const added=!sheltered&&harshWeather?minutes:-minutes*(sheltered?2:1);
  health.exposure=clamp(health.exposure+added,0,exposureLimit);
  if(health.exposure===exposureLimit){
    health.exposure=0;
    beginCondition(state,'fever','Долгое пребывание под дождём или на ветру.',emit);
  }
}

export function treatmentTarget(input) {
  const words=input.toLowerCase().split(/[^\p{L}]+/u);
  if(words.some(word=>word.startsWith('лихорадк')))return 'fever';
  if(words.some(word=>word.startsWith('травм')||/^ран[аеуы]$/u.test(word)))return 'injury';
  return null;
}

export function useMedicine(state, requested, emit) {
  const {hero}=state;
  hero.hp=clamp(hero.hp+26,0,100);
  const active=hero.health?.conditions;
  const id=requested??(active?.injury?'injury':'fever');
  if(!active?.[id])return '';
  reduceRecovery(state,id,conditions[id].medicine,emit);
  return ' Восстановление ускорено.';
}
