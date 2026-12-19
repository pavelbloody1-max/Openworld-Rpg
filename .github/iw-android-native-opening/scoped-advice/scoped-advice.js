// Opt-in experiment. Only trusted scene logic supplies the recognised issue and
// public repair facts. Never derive them from model output or arbitrary story text.
const choices=Object.freeze({
 inspect:Object.freeze({label:'осмотреть трещину',reply:'Я бы осмотрел трещину, а ремонт закончил до открытия.'}),
 replace:Object.freeze({label:'заменить линзу запасной из мастерской',reply:'Я бы предложил заменить линзу запасной из мастерской до открытия.'}),
 'ask-optician':Object.freeze({label:'позвать оптика',reply:'Я бы предложил позвать оптика и закончить ремонт до открытия.'})
});
const allowedPublicFacts=new Set(['replacement-ready','optician-present']);
const repairQuestion=/^Что ты думаешь о ремонте линзы[?.!]?$/iu;
export function createScopedAdvice({issue,publicRepairs}={},choose) {
 if(issue!=='broken-observatory-lens'||!Array.isArray(publicRepairs)||
    publicRepairs.some(fact=>!allowedPublicFacts.has(fact))||typeof choose!=='function')return null;
 const ids=['inspect'];
 if(publicRepairs.includes('replacement-ready'))ids.push('replace');
 if(publicRepairs.includes('optician-present'))ids.push('ask-optician');
 // If the engine has no meaningful choice, keep its normal rules response.
 if(ids.length<2)return null;
 return async ({heard},{signal}={})=>{
  if(signal?.aborted||typeof heard!=='string'||!repairQuestion.test(heard))throw Error('Unavailable');
  const packet={task:'recommend-before-opening',options:ids.map(id=>({id,label:choices[id].label}))};
  const id=await choose(packet,{signal});
  if(signal?.aborted||typeof id!=='string'||!ids.includes(id))throw Error('Unavailable');
  return {kind:'opinion',reply:choices[id].reply};
 };
}
