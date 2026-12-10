"""QA only: bracket paired measurements with exact renderer bindings and Android timestamps."""
import argparse,json,os,re,subprocess,time
from pathlib import Path
from attribute import renderer_pid,pss_kib
def summarize(log, samples, year):
    markers={}
    for line in Path(log).read_text().splitlines():
        m=re.match(r'^\s*(\d+\.\d+)\s+(\d+)\s+\d+\s+[A-Z]\s+IWStorageQA:\s+IW_WEBVIEW_QA (\{.*\})\s*$',line)
        if not m: continue
        row=json.loads(m[3])
        phase=row.get('phase')
        if row.get('year')==year and phase in ('open-start','load-done'):
            if phase in markers: raise ValueError(f'Duplicate {phase} marker for year {year}')
            markers[phase]=(float(m[1]),int(m[2]))
    if set(markers)!={'open-start','load-done'}: raise ValueError(f'Missing restore markers for year {year}')
    (start,host),(stop,stop_host)=markers['open-start'],markers['load-done']
    if stop<=start or host!=stop_host: raise ValueError(f'Mismatched restore time or host for year {year}')
    good=[]
    for line in Path(samples).read_text().splitlines():
        try: d=json.loads(line)
        except ValueError: continue
        if (d.get('status')=='paired' and d.get('hostPid')==host and
            isinstance(d.get('rendererPid'),int) and d['rendererPid']>0 and d['rendererPid']!=host and
            start<=d['start']<d['end']<=stop and d['end']-d['start']<=2.5):
            good.append(d)
    if not good: raise ValueError(f'No valid paired samples during {year}-year load')
    top=max(good,key=lambda r:r['hostPssKiB']+r['rendererPssKiB'])
    return {'year':year,'coverage':'observed paired sample max during open-to-load; not a continuous peak',
        'samples':len(good),'hostPid':top['hostPid'],'rendererPid':top['rendererPid'],
        'hostPssKiB':top['hostPssKiB'],'rendererPssKiB':top['rendererPssKiB'],
        'totalPssKiB':top['hostPssKiB']+top['rendererPssKiB'],'sampleWindowSec':round(top['end']-top['start'],3)}
def capture(serial,pkg,ready):
    if not re.fullmatch(r'emulator-\d+',serial): raise ValueError('disposable emulator only')
    def adb(*args): return subprocess.check_output(['adb','-s',serial,'shell',*args],text=True,timeout=10).replace('\r','').strip()
    if adb('getprop','ro.kernel.qemu')!='1': raise ValueError('not an emulator')
    def now(): return float(adb('date','+%s.%N'))
    def ps():
        try: return adb('pidof',pkg)
        except subprocess.CalledProcessError: return ''
    if ps(): raise ValueError('host must be force-stopped before arming')
    Path(ready).touch()
    while True:
        try:
            host=ps()
            if host.isdecimal():
                begin=now()
                def renderer(): return renderer_pid(adb('dumpsys','activity','services',pkg),pkg,host)
                pid=renderer()
                hp=pss_kib(adb('dumpsys','meminfo','-a',host),host)
                rp=pss_kib(adb('dumpsys','meminfo','-a',str(pid)),pid)
                if ps()!=host or renderer()!=pid: raise ValueError('binding changed during sampling')
                end=now()
                print(json.dumps(dict(status='paired',start=begin,end=end,hostPid=int(host),rendererPid=pid,hostPssKiB=hp,rendererPssKiB=rp)),flush=True)
        except (ValueError,subprocess.SubprocessError) as e:
            print(json.dumps({'status':'rejected','reason':str(e)}),flush=True)
        time.sleep(0.25)
if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--summarize',nargs=3,metavar=('LOG','SAMPLES','YEAR'))
    p.add_argument('--capture',nargs=3,metavar=('SERIAL','PACKAGE','READY'))
    a=p.parse_args()
    if a.summarize:
        log,samples,year=a.summarize
        print(json.dumps(summarize(log,samples,int(year))))
    elif a.capture: capture(*a.capture)
    else: p.error('Choose an action')
