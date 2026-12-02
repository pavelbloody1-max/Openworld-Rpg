import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createCampaign } from '../dist/game/session.js';
import { createNPC } from '../dist/game/npc.js';
import { encodeSave } from '../dist/game/save.js';

const require=createRequire(import.meta.url);
const { chromium }=require(process.env.IW_PLAYWRIGHT??'playwright');
const { state, entry } = await createCampaign({genre:'fantasy',starter:true,worldName:'Семья в долине'});
const [npc,mother,spouse]=state.npcs;
npc.age=30;
mother.name='ДлинноеИмя'.repeat(10);
mother.age=55;
mother.hp=0;
mother.alive=false;
spouse.age=32;
spouse.location=npc.location;
const ward={...createNPC('merchant',3,state),id:'npc-ward',age:8,location:npc.location,name:'Юный подопечный'};
const grandfather={...createNPC('merchant',4,state),id:'npc-grandparent',age:80,name:'Дедушка'};
const adopted={...createNPC('merchant',5,state),id:'npc-adopted',age:7,location:npc.location,name:'Приёмная дочь'};
const sister={...createNPC('merchant',6,state),id:'npc-sister',age:26,name:'Сестра'};
state.npcs.push(ward,grandfather,adopted,sister);
const person=(parentRole,relationships={})=>({mother:null,father:null,adoptive:[],guardian:null,
  profile:{parentRole,surname:'Вейл',race:'человек',culture:'Долина',group:'семья',status:'житель',appearance:'светлые волосы',trait:'доброта',tradition:'ремесло',romance:true},
  acquired:{bond:0,traditions:[],skills:0,interest:'ремесло'},...relationships});
state.family={people:{
  [npc.id]:person('father',{mother:mother.id}),[mother.id]:person('mother',{father:grandfather.id}),[spouse.id]:person('mother'),
  [grandfather.id]:person('father'),[ward.id]:person('father',{guardian:npc.id}),[adopted.id]:person('mother',{adoptive:[npc.id]}),
  [sister.id]:person('mother',{mother:mother.id})},
  households:{'home-1':{id:'home-1',location:npc.location,members:[npc.id,spouse.id,ward.id,adopted.id],resources:{food:5,money:30},created:1}},
  bonds:{},unions:[{id:'union-1',a:npc.id,b:spouse.id,start:1,kind:'love',end:null,cause:null}]};
const makeEvent=(index,type,text,scope=null,location=null,actors=[npc.id])=>({id:'event-0-'+index,type,text,...(scope?{scope}:{}),location,actors,time:entry.time});
entry.events=[
  makeEvent(0,'family-conflict','PRIVATEFAMILYSENTINEL','private',state.hero.location),
  makeEvent(1,'marriage','LOCALFAMILYSENTINEL','local',state.locations[1].id,[npc.id,spouse.id]),
  makeEvent(2,'adoption','PUBLICFAMILYSENTINEL',null,state.hero.location,[adopted.id,npc.id]),
  {...makeEvent(3,'family-conflict','WITNESSEDFAMILYSENTINEL','private',state.hero.location,[npc.id,spouse.id]),witnessed:true}
];
const save={name:'family.json',mimeType:'application/json',buffer:Buffer.from(await encodeSave(state,[entry]))};
const browser=await chromium.launch({executablePath:process.env.IW_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
try {
  const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'});
  const errors=[];
  page.on('pageerror',error=>errors.push(String(error)));
  await page.goto(process.env.IW_TEST_URL??'http://127.0.0.1:3000');
  await page.locator('#sidebar [data-npc]').first().waitFor();
  await page.locator('#import-file').setInputFiles(save);
  await page.getByRole('heading',{name:state.world.name,exact:true}).waitFor();
  const opener=page.locator(`#sidebar [data-npc="${npc.id}"]`);
  const dialog=page.getByRole('dialog',{name:npc.name});
  await opener.click();
  assert.equal(await dialog.locator('h2').evaluate(node=>node===document.activeElement),true);
  assert.match(await dialog.innerText(),/Семья/);
  assert.match(await dialog.innerText(),/Семейное положение\s+В браке/);
  assert.match(await dialog.innerText(),/Домохозяйство\s+Туманная застава/);
  assert.match(await dialog.innerText(),/Нет в живых/);
  assert.match(await dialog.innerText(),/Отец\s+Нет сведений/);
  assert.match(await dialog.innerText(),/Приёмные дети/);
  assert.match(await dialog.innerText(),/Братья и сёстры\s+Сестра\s+Один общий родитель/);
  assert.match(await dialog.innerText(),/Подопечные/);
  assert.match(await dialog.innerText(),/PUBLICFAMILYSENTINEL/);
  assert.match(await dialog.innerText(),/WITNESSEDFAMILYSENTINEL/);
  assert.doesNotMatch(await dialog.innerText(),/PRIVATEFAMILYSENTINEL|LOCALFAMILYSENTINEL/);
  const tree=dialog.locator('.family-tree');
  await tree.locator('summary').click();
  const deadRelative=tree.locator(`[data-family-npc="${mother.id}"]`);
  const ancestor=tree.locator(`[data-family-npc="${grandfather.id}"]`);
  await ancestor.waitFor();
  assert.match(await deadRelative.innerText(),/Нет в живых/);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.equal(await dialog.evaluate(node=>node.scrollWidth<=node.clientWidth),true);
  assert.equal(await dialog.locator('#details-body').evaluate(node=>node.scrollWidth<=node.clientWidth&&node.scrollHeight>node.clientHeight),true);
  await deadRelative.click();
  const relativeDialog=page.getByRole('dialog',{name:mother.name});
  await relativeDialog.waitFor();
  assert.equal(await relativeDialog.locator('h2').evaluate(node=>node===document.activeElement),true);
  assert.equal(await relativeDialog.evaluate(node=>node.scrollWidth<=node.clientWidth),true);
  const back=relativeDialog.getByRole('button',{name:'Назад к предыдущему профилю'});
  await page.keyboard.press('Tab');
  assert.equal(await back.evaluate(node=>node===document.activeElement),true);
  await page.keyboard.press('Enter');
  await dialog.waitFor();
  assert.equal(await tree.evaluate(node=>node.open),true);
  assert.equal(await deadRelative.evaluate(node=>node===document.activeElement),true);
  await page.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  assert.equal(await opener.evaluate(node=>node===document.activeElement),true);
  const scene=page.locator('#current-scene');
  assert.match(await scene.innerText(),/PUBLICFAMILYSENTINEL/);
  assert.doesNotMatch(await scene.innerText(),/PRIVATEFAMILYSENTINEL|LOCALFAMILYSENTINEL|ещё 2/);
  await page.getByRole('navigation').getByRole('button',{name:'Журнал'}).click();
  const search=page.getByRole('searchbox');
  for(const token of ['LOCALFAMILYSENTINEL','PRIVATEFAMILYSENTINEL']){
    await search.fill(token);
    assert.equal(await page.locator('.journal-row').count(),0);
  }
  await search.fill('PUBLICFAMILYSENTINEL');
  assert.equal(await page.locator('.journal-row').count(),1);
  await search.fill('WITNESSEDFAMILYSENTINEL');
  assert.equal(await page.locator('.journal-row').count(),1);
  assert.doesNotMatch(await page.locator('#journal-data').innerText(),/PRIVATEFAMILYSENTINEL|LOCALFAMILYSENTINEL/);
  const participant=page.locator(`#journal-data [data-npc="${npc.id}"]`).first();
  await participant.click();
  await dialog.waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await participant.evaluate(node=>node===document.activeElement),true);
  await page.getByRole('navigation').getByRole('button',{name:'Приключение'}).click();
  await page.getByLabel('Опишите действие').fill('Иду в «'+state.locations[1].name+'»');
  await page.getByRole('button',{name:'Сделать ход'}).click();
  await page.locator('#banner').getByText(state.locations[1].name,{exact:true}).waitFor();
  await page.getByRole('navigation').getByRole('button',{name:'Журнал'}).click();
  await search.fill('LOCALFAMILYSENTINEL');
  assert.equal(await page.locator('.journal-row').count(),1);
  assert.match(await page.locator('#journal-data').innerText(),/LOCALFAMILYSENTINEL/);
  assert.doesNotMatch(await page.locator('#journal-data').innerText(),/PRIVATEFAMILYSENTINEL/);
  assert.deepEqual(errors,[]);
  console.log('PASS 390px family profile, household, deceased and unknown relatives, tree, back focus, dialog close focus, and family event privacy');
} finally { await browser.close(); }
