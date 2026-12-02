import { genres, npcRoles } from './catalog.js';
import { createHero } from './character.js';
import { assumeAvatar, initialSuccession, registerAvatar, relinquishAvatar, residentSkills } from './avatars.js';
import { applyEstate, estateCandidates, estatePreview, setObligationKind, setWill } from './estate.js';
import { eventSink } from './events.js';
import { adoptChild, assignGuardian } from './households.js';
import { familyOf } from './kinship.js';
import { lifespanFor } from './lifespan.js';
import { suggest } from './narrative.js';
import { isAdult } from './npc.js';
import { dayOf } from './time.js';
import { byId, cleanText } from './util.js';
import { validateEntry, validateState, validateTransition } from './validation.js';
import { here } from './world.js';

export function succeedHero(before, profile) {
  validateState(before);
  if(before.succession)throw Error('Выберите существующего жителя в меню смены героя.');
  if(before.hero.alive)throw Error('Текущий герой ещё жив.');
  const name=cleanText(profile?.name,60);
  if(!name)throw Error('Введите имя нового героя.');
  const age=profile.age==null||profile.age===''?27:Number(profile.age);
  if(!Number.isInteger(age)||age<1||age>180)throw Error('Возраст должен быть от 1 до 180 лет.');

  const state=structuredClone(before);
  const former=state.hero;
  state.revision++;
  state.lineage??=[];
  state.lineage.push({
    id:former.id, revision:state.revision, time:state.time, profile:former,
    relations:Object.fromEntries(state.npcs.map(npc=>[npc.id,npc.relation]))
  });
  const successor=createHero({name,age,occupation:profile.occupation,biography:profile.biography},
    genres[state.world.genre],former.location,false);
  state.hero={
    ...successor, id:'heir-'+state.revision, money:former.money,
    inventory:{...former.inventory}, equipment:[...former.equipment]
  };
  state.activeContact=null;
  for(const npc of state.npcs){
    npc.relation=0;
    npc.reputation.hero=0;
    npc.met=false;
    if(npc.emotion==='доверие'||npc.emotion==='враждебность')npc.emotion=npc.mood;
  }

  const story='Путь героя «'+former.name+'» завершился в месте «'+here(state).name+'». Приключение продолжает '+state.hero.name+'.';
  const events=[];
  eventSink(state,events)('succession',state.hero.name+' наследует имущество героя «'+former.name+'».',
    state.hero.location,[former.id,state.hero.id]);
  const entry={
    campaignId:state.id,revision:state.revision,time:state.time,actorId:state.hero.id,
    action:'', title:'Новый герой', story, flavor:'', notice:'', engine:'rules', results:[],
    events, suggestions:suggest(state)
  };
  validateTransition(before,state);
  validateEntry(entry);
  return {state,entry};
}

const reasons={death:'гибель героя',retirement:'уход на покой',transfer:'добровольная передача',
  choice:'выбор игрока',story:'сюжетный переход'};

export function successorCandidates(state) {
  const claims=new Map(estateCandidates(state).map(claim=>[claim.id,claim]));
  const policy=state.succession??initialSuccession(state);
  const will=state.wills?.[state.hero.id];
  const named=new Set([policy.designated,...(will?.heirs??[]).map(heir=>heir.id),...(will?.fallback??[])]);
  return state.npcs.filter(npc=>npc.id!==state.hero.id&&npc.alive).map(npc=>{
    const claim=claims.get(npc.id);
    const family=familyOf(state,npc.id);
    const person=state.family?.people[npc.id];
    const remembered=state.avatars?.[npc.id]?.profile;
    const heir=Boolean((claim&&claim.kinship!=='non-kin')||named.has(npc.id));
    return {...claim,id:npc.id,name:npc.name,age:npc.age,alive:npc.alive,location:npc.location,relation:npc.relation,
      race:lifespanFor(state,npc).race,status:remembered?.status??person?.profile.status??'Житель поселения',
      occupation:remembered?.occupation??npcRoles[npc.role].label,personality:remembered?.personality??npc.personality,
      skills:residentSkills(state,npc),maritalStatus:family.maritalStatus,heir,
      obligations:state.obligations.filter(item=>(item.actorId??'hero')===npc.id&&item.status==='open'),
      eligible:isAdult(npc)&&policy.mode!=='end'&&(policy.mode==='free'||heir)};
  }).sort((a,b)=>Number(b.eligible)-Number(a.eligible)||Number(b.heir)-Number(a.heir)||b.age-a.age||a.id.localeCompare(b.id));
}

export function previewSuccession(state,{targetId,reason=state.hero.alive?'choice':'death',declined=[]}={}) {
  if(state.succession?.closed)throw Error('Сначала возобновите историю кампании.');
  if(!Object.hasOwn(reasons,reason)||(reason==='death')===state.hero.alive)throw Error('Причина перехода не соответствует состоянию героя.');
  const candidate=successorCandidates(state).find(item=>item.id===targetId);
  if(!candidate?.eligible)throw Error('Выберите доступного совершеннолетнего жителя.');
  const from={id:state.hero.id,name:state.hero.name,alive:state.hero.alive,location:state.hero.location};
  return {from,to:candidate,reason,estate:estatePreview(state,{recipientId:targetId,reason,declined})};
}

function campaignOperation(before, title, apply) {
  validateState(before);
  const state=structuredClone(before);
  state.revision++;
  state.succession??=initialSuccession(state);
  const events=[];
  const story=apply(state,eventSink(state,events));
  const entry={campaignId:state.id,revision:state.revision,time:state.time,actorId:state.hero.id,
    action:'',title,story,flavor:'',notice:'',engine:'rules',results:[],events,suggestions:state.succession.closed?[]:suggest(state)};
  validateTransition(before,state);
  validateEntry(entry);
  return {state,entry};
}

export function switchHero(before, options={}) {
  if(before.hero.alive&&options.confirmed!==true)throw Error('Подтвердите добровольную смену героя.');
  return campaignOperation(before,'Смена героя',(state,emit)=>{
    const {from,to,reason,estate}=previewSuccession(state,options);
    const profile=structuredClone(state.hero);
    const relations=Object.fromEntries(state.npcs.map(npc=>[npc.id,npc.relation]));
    const outgoing=registerAvatar(state);
    const incoming=byId(state.npcs,to.id);
    applyEstate(state,estate,emit);
    relinquishAvatar(state,outgoing);
    (state.lineage??=[]).push({id:from.id,revision:state.revision,time:state.time,profile,relations,
      startedAt:state.succession.startedAt,reason,successorId:to.id,estate});
    assumeAvatar(state,incoming);
    state.succession.startedAt=state.time;
    // Appointment belongs to the testator's period of control.
    state.succession.designated=null;
    const story=from.name+' завершает свой путь в роли героя. Причина — '+reasons[reason]+'. Кампанию продолжает '+to.name+'.';
    emit('succession',story,to.location,[from.id,to.id]);
    return story;
  });
}

export function configureSuccession(before, options={}) {
  return campaignOperation(before,'Правила преемства',(state,emit)=>{
    const settings=state.succession;
    const {mode=settings.mode,policy=settings.policy,designated=settings.designated,custom=settings.custom,
      lifespans=settings.lifespans}=options;
    if(designated!==null&&(!byId(state.npcs,designated)?.alive||designated===state.hero.id))throw Error('Назначьте живого жителя.');
    Object.assign(settings,{mode,policy,designated});
    if(custom!==undefined)settings.custom=structuredClone(custom);
    if(lifespans!==undefined)settings.lifespans=structuredClone(lifespans);
    const text='Правила преемства кампании обновлены.';
    emit('succession-policy',text,state.hero.location,[state.hero.id]);
    return text;
  });
}

export function writeWill(before, input) {
  return campaignOperation(before,'Завещание',(state,emit)=>{
    if(!state.hero.alive||state.succession.closed)throw Error('Завещание доступно только действующему живому герою.');
    setWill(state,input,emit);
    return 'Воля героя записана в истории завещаний.';
  });
}

export function classifyObligation(before,{id,kind}) {
  return campaignOperation(before,'Обязательство',state=>{
    if(!state.hero.alive||state.succession.closed)throw Error('История героя завершена.');
    setObligationKind(state,id,kind);
    return 'Порядок передачи обязательства обновлён.';
  });
}

export function takeWard(before,{childId,adopt=false}) {
  return campaignOperation(before,adopt?'Усыновление':'Опека',(state,emit)=>{
    if(!isAdult(state.hero)||!state.hero.alive||state.succession.closed)throw Error('Опека доступна действующему взрослому герою.');
    const child=byId(state.npcs,childId);
    const family=child&&familyOf(state,childId);
    const carers=family?[family.mother,family.father,family.guardian,...family.adoptiveParents]:[];
    if(carers.some(id=>id!==state.hero.id&&byId(state.npcs,id)?.alive))throw Error('У ребёнка уже есть законный взрослый.');
    registerAvatar(state);
    const caregiver=adopt?adoptChild:assignGuardian;
    if(!caregiver(state,state.hero.id,childId,dayOf(state.time),emit))throw Error('Условия поселения или родства не допускают этот переход.');
    return 'Забота о ребёнке добавлена в семейную историю.';
  });
}

function setStoryClosed(before, closed) {
  if(Boolean(before.succession?.closed)===closed)throw Error(closed?'История уже завершена.':'История уже открыта.');
  const text=closed?'История героя завершена. Состояние мира сохранено.':'История кампании снова открыта.';
  return campaignOperation(before,closed?'Завершение истории':'Возобновление истории',(state,emit)=>{
    state.succession.closed=closed;
    emit(closed?'story-closed':'story-resumed',text,state.hero.location,[state.hero.id]);
    return text;
  });
}

export const closeStory=before=>setStoryClosed(before,true);
export const resumeStory=before=>setStoryClosed(before,false);
