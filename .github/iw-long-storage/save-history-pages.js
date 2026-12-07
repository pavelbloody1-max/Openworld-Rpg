import {canonicalPersistenceBytes} from './persistence-serializer.js';

export const historyPageRows=64;
export const historyPageBytes=1024*1024;
const page=(firstRevision,entries)=>({firstRevision,entries});
const bytes=(value,limit=historyPageBytes)=>canonicalPersistenceBytes(value,{maxBytes:limit,rejectCredentials:true}).byteLength;
const sameRow=(entry,id,revision)=>entry?.campaignId===id&&entry.revision===revision;

export function packHistoryPages(history,campaignId) {
  const pages=[];
  let entries=[],first=0,size=bytes(page(first,[]));
  for (let i=0;i<history.length;i++){
    const row=history[i];
    if(!sameRow(row,campaignId,i))throw Error('Нарушена последовательность страниц журнала.');
    const length=bytes(row);
    if(entries.length>=historyPageRows||size+(entries.length?1:0)+length>historyPageBytes){
      if(!entries.length)throw RangeError('Запись журнала не помещается на странице.');
      pages.push(page(first,entries));
      entries=[];first=i;size=bytes(page(first,[]));
    }
    if(size+(entries.length?1:0)+length>historyPageBytes)throw RangeError('Запись журнала не помещается на странице.');
    size+=(entries.length?1:0)+length;
    entries.push(row);
  }
  if(entries.length)pages.push(page(first,entries));
  return pages;
}

// Reuse sealed pages; repack only the tail unless this is the migration from v1.
export function appendHistoryPage(pages,history,campaignId){
  if(!pages)return packHistoryPages(history,campaignId);
  const tail=pages.at(-1),entry=history.at(-1);
  if(!tail||!sameRow(entry,campaignId,history.length-1))throw Error('Нарушена последовательность страниц журнала.');
  const candidate=page(tail.firstRevision,[...tail.entries,entry]);
  if(candidate.entries.length<=historyPageRows){
    try{bytes(candidate);return [...pages.slice(0,-1),candidate];}
    catch(error){if(!(error instanceof RangeError)||error.message!=='canonical size limit')throw error;}
  }
  const next=page(entry.revision,[entry]);
  bytes(next);
  return [...pages,next];
}

export async function readPagedHistory(store,head,version,id){
  const history=[],pages=version===2?[]:null;
  if(version!==1&&version!==2)throw Error('Неподдерживаемая версия компонента: history');
  const segmentRefs=head.manifest?.components?.find(c=>c.name==='history')?.segments;
  for await (const chunk of store.readComponent(head,'history')){
    if(version===1){history.push(chunk);continue;}
    const entries=chunk?.entries;
    if(!chunk||Object.keys(chunk).length!==2||chunk.firstRevision!==history.length||
       !Array.isArray(entries)||!entries.length||entries.length>historyPageRows)
      throw Error('Нарушена последовательность страниц журнала.');
    // readComponent has already checked these exact bytes against the manifest
    // length and digest. Do not serialize every decoded page merely to count.
    // Test doubles without a manifest still take the canonical byte check.
    if(segmentRefs){const length=segmentRefs[pages.length]?.bytes;
      if(!Number.isSafeInteger(length)||length<1||length>historyPageBytes)throw RangeError('Размер страницы журнала превышает предел.');
    }else bytes(chunk);
    for(const entry of entries){
      if(!sameRow(entry,id,history.length))throw Error('Нарушена последовательность страниц журнала.');
      history.push(entry);
    }
    pages.push(chunk);
  }
  return {history,pages};
}
