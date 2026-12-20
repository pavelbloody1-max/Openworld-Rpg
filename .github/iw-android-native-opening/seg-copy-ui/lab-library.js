// Fixed identifiers in this QA-only module; player preferences and URLs cannot opt in.
import {openLibrary} from './game/save.js';
import {createSegmentStore,openPersistenceIndexedDB} from './game/persistence-storage.js';
export const ordinaryName='iw-qa-pilot-legacy';
export const labName='iw-segments-experiment-ui-pilot';
export const pilotId='seg-ui-pilot-copy';
export async function pilotStore(){
 const backend=await openPersistenceIndexedDB(labName);
 return createSegmentStore(backend,{batchStages:true});
}
export async function openPilotLibrary(){
 return openLibrary(ordinaryName,{segmentedCopy:{store:await pilotStore(),campaignId:pilotId}});
}
