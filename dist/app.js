import { hydrateIcons, icon } from './icons.js';
import { genres, difficulties, itemIds, itemInfo, skillLabels } from './game/catalog.js';
import { heroName } from './game/character.js';
import { classifyObligation, closeStory, configureSuccession, previewSuccession, resumeStory, succeedHero, successorCandidates, switchHero, takeWard, writeWill } from './game/succession.js';
import { createAI, defaultAI } from './game/ai.js';
import { createCampaign, generateCharacter, playTurn } from './game/session.js';
import { decodeSaveFile, encodeSave, encodeSaveFile, MAX_SAVE_BYTES, openLibrary } from './game/save.js';
import { byId, normalize } from './game/util.js';
import { here } from './game/world.js';
import * as view from './views.js';

const $=id=>document.getElementById(id);
const worldForm=$('world-form'), settingsForm=$('settings-form'), input=$('action-input');
const successorForm=$('succession-form');
const legacySuccessorForm=$('legacy-succession-form');
const policyForm=$('succession-policy-form'), willForm=$('will-form');
const detailsDialog=$('details-dialog'), detailsTitle=$('details-title'), detailsBody=$('details-body'), detailsBack=$('details-back');
const readLocal=(key,fallback=null)=>{try{return localStorage.getItem('iw-'+key)??fallback;}catch{return fallback;}};
const writeLocal=(key,value)=>{try{localStorage.setItem('iw-'+key,value);}catch{}};
const field=(form,name)=>form.elements.namedItem(name);
const pageSize=20;
let library,state,history=[],selected='play',running=false,loadingWorld=false,toastTimer,settings={...defaultAI};
let journalPage=0;
let detailsOpener, detailsNPC;
const profilePath=[];

function showToast(message) {
  const toast=$('toast');
  toast.textContent=message;
  toast.hidden=false;
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>{toast.hidden=true;},5000);
}
function report(error, element=null) {
  const message=error?.message||'Произошла ошибка.';
  if(element)element.textContent=message;
  else showToast(message);
}
function saved(message='Прогресс сохранён') {
  $('save-status').innerHTML=icon('check')+' '+view.esc(message);
}
function setPlaying(disabled) {
  input.disabled=disabled;
  $('send-button').disabled=disabled;
  for(const button of $('suggestions').querySelectorAll('button'))button.disabled=disabled;
  for(const id of ['succession-button','resume-story'])$(id).disabled=running;
}

function renderPlay() {
  const entry=history.at(-1), place=here(state);
  const {alive}=state.hero;
  const closed=Boolean(state.succession?.closed);
  const canPlay=alive&&!closed;
  const classic=!state.succession&&!alive;
  const ending=state.succession?.mode==='end';
  $('banner').dataset.genre=state.world.genre;
  $('banner').innerHTML=view.banner(state);
  $('mode-tag').textContent=view.engineLabel(entry.engine);
  $('mode-tag').className='mode-tag '+entry.engine;
  $('current-scene').innerHTML=view.scene(entry,entry.revision===0&&place.name==='Туманная застава'?'У ворот Туманной заставы':null,false,state);
  $('suggestions').innerHTML=canPlay?view.options(state,entry,running):'';
  $('sidebar').innerHTML=view.sidebar(state);
  $('action-form').hidden=!canPlay;
  $('succession-action').dataset.playing=String(canPlay);
  $('succession-action-text').textContent=closed?'Кампания сохранена. Можно вернуться к этой развилке.':alive?'':classic?
    'Передайте имущество новому герою и продолжите эту кампанию.':'Выберите жителя, который продолжит историю, или завершите её.';
  $('succession-action-text').hidden=canPlay;
  $('succession-button').hidden=closed;
  $('succession-button-label').textContent=classic?'Создать преемника':ending?'Завершить историю':alive?'Сменить героя':'Выбрать продолжение';
  $('resume-story').hidden=!closed;
  const oldAge=state.succession?.deaths?.[state.hero.id]?.cause==='old-age';
  $('actions-heading').lastChild.textContent=closed?'История завершена':canPlay?'Ваше действие':oldAge?'Герой умер от старости':'Герой погиб';
  setPlaying(running||!canPlay);
}
function renderJournalList() {
  const search=normalize($('journal-search').value);
  const entries=history.slice().reverse().filter(e=>!search||normalize([heroName(state,e.actorId),e.action,e.title,e.story,e.flavor,...e.results.map(x=>x.text),...view.visibleEvents(state,e.events).map(x=>x.text)].join(' ')).includes(search));
  journalPage=Math.min(journalPage,Math.max(0,Math.ceil(entries.length/pageSize)-1));
  $('journal-entries').innerHTML=view.journalEntries(state,entries,journalPage,pageSize);
}
function renderJournal() {
  $('journal-data').innerHTML=view.journalShell(state,history);
  journalPage=0;
  renderJournalList();
  $('journal-search').addEventListener('input',()=>{journalPage=0;renderJournalList();});
}
async function setView(next, scroll=true) {
  if(!state)return;
  selected=next;
  for(const key of ['play','journal','worlds'])$(key+'-view').hidden=next!==key;
  for(const tab of document.querySelectorAll('.tabs [data-view]')){
    if(tab.dataset.view===next)tab.setAttribute('aria-current','page');
    else tab.removeAttribute('aria-current');
  }
  $('startup').hidden=true;
  if(next==='play')renderPlay();
  if(next==='journal')renderJournal();
  if(next==='worlds')$('world-list').innerHTML=view.worldsList(await library.list(),state.id);
  if(scroll)window.scrollTo(0,0);
}
function useCampaign(loaded) {
  state=loaded.state;
  history=loaded.history;
  writeLocal('current',state.id);
  input.value='';
  saved(loaded.recovered?'Восстановлен предыдущий снимок':'Прогресс сохранён');
  return setView('play');
}
async function newCampaign(config,model=null) {
  const created=await createCampaign(config,model);
  await library.append(created.state,created.entry,null);
  await useCampaign({state:created.state,history:[created.entry]});
}
function renderDetails(title,body) {
  detailsTitle.textContent=title;
  detailsBody.innerHTML=body;
  detailsBack.hidden=profilePath.length===0;
  if(!detailsDialog.open)detailsDialog.showModal();
  detailsBody.scrollTop=0;
  detailsTitle.focus({preventScroll:true});
}
function details(title,body,opener) {
  profilePath.length=0;
  detailsOpener=opener;
  detailsNPC=null;
  renderDetails(title,body);
}
function personDetails(npc, opener=detailsOpener) {
  return npc.id===state.hero.id?view.profileDetails(state,history):view.npcDetails(npc,state,history,{wardActions:!opener?.closest('#succession-dialog')});
}
function openNPCDetails(id,button) {
  const npc=byId(state.npcs,id);
  if(!npc)return;
  const body=personDetails(npc,detailsDialog.contains(button)?detailsOpener:button);
  if(detailsDialog.contains(button)){
    profilePath.push({
      id:detailsNPC,
      treeOpen:detailsBody.querySelector('.family-tree')?.open,
      scrollTop:detailsBody.scrollTop,
      focusIndex:[...detailsBody.querySelectorAll('[data-family-npc]')].indexOf(button)
    });
    renderDetails(npc.name,body);
  }else details(npc.name,body,button);
  detailsNPC=id;
}
detailsBack.addEventListener('click',()=>{
  const previous=profilePath.pop();
  if(!previous)return;
  const npc=byId(state.npcs,previous.id);
  if(!npc)return;
  detailsNPC=npc.id;
  renderDetails(npc.name,personDetails(npc));
  if(previous.treeOpen)detailsBody.querySelector('.family-tree').open=true;
  detailsBody.scrollTop=previous.scrollTop;
  detailsBody.querySelectorAll('[data-family-npc]')[previous.focusIndex]?.focus({preventScroll:true});
});
detailsDialog.addEventListener('close',()=>{
  detailsOpener?.focus({preventScroll:true});
  detailsOpener=null;
  detailsNPC=null;
  profilePath.length=0;
});
function updateGenre() {
  const genre=$('genre-select').value;
  const def=genres[genre];
  field(worldForm,'worldName').placeholder=def.title;
  field(worldForm,'location').placeholder=def.places[0];
  $('occupation-field').placeholder=def.roles[0];
  const effective=['economy','craft','exploration',...def.tags];
  const labels={economy:'Торговля',craft:'Ремесло и строительство',exploration:'Исследования',survival:'Голод и жажда',combat:'Бой'};
  $('mechanics-options').innerHTML=effective.map(key=>`<label class="check"><input type="checkbox" name="mechanic-${key}" checked>${labels[key]}</label>`).join('');
  $('inventory-fields').innerHTML=itemIds.map(id=>`<label>${view.esc(itemInfo({world:{tool:def.tool}},id).name)}<input name="inventory-${id}" type="number" min="0" max="12" placeholder="${({food:2,water:2,tool:1,note:1})[id]??0}"></label>`).join('');
}
function fillCharacter(c) {
  for(const key of ['name','age','race','occupation','origin','appearance','personality','status','biography','goals','strengths','weaknesses','abilities']){
    const value=c[key];
    field(worldForm,key==='name'?'heroName':key).value=Array.isArray(value)?value.join(', '):typeof value==='string'||typeof value==='number'?value:'';
  }
  for(const key of Object.keys(skillLabels))field(worldForm,'skill-'+key).value=c.skills?.[key]??'';
}
function getSettings() {
  return Object.fromEntries(['mode','url','model','key'].map(key=>[key,field(settingsForm,key).value.trim()]));
}
function updateSettingsFields() {
  const mode=field(settingsForm,'mode').value;
  $('ai-fields').hidden=mode==='rules';
  $('key-field').hidden=mode!=='cloud';
  field(settingsForm,'url').placeholder=mode==='ollama'?'http://127.0.0.1:11434':mode==='llama'?'http://127.0.0.1:8081/v1':'https://провайдер.example/v1';
  $('ai-note').textContent=mode==='rules'?'Симуляция и сохранения работают без интернета. Повествование формируется игровыми правилами.':
    mode==='ollama'?'Запустите Ollama на этом устройстве и разрешите origin страницы в OLLAMA_ORIGINS. После загрузки модели интернет не нужен.':
    mode==='llama'?'Запустите llama-server с загруженным файлом GGUF. Укажите адрес /v1 и имя модели из параметра --alias.':
    'Ход и часть истории отправляются на указанный вами HTTPS-адрес. Провайдер должен разрешать запросы браузера. Стоимость и лимиты определяет провайдер.';
}

async function submitTurn(event) {
  event.preventDefault();
  const action=input.value.trim();
  if(!action||!state?.hero.alive||state.succession?.closed||running||loadingWorld)return;
  running=true;
  $('turn-status').textContent=settings.mode==='rules'?'Обработка…':'Ожидаем модель…';
  setPlaying(true);
  try{
    const advanced=await playTurn(state,action,{history,ai:createAI(settings)});
    await library.append(advanced.state,advanced.entry,state.revision);
    state=advanced.state;
    history.push(advanced.entry);
    input.value='';
    saved();
  }catch(error){report(error);}
  finally{
    running=false;
    $('turn-status').textContent='';
    if(selected==='play')renderPlay();
    if(selected==='journal')renderJournal();
    if(selected==='worlds')await setView('worlds',false).catch(report);
  }
}

async function exportCampaign(id,compressed=false) {
  const loaded=await library.load(id);
  const name='infinite-worlds-'+id.slice(0,8)+'-turn-'+loaded.state.revision+'.json';
  const bridge=window.IWAndroid;
  const canCompress=typeof CompressionStream==='function'&&(!bridge||bridge.exportBinarySave);
  if(!compressed){
    try{
      const text=await encodeSave(loaded.state,loaded.history);
      if(bridge?.exportSave)bridge.exportSave(name,text);
      else downloadSave(name,new Blob([text],{type:'application/json'}));
      return;
    }catch(error){
      if(!canCompress||error.message!=='Размер сохранения превышает 32 МБ.')throw error;
    }
  }
  const blob=await encodeSaveFile(loaded.state,loaded.history,{compressed:true});
  if(bridge?.exportBinarySave){
    const dataURL=await new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>resolve(reader.result);
      reader.onerror=()=>reject(reader.error);
      reader.readAsDataURL(blob);
    });
    if(!bridge.exportBinarySave(name+'.gz',dataURL.slice(dataURL.indexOf(',')+1)))throw Error('Не удалось передать архив в Android.');
  }else downloadSave(name+'.gz',blob);
}
function downloadSave(name, blob) {
  const url=URL.createObjectURL(blob);
  const anchor=document.createElement('a');
  anchor.href=url;
  anchor.download=name;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
  showToast('Сохранение экспортировано.');
}

document.addEventListener('click',async event=>{
  const button=event.target.closest('button');
  if(!button)return;
  if(button.hasAttribute('data-close')){
    button.closest('dialog').close();
    return;
  }
  if(button.dataset.view){setView(button.dataset.view).catch(report);return;}
  if(!library||!state)return;
  if(button.dataset.ward){
    const npc=byId(state.npcs,detailsNPC);
    if(!npc)return;
    const opener=detailsOpener;
    const openedDialog=opener?.closest('dialog');
    saveTransition(()=>takeWard(state,{childId:npc.id,adopt:button.dataset.ward==='adopt'}),{
      controls:detailsBody,after:()=>{
        if(!detailsDialog.open)return;
        if(!openedDialog)detailsOpener=[...document.querySelectorAll('[data-npc]')].find(item=>item.dataset.npc===opener?.dataset.npc);
        const updated=byId(state.npcs,npc.id);
        renderDetails(updated.name,personDetails(updated));
      }
    });
    return;
  }
  if(button.classList.contains('new-world')){
    if(running||loadingWorld){showToast('Дождитесь завершения текущего действия.');return;}
    worldForm.reset();
    $('world-error').textContent='';
    updateGenre();
    $('world-dialog').showModal();
    return;
  }
  if(button.dataset.command){
    const command=button.dataset.command;
    if(command==='profile'){
      details(state.hero.name,view.profileDetails(state,history),button);
      detailsNPC=state.hero.id;
    }
    if(command==='inventory')details('Инвентарь',view.bagDetails(state),button);
    if(command==='world-info')details(state.world.name,view.worldDetails(state),button);
    if(command==='journal')setView('journal').catch(report);
    if(command==='succession-policy')openPolicy();
    if(command==='will')openWill();
    return;
  }
  if(button.dataset.npc||button.dataset.familyNpc){
    openNPCDetails(button.dataset.npc??button.dataset.familyNpc,button);
    return;
  }
  if(button.dataset.former){
    const former=state.succession?state.lineage?.find(record=>record.revision===Number(button.dataset.former)):byId(state.lineage??[],button.dataset.former);
    if(former)details(former.profile.name,view.legacyDetails(state,former),button);
    return;
  }
  if(button.dataset.suggestion!==undefined){
    const suggestion=history.at(-1).suggestions[Number(button.dataset.suggestion)];
    if(!suggestion||running)return;
    input.value=suggestion;
    input.focus({preventScroll:true});
    return;
  }
  if(button.dataset.page){journalPage+=Number(button.dataset.page);renderJournalList();return;}
  const target=button.dataset.load??button.dataset.checkpoint??button.dataset.preSwitch??button.dataset.export;
  if(target){
    if(running||loadingWorld){showToast('Дождитесь завершения текущего действия.');return;}
    loadingWorld=true;
    button.disabled=true;
    try{
      if(button.dataset.export)await exportCampaign(target,button.hasAttribute('data-compressed'));
      else {
        const snapshot=button.dataset.preSwitch?'succession':Boolean(button.dataset.checkpoint);
        const loaded=await library.load(target,snapshot);
        await useCampaign(snapshot?await library.importCopy(loaded):loaded);
        if(snapshot)showToast('Снимок загружен в отдельную кампанию.');
      }
    }catch(error){report(error);}
    finally{loadingWorld=false;button.disabled=false;}
  }
});

async function saveTransition(operation, {dialog,error,checkpoint=false,focus,controls=dialog,after}={}) {
  if(!state||running||loadingWorld)return;
  loadingWorld=true;
  const buttons=[...(controls?.querySelectorAll('button:not(:disabled)')??[])];
  for(const button of buttons)button.disabled=true;
  if(error)error.textContent='';
  try{
    const next=operation();
    await library.append(next.state,next.entry,state.revision,{checkpoint});
    state=next.state;
    history.push(next.entry);
    if(checkpoint)input.value='';
    dialog?.close();
    saved(checkpoint?'Сохранён снимок перед сменой героя':'Прогресс сохранён');
    await setView(selected,checkpoint);
    if(focus)document.querySelector(focus)?.focus({preventScroll:true});
    after?.();
  }catch(failure){report(failure,error);}
  finally{
    loadingWorld=false;
    for(const button of buttons)button.disabled=false;
    if(selected==='play')setPlaying(running||!state.hero.alive||state.succession?.closed);
  }
}

$('journal-data').addEventListener('submit',event=>{
  const form=event.target;
  if(!form.dataset.obligation)return;
  event.preventDefault();
  const id=form.dataset.obligation, kind=field(form,'kind').value;
  saveTransition(()=>classifyObligation(state,{id,kind}),{controls:form});
});

const options=(labels,selected)=>Object.entries(labels).map(([id,label])=>
  `<option value="${view.esc(id)}" ${id===selected?'selected':''}>${view.esc(label)}</option>`).join('');
const livingResidents=()=>state.npcs.filter(person=>person.alive&&person.id!==state.hero.id);
function residentOptions(selected) {
  const residents=livingResidents();
  const previous=byId(state.npcs,selected);
  if(previous&&!previous.alive)residents.push({...previous,name:previous.name+' · нет в живых'});
  return '<option value="">Выберите жителя</option>'+options(Object.fromEntries(residents.map(person=>[person.id,person.name])),selected);
}

const targetChoice=()=>successorForm.querySelector('input[name="target"]:checked')?.value;
const declines=()=>[...$('succession-declines').querySelectorAll('input:checked')].map(e=>e.value);
const handoffReason=()=>state.hero.alive?field(successorForm,'reason').value:'death';

function updateSuccessionPreview() {
  const targetId=targetChoice(), reason=handoffReason(), declined=declines();
  const preview=$('succession-preview'), message=$('succession-error');
  preview.hidden=true;
  message.textContent='';
  const declineField=$('succession-declines');
  try{
    if(!targetId)return;
    const base=previewSuccession(state,{targetId,reason});
    const plan=declined.length?previewSuccession(state,{targetId,reason,declined}):base;
    const shares=[...(base.estate?.shares??[]),...(plan.estate?.shares??[])];
    const residents=new Map(shares.map(share=>[share.id,share.name??byId(state.npcs,share.id)?.name??heroName(state,share.id)]));
    for(const id of declined)if(!residents.has(id))residents.set(id,byId(state.npcs,id)?.name??heroName(state,id));
    const declineKey=JSON.stringify([...residents.keys()]);
    if(declineField.dataset.key!==declineKey){
      declineField.dataset.key=declineKey;
      declineField.innerHTML=residents.size?`<fieldset class="succession-fieldset"><legend>Отказ от наследства</legend>${[...residents].map(([id,name])=>
        `<label class="check succession-check"><input type="checkbox" value="${view.esc(id)}" ${declined.includes(id)?'checked':''}>${view.esc(name)} отказывается от доли</label>`).join('')}</fieldset>`:'';
    }
    declineField.hidden=!residents.size;
    preview.innerHTML=view.successionPreview(state,plan);
    preview.hidden=false;
  }catch(failure){report(failure,message);}
  finally{updateSuccessionConsent();}
}

function updateSuccessionConsent() {
  const visible=!$('succession-preview').hidden;
  $('succession-confirm-field').hidden=!visible;
  $('confirm-successor').hidden=!visible;
  $('confirm-successor').disabled=!visible||!field(successorForm,'confirmed').checked;
  $('close-story').disabled=!field(successorForm,'closeConfirmed').checked;
}

function openSuccession() {
  successorForm.reset();
  const candidates=state.succession?.mode==='end'?[]:successorCandidates(state);
  $('succession-context').textContent=state.hero.name+' · '+(state.hero.alive?'Выберите существующего жителя и просмотрите условия перехода.':'Путь героя завершён. Выберите, как продолжить кампанию.');
  const choosing=state.succession?.mode!=='end';
  $('succession-title').textContent=choosing?'Смена героя':'Завершение истории';
  $('succession-reason-field').hidden=!state.hero.alive||!choosing;
  $('succession-candidates').hidden=!choosing;
  $('succession-candidates').innerHTML=choosing?view.successionCandidates(state,candidates,handoffReason()):'';
  if(!choosing)$('succession-context').textContent='По правилам этой кампании здесь можно завершить историю.';
  $('succession-declines').innerHTML='';
  $('succession-declines').hidden=true;
  delete $('succession-declines').dataset.key;
  $('succession-close-field').hidden=false;
  updateSuccessionPreview();
  $('succession-dialog').showModal();
  $('succession-title').focus({preventScroll:true});
}

$('succession-button').addEventListener('click',()=>{
  if(!state||state.succession?.closed||running||loadingWorld)return;
  try{
    if(state.succession||state.hero.alive){openSuccession();return;}
    legacySuccessorForm.reset();
    field(legacySuccessorForm,'occupation').placeholder=genres[state.world.genre].roles[0];
    $('legacy-succession-summary').textContent='Место начала — «'+here(state).name+'». В наследство перейдут предметы, экипировка и '+state.hero.money+' мон. Дела мира продолжатся.';
    $('legacy-succession-error').textContent='';
    $('legacy-succession-dialog').showModal();
  }catch(failure){report(failure);}
});
legacySuccessorForm.addEventListener('submit',event=>{
  event.preventDefault();
  if(state?.hero.alive)return;
  saveTransition(()=>succeedHero(state,Object.fromEntries(new FormData(legacySuccessorForm))),
    {dialog:$('legacy-succession-dialog'),error:$('legacy-succession-error'),checkpoint:true});
});
successorForm.addEventListener('change',event=>{
  const {name}=event.target;
  if(name==='confirmed'||name==='closeConfirmed'){
    if(event.target.checked)field(successorForm,name==='confirmed'?'closeConfirmed':'confirmed').checked=false;
    updateSuccessionConsent();
    return;
  }
  field(successorForm,'confirmed').checked=false;
  if(name==='target'||name==='reason'){
    $('succession-declines').innerHTML='';
    $('succession-declines').hidden=true;
    delete $('succession-declines').dataset.key;
  }
  updateSuccessionPreview();
});
successorForm.addEventListener('submit',event=>{
  event.preventDefault();
  if($('confirm-successor').disabled||$('confirm-successor').hidden)return;
  const targetId=targetChoice(), reason=handoffReason(), declined=declines();
  saveTransition(()=>switchHero(state,{targetId,reason,confirmed:field(successorForm,'confirmed').checked,declined}),
    {dialog:$('succession-dialog'),error:$('succession-error'),checkpoint:true});
});
$('close-story').addEventListener('click',()=>{
  if(!field(successorForm,'closeConfirmed').checked)return;
  saveTransition(()=>closeStory(state),{dialog:$('succession-dialog'),error:$('succession-error'),focus:'#resume-story'});
});
$('resume-story').addEventListener('click',()=>{
  saveTransition(()=>resumeStory(state),{focus:'#succession-button'});
});

const successionModeHelp={free:'Можно выбрать любого доступного живого жителя.',heir:'Кампанию продолжит наследник по выбранному порядку.',end:'После завершения пути героя кампанию можно закрыть.'};
const customSplit=Object.fromEntries(['equal','seniority','designated','lineage'].map(id=>[id,view.successionPolicies[id]]));
const customCategories={...view.kinshipLabels,relative:'Любые родственники',adoptive:'Приёмные родственники',designated:'Назначенный наследник',other:'Другие жители'};

function addPriority(id) {
  $('custom-priority').insertAdjacentHTML('beforeend',`<div class="succession-edit-row"><label>Категория наследников<select name="priority">${options(customCategories,id)}</select></label>
    <button type="button" class="icon-button" data-move-row="up" aria-label="Выше в порядке">↑</button><button type="button" class="icon-button" data-remove-row aria-label="Убрать степень родства">×</button></div>`);
}
function updatePolicyFields() {
  const mode=field(policyForm,'mode').value, policy=field(policyForm,'policy').value;
  $('succession-policy-help').textContent=successionModeHelp[mode];
  $('designated-heir-field').hidden=policy!=='designated'&&!(policy==='custom'&&(field(policyForm,'split').value==='designated'||[...$('custom-priority').querySelectorAll('select')].some(select=>select.value==='designated')));
  $('custom-priority-field').hidden=policy!=='custom';
}
function openPolicy() {
  if(running||loadingWorld||!state.hero.alive||state.succession?.closed)return;
  const {mode='free',policy='equal',designated,custom}=state.succession??{};
  field(policyForm,'mode').innerHTML=options(view.successionModes,mode);
  field(policyForm,'policy').innerHTML=options(view.successionPolicies,policy);
  field(policyForm,'designated').innerHTML=residentOptions(designated);
  field(policyForm,'split').innerHTML=options(customSplit,custom?.split??'equal');
  field(policyForm,'testament').checked=custom?.testament??true;
  field(policyForm,'allowNonKin').checked=custom?.allowNonKin??false;
  $('custom-priority').innerHTML='';
  for(const id of custom?.order??['child','spouse','descendant','parent','sibling'])addPriority(id);
  $('succession-policy-error').textContent='';
  updatePolicyFields();
  $('succession-policy-dialog').showModal();
}
policyForm.addEventListener('change',updatePolicyFields);
$('add-priority').addEventListener('click',()=>{
  const used=new Set([...$('custom-priority').querySelectorAll('select')].map(select=>select.value));
  const next=Object.keys(customCategories).find(id=>!used.has(id));
  if(!next)return;
  addPriority(next);
  $('custom-priority').lastElementChild.querySelector('select').focus();
});
policyForm.addEventListener('submit',event=>{
  event.preventDefault();
  const data=new FormData(policyForm), mode=data.get('mode'), policy=data.get('policy');
  const designated=$('designated-heir-field').hidden?null:data.get('designated')||null;
  const custom=policy==='custom'?{order:data.getAll('priority'),split:data.get('split'),testament:data.has('testament'),allowNonKin:data.has('allowNonKin')}:undefined;
  saveTransition(()=>configureSuccession(state,{mode,policy,designated,custom}),
    {dialog:$('succession-policy-dialog'),error:$('succession-policy-error'),focus:'[data-command="succession-policy"]'});
});

function addWillHeir({id,weight=1,items={}}={}) {
  const holdings=state.hero.inventory;
  const things=[...new Set([...Object.keys(holdings),...Object.keys(items)])];
  $('will-heirs').insertAdjacentHTML('beforeend',`<div class="will-heir-row">
    <div class="succession-edit-row"><label>Наследник<select name="heir">${residentOptions(id)}</select></label>
    <label>Доля<input name="weight" type="number" min="1" max="${Number.MAX_SAFE_INTEGER}" value="${view.esc(weight)}"></label>
    <button type="button" class="icon-button" data-remove-row aria-label="Убрать наследника">×</button></div>
    ${things.length?`<details class="form-details"><summary>Завещанные вещи</summary><div class="fields">
    ${things.map(key=>`<label>${view.esc(itemInfo(state,key).name)}<input type="number" data-bequest="${view.esc(key)}" min="0" max="${Math.max(holdings[key]??0,items[key]??0)}" value="${view.esc(items[key]??0)}"></label>`).join('')}
    </div></details>`:''}</div>`);
}
function addWillFallback(id) {
  $('will-fallback').insertAdjacentHTML('beforeend',`<div class="succession-edit-row"><label>Запасной наследник<select name="fallback">${residentOptions(id)}</select></label>
    <button type="button" class="icon-button" data-move-row="up" aria-label="Выше в порядке">↑</button><button type="button" class="icon-button" data-remove-row aria-label="Убрать запасного наследника">×</button></div>`);
}
function openWill() {
  if(running||loadingWorld||!state.hero.alive||state.succession?.closed)return;
  const {heirs=[],fallback=[],wishes=''}=state.wills?.[state.hero.id]??{};
  $('will-heirs').innerHTML='';
  $('will-fallback').innerHTML='';
  for(const heir of heirs.length?heirs:[{}])addWillHeir(heir);
  for(const id of fallback.length?fallback:[''])addWillFallback(id);
  field(willForm,'wishes').value=wishes;
  $('will-error').textContent='';
  $('will-dialog').showModal();
}
$('add-will-heir').addEventListener('click',()=>{
  if($('will-heirs').children.length>=livingResidents().length)return;
  addWillHeir();
  $('will-heirs').lastElementChild.querySelector('select').focus();
});
$('add-will-fallback').addEventListener('click',()=>{
  if($('will-fallback').children.length>=livingResidents().length)return;
  addWillFallback();
  $('will-fallback').lastElementChild.querySelector('select').focus();
});
for(const form of [policyForm,willForm])form.addEventListener('click',event=>{
  const button=event.target.closest('button[data-remove-row],button[data-move-row]');
  if(!button)return;
  const row=button.closest('.will-heir-row')??button.closest('.succession-edit-row');
  if(button.hasAttribute('data-move-row')&&row.previousElementSibling){
    row.before(row.previousElementSibling);
    button.focus({preventScroll:true});
  }
  if(button.hasAttribute('data-remove-row')){
    const next=row.nextElementSibling??row.previousElementSibling??row.parentElement.parentElement;
    row.remove();
    next.querySelector('select,button')?.focus();
    if(form===policyForm)updatePolicyFields();
  }
});
willForm.addEventListener('submit',event=>{
  event.preventDefault();
  const heirs=[...$('will-heirs').children].map(row=>({
    id:row.querySelector('[name="heir"]').value,
    weight:row.querySelector('[name="weight"]').valueAsNumber||1,
    items:Object.fromEntries([...row.querySelectorAll('[data-bequest]')].filter(input=>input.valueAsNumber>0).map(input=>[input.dataset.bequest,input.valueAsNumber]))
  })).filter(heir=>heir.id);
  const data=new FormData(willForm);
  const fallback=data.getAll('fallback').filter(Boolean), wishes=data.get('wishes');
  saveTransition(()=>writeWill(state,{heirs,fallback,wishes}),
    {dialog:$('will-dialog'),error:$('will-error'),focus:'[data-command="will"]'});
});

$('action-form').addEventListener('submit',submitTurn);
input.addEventListener('keydown',e=>{
  if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();$('action-form').requestSubmit();}
});
$('genre-select').addEventListener('change',updateGenre);
$('random-character').addEventListener('click',async()=>{
  fillCharacter(await generateCharacter($('genre-select').value,crypto.getRandomValues(new Uint32Array(1))[0]));
});
$('ai-character').addEventListener('click',async()=>{
  const button=$('ai-character'), message=$('world-error');
  button.disabled=true;
  $('create-button').disabled=true;
  message.textContent='Создаём профиль…';
  try{
    const ai=createAI(settings);
    if(!ai)throw Error('Сначала подключите модель в настройках.');
    const prompt=field(worldForm,'aiPrompt').value.trim();
    if(!prompt)throw Error('Опишите замысел персонажа.');
    const profile=await generateCharacter($('genre-select').value,Date.now(),prompt,ai);
    if($('world-dialog').open)fillCharacter(profile);
    message.textContent='Профиль заполнен. Его можно отредактировать.';
  }catch(error){report(error,message);}
  finally{button.disabled=false;$('create-button').disabled=false;}
});
worldForm.addEventListener('submit',async e=>{
  e.preventDefault();
  if(loadingWorld||running||$('ai-character').disabled)return;
  const data=new FormData(worldForm);
  const button=$('create-button'), message=$('world-error');
  const keys=['age','race','occupation','origin','appearance','personality','status','biography','goals','strengths','weaknesses','abilities'];
  const character={name:data.get('heroName'),...Object.fromEntries(keys.map(key=>[key,data.get(key)]))};
  character.skills=Object.fromEntries(Object.keys(skillLabels).map(key=>[key,data.get('skill-'+key)]));
  character.inventory=Object.fromEntries(itemIds.filter(id=>data.get('inventory-'+id)).map(id=>[id,Number(data.get('inventory-'+id))]));
  const mechanics=Object.fromEntries([...$('mechanics-options').querySelectorAll('input')].map(e=>[e.name.replace('mechanic-',''),e.checked]));
  const config={genre:data.get('genre'),name:data.get('worldName'),difficulty:data.get('difficulty'),location:data.get('location'),generations:true,
    description:data.get('description'),history:data.get('history'),rules:data.get('laws'),starter:data.has('starter'),character,mechanics};
  loadingWorld=true;
  button.disabled=true;
  message.textContent='Создаём мир…';
  try{await newCampaign(config,createAI(settings));$('world-dialog').close();}
  catch(error){report(error,message);}
  finally{loadingWorld=false;button.disabled=false;}
});

$('settings-button').addEventListener('click',()=>{
  for(const key of Object.keys(defaultAI))field(settingsForm,key).value=settings[key];
  $('settings-message').textContent='';
  updateSettingsFields();
  $('settings-dialog').showModal();
});
field(settingsForm,'mode').addEventListener('change',updateSettingsFields);
settingsForm.addEventListener('submit',e=>{
  e.preventDefault();
  const next=getSettings();
  try{
    createAI(next);
    settings=next;
    writeLocal('settings',JSON.stringify({...settings,key:''}));
    $('settings-dialog').close();
    showToast('Настройки применены.');
  }catch(error){report(error,$('settings-message'));}
});
$('test-ai').addEventListener('click',async()=>{
  const button=$('test-ai'), message=$('settings-message');
  button.disabled=true;
  message.textContent='Проверяем ответ модели…';
  try{
    const ai=createAI(getSettings());
    const reply=await ai.interpret({input:'Отдыхаю',allowedItems:[],scene:{},memory:{}});
    if(!Array.isArray(reply.intents)||reply.intents[0]?.type!=='rest')throw Error('Модель ответила, но не распознала тестовое действие.');
    message.textContent='Модель доступна и распознала тестовое действие.';
  }catch(error){report(error,message);}
  finally{button.disabled=false;}
});
$('import-button').addEventListener('click',()=>$('import-file').click());
$('import-file').addEventListener('change',async e=>{
  const file=e.target.files[0];
  e.target.value='';
  if(!file||!library||running||loadingWorld)return;
  loadingWorld=true;
  try{
    if(file.size>MAX_SAVE_BYTES)throw Error('Размер сохранения превышает 32 МБ.');
    await useCampaign(await library.importCopy(await decodeSaveFile(file)));
    showToast('Сохранение импортировано как отдельный мир.');
  }catch(error){report(error);}
  finally{loadingWorld=false;}
});

async function init() {
  hydrateIcons();
  $('genre-select').innerHTML=Object.entries(genres).map(([key,genre])=>`<option value="${key}">${view.esc(genre.label)}</option>`).join('');
  $('difficulty-select').innerHTML=Object.entries(difficulties).map(([key,mode])=>`<option value="${key}" ${key==='balanced'?'selected':''}>${view.esc(mode.label)}</option>`).join('');
  $('skill-fields').innerHTML=Object.entries(skillLabels).map(([key,label])=>`<label>${label}<input type="number" name="skill-${key}" min="0" max="4" placeholder="1"></label>`).join('');
  updateGenre();
  try{
    const stored={...defaultAI,...JSON.parse(readLocal('settings','{}')),key:''};
    createAI(stored);
    settings=stored;
  }catch{}
  library=await openLibrary();
  const active=readLocal('current');
  const worlds=await library.list();
  for(const row of worlds.sort((a,b)=>Number(b.id===active)-Number(a.id===active))){
    try {await useCampaign(await library.load(row.id));return;}
    catch(error){report(error);}
  }
  await newCampaign({
    genre:'fantasy',seed:2841,difficulty:'balanced',generations:true,
    character:{name:'Эйра Вейл',age:26,occupation:'Следопыт',origin:'Деревни северного тракта',skills:{might:2,insight:3,charm:2,craft:1},goals:['Выяснить, чья печать на конверте']}
  });
}

document.addEventListener('click',async e=>{
  const button=e.target.closest('[data-manual-save]');
  if(!button||running||loadingWorld||!state)return;
  try{await library.checkpoint(state.id,state.revision);saved('Ручной снимок сохранён');showToast('Ручное сохранение создано. Копия доступна в разделе «Миры».');}
  catch(error){report(error);}
});

const saveControl=document.createElement('button');
saveControl.type='button';
saveControl.className='side-link';
saveControl.id='manual-save';
saveControl.setAttribute('data-manual-save','');
saveControl.innerHTML=icon('archive')+' Сохранить вручную';
$('save-status').before(saveControl);

init().catch(error=>{
  $('startup').textContent='Игра не запустилась. '+(error.message||'Проверьте доступ к хранилищу браузера.');
});
if('serviceWorker' in navigator&&location.hostname!=='appassets.androidplatform.net')
  navigator.serviceWorker.register('/sw.js').catch(()=>{});
