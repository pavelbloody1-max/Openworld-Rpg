import {createCampaign} from './game/session.js';
import {switchHero} from './game/succession.js';
import {openLibrary,encodeSave,encodeSaveFile} from './game/save.js';
import {seedSegmentedSaveCopy} from './segmented-import.js';
import {openPilotLibrary,pilotStore,pilotId,ordinaryName} from './lab-library.js';
const encode=({state,history})=>encodeSave(state,history);
function same(actual,expected,label){if(JSON.stringify(actual)!==JSON.stringify(expected))throw Error(label);}
async function until(check,label){
 for(let count=0;count<200;count++){
  const result=await check();
  if(result)return result;
  await new Promise(resolve=>setTimeout(resolve,30));
 }
 throw Error('Timed out: '+label);
}
async function documentForGame(){
 const frame=document.createElement('iframe');
 frame.width='1100';frame.height='850';frame.src='./index.html';
 document.body.append(frame);
 return until(()=>{const doc=frame.contentDocument;return doc?.querySelector('#startup')?.hidden?doc:null;},'game startup');
}
function click(doc,selector){const element=doc.querySelector(selector);if(!element||element.disabled||!element.getClientRects().length)throw Error('Control not usable: '+selector);element.click();}
async function worlds(doc,id){
 click(doc,'.tabs [data-view="worlds"]');
 return until(()=>doc.querySelector(`#world-list [data-load="${id}"]`),'world row '+id);
}
const isShown=doc=>doc.querySelector('#play-view')?.hidden===false;
globalThis.runWitness=async expected=>{
 const ordinary=await openLibrary(ordinaryName);
 if(!expected){
  const normal=await createCampaign({genre:'fantasy',seed:43,character:{name:'Обычный герой'}});
  await ordinary.append(normal.state,normal.entry,null);
  const old=await encode(await ordinary.load(normal.state.id));
  const synthetic=await createCampaign({genre:'fantasy',seed:42,generations:true,character:{name:'Ана'}});
  const packet=await encodeSaveFile(synthetic.state,[synthetic.entry],{compressed:true});
  await seedSegmentedSaveCopy(await pilotStore(),packet,{makeId:()=>pilotId});
  const bound=await openPilotLibrary(),before=await bound.load(pilotId);
  const target=before.state.npcs.find(npc=>npc.alive);
  const succession=switchHero(before.state,{targetId:target.id,reason:'choice',confirmed:true});
  await bound.append(succession.state,succession.entry,0,{checkpoint:true});

  const doc=await documentForGame();
  await worlds(doc,pilotId);
  click(doc,`[data-load="${pilotId}"]`);
  await until(()=>isShown(doc),'open current pilot');
  click(doc,'#manual-save');
  await until(async()=>!!(await bound.load(pilotId,true).catch(()=>null)),'manual pin from actual button');
  const input=doc.querySelector('#action-input');
  input.value='Жду';
  input.dispatchEvent(new Event('input',{bubbles:true}));
  click(doc,'#send-button');
  const advanced=await until(async()=>{const read=await bound.load(pilotId);return read.state.revision===2&&read;},'ordinary turn persisted');
  same(advanced.state.hero.id,target.id,'wrong active hero');
  const last=advanced.history.at(-1);
  same(last.revision,2,'turn duplicate or missing');
  await until(()=>!doc.querySelector('#send-button').disabled,'turn UI finished');
  await worlds(doc,pilotId);
  await until(()=>doc.querySelector(`[data-checkpoint="${pilotId}"]`),"manual restore control");
  click(doc,`[data-checkpoint="${pilotId}"]`);
  const manual=await until(async()=>{const rows=await ordinary.list();return rows.find(r=>r.id!==normal.state.id);},'new manual world from menu');
  await until(()=>isShown(doc),'manual copy active');
  same((await ordinary.load(manual.id)).state.revision,1,'manual snapshot revision');
  same(await encode(await ordinary.load(normal.state.id)),old,'ordinary world mutated');
  return {old,oldId:normal.state.id,manual:manual.id,manualSave:await encode(await ordinary.load(manual.id)),after:await encode(advanced),heir:target.id,former:before.state.hero.id};
 }
 const doc=await documentForGame(),bound=await openPilotLibrary();
 const restoredRow=await worlds(doc,expected.manual);
 if(!restoredRow.closest('.world-row')?.querySelector('.current-mark'))throw Error('cold app did not select the previously restored world');
 same(await encode(await ordinary.load(expected.manual)),expected.manualSave,'manual world changed on reopen');
 click(doc,`[data-load="${pilotId}"]`);
 await until(()=>isShown(doc),'reopen live world');
 const alive=await bound.load(pilotId);
 same(await encode(alive),expected.after,'live world changed on reopen');
 same(alive.state.hero.id,expected.heir,'wrong live hero');
 await worlds(doc,pilotId);
 await until(()=>doc.querySelector(`[data-pre-switch="${pilotId}"]`),"pre-switch restore control");
 click(doc,`[data-pre-switch="${pilotId}"]`);
 const earlier=await until(async()=>{const rows=await ordinary.list();return rows.find(r=>r.id!==expected.oldId&&r.id!==expected.manual);},'restore older hero from menu');
 const restored=await ordinary.load(earlier.id);
 same(restored.state.hero.id,expected.former,'wrong earlier hero');
 same(restored.state.revision,0,'wrong earlier revision');
 same(await encode(await ordinary.load(expected.oldId)),expected.old,'ordinary source changed');
 same(await encode(await bound.load(pilotId)),expected.after,'restore rolled back active pilot');
 return {cold:true,menuTurn:true,manualRestore:true,preSwitchRestore:true,ordinaryUnchanged:true};
};
document.documentElement.dataset.ready='true';
