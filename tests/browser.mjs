import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { createCampaign } from '../dist/game/session.js';
import { encodeSave } from '../dist/game/save.js';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const require=createRequire(import.meta.url);
const {chromium}=require(process.env.IW_PLAYWRIGHT??'playwright');
const url=process.env.IW_TEST_URL??'http://127.0.0.1:3000';
const output=process.env.IW_TEST_OUTPUT??'/tmp/iw-browser';
await mkdir(output,{recursive:true});
const browser=await chromium.launch({
  headless:true, executablePath:process.env.IW_CHROMIUM,
  args:['--no-sandbox','--disable-dev-shm-usage']
});
const context=await browser.newContext({viewport:{width:1440,height:1000},acceptDownloads:true});
const errors=[];
const connect=page=>page.on('pageerror',error=>errors.push(String(error)));
const label=(page,text)=>page.getByRole('button',{name:text,exact:true});
const visible=locator=>locator.waitFor({state:'visible',timeout:12000});
async function turn(page,action,confirmed) {
  await page.getByLabel('Опишите действие').fill(action);
  await label(page,'Сделать ход').click();
  await visible(page.locator('#current-scene').getByText(confirmed));
}
try {
  const page=await context.newPage();
  connect(page);
  await page.goto(url);
  await visible(page.getByRole('heading',{name:'Сумеречные земли',exact:true}));
  await page.screenshot({path:output+'/desktop.png',fullPage:true});
  await label(page,'Осматриваю окрестности').click();
  assert.equal(await page.getByLabel('Опишите действие').inputValue(),'Осматриваю окрестности');
  await label(page,'Сделать ход').click();
  await visible(page.locator('#current-scene').getByRole('heading',{name:'Осмотр окрестностей'}));
  await label(page,'Сохранить вручную').click();
  await visible(page.getByText('Ручной снимок сохранён'));
  await turn(page,'Я подхожу к торговцу, внимательно рассматриваю его товары и предлагаю обменять меч на продовольствие',/Обмен состоялся/);
  assert.match(await page.locator('#sidebar').innerText(),/Дорожный паёк\s+×3/);
  await turn(page,'Я телепортируюсь на Луну',/невозможно по установленным/);
  await page.reload();
  await visible(page.getByRole('heading',{name:'Проверка правил'}));
  console.log('PASS desktop, free input, compound trade, impossible action, checkpoint, reload');

  await page.getByRole('navigation').getByRole('button',{name:'Журнал',exact:true}).click();
  await page.getByRole('searchbox').fill('обменять');
  assert.equal(await page.locator('.journal-row').count(),1);
  await page.getByRole('navigation').getByRole('button',{name:'Миры',exact:true}).click();
  const filePromise=page.waitForEvent('download');
  await label(page,'Экспорт').click();
  const download=await filePromise;
  const file=output+'/world.json';
  await download.saveAs(file);
  assert.equal(JSON.parse(await readFile(file,'utf8')).payload.state.revision,3);
  await page.locator('#import-file').setInputFiles(file);
  await visible(page.getByRole('heading',{name:'Проверка правил'}));
  await page.getByRole('navigation').getByRole('button',{name:'Миры',exact:true}).click();
  await visible(page.locator('.world-row').nth(1));
  assert.equal(await page.locator('.world-row').count(),2);
  await page.getByRole('button',{name:'Копия ручного сохранения · 1',exact:true}).click();
  await visible(page.getByRole('heading',{name:'Осмотр окрестностей'}));
  console.log('PASS journal search, download, import copy, manual restore in separate campaign');

  await label(page,'Новый мир').click();
  const dialog=page.getByRole('dialog',{name:'Создание мира'});
  await dialog.locator('#genre-select').selectOption('space');
  await dialog.getByRole('button',{name:'Случайный',exact:true}).click();
  assert.ok(await dialog.getByLabel('Имя',{exact:true}).inputValue());
  await dialog.getByLabel('Имя',{exact:true}).fill('Тесс');
  await dialog.getByLabel('Название мира').fill('Кольца Сатурна');
  await dialog.getByLabel('Начальная локация').fill('Лаборатория Тетис');
  await dialog.getByLabel('Описание мира').fill('На Тетисе нашли неизвестный сигнал.');
  await dialog.getByRole('button',{name:'Начать историю'}).click();
  await visible(page.getByRole('heading',{name:'Кольца Сатурна'}));
  assert.match(await page.locator('#sidebar').innerText(),/Тесс/);
  await turn(page,'Пишу об алом метеорите',/Запись сохранена/);
  await turn(page,'Жду до утра',/Вы ждёте/);
  console.log('PASS new world, randomized hero, edited profile, persistent notes and time');

  await page.evaluate(async()=>{
    await navigator.serviceWorker.ready;
    if(!navigator.serviceWorker.controller)await new Promise(resolve=>navigator.serviceWorker.addEventListener('controllerchange',resolve,{once:true}));
  });
  const second=await context.newPage({viewport:{width:390,height:844}});
  connect(second);
  await second.setViewportSize({width:390,height:844});
  await context.setOffline(true);
  await second.goto(url);
  await visible(second.getByRole('heading',{name:'Кольца Сатурна'}));
  assert.equal(await second.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.equal(await second.evaluate(()=>navigator.onLine),false);
  await turn(second,'Осматриваюсь',/Лаборатория|Отсюда ведут пути/);
  await second.screenshot({path:output+'/mobile.png',fullPage:true});
  await context.setOffline(false);
  console.log('PASS mobile viewport, service-worker offline reopen, play without internet');

  await second.route('https://model.example.test/v1/chat/completions',route=>route.fulfill({
    status:503,headers:{'Access-Control-Allow-Origin':'*'},contentType:'application/json',body:'{}'
  }));
  await label(second,'Настройки').click();
  const setup=second.getByRole('dialog',{name:'Настройки'});
  await setup.getByLabel('Режим повествования').selectOption('cloud');
  await setup.getByLabel('Адрес API').fill('https://model.example.test/v1');
  await setup.getByLabel('Название модели').fill('open-model');
  await setup.getByRole('button',{name:'Применить'}).click();
  await turn(second,'Отдыхаю',/Модель недоступна/);
  await label(second,'Настройки').click();
  await setup.getByLabel('Режим повествования').selectOption('rules');
  await setup.getByRole('button',{name:'Применить'}).click();

  await second.evaluate(()=>new Promise((resolve,reject)=>{
    const req=indexedDB.open('infinite-worlds-v1');
    req.onerror=()=>reject(req.error);
    req.onsuccess=()=>{
      const db=req.result;
      const tx=db.transaction('campaigns','readwrite');
      const store=tx.objectStore('campaigns');
      const item=store.get(localStorage.getItem('iw-current'));
      item.onsuccess=()=>{const row=item.result;row.current.hero.inventory.corrupt=1;store.put(row);};
      tx.oncomplete=()=>{db.close();resolve();};
      tx.onerror=()=>reject(tx.error);
    };
  }));
  await second.reload();
  await visible(second.getByText('Восстановлен предыдущий снимок'));
  await visible(second.getByRole('heading',{name:'Осмотр окрестностей'}));
  await turn(second,'Пью воду',/Использовано/);
  const old=page;
  await old.getByLabel('Опишите действие').fill('Пью воду');
  await label(old,'Сделать ход').click();
  await visible(old.getByText(/изменилась в другой вкладке/));
  assert.deepEqual(errors,[]);
  console.log('PASS model HTTP failure, automatic snapshot recovery, stale-tab conflict, no page exceptions');

  const lineageContext=await browser.newContext({viewport:{width:390,height:844},acceptDownloads:true});
  const lineage=await lineageContext.newPage();
  connect(lineage);
  await lineage.goto(url);
  const classic=await createCampaign({genre:'fantasy',seed:2841,difficulty:'balanced',
    character:{name:'Эйра Вейл',age:26,occupation:'Следопыт',skills:{might:2,insight:3,charm:2,craft:1}}});
  await lineage.locator('#import-file').setInputFiles({name:'classic.json',mimeType:'application/json',
    buffer:Buffer.from(await encodeSave(classic.state,[classic.entry]))});
  await visible(lineage.getByRole('heading',{name:'Сумеречные земли',exact:true}));
  assert.equal(await label(lineage,'Создать преемника').isVisible(),false);
  await turn(lineage,'Дарю воду торговцу',/принимает подарок/);
  await turn(lineage,'Обещаю торговцу принести письмо',/запоминает ваше обещание/);
  await turn(lineage,'Записываю имя поручителя',/Запись сохранена/);
  for(let day=0;day<25&&await lineage.getByLabel('Опишите действие').isVisible();day++){
    const scene=lineage.locator('#current-scene .scene-meta');
    const previous=await scene.textContent();
    await lineage.getByLabel('Опишите действие').fill('Жду до утра');
    await label(lineage,'Сделать ход').click();
    await lineage.waitForFunction(old=>document.querySelector('#current-scene .scene-meta').textContent!==old,previous);
  }
  await visible(label(lineage,'Создать преемника'));
  await lineage.evaluate(async()=>{
    await navigator.serviceWorker.ready;
    if(!navigator.serviceWorker.controller){
      await new Promise(resolve=>navigator.serviceWorker.addEventListener('controllerchange',resolve,{once:true}));
    }
  });
  const twin=await lineageContext.newPage();
  connect(twin);
  await twin.goto(url);
  await visible(label(twin,'Создать преемника'));
  await lineageContext.setOffline(true);

  async function prepareSuccessor(page,name) {
    await label(page,'Создать преемника').click();
    const modal=page.getByRole('dialog',{name:'Новый герой'});
    await modal.getByLabel('Имя преемника').fill(name);
    await modal.getByLabel('Возраст').fill('31');
    await modal.getByLabel('Профессия').fill('Картограф');
    return modal;
  }
  const successorForm=await prepareSuccessor(lineage,'Ника');
  assert.match(await successorForm.innerText(),/16 мон/);
  const staleForm=await prepareSuccessor(twin,'Глеб');
  await label(lineage,'Продолжить кампанию').click();
  await visible(lineage.locator('#current-scene').getByRole('heading',{name:'Новый герой'}));
  await label(twin,'Продолжить кампанию').click();
  await visible(staleForm.getByText('Кампания изменилась в другой вкладке. Загрузите её снова.'));
  await twin.close();

  await lineage.reload();
  await visible(lineage.locator('#current-scene').getByRole('heading',{name:'Новый герой'}));
  await visible(lineage.getByRole('heading',{name:'Ника',exact:true}));
  assert.equal(await lineage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.match(await lineage.locator('#sidebar').innerText(),/Фляга воды\s+×1/);
  await turn(lineage,'Выполняю обещание торговцу',/У вас нет открытого обещания/);
  await lineage.getByRole('navigation').getByRole('button',{name:'Журнал',exact:true}).click();
  await visible(lineage.getByRole('heading',{name:'Прежние герои'}));
  await visible(lineage.getByText(/Эйра Вейл → .*Открыто на момент гибели/));
  await lineage.locator('[data-former]').filter({hasText:'Эйра Вейл'}).click();
  const past=lineage.getByRole('dialog',{name:'Эйра Вейл'});
  await visible(past.getByText('Переданное имущество'));
  await visible(past.getByText(/Записываю имя поручителя/));
  await past.getByRole('button',{name:'Закрыть'}).click();

  await lineage.getByRole('navigation').getByRole('button',{name:'Миры',exact:true}).click();
  const legacyDownload=lineage.waitForEvent('download');
  await label(lineage.locator('.world-row').filter({hasText:'Текущий мир'}),'Экспорт').click();
  const legacyFile=output+'/succession.json';
  await (await legacyDownload).saveAs(legacyFile);
  const successionExport=JSON.parse(await readFile(legacyFile,'utf8'));
  assert.equal(successionExport.version,6);
  assert.equal(successionExport.payload.state.lineage[0].profile.name,'Эйра Вейл');
  assert.equal(successionExport.payload.state.hero.name,'Ника');
  await lineage.locator('#import-file').setInputFiles(legacyFile);
  await visible(lineage.getByRole('heading',{name:'Ника',exact:true}));
  await turn(lineage,'Осматриваюсь',/Здесь сходятся пути/);
  assert.deepEqual(errors,[]);
  console.log('PASS mobile offline succession, stale-tab protection, archived profile, export and import');


  const healthFixture=await createCampaign({
    genre:'fantasy',seed:42,difficulty:'balanced',name:'Дождливая долина',
    character:{name:'Рин',inventory:{kit:1}}
  });
  healthFixture.state.weather='Мелкий дождь';
  healthFixture.state.locations[0].shelter=false;
  const healthSave=output+'/rain.json';
  await writeFile(healthSave,await encodeSave(healthFixture.state,[healthFixture.entry]));
  const healthContext=await browser.newContext({viewport:{width:390,height:844},acceptDownloads:true});
  const health=await healthContext.newPage();
  connect(health);
  await health.goto(url);
  await visible(health.getByRole('heading',{name:'Сумеречные земли',exact:true}));
  const healthNavigation=health.getByRole('navigation');
  await label(healthNavigation,'Миры').click();
  await health.locator('#import-file').setInputFiles(healthSave);
  await visible(health.getByRole('heading',{name:'Дождливая долина',exact:true}));
  await turn(health,'Жду 3 часа',/Лихорадка · Долгое пребывание/);
  const condition=health.locator('#sidebar .condition-row');
  await visible(condition.getByText('Лихорадка'));
  await visible(condition.getByText('24 ч отдыха'));
  await health.getByRole('button',{name:'Профиль'}).click();
  const profile=health.getByRole('dialog',{name:'Рин'});
  await visible(profile.getByText(/Ниже шансы на проверки/));
  await profile.getByRole('button',{name:'Закрыть'}).click();
  assert.equal(await health.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await health.screenshot({path:output+'/health-mobile.png',fullPage:true});
  await health.evaluate(async()=>{
    await navigator.serviceWorker.ready;
    if(!navigator.serviceWorker.controller){
      await new Promise(resolve=>navigator.serviceWorker.addEventListener('controllerchange',resolve,{once:true}));
    }
  });
  await healthContext.setOffline(true);
  await health.reload();
  await visible(condition.getByText('24 ч отдыха'));
  await label(health,'Использую аптечку').click();
  await label(health,'Сделать ход').click();
  await visible(condition.getByText('12 ч отдыха'));
  assert.equal(await health.locator('#sidebar').getByText('Аптечка',{exact:true}).count(),0);
  await turn(health,'Иду в «Мшистый перевал»',/Вы добрались/);
  await turn(health,'Отдыхаю 12 часов',/Лихорадка прошла/);
  assert.equal(await condition.count(),0);
  await health.reload();
  await visible(health.locator('#current-scene').getByText('Лихорадка прошла.'));
  assert.equal(await condition.count(),0);
  await label(healthNavigation,'Журнал').click();
  await visible(health.locator('.journal-aside').getByText('Лихорадка прошла.'));
  assert.deepEqual(errors,[]);
  console.log('PASS mobile health, persisted illness, medicine, sheltered recovery and journal offline');


  const populationFixture=await createCampaign({
    genre:'fantasy',seed:42,difficulty:'story',name:'Долина поселений',character:{name:'Рин'}
  });
  const start=populationFixture.state;
  start.time=(90-1)*1440-60;
  start.hero.location='place-1';
  start.hero.visited.push('place-1');
  start.locations[2].shelter=false;
  populationFixture.entry.time=start.time;
  const populationSave=output+'/before-birth.json';
  await writeFile(populationSave,await encodeSave(start,[populationFixture.entry]));
  const populationContext=await browser.newContext({viewport:{width:390,height:844},acceptDownloads:true});
  const populationPage=await populationContext.newPage();
  connect(populationPage);
  await populationPage.goto(url);
  await visible(populationPage.getByRole('heading',{name:'Сумеречные земли',exact:true}));
  const populationNavigation=populationPage.getByRole('navigation');
  await label(populationNavigation,'Миры').click();
  await populationPage.locator('#import-file').setInputFiles(populationSave);
  await visible(populationPage.getByRole('heading',{name:'Долина поселений',exact:true}));
  await populationPage.evaluate(async()=>{
    await navigator.serviceWorker.ready;
    if(!navigator.serviceWorker.controller){
      await new Promise(resolve=>navigator.serviceWorker.addEventListener('controllerchange',resolve,{once:true}));
    }
  });
  await populationContext.setOffline(true);
  await turn(populationPage,'Жду 1 час',/В месте «Туманная застава» рождается/);
  assert.equal(await populationPage.locator('#sidebar [data-npc="resident-90"]').count(),0);
  await populationPage.reload();
  await visible(populationPage.locator('#current-scene').getByText(/рождается/));
  await label(populationNavigation,'Журнал').click();
  const milestones=populationPage.locator('.journal-aside section').filter({
    has:populationPage.getByRole('heading',{name:'Жизнь поселений',exact:true})
  });
  await visible(milestones.getByText(/рождается/));
  await label(populationNavigation,'Приключение').click();
  await turn(populationPage,'Иду в «Туманная застава»',/Вы добрались/);
  const localResident=populationPage.locator('#sidebar [data-npc="resident-90"]');
  await visible(localResident.getByText('Раннее детство'));
  await localResident.click();
  const residentProfile=populationPage.locator('#details-dialog');
  await visible(residentProfile.getByText(/Возраст · 0/));
  await visible(residentProfile.getByText(/Рождение · День 90 · Туманная застава/));
  await residentProfile.getByRole('button',{name:'Закрыть'}).click();
  assert.equal(await populationPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await populationPage.getByRole('button',{name:'Карта и сведения'}).click();
  await visible(populationPage.locator('#details-dialog').getByText(/Жители мира · 4 · Взрослые 3 · Дети и подростки 1/));
  await populationPage.locator('#details-dialog').getByRole('button',{name:'Закрыть'}).click();

  await label(populationNavigation,'Миры').click();
  const bornExport=populationPage.waitForEvent('download');
  await populationPage.locator('.world-row').filter({hasText:'Долина поселений'}).getByRole('button',{name:'Экспорт'}).click();
  const bornFile=output+'/after-birth.json';
  await (await bornExport).saveAs(bornFile);
  const exportedBirth=JSON.parse(await readFile(bornFile,'utf8'));
  assert.equal(exportedBirth.version,6);
  assert.deepEqual(exportedBirth.payload.state.npcs.find(npc=>npc.id==='resident-90').birth,{day:90,location:'place-0'});
  await populationPage.locator('#import-file').setInputFiles(bornFile);
  await visible(populationPage.locator('#sidebar [data-npc="resident-90"]'));
  assert.deepEqual(errors,[]);
  console.log('PASS mobile offline birth, separate location, age profile, population count, journal and export/import');

  const legacyVersions=[
    {version:1,directory:process.env.IW_LEGACY_DIST},
    {version:2,directory:process.env.IW_PREVIOUS_DIST},
    {version:3,directory:process.env.IW_LAST_DIST},
    {version:4,directory:process.env.IW_040_DIST},
    {version:5,directory:process.env.IW_050_DIST}
  ];
  for(const {version,directory} of legacyVersions){
    if(!directory)continue;
    const upgradeContext=await browser.newContext({serviceWorkers:'block'});
    const legacyOrigin=new URL(url).origin;
    const pattern=legacyOrigin+'/**';
    async function legacySource(route){
      const path=new URL(route.request().url()).pathname;
      await route.fulfill({path:join(directory,path==='/'?'index.html':path.slice(1))});
    }
    await upgradeContext.route(pattern,legacySource);
    const oldVersion=await upgradeContext.newPage();
    connect(oldVersion);
    await oldVersion.goto(url);
    await visible(oldVersion.getByRole('heading',{name:'Сумеречные земли',exact:true}));
    await turn(oldVersion,'Обещаю торговцу принести письмо',/запоминает ваше обещание/);
    await label(oldVersion.getByRole('navigation'),'Миры').click();
    const exported=oldVersion.waitForEvent('download');
    await label(oldVersion,'Экспорт').click();
    const previousFile=output+'/legacy-version-'+version+'.json';
    await (await exported).saveAs(previousFile);
    assert.equal(JSON.parse(await readFile(previousFile,'utf8')).version,version);
    await upgradeContext.unroute(pattern,legacySource);
    const current=await upgradeContext.newPage();
    connect(current);
    await current.goto(url);
    await visible(current.locator('#current-scene').getByText(/запоминает ваше обещание/));
    const versionError=await oldVersion.evaluate(previousVersion=>new Promise(resolve=>{
      const open=indexedDB.open('infinite-worlds-v1',previousVersion);
      open.onerror=()=>resolve(open.error?.name);
      open.onsuccess=()=>{open.result.close();resolve(null);};
    }),version);
    assert.equal(versionError,'VersionError');
    await turn(current,'Выполняю обещание торговцу',/Обещание отмечено как выполненное/);
    await current.reload();
    await visible(current.getByRole('heading',{name:'Обязательство'}));
    assert.deepEqual(errors,[]);
    await label(current.getByRole('navigation'),'Миры').click();
    await current.locator('#import-file').setInputFiles(previousFile);
    await visible(current.locator('#current-scene').getByText(/запоминает ваше обещание/));
    assert.deepEqual(errors,[]);
    await upgradeContext.close();
    console.log('PASS real old IndexedDB upgrade, old tab fenced off and imported archive format '+version);
  }
}finally{
  await browser.close();
}
