"""Isolated Chromium meta-CSP check. Actual Android response headers/bridge require WebView tests."""
from pathlib import Path
import os, re, html
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[2]
java=(root/'android/src/com/infiniteworlds/rpg/WebPolicy.java').read_text()
csp=re.search(r'String CSP = "([^"]+)";',java).group(1)
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('IW_CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'])
    page=browser.new_page()
    page.set_content('<meta http-equiv="Content-Security-Policy" content="'+html.escape(csp,quote=True)+'"><main></main>')
    page.evaluate('''() => {window.violations=[];document.addEventListener('securitypolicyviolation',e=>violations.push(e.effectiveDirective)); const a=document.createElement('script');a.textContent='window.inlineRan=true';document.body.append(a);const b=document.createElement('script');b.src='data:text/javascript,window.dataRan=true';document.body.append(b);const button=document.createElement('button');button.setAttribute('onclick','window.eventRan=true');document.body.append(button);button.click();const f=document.createElement('iframe');f.srcdoc='<script>parent.frameRan=true</script>';document.body.append(f);const g=document.createElement('iframe');g.src='data:text/html,<script>parent.dataFrameRan=true</script>';document.body.append(g);}''')
    page.wait_for_function("() => violations.includes('script-src-elem') && violations.includes('script-src-attr') && violations.includes('frame-src')",timeout=5000)
    assert page.evaluate('!window.inlineRan && !window.dataRan && !window.eventRan && !window.frameRan && !window.dataFrameRan')
    print('PASS Chromium',browser.version,'meta-CSP blocks inline/data script, event handler and data frame; srcdoc inline script did not execute; violations:',page.evaluate('violations'))
    browser.close()
