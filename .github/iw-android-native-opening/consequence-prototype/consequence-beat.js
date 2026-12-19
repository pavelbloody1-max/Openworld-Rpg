// The model controls two presentation choices. Engine objects and wording of
// consequential facts are never accepted from the model or sent to its prompt.
function describe(before, after, result) {
  if(!result?.ok || !after.hero.alive || before.hero.id!==after.hero.id)return null;
  if(result.type==='promise'){
    const npc=after.npcs.find(n=>n.id===result.npc&&n.alive&&n.location===after.hero.location);
    const old=before.npcs.find(n=>n.id===npc?.id);
    if(!npc||!old)return null;
    const added=after.obligations.filter(o=>!before.obligations.some(b=>b.id===o.id));
    if(added.length!==1||added[0].actorId!==after.hero.id||added[0].npc!==npc.id||added[0].status!=='open')return null;
    if(!npc.memories.some(m=>m.actorId===after.hero.id&&m.text==='Обещание: '+added[0].detail&&
      !old.memories.some(n=>n.id===m.id)))return null;
    return {
      plan:{event:'promise-recorded',effects:['recipient-remembers','game-journal']},
      render:(order,link)=>{
        const named=npc.name+' помнит ваше обещание';
        const first=order==='actor'?named:'В журнале появилось обещание';
        const second=order==='actor'?'в журнале появилась запись о нём':npc.name+' его помнит';
        return first+(link==='and'?', и ':'; ')+second+'.';
      }
    };
  }
  if(result.type==='travel'&&before.hero.location!==after.hero.location){
    const place=after.locations.find(p=>p.id===after.hero.location);
    if(!place||!after.hero.visited.includes(place.id))return null;
    const known=before.hero.visited.includes(place.id);
    return {
      plan:{event:'travel-completed',effects:['arrival',known?'return':'first-visit']},
      render:(order,link)=>{
        const intro=known?'Вы вернулись в место ':'Вы впервые пришли в место ';
        return order==='actor'?intro+'«'+place.name+'».':
          '«'+place.name+'»'+(link==='and'?' — ':': ')+(known?'вы снова здесь.':'вы здесь впервые.');
      }
    };
  }
  return null;
}

function form(raw) {
  // Avoid permissive JSON handling (duplicate keys and noncanonical values).
  if(typeof raw!=='string'||raw.length>40)return null;
  const m=/^\{"order":"(actor|effect)","link":"(and|pause)"\}$/u.exec(raw);
  return m?.[0]===raw?m:null;
}

export async function groundedConsequenceBeat(provider,before,after,result,timeoutMs=4000) {
  const fact=describe(before,after,result);
  if(!fact)return '';
  const controller=new AbortController();
  const max=Number.isInteger(timeoutMs)&&timeoutMs>0&&timeoutMs<=25000?timeoutMs:4000;
  let timer;
  try {
    const raw=await Promise.race([
      Promise.resolve().then(()=>provider(fact.plan,{signal:controller.signal})),
      new Promise(resolve=>{timer=setTimeout(()=>{controller.abort();resolve(null);},max);})
    ]);
    const match=form(raw);
    return match&&!controller.signal.aborted?fact.render(match[1],match[2]):'';
  }catch{return '';}
  finally{clearTimeout(timer);}
}
