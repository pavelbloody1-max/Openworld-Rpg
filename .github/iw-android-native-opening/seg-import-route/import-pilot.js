// Test build only: one isolated imported copy, never selected by a URL or save.
import {withSegmentedCopy} from './game/save-copy-bridge.js';
import {seedDecodedSegmentedCopy} from './segmented-import.js';

export function withImportPilot(ordinary,{store,campaignId}){
 const bound=withSegmentedCopy(ordinary,{store,campaignId});
 return {
  ...bound,
  async list(){
   if(await store.checkpoint(campaignId))return bound.list();
   const rows=await ordinary.list();
   if(rows.some(row=>row.id===campaignId))throw Error('Тестовый идентификатор уже занят обычным миром.');
   return rows;
  },
  async importCopy(payload){
   if(await store.checkpoint(campaignId))return ordinary.importCopy(payload);
   if((await ordinary.list()).some(row=>row.id===campaignId))throw Error('Тестовый идентификатор уже занят обычным миром.');
   const {state,history}=await seedDecodedSegmentedCopy(store,payload,campaignId);
   return {state,history};
  }
 };
}

import {openLibrary} from './game/save.js';
import {createSegmentStore,openPersistenceIndexedDB} from './game/persistence-storage.js';
export const pilotId='9628fc5e-1111-4ad0-9383-1d3d4de56bd1';
export async function pilotParts(){
 const backend=await openPersistenceIndexedDB('iw-segments-experiment-import-route');
 const store=createSegmentStore(backend);
 return {store,library:withImportPilot(await openLibrary(),{store,campaignId:pilotId})};
}
