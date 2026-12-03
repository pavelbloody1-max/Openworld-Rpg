"""Full isolated shell with controlled host; no network navigation or real game integration."""
from pathlib import Path
import os,re,json
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[2]
mods=('scoped-action.js','data-budget.js','interaction.js','screens.js')
source='\n'.join(re.sub(r'^import .*?;\n','',(root/'dist/ui/android-qa'/n).read_text(encoding='utf-8'),flags=re.M).replace('export ','') for n in mods)
fixture=(root/'tests/android-qa/screens-fixture.js').read_text(encoding='utf-8')
css=(root/'dist/ui/android-qa/interaction.css').read_text(encoding='utf-8')
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('IW_CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':320,'height':640})
    page.set_content('<main id="app"></main>');page.add_style_tag(content='body{margin:0;background:#10141e;color:#eee;font:16px sans-serif}'+css)
    page.evaluate('() => {'+source+fixture+'window.f=makeFixture({messages:100,npcs:100,journal:1000});}')
    page.evaluate('()=>f.ui.show()');assert page.get_by_role('button',name='Продолжить игру').is_disabled();assert page.evaluate('f.counts().createCount')==0
    page.get_by_role('button',name='Новая игра').click();page.get_by_role('textbox',name='Начальный сценарий').wait_for()
    scenario='После войны женщина-генерал вступила в политический брак с правителем. Утро после свадьбы.\n狐 🦊\n'+('История мира. '*600)
    page.get_by_role('textbox',name='Начальный сценарий').fill(scenario);page.get_by_role('button',name='Подготовить сценарий').click();page.get_by_text('Сценарий не подготовлен. Исходный текст сохранён.').wait_for();assert page.get_by_role('textbox',name='Начальный сценарий').input_value()==scenario
    page.get_by_role('button',name='Главное меню').click();page.get_by_role('button',name='Новая игра').click();assert page.get_by_role('textbox',name='Начальный сценарий').input_value()==scenario
    page.get_by_role('button',name='Подготовить сценарий').click();page.get_by_text('Предложение модели — мир ещё не создан.').wait_for();assert page.evaluate('f.counts().createCount')==0
    page.get_by_role('button',name='Подтвердить и начать историю').click();page.get_by_role('textbox',name='Ваше действие').wait_for();page.locator('.iw-narrative-item').first.wait_for();assert page.evaluate('f.counts().createCount')==1
    field=page.get_by_role('textbox',name='Ваше действие');field.fill('Доброе утро!\nКак вы себя чувствуете? 🦊');page.get_by_role('button',name='Сделать ход').click();page.get_by_text('Разговор подтверждён',exact=True).wait_for();page.get_by_role('textbox',name='Ваше действие').wait_for();assert page.evaluate('f.counts().turnCount')==1
    field=page.get_by_role('textbox',name='Ваше действие');field.fill('Второй ход');page.get_by_role('button',name='Сделать ход').click();page.wait_for_function('()=>f.counts().turnCount===2');page.wait_for_function("()=>document.querySelector('.iw-qa-composer textarea') && !document.querySelector('.iw-qa-composer textarea').disabled")
    # Scroll to old page, preserve its position on navigation; newest page button is explicit.
    page.get_by_role('button',name='Следующая страница').click();page.locator('.iw-narrative-item').first.wait_for();page.locator('.iw-qa-scroll').evaluate('el=>el.scrollTop=500');assert page.locator('.iw-qa-scroll').evaluate('el=>el.scrollTop')>0
    old=page.locator('.iw-narrative-item').first.inner_text();page.get_by_role('button',name='Персонажи',exact=True).click();page.get_by_role('button',name='К повествованию').click();page.locator('.iw-narrative-item').first.wait_for();assert page.locator('.iw-narrative-item').first.inner_text()==old;assert page.locator('.iw-qa-scroll').evaluate('el=>el.scrollTop')>=450
    page.get_by_role('button',name='К последнему сообщению').click();page.get_by_text('Разговор подтверждён',exact=True).first.wait_for()
    page.get_by_role('button',name='Персонажи',exact=True).click();page.get_by_role('searchbox').fill('Алиса');page.wait_for_function("()=>document.querySelectorAll('.iw-qa-row').length===2");assert page.get_by_role('button',name='Алиса',exact=True).count()==2
    page.get_by_role('button',name='Алиса',exact=True).first.click();page.get_by_text('Белые волосы',exact=True).wait_for();assert 'PRIVATE_' not in page.locator('#app').inner_html();assert page.get_by_text('Биография.',exact=False).count()==1
    page.get_by_role('button',name='История взаимодействий').click();page.get_by_text('Не завершено',exact=True).wait_for();assert 'PRIVATE_' not in page.locator('#app').inner_html()
    page.evaluate("()=>f.ui.show('family',{id:'npc-0'})");page.get_by_role('button',name='Раскрыть ветвь').first.wait_for();assert page.get_by_text('Историческая',exact=True).count()>0;page.get_by_role('button',name='Раскрыть ветвь').first.click();page.get_by_role('button',name='Раскрыть ветвь').first.wait_for()
    page.evaluate("()=>f.ui.show('journal')");page.get_by_role('textbox',name='Категория').fill('family');page.wait_for_function("()=>document.querySelectorAll('.iw-qa-row').length>0 && [...document.querySelectorAll('.iw-qa-row')].every(x=>x.textContent.includes('family'))")
    page.evaluate("()=>{f.setSearchDelay(true);return f.ui.show('npcs')}");page.get_by_role('searchbox').fill('old');page.get_by_role('searchbox').fill('Алиса');page.wait_for_function("()=>document.querySelectorAll('.iw-qa-row').length===2");page.wait_for_timeout(120);assert page.get_by_role('button',name='Алиса',exact=True).count()==2
    page.evaluate("()=>{f.activate(4,'new-hero');return f.ui.invalidateContext()}");page.get_by_role('textbox',name='Ваше действие').wait_for();assert 'PRIVATE_' not in page.locator('#app').inner_html();page.get_by_role('button',name='Герой',exact=True).click();page.get_by_text('Новый герой',exact=True).wait_for()
    page.evaluate("()=>f.ui.show('saves')");page.get_by_role('button',name='Экспорт',exact=True).click();page.get_by_text('Результат не подтверждён. Не повторяйте автоматически.').wait_for();page.get_by_label('Выбрать файл сохранения').set_input_files({'name':'bad.json','mimeType':'application/json','buffer':b'broken'});page.get_by_text('Операция не выполнена. Проверьте исходные данные.').wait_for();assert page.evaluate('f.host.getContext().heroId')=='new-hero'
    page.evaluate("()=>f.ui.show('settings')");page.get_by_label('API-ключ').fill('TEST_ONLY_KEY');page.get_by_role('button',name='Применить').click();page.get_by_text('Подтверждено поставщиком.').wait_for();assert page.get_by_label('API-ключ').input_value()=='';assert 'TEST_ONLY_KEY' not in page.locator('#app').inner_html()
    page.evaluate("()=>{f.setOffline(true);return f.ui.show('narrative')}");page.get_by_role('textbox',name='Ваше действие').fill('Офлайн-действие');page.get_by_role('button',name='Сделать ход').click();page.get_by_text('Допустим безопасный повтор').wait_for();assert page.get_by_role('textbox',name='Ваше действие').input_value()=='Офлайн-действие'
    page.evaluate('()=>f.setOffline(false)');page.get_by_role('button',name='Повторить безопасно').click();page.wait_for_function("()=>document.querySelector('.iw-qa-composer textarea') && !document.querySelector('.iw-qa-composer textarea').disabled")
    for width,height in [(320,640),(360,640),(393,640),(412,640),(480,640),(768,640),(640,320),(320,320)]:
        page.set_viewport_size({'width':width,'height':height});assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'),(width,height);assert page.get_by_role('button',name='Сделать ход').bounding_box()['height']>=44
    page.add_style_tag(content='html{font-size:150%}');assert page.evaluate('document.documentElement.scrollWidth <= innerWidth');page.get_by_role('textbox',name='Ваше действие').focus();assert page.get_by_role('textbox',name='Ваше действие').evaluate("el=>getComputedStyle(el).outlineWidth==='2px'")
    print('PASS isolated shell: menu, scenario, two turns, NPC identity/privacy, memory, family, journal, stale search, hero switch, save errors, settings, offline retry, 8 viewports, text scale, focus; Chromium',browser.version)
    browser.close()
