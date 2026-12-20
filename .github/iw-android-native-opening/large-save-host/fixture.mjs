const words='amber beacon birch bridge candle cedar chapel cloud copper court dawn deputy dusk estate field forest forge gate glass grain grove harbor hearth hill iron journal lantern letter linen manor market meadow moon moss oak orchard path pine promise reed ridge river road room rose salt shore silver slate snow spring stair stone storm stream sun timber village watch water wheat window winter witness'.split(' ');
export const ROWS=30_419;
export const WORLD_ID='7b53f080-9f48-4ba8-a219-3131035276b2';
export async function makeFixture(createCampaign){
  const {state:seed,entry}=await createCampaign({genre:'fantasy',seed:42,authoredStart:true,
    description:'Тестовая копия. Утром начинается переговорная встреча.',location:'Общие покои'});
  const state={...seed,id:WORLD_ID,revision:ROWS-1};
  let rng=0x5ab351eb;
  const prose=(size)=>{
    let line='';
    while(line.length<size){
      rng^=rng<<13; rng^=rng>>>17; rng^=rng<<5;
      line+=words[(rng>>>0)%words.length]+' ';
    }
    return line.slice(0,size);
  };
  const history=Array.from({length:ROWS},(_,i)=>i===0?{...entry,campaignId:WORLD_ID}:{
    campaignId:WORLD_ID,revision:i,time:state.time,actorId:state.hero.id,
    action:'Жду. '+prose(1000),title:'Запись '+i,story:prose(1450),flavor:prose(500),notice:'',
    results:[{type:'wait',text:prose(700),ok:true,minutes:0}],events:[],suggestions:[],engine:'rules'
  });
  return {state,history};
}
