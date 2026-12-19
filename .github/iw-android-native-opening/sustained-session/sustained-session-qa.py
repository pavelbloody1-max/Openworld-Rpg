"""Activate bounded sustained session and verify manual stop in a separate emulator run."""
from pathlib import Path
import hashlib
import shutil
import subprocess
import sys
stage=Path(sys.argv[1]).resolve()
files=['OfflineSession.java','PortActivity.java','run.sh','native-opening.py']
checks=stage/'SOURCE.sha256'
manifest=checks.read_text().splitlines()
def sha(path):return hashlib.sha256(path.read_bytes()).hexdigest()
prior={f:sha(stage/f) for f in files}
repo=Path(__file__).parent.resolve()
subprocess.run(['patch','--batch','--forward','--fuzz=0','-p1','-i',str(repo/'sustained-session.patch')],cwd=stage,check=True)
test=stage/'SustainedSessionCheck.java'
assert not test.exists()
shutil.copyfile(repo/test.name,test)
p=stage/'native-opening.py'
s=p.read_text()
needle="""    assert current['state']['revision']==3
    assert not adb('reverse','--list')"""
replacement="""    assert current['state']['revision']==3
    fourth,after_cap=inspect('Осматриваю окрестности и смотрю на погоду','scene-after-old-cap',current,3)
    assert fourth['state']['revision']==4 and after_cap['engine']=='model'
    assert after_cap['flavor']==W[fourth['state']['weather']],after_cap
    before_stop=logcat()
    assert before_stop.count('PORT_SCENE_ACCEPTED')==3
    assert before_stop.count('PORT_OPENING_ACCEPTED')==1
    assert 'PORT_MODEL_COPY_REMOVED' not in before_stop
    adventure()
    tap(model_button('Отключить офлайн-модель'))
    stopped_log=wait_log(r'PORT_MODEL_COPY_REMOVED','manual-stop',15)
    assert stopped_log.count('PORT_MODEL_COPY_REMOVED')==1
    model_button('Выбрать офлайн-модель')
    worlds('model-stopped',name)
    saved_after_stop,_=export('Экспорт','model-stopped')
    assert bytes_for(saved_after_stop)==(out/'scene-after-old-cap.json').read_bytes()
    stopped,step=inspect('Осматриваю окрестности и проверяю время','scene-after-stop',fourth,3)
    assert step['engine']=='rules' and not step['flavor'],step
    assert stopped['state']['revision']==5
    assert not adb('reverse','--list')"""
assert s.count(needle)==1
s=s.replace(needle,replacement)
s=s.replace("assert restored_scene==current","assert restored_scene==stopped")
s=s.replace("(out/'scene-time.json').read_bytes()","(out/'scene-after-stop.json').read_bytes()")
s=s.replace("'scene_requests':2,'final_revision':current['state']['revision']", "'scene_requests':3,'model_calls':4,'manual_stop':True,'after_stop_engine':step['engine'],'final_revision':stopped['state']['revision']")
s=s.replace('native weather and time both match engine facts; no request for generic inspect; cold journal exact; starter unchanged.',
            'four offline native requests in one session, explicit stop clears model, subsequent turn uses rules, cold journal exact; starter unchanged.')
compile(s,str(p),'exec')
p.write_text(s)
for f,old in prior.items():
    record=old+'  ./'+f
    assert manifest.count(record)==1,record
    manifest[manifest.index(record)]=sha(stage/f)+'  ./'+f
manifest.append(sha(test)+'  ./'+test.name)
checks.write_text('\n'.join(manifest)+'\n')
