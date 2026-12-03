"""Check actual composer CSS rules in isolated Chromium; no full-game navigation."""
from pathlib import Path
import os
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[2]
css=(root/'dist/style.css').read_text(encoding='utf-8')
# Full stylesheet is used on a repository checkout; no engine initialization.
html='<main class="shell"><div class="actions"><div class="composer"><textarea aria-label="Действие"></textarea><button class="button button-primary"><span>Сделать ход</span><span data-icon="send"></span></button></div></div></main>'
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('IW_CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'])
    page=browser.new_page()
    page.set_content(html)
    page.add_style_tag(content=css)
    for width in (320,360,393,412,480,768):
        page.set_viewport_size({'width':width,'height':640})
        assert page.get_by_role('button').bounding_box()['height']>=44,width
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'),width
        page.get_by_role('textbox').focus()
        assert page.locator('textarea').evaluate("el=>getComputedStyle(el).outlineWidth==='2px'"),width
    print('PASS composer target >=44 CSS px, visible focus, no horizontal overflow at 6 widths')
    browser.close()
