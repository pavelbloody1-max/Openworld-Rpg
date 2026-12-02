import { cleanText } from './util.js';

export function makeProgress(state, location, result, emit) {
  if(!result.ok)return;
  if(result.discovered){
    const id='lead-'+result.discovered.id;
    state.quests.push({id,title:'Разведать: '+result.discovered.name,
      detail:'Посетите обнаруженное место и осмотрите окрестности.',status:'open',location:result.discovered.id,progress:0,evidence:[]});
  }
  if(!['talk','inspect','explore'].includes(result.type))return;
  for(const quest of state.quests.filter(q=>q.status==='open'&&q.location===location)){
    const clue=result.npc??result.type;
    quest.evidence??=Array.from({length:quest.progress},(_,i)=>'archived-'+i);
    if(quest.evidence.includes(clue))continue;
    quest.evidence.push(clue);
    quest.progress++;
    if(quest.progress>=2){
      quest.status='resolved';
      emit('quest','Дело завершено: '+quest.title+'.',location);
      state.hero.xp+=6;
    }
  }
}

export function recordPromise(state,npc,text){
  const detail=cleanText(text.replace(/^.*?(?=обещаю|обязуюсь)/iu,''),220);
  state.obligations.push({id:'promise-'+state.revision+'-'+state.obligations.length,npc:npc.id,actorId:state.hero.id,detail,status:'open',time:state.time});
}

export function fulfillPromise(state,npc) {
  const promise=state.obligations.find(item=>item.npc===npc.id&&(item.actorId??'hero')===state.hero.id&&item.status==='open');
  if(!promise)return null;
  promise.status='fulfilled';
  return promise;
}
