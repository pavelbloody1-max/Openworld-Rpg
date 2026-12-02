import { areCloseKin, pairKey } from './kinship.js';

const knowledgeLimit=100;

function archiveAccess(state,record) {
  const reader=state.hero.id;
  if(areCloseKin(state,reader,record.id))return true;
  const relationship=pairKey(reader,record.id);
  if(state.family?.unions?.some(union=>pairKey(union.a,union.b)===relationship&&
    (union.end===null||union.cause==='death')))return true;
  return record.estate?.shares?.some(share=>share.id===reader&&share.inventory.note>0)??false;
}

export function familyArchiveEntries(state) {
  if(!state.succession||!state.hero.alive)return [];
  const known=new Set((state.hero.knowledge??[]).map(entry=>entry.id));
  const available=Math.min(3,knowledgeLimit-known.size);
  if(available<=0)return [];
  const entries=[];
  const lineage=state.lineage??[];
  for(let i=lineage.length-1;i>=0&&entries.length<available;i--){
    const record=lineage[i];
    const notes=record.profile.notes;
    if(!notes.length||record.id===state.hero.id||!archiveAccess(state,record))continue;
    for(let n=notes.length-1;n>=0&&entries.length<available;n--){
      const {shared,text}=notes[n];
      if(!shared||known.has(shared))continue;
      entries.push({id:shared,text:text.slice(0,400)});
      known.add(shared);
    }
  }
  return entries;
}

export function shareFamilyNote(state) {
  if(!state.succession||!state.hero.alive)return {ok:false,text:'Семейный архив сейчас недоступен.'};
  const notes=state.hero.notes;
  const note=notes.at(-1);
  if(!note?.text.trim())return {ok:false,text:'В журнале героя пока нет записей.'};
  if(note.shared)return {ok:false,text:'Последняя запись уже оставлена в семейном архиве.'};
  const prefix='family-note-'+state.revision+'-';
  const count=notes.filter(item=>item.shared?.startsWith(prefix)).length;
  note.shared=prefix+count;
  return {ok:true,text:'Последняя запись оставлена в семейном архиве.'};
}

export function rememberFamilyArchive(state) {
  const entries=familyArchiveEntries(state);
  if(!entries.length)return {ok:false,text:'В семейном архиве нет новых доступных записей.'};
  state.hero.knowledge??=[];
  state.hero.knowledge.push(...entries);
  return {ok:true,text:'Вы прочитали записи семейного архива. '+entries.map(entry=>'«'+entry.text+'»').join(' ')};
}
