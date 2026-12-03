"""Local DOM/component tests in real Chromium; not full-game or Android WebView tests."""
from pathlib import Path
import os, json, re
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
# In-memory fixture: does not navigate to a network origin.
modules = ('scoped-action.js','data-budget.js','interaction.js')
source = '\n'.join(re.sub(r'^import .*?;\n','',(ROOT / 'dist/ui/android-qa' / name).read_text(encoding='utf-8'),flags=re.M) for name in modules)
css = (ROOT / 'dist/ui/android-qa/interaction.css').read_text(encoding='utf-8')
html = '<main><section id="history"></section><textarea aria-label="Action"></textarea><button>Send</button></main>'
fixture_css = 'body{background:#10141e;color:#eee;margin:12px;font:16px sans-serif}main{min-width:0}textarea{box-sizing:border-box;width:100%;font-size:16px}button{min-height:44px}'
load = '''window.renderPage = items => renderNarrativePage(document.querySelector('#history'),items);
window.runLoad = async count => { const t=performance.now(); let calls=0; const reader=createPageReader({read:async ({limit,contextId})=>{calls++;return {contextId,items:Array.from({length:Math.min(count,limit)},(_,i)=>({status:'confirmed',kind:'narration',text:'Row '+i}))}}}); const data=await reader.load({contextId:'test'}); window.renderPage(data.items); return {count,readCalls:calls,rendered:document.querySelectorAll('.iw-narrative-item').length,dom:document.querySelectorAll('#history *').length,elapsedMs:performance.now()-t};};'''
results=[]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('IW_CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':320,'height':640})
    page.set_content(html)
    page.add_style_tag(content=fixture_css+css)
    # Concatenate the actual modules for the isolated document; no network navigation.
    page.evaluate('() => {'+source.replace('export ', '')+load+'}')
    payload='<img src=x onerror="window.pwned=1"><script>window.pwned=1</script>\n\nАбзац 🦊'+('д'*1800)
    items=[{'status':'confirmed','kind':'npc','speaker':'Лиса','text':payload,'secret':'HIDDEN_SECRET'},{'status':'streaming','kind':'event','text':'UNCONFIRMED'},{'status':'confirmed','kind':'private','text':'HIDDEN_PRIVATE'}]
    assert page.evaluate('(items)=>window.renderPage(items)',items)==1
    assert page.locator('.iw-narrative-text').text_content()==payload
    assert page.locator('#history img, #history script').count()==0
    assert page.evaluate('window.pwned === undefined')
    assert 'HIDDEN_' not in page.locator('#history').inner_text() and 'UNCONFIRMED' not in page.locator('#history').inner_text()
    for width in (320,360,393,412,480,768):
        page.set_viewport_size({'width':width,'height':640})
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'),width
        page.get_by_role('textbox').fill('Доброе утро!\n🦊')
        assert page.get_by_role('textbox').input_value()=='Доброе утро!\n🦊'
    for count in (100,1000,10000,100000):
        row=page.evaluate('n=>window.runLoad(n)',count)
        assert row['rendered']==50 and row['dom']==150 and row['readCalls']==1,row
        results.append(row)
    try: page.evaluate('()=>window.renderPage(Array(51).fill({}))')
    except Exception as exc: assert 'Invalid page size' in str(exc)
    else: raise AssertionError('Oversized page accepted')
    print(json.dumps({'chromium':browser.version,'widths':[320,360,393,412,480,768],'checks':'PASS: literal text, allowed fields, confirmed only, widths, Unicode, bounded pages','synthetic':results},ensure_ascii=False,indent=2))
    browser.close()
