"""Repeated isolated UI/fixture measurements; all declared synthetic records really exist in JS.
Provider storage is an in-memory test fixture, not Persistence or Android memory.
"""
from pathlib import Path
import os,re,json,statistics,platform
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[2]
mods=('scoped-action.js','data-budget.js','interaction.js','screens.js')
source='\n'.join(re.sub(r'^import .*?;\n','',(root/'dist/ui/android-qa'/n).read_text(encoding='utf-8'),flags=re.M).replace('export ','') for n in mods)
fixture=(root/'tests/android-qa/screens-fixture.js').read_text(encoding='utf-8')
css=(root/'dist/ui/android-qa/interaction.css').read_text(encoding='utf-8')
results=[]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('IW_CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox','--enable-precise-memory-info'])
    for case in [{'messages':100,'npcs':100,'journal':1000},{'messages':1000,'npcs':100,'journal':10000},{'messages':10000,'npcs':1000,'journal':100000}]:
        samples=[]
        for trial in range(5):
            page=browser.new_page(viewport={'width':393,'height':750})
            page.set_content('<main id="app"></main>');page.add_style_tag(content='body{margin:0;background:#10141e;color:#eee;font:16px sans-serif}'+css)
            page.evaluate('() => {'+source+fixture+'}')
            row=page.evaluate('''async config=>{const t=performance.now();window.f=makeFixture(config);const fixtureMs=performance.now()-t;f.activate();const longTasks=[];const obs=typeof PerformanceObserver==='function'&&PerformanceObserver.supportedEntryTypes.includes('longtask')?new PerformanceObserver(l=>longTasks.push(...l.getEntries().map(e=>e.duration))):null;if(obs)obs.observe({type:'longtask',buffered:false});
                const timings={},dom={},reads={};async function measure(name,fn){f.clearMetrics();const start=performance.now();await fn();document.querySelector('#app').getBoundingClientRect();timings[name]=performance.now()-start;dom[name]=document.querySelectorAll('#app *').length;reads[name]=f.metrics.map(x=>x.ms).reduce((a,b)=>a+b,0);}
                await measure('menu',()=>f.ui.show('menu'));await measure('narrative',()=>f.ui.show('narrative'));const messagesRendered=document.querySelectorAll('.iw-narrative-item').length;
                await measure('npcList',()=>f.ui.show('npcs'));await measure('npc',()=>f.ui.show('npc',{id:'npc-0'}));await measure('family',()=>f.ui.show('family',{id:'npc-0'}));await measure('memory',()=>f.ui.show('memory',{id:'npc-0'}));await measure('journal',()=>f.ui.show('journal'));
                const list=document.querySelector('.iw-qa-scroll');const tScroll=performance.now();for(let i=0;i<30;i++){list.scrollTop=i*25;void list.getBoundingClientRect().height;}timings.scrollSync=performance.now()-tScroll;const gaps=[];let last=await new Promise(r=>requestAnimationFrame(r));for(let i=0;i<12;i++){list.scrollTop=i*30;const now=await new Promise(r=>requestAnimationFrame(r));gaps.push(now-last);last=now;}timings.maxScrollFrameGap=Math.max(...gaps);
                f.clearMetrics();const start=performance.now();const next=[...document.querySelectorAll('button')].find(x=>x.textContent==='Следующая страница'),old=document.querySelector('.iw-qa-row').textContent;next.click();for(let i=0;i<100&&(!document.querySelector('.iw-qa-row')||document.querySelector('.iw-qa-row').textContent===old);i++)await new Promise(r=>setTimeout(r,0));if(!document.querySelector('.iw-qa-row')||document.querySelector('.iw-qa-row').textContent===old||!f.metrics.length)throw Error('Next page not loaded');void document.querySelector('#app').offsetHeight;timings.nextPage=performance.now()-start;reads.nextPage=f.metrics.reduce((a,b)=>a+b.ms,0);dom.nextPage=document.querySelectorAll('#app *').length;
                await f.ui.show('npcs');f.clearMetrics();const input=document.querySelector('input[type=search]');const qStart=performance.now();input.value='Алиса';input.dispatchEvent(new Event('input',{bubbles:true}));for(let i=0;i<100&&document.querySelectorAll('.iw-qa-row').length!==2;i++)await new Promise(r=>setTimeout(r,0));if(document.querySelectorAll('.iw-qa-row').length!==2||!f.metrics.length)throw Error('Search not completed');void document.querySelector('#app').offsetHeight;timings.search=performance.now()-qStart;reads.search=f.metrics.reduce((a,b)=>a+b.ms,0);dom.search=document.querySelectorAll('#app *').length;
                await f.ui.show('narrative');const text=document.querySelector('textarea');const ti=performance.now();text.value='Действие 🦊';text.dispatchEvent(new Event('input',{bubbles:true}));timings.inputDispatch=performance.now()-ti;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const heap=performance.memory?.usedJSHeapSize??null;obs?.disconnect();return {sizes:f.dataSizes(),fixtureMs,timings,dom,reads,messagesRendered,heapBytes:heap,longTaskCount:longTasks.length,maxLongTaskMs:Math.max(0,...longTasks)};}''',case)
            assert row['sizes']['messages']==case['messages'] and row['sizes']['npcs']==case['npcs'] and row['sizes']['journal']==case['journal'];assert row['messagesRendered']==50;assert row['dom']['narrative']<300 and row['dom']['journal']<1200;assert row['dom']['search']<120
            samples.append(row);page.close()
        results.append({'case':case,'runs':samples,'medianMs':{k:statistics.median(s['timings'][k] for s in samples) for k in samples[0]['timings']},'medianReadMs':{k:statistics.median(s['reads'][k] for s in samples) for k in samples[0]['reads']},'peakDom':{k:max(s['dom'][k] for s in samples) for k in samples[0]['dom']},'medianHeapBytes':statistics.median(s['heapBytes'] for s in samples) if all(s['heapBytes'] is not None for s in samples) else None,'maxLongTaskMs':max(s['maxLongTaskMs'] for s in samples)})
    data={'chromium':browser.version,'platform':platform.platform(),'environment':'headless Chromium; synthetic arrays; JS heap estimate includes fixture','results':results};browser.close()
    print(json.dumps(data,ensure_ascii=False,indent=2))
