from pathlib import Path
import sys
assets, driver, output=map(Path,sys.argv[1:])
def edit(path,old,new):
    s=path.read_text()
    assert s.count(old)==1,old
    path.write_text(s.replace(old,new))
edit(assets/'segmented-import.js',
''' const incoming=await decodeSaveFile(file);
 const campaignId=makeId(), sourceCampaignId=incoming.state.id;''',
''' return seedDecodedSegmentedCopy(store,await decodeSaveFile(file),makeId());
}
export async function seedDecodedSegmentedCopy(store,incoming,campaignId){
 const sourceCampaignId=incoming.state.id;''')
edit(assets/'app.js','  library=await openLibrary();',
"  library=(await (await import('./import-pilot.js')).pilotParts()).library;")
s=driver.read_text()
a=s.index(' const source=baseline.old.snapshot.id;')
b=s.index('\n}\ntry{',a)
w=""" const source=baseline.old.snapshot.id;
 const {pilotParts,pilotId:id}=await import('./import-pilot.js');
 const {store,library}=await pilotParts();
 const same=(a,b,m)=>assert(JSON.stringify(a)===JSON.stringify(b),m);
 same(await stored(),[baseline.old],'ordinary database changed');
 assert(id!==source,'reused original ID');
 if(mode==='candidate'){
   assert(!await store.checkpoint(id),'pilot already exists');
   $('#toast').textContent='';
   sendArchive(bytes(baseline.gzip).slice(0,-12));
   await until(()=>$('#toast').textContent.length,'bad archive did not report');
   assert(!$('#toast').textContent.includes('отдельный мир'),'invalid archive accepted');
   assert(!await store.checkpoint(id),'corrupt archive staged a head');
   same(await stored(),[baseline.old],'corrupt import changed ordinary storage');
   sendArchive(bytes(baseline.gzip));
   await until(()=>$('#toast').textContent.includes('отдельный мир'),'no import completion');
   const copy=await library.load(id), head=await store.checkpoint(id);
   assert(head.manifest.revision===0&&head.manifest.components.some(c=>c.name==='history'&&c.version===2),'not a segmented initial head');
   same(copy.state,{...baseline.old.snapshot.current,id},'copied state mismatch');
   same(copy.history,baseline.old.journal.map(row=>({...row,campaignId:id})),'copied journal mismatch');
   const input=$('#action-input');
   input.value='Жду';
   input.dispatchEvent(new Event('input',{bubbles:true}));
   await until(()=>!$('#send-button').disabled,'turn button disabled');
   $('#send-button').click();
   const advanced=await until(async()=>{const x=await library.load(id);return x.state.revision===copy.state.revision+1&&x;},'no persisted turn');
   assert(advanced.history.length===copy.history.length+1&&advanced.history.at(-1).action==='Жду','missing or duplicate turn');
   assert((await store.checkpoint(id)).manifest.revision===1,'wrong physical head revision');
   const gzip=await exportZip(id);
   const {decodeSaveFile}=await import('./game/save.js');
   const exported=await decodeSaveFile(new Blob([bytes(gzip)]));
   same(exported.state,advanced.state,'exported state mismatch');
   same(exported.history,advanced.history,'exported journal mismatch');
   same(await stored(),[baseline.old],'pilot writes reached original DB');
   return {copy:advanced,gzip,badRejected:true};
 }
 same(await library.load(id),candidate.copy,'segmented copy changed after cold restart');
 $('[data-view=worlds]').click();
 await until(()=>$('[data-load="'+id+'"]'),'segmented world absent in Worlds');
 assert(candidate.badRejected,'no failed import evidence');
 return {cold:true,exactCopy:true,oldUnchanged:true,badRejected:true,storedTurn:true,segmented:true};"""
s=s[:a]+w+s[b:]
# A launcher may expose no page at the requested URL. Create our own isolated CDP target.
s=s.replace("--user-data-dir='+profile,pageUrl", "--user-data-dir='+profile,'about:blank'")
a=s.index('  let page;')
b=s.index('  ws=new WebSocket',a)
s=s[:a]+r"""  let endpoint,lastError;
  for(let i=0;i<200&&!endpoint;i++){
   if(child.exitCode!==null)throw Error('Chromium exited: '+stderr);
   try {
    const [port]=(await readFile(active,'utf8')).split('\n');
    if(!/^\d+$/.test(port))throw Error('invalid DevTools port file');
    const base='http://127.0.0.1:'+port;
    const ready=await fetch(base+'/json/version',{signal:AbortSignal.timeout(1000)});
    if(!ready.ok)throw Error('DevTools status '+ready.status);
    endpoint=base;
   }catch(error){lastError=String(error.cause??error);}
   if(!endpoint)await delay(100);
  }
  if(!endpoint)throw Error('Chromium DevTools unavailable: '+lastError+' stderr='+stderr);
  const target=await fetch(endpoint+'/json/new?'+encodeURIComponent(pageUrl),{method:'PUT',signal:AbortSignal.timeout(5000)});
  if(!target.ok)throw Error('Cannot create isolated app tab: '+target.status+' '+await target.text());
  const page=await target.json();
  if(!page.webSocketDebuggerUrl)throw Error('Isolated app tab has no DevTools socket');
"""+s[b:]
output.write_text(s)
