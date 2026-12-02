import { gzipSave, gunzipSave, isGzipSave } from './archive.js';
import { validateEntry, validateHistory, validateState, validateTransition } from './validation.js';

const MAGIC='infinite-worlds';
const VERSION=6;
const DATABASE_VERSION=6;
export const MAX_SAVE_BYTES=32*1024*1024;
export const MAX_EXPANDED_SAVE_BYTES=128*1024*1024;
const encoder=new TextEncoder();

async function digest(text) {
  const hash=await crypto.subtle.digest('SHA-256',typeof text==='string'?encoder.encode(text):text);
  return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
}

async function encode(state,history,maxBytes) {
  validateState(state);
  validateHistory(state,history);
  const json=JSON.stringify({state,history});
  if(json.length>maxBytes)throw Error('Размер сохранения превышает '+(maxBytes/1024/1024)+' МБ.');
  const bytes=encoder.encode(json);
  const prefix=JSON.stringify({format:MAGIC,version:VERSION,sha256:'0'.repeat(64)}).slice(0,-1)+',"payload":';
  if(bytes.byteLength+prefix.length+1>maxBytes)throw Error('Размер сохранения превышает '+(maxBytes/1024/1024)+' МБ.');
  const hash=await digest(bytes);
  return prefix.replace('0'.repeat(64),hash)+json+'}';
}

export const encodeSave=(state,history)=>encode(state,history,MAX_SAVE_BYTES);

export async function encodeSaveFile(state,history,{compressed=false}={}) {
  if(!compressed)return new Blob([await encodeSave(state,history)],{type:'application/json'});
  if(typeof CompressionStream!=='function')throw Error('Для сжатого архива обновите браузер или Android System WebView.');
  return gzipSave(await encode(state,history,MAX_EXPANDED_SAVE_BYTES),MAX_SAVE_BYTES);
}

const migrations=new Map([[1,payload=>payload],[2,payload=>payload],[3,payload=>payload],[4,payload=>payload],
  [5,payload=>payload],[VERSION,payload=>payload]]);

async function decode(raw,maxBytes,alreadyBounded=false) {
  if(typeof raw!=='string'||raw.length>maxBytes||(!alreadyBounded&&encoder.encode(raw).byteLength>maxBytes))throw Error('Файл слишком большой.');
  let wrapper;
  try {wrapper=JSON.parse(raw);} catch {throw Error('Файл сохранения не читается.');}
  if(wrapper?.format!==MAGIC||!migrations.has(wrapper.version)||!wrapper.payload)throw Error('Формат сохранения не поддерживается.');
  if(await digest(JSON.stringify(wrapper.payload))!==wrapper.sha256)throw Error('Проверка целостности архива не пройдена.');
  const {state,history}=migrations.get(wrapper.version)(wrapper.payload);
  validateState(state);
  validateHistory(state,history);
  return {state,history};
}

export const decodeSave=raw=>decode(raw,MAX_SAVE_BYTES);

export async function decodeSaveFile(file) {
  if(!(file instanceof Blob)||file.size>MAX_SAVE_BYTES)throw Error('Файл слишком большой или недоступен.');
  if(!await isGzipSave(file))return decode(await file.text(),MAX_SAVE_BYTES,true);
  if(typeof DecompressionStream!=='function')throw Error('Для сжатого архива обновите браузер или Android System WebView.');
  return decode(await gunzipSave(file,MAX_EXPANDED_SAVE_BYTES),MAX_EXPANDED_SAVE_BYTES,true);
}

function request(r) {
  return new Promise((resolve,reject)=>{
    r.onsuccess=()=>resolve(r.result);
    r.onerror=()=>reject(r.error);
  });
}

function completion(t) {
  return new Promise((resolve,reject)=>{
    t.oncomplete=resolve;
    t.onabort=()=>reject(t.error??Error('Запись отменена.'));
    t.onerror=()=>reject(t.error??Error('Ошибка хранилища.'));
  });
}

function range(id, revision=Number.MAX_SAFE_INTEGER) {
  return IDBKeyRange.bound([id,0],[id,revision]);
}

export async function openLibrary(name='infinite-worlds-v1') {
  const open=indexedDB.open(name,DATABASE_VERSION);
  open.onupgradeneeded=event=>{
    if(event.oldVersion!==0)return;
    const db=open.result;
    db.createObjectStore('campaigns',{keyPath:'id'});
    db.createObjectStore('journal',{keyPath:['campaignId','revision']});
  };
  const db=await request(open);
  db.onversionchange=()=>db.close();

  async function transaction(stores,mode,operation) {
    const tx=db.transaction(stores,mode);
    const done=completion(tx);
    done.catch(()=>{});
    let result;
    try {
      result=await operation(Object.fromEntries(stores.map(k=>[k,tx.objectStore(k)])));
    }catch(error){
      try{tx.abort();}catch{}
      throw error;
    }
    await done;
    return result;
  }

  return {
    list: () => transaction(['campaigns'],'readonly',async({campaigns})=>(await request(campaigns.getAll()))
      .sort((a,b)=>b.updated-a.updated).map(record=>{
        const state=[record.current,record.previous,record.preSwitch,record.manual].find(candidate=>{
          try{return validateState(candidate);}catch{return false;}
        });
        return state?{id:record.id,name:state.world.name,genre:state.world.genre,
          hero:state.hero.name,revision:state.revision,updated:record.updated,manual:record.manual?.revision??null,
          preSwitch:record.preSwitch?.revision??null}:null;
      }).filter(Boolean)),
    append: (state,entry,expected,{checkpoint=false}={}) => {
      validateState(state);
      validateEntry(entry);
      if(state.id!==entry.campaignId||entry.revision!==state.revision||entry.time!==state.time||(entry.actorId??'hero')!==state.hero.id
        ||state.revision!==(expected===null?0:expected+1))throw Error('Запись расходится со снимком.');
      return transaction(['campaigns','journal'],'readwrite',async({campaigns,journal})=>{
        const existing=await request(campaigns.get(state.id));
        if((existing?.current?.revision??null)!==expected)throw Error('Кампания изменилась в другой вкладке. Загрузите её снова.');
        if(existing)validateTransition(existing.current,state);
        const switched=existing&&existing.current.hero.id!==state.hero.id;
        if(checkpoint&&!switched)throw Error('Контрольная точка требует смены героя.');
        if(switched&&!entry.events.some(event=>event.type==='succession'&&event.actors.length===2&&
          event.actors[0]===existing.current.hero.id&&event.actors[1]===state.hero.id))throw Error('В журнале отсутствует смена героя.');
        journal.add(entry);
        campaigns.put({id:state.id,current:state,previous:existing?.current??null,
          manual:existing?.manual??null,preSwitch:switched?existing.current:existing?.preSwitch??null,updated:Date.now()});
      });
    },
    checkpoint: (id,revision) => transaction(['campaigns'],'readwrite',async({campaigns})=>{
      const record=await request(campaigns.get(id));
      if(record?.current?.revision!==revision)throw Error('Кампания изменилась. Загрузите её снова.');
      record.manual=record.current;
      campaigns.put(record);
    }),
    load: (id,manual=false) => transaction(['campaigns','journal'],'readwrite',async({campaigns,journal})=>{
      const record=await request(campaigns.get(id));
      if(!record)throw Error('Кампания не найдена.');
      const fallbacks=[record.previous,record.preSwitch,record.manual].filter(candidate=>Number.isSafeInteger(candidate?.revision))
        .sort((a,b)=>b.revision-a.revision);
      const candidates=manual?[manual==='succession'?record.preSwitch:record.manual]:[record.current,...fallbacks];
      const history=await request(journal.getAll(range(id)));
      for(const state of candidates.filter(Boolean)){
        const relevant=history.slice(0,state.revision+1);
        try{validateState(state);validateHistory(state,relevant);}catch{continue;}
        if(manual)return {state,history:relevant,recovered:false};
        const recovered=state!==record.current||history.length!==relevant.length;
        if(recovered){
          journal.delete(IDBKeyRange.bound([id,state.revision],[id,Number.MAX_SAFE_INTEGER],true,false));
          campaigns.put({...record,current:state,previous:null,manual:record.manual?.revision<=state.revision?record.manual:null,
            preSwitch:record.preSwitch?.revision<=state.revision?record.preSwitch:null,updated:Date.now()});
        }
        return {state,history:relevant,recovered};
      }
      throw Error('Ни один доступный снимок кампании не прошёл проверку.');
    }),
    importCopy: (package_) => {
      validateState(package_.state);
      validateHistory(package_.state,package_.history);
      const id=crypto.randomUUID();
      const state={...package_.state,id};
      const history=package_.history.map(x=>({...x,campaignId:id}));
      return transaction(['campaigns','journal'],'readwrite',async({campaigns,journal})=>{
        for(const entry of history)journal.add(entry);
        campaigns.add({id,current:state,previous:null,manual:state,updated:Date.now()});
        return {state,history};
      });
    }
  };
}
