import { icon } from './icons.js';
import { difficulties, genres, itemInfo, npcRoles, skillLabels } from './game/catalog.js';
import { heroName } from './game/character.js';
import { obligationKinds } from './game/estate.js';
import { canSeeEvent, familyEventTypes } from './game/family-context.js';
import { activeConditions } from './game/health.js';
import { familyOf } from './game/kinship.js';
import { lifecycleEvents } from './game/lifecycle.js';
import { ageStage, ageStageLabels, lifespanFor } from './game/lifespan.js';
import { isAdult } from './game/npc.js';
import { clock } from './game/time.js';
import { here } from './game/world.js';
import { byId } from './game/util.js';
import { parseAction } from './game/rules.js';
import { relationLabel } from './game/relationships.js';

export const esc = value => String(value??'').replace(/[&<>"']/g,mark=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[mark]);
const stamp=time=>{const t=clock(time);return 'День '+t.day+' · '+t.hour;};
const shortIcon={inspect:'eye',talk:'bubble',travel:'map',explore:'compass',consume:'food',rest:'heart'};
const itemIcons={food:'food',water:'water',tool:'sword',note:'book',gear:'bag',kit:'heart',ore:'layers',artifact:'spark'};
const engineLabels={rules:'Игровой движок',model:'Языковая модель',fallback:'Резервный режим'};
const familyNewsTypes=new Set([...familyEventTypes,...lifecycleEvents,'death']);
const settlementNewsTypes=new Set([...familyEventTypes,...lifecycleEvents]);

export const successionModes={free:'Свободная смена героя',heir:'Продолжить за наследника',end:'Завершить историю'};
export const successionPolicies={equal:'Равные доли',seniority:'Старшинство',designated:'Назначенный наследник',lineage:'Семейная ветвь',testament:'По завещанию',custom:'Собственные правила'};
export const successionReasons={death:'Гибель',retirement:'Уход на покой',transfer:'Добровольная передача',choice:'Свободный выбор',story:'Сюжетный переход'};
export const kinshipLabels={child:'Дети', 'adopted-child':'Приёмные дети',spouse:'Супруг или супруга',grandchild:'Внуки',descendant:'Другие потомки',parent:'Родители','adoptive-parent':'Приёмные родители',sibling:'Братья и сёстры',grandparent:'Бабушки и дедушки','niece-nephew':'Племянники','aunt-uncle':'Тёти и дяди',cousin:'Двоюродные родственники','non-kin':'Вне семьи'};
const obligationLabels={debt:'Долг',family:'Семейное обязательство',legal:'Правовое обязательство',personal:'Личное обещание',voluntary:'Добровольное поручение',inheritable:'Наследуемое обязательство',office:'Должностное обязательство',property:'Обязательство по имуществу'};
const deathLabels={'old-age':'Старость',combat:'Бой',survival:'Лишения',illness:'Болезнь',accident:'Несчастный случай'};

export function banner(state) {
  const time=clock(state.time);
  return `<p class="eyebrow">${icon('compass')} ${esc(genres[state.world.genre].label)} · ${esc(difficulties[state.rules.difficulty].label)}</p>
    <h1>${esc(state.world.name)}</h1>
    <p class="place-line">${icon('map')} ${esc(here(state).name)}</p>
    <div class="chips">
      <span class="chip">${icon('sun')} День ${time.day} · ${esc(time.label)}</span>
      <span class="chip">${icon('clock')} ${time.hour}</span>
      <span class="chip">${icon('mist')} ${esc(state.weather)}</span>
    </div>`;
}

export const visibleEvents=(state,events)=>events.filter(event=>state?canSeeEvent(state,event):!event.scope);

export function scene(entry, storyHeading=null, showAllEvents=false, state=null) {
  const events=visibleEvents(state,entry.events);
  const critical=events.find(event=>event.type==='death'&&event.actors.includes(entry.actorId??'hero'));
  const milestone=events.find(event=>lifecycleEvents.includes(event.type)||['condition','recovery'].includes(event.type));
  const familyNews=events.find(event=>settlementNewsTypes.has(event.type));
  const highlights=showAllEvents?events:[critical??milestone??familyNews??events[0]].filter(Boolean);
  const eventCount=events.length-highlights.length;
  return `<div class="scene-meta">${icon('clock')} ${esc(stamp(entry.time))}</div>
    <h3>${esc(storyHeading??entry.title)}</h3>
    ${entry.action?`<p class="input-quote">${esc(entry.action)}</p>`:''}
    ${entry.story?`${entry.story.split(/\n{2,}/).map(part=>`<p class="scene-story">${esc(part)}</p>`).join('')}`:''}
    ${entry.flavor?`<p class="flavor">${esc(entry.flavor)}</p>`:''}
    ${entry.results.length?`<ul class="results">${entry.results.map(row=>`<li class="${row.ok?'':'miss'}">${icon(row.ok?'check':'x')}<span>${esc(row.text)}</span>${row.roll?`<small class="roll" title="Бросок и вероятность успеха">${esc(row.roll.number)} / ${esc(row.roll.chance)}%</small>`:''}</li>`).join('')}</ul>`:''}
    ${highlights.map(event=>`<p class="world-event">${esc(event.text)}${eventCount?` · и ещё ${eventCount} в журнале`:''}</p>`).join('')}
    ${entry.notice?`<p class="notice">${esc(entry.notice)}</p>`:''}`;
}

export const engineLabel=engine=>engineLabels[engine]??engineLabels.rules;

export function options(state, entry, blocked) {
  return entry.suggestions.map((text,i)=>{
    const intent=parseAction(state,text)[0];
    const glyph=intent?.type==='consume'&&intent.item==='water'?'water':shortIcon[intent?.type]??'spark';
    return `<button class="suggestion" type="button" data-suggestion="${i}" ${blocked?'disabled':''}>${icon(glyph)}<span>${esc(text)}</span>${icon('chevron')}</button>`;
  }).join('');
}
const initials=name=>name.trim().split(/\s+/).slice(0,2).map(x=>x[0]??'').join('').toUpperCase();
const link=(text,cmd)=>`<button class="side-link" type="button" data-command="${cmd}">${text} ${icon('chevron')}</button>`;
const panel=(title,glyph,body,extra='')=>`<section class="panel side-panel"><div class="panel-top"><h3>${icon(glyph)}${title}</h3>${extra}</div><div class="side-body">${body}</div></section>`;
function meter(label,glyph,value,color){
  return `<div class="meter" style="--meter:var(--${color});--fill:${value}%">${icon(glyph)}<span>${label}</span><strong>${value}/100</strong><div class="bar" role="progressbar" aria-label="${label}" aria-valuenow="${value}" aria-valuemin="0" aria-valuemax="100"><i></i></div></div>`;
}
const inventory=state=>Object.entries(state.hero.inventory).sort(([a],[b])=>['tool','food','water','note','gear','kit','ore','artifact'].indexOf(a)-['tool','food','water','note','gear','kit','ore','artifact'].indexOf(b));
const contents=(state,visibleCount=Infinity)=>inventory(state).slice(0,visibleCount).map(([id,count])=>
  `<li><span>${icon(itemIcons[id]??'bag')}${esc(itemInfo(state,id).name)}</span><span class="count">×${count}</span></li>`).join('');

function recoveryTime(minutes) {
  const hours=Math.floor(minutes/60), remainder=minutes%60;
  return [hours?hours+' ч':'',remainder?remainder+' мин':''].filter(Boolean).join(' ');
}

function healthConditions(hero, detailed=false) {
  return activeConditions(hero).map(condition=>`
    <div class="condition-row">
      <div>${icon('heart')} <strong>${esc(condition.label)}</strong><span>${recoveryTime(condition.remaining)} отдыха</span></div>
      ${detailed?`<p>${esc(condition.detail)} Для восстановления нужен отдых в укрытии.</p>`:''}
    </div>`).join('');
}

export function sidebar(state) {
  const {hero}=state;
  const survival=state.rules.enabled.includes('survival');
  const profile=panel('Персонаж','person',`<div class="profile"><div class="avatar" aria-hidden="true">${esc(initials(hero.name))}</div>
    <div><h3 class="profile-name">${esc(hero.name)}</h3><p>${esc(hero.occupation)}</p></div>
    <div class="rank"><strong>Уровень ${1+Math.floor(hero.xp/25)}</strong>${hero.xp} ОП</div></div>
    ${meter('Здоровье','heart',hero.hp,'red')}${meter('Энергия','bolt',hero.energy,'blue')}${healthConditions(hero)}
    ${survival&&(hero.hunger>0||hero.thirst>0)?meter('Голод','food',hero.hunger,'accent')+meter('Жажда','water',hero.thirst,'blue'):''}
    ${hero.alive&&!state.succession?.closed?`<div class="succession-links">${link('Правила преемства','succession-policy')}${isAdult(hero)?link('Завещание','will'):''}</div>`:''}`,
    link('Профиль','profile'));
  const bag=panel('Инвентарь','bag',`<ul class="side-list">${contents(state,4)||'<li class="empty">Сумка пуста</li>'}</ul>`+
    (inventory(state).length>4?`<div style="margin-top:7px">${link('Все предметы','inventory')}</div>`:''),
    `<span class="coin-count">${icon('coin')} ${hero.money} мон.</span>`);
  const contacts=state.npcs.filter(x=>x.id!==hero.id&&(x.met||x.alive&&x.location===hero.location));
  const people=panel('Персонажи рядом и знакомые','bubble',contacts.length?contacts.map(npc=>
    `<button type="button" class="npc-line" data-npc="${esc(npc.id)}"><span class="avatar" aria-hidden="true">${esc(initials(npc.name))}</span><span class="npc-name">${esc(npc.name)}${npc.birth||state.succession?`<small>${esc(ageStageLabels[ageStage(state,npc)])}</small>`:''}</span><span class="relation">${esc(npc.alive?relationLabel(npc.relation):'Погиб')}</span>${icon('chevron')}</button>`).join('')
    :'<p class="empty">Здесь никого нет.</p>');
  const open=state.quests.filter(q=>q.status==='open');
  const quests=panel('Задания','flag',open.length?
    `<ul class="side-list">${open.slice(0,3).map(q=>`<li><span>${esc(q.title)}</span><span class="count">${q.progress}/2</span></li>`).join('')}</ul>`:
    '<p class="empty">Нет открытых заданий.</p>',link('Журнал','journal'));
  return profile+bag+people+quests+panel('Текущий мир','panorama',`<p class="muted">${esc(clock(state.time).season)} · ${state.locations.length} мест на карте</p>`,link('Карта и сведения','world-info'));
}

const fact=(label,value)=>value?`<p class="fact"><strong>${label}</strong> · ${esc(Array.isArray(value)?value.join(', '):value)}</p>`:'';
function deathDetails(state,person) {
  const death=state.succession?.deaths?.[person.id];
  return death&&!person.alive?fact('Причина смерти',deathLabels[death.cause]+' · День '+death.day):'';
}
export function profileDetails(state,history=null) {
  const h=state.hero;
  return `<div class="stat-grid">${Object.entries(skillLabels).map(([id,label])=>`<div><span>${label}</span><b>${h.skills[id]}/10</b></div>`).join('')}</div>
  ${fact('Возраст',String(h.age))}${state.succession?fact('Этап жизни',ageStageLabels[ageStage(state,h)])+fact('Раса',lifespanFor(state,h).race):''}${fact('Профессия',h.occupation)}${fact('Происхождение',h.origin)}${fact('Статус',h.status)}
  ${deathDetails(state,h)}
  ${fact('Внешность',h.appearance)}${fact('Характер',h.personality)}${fact('Биография',h.biography)}
  ${fact('Цели',h.goals.length?h.goals:null)}${fact('Способности',h.abilities.length?h.abilities:null)}
  ${fact('Сильные стороны',h.strengths.length?h.strengths:null)}${fact('Слабые стороны',h.weaknesses.length?h.weaknesses:null)}
  ${healthConditions(h,true)}
  ${fact('Экипировка',h.equipment.map(id=>itemInfo(state,id).name).join(', ')||'Нет')}
  ${fact('Выживание',state.rules.enabled.includes('survival')?'Голод '+h.hunger+'/100, жажда '+h.thirst+'/100':null)}
  ${history&&byId(state.npcs,h.id)?familyDetails(state,h,history):''}`;
}
export function bagDetails(state) {
  return `<ul class="side-list">${contents(state)||'<li class="empty">Сумка пуста</li>'}</ul>`;
}

const maritalLabels={single:'Вне брака',married:'В браке',divorced:'В разводе',widowed:'Вдовство','death-closed':'Брак завершён смертью'};
const siblingLabels={full:'Общие родители',half:'Один общий родитель',adoptive:'Приёмное родство'};

export function successionCandidates(state,candidates,reason) {
  if(!candidates.length)return '<p class="empty">Сейчас нет живых жителей, за которых можно продолжить.</p>';
  return `<fieldset class="succession-fieldset"><legend>Кого сыграть</legend><div class="succession-fields">
    ${candidates.map(candidate=>{
      const {id,name,age,alive=true,eligible=true,kinship,maritalStatus,race,personality,relation,occupation,status,skills,obligations}=candidate;
      const location=typeof candidate.location==='string'?byId(state.locations,candidate.location)?.name??candidate.location:candidate.location?.name;
      const relations=typeof relation==='number'?relationLabel(relation)+' ('+relation+')':relation;
      const skillList=skills&&Object.entries(skills).filter(([id])=>skillLabels[id]).map(([id,value])=>skillLabels[id]+' '+value+'/10');
      const obligationCount=Array.isArray(obligations)?obligations.length:obligations;
      const detail=[`Возраст ${age}`, race, location, relations, kinshipLabels[kinship], maritalLabels[maritalStatus]].filter(Boolean).join(' · ');
      return `<article class="successor-card">
        <div class="successor-card-head"><label class="successor-choice"><input type="radio" name="target" value="${esc(id)}" data-successor="${esc(id)}" ${alive&&eligible?'':'disabled'}><span><strong>${esc(name)}</strong><small>${esc(detail)}</small></span></label>
        <button type="button" class="side-link" data-npc="${esc(id)}" aria-label="Профиль героя ${esc(name)}">Профиль ${icon('chevron')}</button></div>
        ${occupation||status||personality?`<p>${esc([occupation,status,personality].filter(Boolean).join(' · '))}</p>`:''}
        ${skillList?.length?`<small>${esc(skillList.join(' · '))}</small>`:''}
        ${typeof obligationCount==='number'&&obligationCount>0?`<small>Открытые обязательства · ${obligationCount}</small>`:''}
        ${alive&&eligible?'':`<small>${!alive?'Нет в живых':age<18?'Выбор доступен с 18 лет':'Недоступен по правилам преемства'}</small>`}
      </article>`;
    }).join('')}
    </div>${reason==='death'&&!candidates.some(candidate=>candidate.eligible)?'<p class="empty">По текущим правилам преемника нет.</p>':''}</fieldset>`;
}

function itemList(state,inventory={}) {
  return Object.entries(inventory).map(([id,count])=>itemInfo(state,id).name+' ×'+count).join(', ');
}

function estateDetails(state,estate) {
  if(!estate)return '';
  const nameOf=id=>byId(state.npcs,id)?.name??heroName(state,id);
  const {shares=[],unallocated,obligations=[],wishes}=estate;
  const assets=part=>[part.money+' мон.',itemList(state,part.inventory),part.equipment?.length?'Экипировка — '+part.equipment.map(id=>itemInfo(state,id).name).join(', '):''].filter(Boolean).join(' · ');
  const remaining=unallocated&&(unallocated.money||Object.keys(unallocated.inventory??{}).length||unallocated.equipment?.length);
  return `<div class="estate-details"><h4>Имущество и наследство</h4>
    ${shares.length?`<ul class="succession-plain">${shares.map(share=>`<li><strong>${esc(share.name??nameOf(share.id))}</strong><p>${esc(assets(share))}</p>${share.guardianId?`<p>Опекун · ${esc(nameOf(share.guardianId))}</p>`:''}</li>`).join('')}</ul>`:
      `<p class="muted">${estate.transfer?'Имущество остаётся без получателя.':'Имущество остаётся у прежнего героя.'}</p>`}
    ${remaining?fact(estate.transfer?'Нераспределённое имущество':'Сохранённое имущество',assets(unallocated)):''}
    ${wishes?fact('Пожелания',wishes):''}
    ${obligations.length?`<h4>Обязательства</h4><ul class="succession-plain">${obligations.map(item=>`<li>${esc(item.detail)}<p>${esc(obligationLabels[item.kind]??'Обязательство')} · ${esc(item.recipientId?'Переходит к '+nameOf(item.recipientId):'Остаётся в хронике прежнего героя')}</p></li>`).join('')}</ul>`:''}
  </div>`;
}

export function successionPreview(state,{from,to,reason,estate}) {
  const location=typeof to.location==='string'?byId(state.locations,to.location)?.name??to.location:to.location?.name;
  return `<h3>${esc(from.name)} → ${esc(to.name)}</h3>${fact(successionReasons[reason],'Место продолжения — '+(location??here(state).name))}${estateDetails(state,estate)}`;
}

function familyMember(state,id,detail='') {
  const person=id?byId(state.npcs,id):null;
  const label=detail?`<small>${esc(detail)}</small>`:'';
  if(!person)return `<span class="family-member family-unknown"><span>Нет сведений${label}</span></span>`;
  return `<button type="button" class="family-member" data-family-npc="${esc(person.id)}">
    <span>${esc(person.name)}${label}${person.alive?'':'<small class="family-deceased">Нет в живых</small>'}</span>${icon('chevron')}
  </button>`;
}

function familyTree(state,npc,family) {
  const parents=relations=>[
    [relations.mother,'Мать'],[relations.father,'Отец'],
    ...relations.adoptiveParents.map(id=>[id,'Приёмный родитель'])
  ];
  const children=relations=>[
    ...relations.children.map(id=>[id,'Ребёнок']),
    ...relations.adoptiveChildren.map(id=>[id,'Приёмный ребёнок'])
  ];
  const branches=(relatives,branchFor)=>`<ul class="family-branches">${relatives.map(([id,label])=>{
    const branch=branchFor&&byId(state.npcs,id)?branchFor(familyOf(state,id)):[];
    return `<li>${familyMember(state,id,label)}${branch.length?branches(branch):''}</li>`;
  }).join('')}</ul>`;
  const descendants=children(family);
  return `<details class="family-tree">
    <summary>${icon('layers')} Генеалогическое дерево ${icon('chevron')}</summary>
    <p class="family-tree-root">${icon('person')} <strong>${esc(npc.name)}</strong></p>
    <div class="family-tree-columns">
      <div><h4>Предки</h4>${branches(parents(family),parents)}</div>
      <div><h4>Потомки</h4>${descendants.length?branches(descendants,children):'<p class="empty">Нет сведений о детях.</p>'}</div>
    </div>
  </details>`;
}

function familyDetails(state,npc,history) {
  const family=familyOf(state,npc.id);
  const person=state.family?.people[npc.id];
  const home=byId(state.locations,family.household?.location);
  const members=family.household?.members.filter(id=>id!==npc.id)??[];
  const groups=[
    ['Мать',[[family.mother]]],['Отец',[[family.father]]],
    ['Супруг или супруга',family.spouse?[[family.spouse]]:[]],
    ['Дети',family.children.map(id=>[id])],
    ['Братья и сёстры',family.siblings.map(({id,kind})=>[id,siblingLabels[kind]])],
    ['Бабушки и дедушки',family.grandparents.map(id=>[id])],
    ['Внуки',family.grandchildren.map(id=>[id])],
    ['Тёти и дяди',family.auntsUncles.map(id=>[id])],
    ['Племянники',family.niecesNephews.map(id=>[id])],
    ['Двоюродные братья и сёстры',family.cousins.map(id=>[id])],
    ['Приёмные родители',family.adoptiveParents.map(id=>[id])],
    ['Приёмные дети',family.adoptiveChildren.map(id=>[id])],
    ['Опекун',family.guardian?[[family.guardian]]:[]],
    ['Подопечные',family.wards.map(id=>[id])],
    ['Бывшие супруги',family.formerSpouses.map(id=>[id])],
    ['Члены домохозяйства',members.map(id=>[id])]
  ];
  const relatives=new Set([npc.id,...groups.flatMap(([,people])=>people.map(([id])=>id).filter(Boolean))]);
  const news=[];
  for(let i=history.length-1;i>=0&&news.length<8;i--){
    news.push(...visibleEvents(state,history[i].events).filter(event=>
      familyNewsTypes.has(event.type)&&event.actors.some(id=>relatives.has(id))).reverse());
  }
  return `<section class="family" aria-labelledby="family-heading">
    <h3 id="family-heading">${icon('person')} Семья</h3>
    <dl class="family-facts">
      <div><dt>Семейное положение</dt><dd>${maritalLabels[family.maritalStatus]}</dd></div>
      <div><dt>Домохозяйство</dt><dd>${home?icon('map')+' '+esc(home.name):'Нет сведений'}</dd></div>
      ${person?`<div><dt>Семейное имя</dt><dd>${esc(person.profile.surname)}</dd></div>
      <div><dt>Культура</dt><dd>${esc(person.profile.culture)}</dd></div>
      <div><dt>Семейная традиция</dt><dd>${esc(person.profile.tradition)}</dd></div>`:''}
      ${person?.acquired.interest?`<div><dt>Интерес</dt><dd>${esc(person.acquired.interest)}</dd></div>`:''}
    </dl>
    <dl class="family-relations">${groups.filter(([,people])=>people.length).map(([label,people])=>
      `<div><dt>${label}</dt><dd>${people.map(([id,detail])=>familyMember(state,id,detail)).join('')}</dd></div>`).join('')}
    </dl>
    ${familyTree(state,npc,family)}
    ${news.length?`<section class="family-news"><h4>Семейные события</h4><ul>${news.slice(0,8).map(event=>{
      const place=byId(state.locations,event.location);
      return `<li class="timeline-item">${esc(event.text)}<small>${esc(stamp(event.time))}${place?' · '+esc(place.name):''}</small></li>`;
    }).join('')}</ul></section>`:''}
  </section>`;
}

export function npcDetails(npc,state,history=[],{wardActions=false}={}) {
  const past=state.avatars?.[npc.id]?.profile;
  const canCare=wardActions&&npc.alive&&!isAdult(npc)&&state.hero.alive&&isAdult(state.hero)&&!state.succession?.closed&&state.hero.location===npc.location;
  const family=canCare?familyOf(state,npc.id):null;
  const parents=family?[family.mother,family.father,...family.adoptiveParents]:[];
  const otherCarer=[...parents,family?.guardian].some(id=>id!==state.hero.id&&byId(state.npcs,id)?.alive);
  const ward=canCare&&!otherCarer&&!parents.includes(state.hero.id)?`<details class="form-details ward-actions"><summary>Забота о ребёнке</summary>
    <div class="button-row">
    ${family.guardian===state.hero.id?'':'<button type="button" class="button button-outline" data-ward="guardian">Взять под опеку</button>'}
    <button type="button" class="button button-outline" data-ward="adopt">Усыновить или удочерить</button>
    </div></details>`:'';
  return `${fact('Роль',past?.occupation??npc.occupation??npcRoles[npc.role]?.label)}
    ${fact('Возраст',String(npc.age))}${fact('Этап жизни',ageStageLabels[ageStage(state,npc)])}${state.succession?fact('Раса',lifespanFor(state,npc).race):''}
    ${npc.birth?fact('Рождение','День '+npc.birth.day+' · '+byId(state.locations,npc.birth.location)?.name):''}${fact('Состояние',npc.alive?npc.emotion:'Погиб')}
    ${deathDetails(state,npc)}${fact('Местоположение',byId(state.locations,npc.location)?.name)}${fact('Статус',past?.status??npc.status)}
    ${fact('Отношение',relationLabel(npc.relation)+' ('+npc.relation+')')}
    ${npc.reputation.family?fact('Семейная репутация',(npc.reputation.family>0?'+':'')+npc.reputation.family):''}
    ${fact('Биография',past?.biography??npc.biography)}${fact('Характер',past?.personality??npc.personality)}${fact('Цель',npc.motivation)}
    ${familyDetails(state,npc,history)}
    ${ward}
    ${npc.memories.length?`<h3>Встречи с героями</h3>${npc.memories.slice(-6).reverse().map(m=>`<p class="fact">${esc(stamp(m.time))} · ${esc(heroName(state,m.actorId))} · ${esc(m.text)}</p>`).join('')}`:''}`;
}
export function legacyDetails(state,former) {
  const {profile,relations,time}=former;
  const snapshot={...state,hero:profile};
  const contacts=Object.entries(relations).filter(([,relation])=>relation!==0).map(([id,relation])=>
    fact(esc(byId(state.npcs,id)?.name??heroName(state,id)),relationLabel(relation)+' ('+relation+')')).join('');
  return `${former.startedAt!==undefined?fact('Начало пути',stamp(former.startedAt)):''}
    ${fact(successionReasons[former.reason]??'Гибель',stamp(time)+' · '+byId(state.locations,profile.location).name)}
    ${former.successorId?fact('Следующий герой',heroName(state,former.successorId)):''}
    ${profileDetails(snapshot)}
    ${former.estate?estateDetails(state,former.estate):'<h3>Переданное имущество</h3>'+fact('Монеты',String(profile.money))+bagDetails(snapshot)}
    ${contacts?'<h3>'+(!former.reason||former.reason==='death'?'Отношения на момент гибели':'Отношения на момент перехода')+'</h3>'+contacts:''}
    ${profile.notes.length?'<h3>Личные заметки</h3>'+profile.notes.slice().reverse().map(note=>fact(stamp(note.time),note.text)).join(''):''}`;
}
export function worldDetails(state) {
  const heroLocation=here(state);
  const population=state.npcs.filter(npc=>npc.alive);
  const adults=population.filter(isAdult).length;
  return `${fact('Вселенная',genres[state.world.genre].label)}${fact('Описание',state.world.description)}
  ${fact('История',state.world.history)}${fact('Законы',state.world.laws)}
  ${fact('Условия',clock(state.time).season+' · '+state.weather)}
  ${fact('Фракции',state.factions.map(x=>x.name+' ('+x.power+'/10)').join(', '))}
  ${fact('Отношения между фракциями',String(state.factionRelation))}
  ${fact('Жители мира',population.length+' · Взрослые '+adults+' · Дети и подростки '+(population.length-adults))}
  <h3>Доступные пути</h3>${heroLocation.links.map(id=>`<p class="fact">${icon('map')} ${esc(byId(state.locations,id).name)}</p>`).join('')}
  <h3>Посещённые места</h3>${state.hero.visited.map(id=>`<p class="fact">${esc(byId(state.locations,id).name)}</p>`).join('')}`;
}
export function worldsList(items,active) {
  return items.length?items.map(world=>`<article class="panel world-row">
      <div><h3>${esc(world.name)}</h3><p>${esc(genres[world.genre].label)} · ${esc(world.hero)} · Ход ${world.revision}
        ${world.id===active?' · <span class="current-mark">Текущий мир</span>':''}</p></div>
      <div class="button-row">
        <button type="button" class="button button-primary small" data-load="${esc(world.id)}">Продолжить</button>
        <button type="button" class="button button-outline small" data-export="${esc(world.id)}">${icon('download')} Экспорт</button>
        ${typeof CompressionStream==='function'&&(!window.IWAndroid||window.IWAndroid.exportBinarySave)?`<button type="button" class="button button-outline small" data-export="${esc(world.id)}" data-compressed>${icon('archive')} Сжатый архив</button>`:''}
        ${world.manual!==null?`<button type="button" class="button button-outline small" data-checkpoint="${esc(world.id)}">Копия ручного сохранения · ${world.manual}</button>`:''}
        ${world.preSwitch!=null?`<button type="button" class="button button-outline small" data-pre-switch="${esc(world.id)}">Копия до смены героя · ${world.preSwitch}</button>`:''}
      </div>
    </article>`).join(''):'<p class="panel startup empty">Пока нет сохранённых миров.</p>';
}
export function journalShell(state, history) {
  const quests=state.quests.slice().sort((a,b)=>a.status.localeCompare(b.status)).slice(0,25).map(q=>
    `<div class="timeline-item"><strong>${esc(q.title)}</strong><small>${q.status==='resolved'?'Завершено':'В процессе · '+q.progress+'/2'}</small><small>${esc(q.detail)}</small></div>`).join('');
  const promises=state.obligations.slice(-15).reverse().map(q=>
    `<div class="timeline-item">${esc(q.detail)}<small>${esc(heroName(state,q.actorId))} → ${esc(byId(state.npcs,q.npc)?.name)} · ${q.status==='fulfilled'?'Выполнено':(q.actorId??'hero')===state.hero.id?'Открыто':state.succession?'Открыто у прежнего героя':'Открыто на момент гибели'}</small>
    ${state.hero.alive&&!state.succession?.closed&&q.status==='open'&&(q.actorId??'hero')===state.hero.id?
      `<form data-obligation="${esc(q.id)}" class="obligation-editor"><label>Тип обязательства<select name="kind">${obligationKinds.map(kind=>`<option value="${esc(kind)}" ${kind===(q.kind??'personal')?'selected':''}>${esc(obligationLabels[kind]??kind)}</option>`).join('')}</select></label><button class="button button-outline small" type="submit">Сохранить</button></form>`:''}
    ${q.transfers?.map(change=>`<small>${esc(stamp(change.time))} · Передано от ${esc(heroName(state,change.from))} к ${esc(heroName(state,change.to))}</small>`).join('')??''}</div>`).join('');
  const recentEvents=history.slice().reverse().map(entry=>visibleEvents(state,entry.events));
  const events=recentEvents.flat().slice(0,15).map(e=>
    `<div class="timeline-item">${esc(e.text)}<small>${esc(stamp(e.time))}</small></div>`).join('');
  const milestones=[];
  for(const entryEvents of recentEvents){
    if(milestones.length>=8)break;
    milestones.push(...entryEvents.filter(event=>settlementNewsTypes.has(event.type)).reverse());
  }
  const settlementNews=milestones.slice(0,8).map(event=>
    `<div class="timeline-item">${esc(event.text)}<small>${esc(stamp(event.time))} · ${esc(byId(state.locations,event.location)?.name)}</small>
      <div class="event-people">${event.actors.map(id=>byId(state.npcs,id)).filter(Boolean).map(person=>
        `<button type="button" class="side-link" data-npc="${esc(person.id)}">${esc(person.name)}</button>`).join('')}</div></div>`).join('');
  const notes=state.hero.notes.slice(-10).reverse().map(n=>
    `<div class="timeline-item">${esc(n.text)}<small>${esc(stamp(n.time))}</small></div>`).join('');
  const lineage=state.lineage??[];
  const former=lineage.slice().reverse().map(record=>
    `<button class="npc-line generation-row" type="button" data-former="${esc(state.succession?record.revision:record.id)}"><span>${esc(record.profile.name)}${record.reason?`<small>${esc(successionReasons[record.reason])}</small>`:''}</span><span class="relation">${esc(stamp(record.time))}</span>${icon('chevron')}</button>`).join('');
  const currentGeneration=`<div class="timeline-item"><strong>${esc(state.hero.name)}</strong><small>${state.succession?.closed?'История завершена':state.hero.alive?'Текущий герой':'Путь завершён'} · ${esc(stamp(lineage.at(-1)?.time??history[0].time))}</small></div>`;
  const generations=state.succession?panel('Поколения','person',currentGeneration+former):former?panel('Прежние герои','person',former):'';
  return `<div class="journal-grid"><div class="journal-list"><label class="panel search-label">Поиск по истории<input id="journal-search" type="search" placeholder="Например, торговец"></label><div id="journal-entries"></div></div>
    <aside class="journal-aside">${generations}${panel('Текущие дела','flag',quests||'<p class="empty">Нет записей.</p>')}
    ${panel('Обещания','bubble',promises||'<p class="empty">Нет обещаний.</p>')}
    ${panel('Заметки','book',notes||'<p class="empty">Нет заметок.</p>')}
    ${settlementNews?panel('Жизнь поселений','person',settlementNews):''}
    ${panel('События мира','mist',events||'<p class="empty">Пока без новостей.</p>')}</aside></div>`;
}
export function journalEntries(state,entries,page,step) {
  if(!entries.length)return '<p class="panel startup empty">Совпадений нет.</p>';
  const last=Math.ceil(entries.length/step);
  const rows=entries.slice(page*step,(page+1)*step).map((entry,i)=>
    `<details class="panel journal-row" ${i===0&&page===0?'open':''}><summary><small>Ход ${entry.revision}${state.lineage?.length?' · '+esc(heroName(state,entry.actorId)):''}</small>${esc(entry.title)} ${entry.action?'· '+esc(entry.action.slice(0,100)):''}</summary><div class="scene">${scene(entry,null,true,state)}</div></details>`).join('');
  return rows+(last>1?`<div class="pager"><button class="button button-outline small" data-page="-1" ${page===0?'disabled':''}>Новее</button><span>${page+1} из ${last}</span><button class="button button-outline small" data-page="1" ${page+1===last?'disabled':''}>Старее</button></div>`:'');
}
