import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require=createRequire(import.meta.url);
const {chromium}=require(process.env.IW_PLAYWRIGHT??'playwright');
const browser=await chromium.launch({executablePath:process.env.IW_CHROMIUM,headless:true,
  args:['--no-sandbox','--disable-dev-shm-usage']});
try {
  const page=await browser.newPage({serviceWorkers:'block'});
  await page.goto(process.env.IW_TEST_URL??'http://127.0.0.1:3000');
  const checked=await page.evaluate(async()=>{
    const [{openLibrary},{createCampaign,playTurn},{switchHero}]=await Promise.all([
      import('/game/save.js'),import('/game/session.js'),import('/game/succession.js')
    ]);
    const database='iw-atomic-'+crypto.randomUUID();
    const storage=await openLibrary(database);
    const opening=await createCampaign({genre:'fantasy',generations:true,seed:42,difficulty:'story'});
    const {id}=opening.state;
    await storage.append(opening.state,opening.entry,null);
    const next=switchHero(opening.state,{targetId:opening.state.npcs[0].id,reason:'retirement',confirmed:true});

    function dbRequest(request){
      return new Promise((resolve,reject)=>{
        request.onsuccess=()=>resolve(request.result);
        request.onerror=()=>reject(request.error);
      });
    }

    async function raw(store,mode,operation){
      const db=await dbRequest(indexedDB.open(database,6));
      try{
        const tx=db.transaction(store,mode);
        const done=new Promise((resolve,reject)=>{
          tx.oncomplete=resolve;
          tx.onabort=()=>reject(tx.error);
          tx.onerror=()=>reject(tx.error);
        });
        const result=await operation(tx.objectStore(store));
        await done;
        return result;
      }finally{
        db.close();
      }
    }
    await raw('journal','readwrite',store=>dbRequest(store.add(next.entry)));
    let refused=false;
    try {await storage.append(next.state,next.entry,0,{checkpoint:true});}
    catch(error){refused=error.name==='ConstraintError';}
    const untouched=await raw('campaigns','readonly',store=>dbRequest(store.get(id)));
    await raw('journal','readwrite',store=>dbRequest(store.delete([id,next.entry.revision])));
    await storage.append(next.state,next.entry,0);
    const committed=await raw('campaigns','readonly',store=>dbRequest(store.get(id)));
    const newer=await playTurn(next.state,'Осматриваюсь');
    await storage.append(newer.state,newer.entry,1);
    await storage.checkpoint(id,2);
    await raw('campaigns','readwrite',async store=>{
      const broken=await dbRequest(store.get(id));
      broken.current.hero.hp=-1;
      broken.previous.hero.hp=-1;
      return dbRequest(store.put(broken));
    });
    const recovered=await storage.load(id);
    return {
      refused,
      outgoingIntact:untouched.current.hero.id===opening.state.hero.id&&untouched.current.revision===0&&untouched.preSwitch===null,
      oneSwitch:committed.current.hero.id===next.state.hero.id&&committed.preSwitch.hero.id===opening.state.hero.id,
      recovered:recovered.recovered,
      restoredRevision:recovered.state.revision,
      restoredActor:recovered.state.hero.id,
      historyLength:recovered.history.length
    };
  });
  assert.deepEqual(checked,{refused:true,outgoingIntact:true,oneSwitch:true,recovered:true,restoredRevision:2,
    restoredActor:'npc-0',historyLength:3});
  console.log('PASS atomic failed journal append, implicit pre-switch checkpoint, newest valid manual recovery');
}finally{
  await browser.close();
}
