import { advanceFamilies } from './family.js';
import { dailyEconomy } from './economy.js';
import { advanceLifecycle } from './lifecycle.js';
import { moveNPC } from './npc.js';
import { clamp, random } from './util.js';
import { dayOf } from './time.js';

export function eventSink(state, events, time) {
  return (type,text,location=null,actors=[],scope) => events.push({
    id:'event-'+state.revision+'-'+events.length,type,text,location,actors,time:time??state.time,
    ...(scope?{scope}:{})
  });
}

const weather=['Лёгкий туман','Ясно','Мелкий дождь','Порывистый ветер','Облачно'];
const orbital=['Стабильная орбита','Пыль на внешнем контуре','Слабые помехи','Спокойный эфир','Поток микрочастиц'];

function finishConstruction(state,time,emit) {
  for(const project of state.projects){
    if(project.status!=='building'||project.ready>time)continue;
    project.status='ready';
    emit('project','Работа завершена: '+project.title+'.',project.location);
  }
}

export function simulateWorld(state, from, events) {
  for(let day=dayOf(from)+1;day<=dayOf(state.time);day++){
    const time=(day-1)*1440;
    const emit=eventSink(state,events,time);
    finishConstruction(state,time,emit);
    const conditions=state.world.genre==='space'?orbital:weather;
    const weatherIndex=(conditions.indexOf(state.weather)+1+Math.floor(random(state)*(conditions.length-1)))%conditions.length;
    state.weather=conditions[weatherIndex];
    const offscreen=state.locations.filter(place=>place.id!==state.hero.location);
    const destinations=day%4===0?state.locations:offscreen;
    const place=destinations[Math.floor(random(state)*destinations.length)] ?? state.locations[0];
    const shock=random(state)<(place.tension>=5?0.48:0.23);
    dailyEconomy(state,emit,place,shock);
    place.tension=clamp(place.tension+(shock?2:-1),0,10);
    if(shock&&place.tension>=4){
      state.factionRelation=clamp(state.factionRelation-3,-100,100);
      state.factions[0].power=clamp(state.factions[0].power-1,0,10);
      emit('politics','Совет местных спорит с торговцами об охране поставок.',place.id);
    }else if(!shock&&place.supply>=8&&day%3===0){
      state.factionRelation=clamp(state.factionRelation+2,-100,100);
      state.factions[0].power=clamp(state.factions[0].power+1,0,10);
      emit('politics','Торговцы и Совет договорились об общем хранилище.',place.id);
    }
    moveNPC(state,day,emit);
    advanceLifecycle(state,day,emit);
    advanceFamilies(state,day,emit);
  }
  finishConstruction(state,state.time,eventSink(state,events));
}
