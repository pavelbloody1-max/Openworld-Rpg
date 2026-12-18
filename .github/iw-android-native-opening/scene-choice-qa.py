"""Activate the bounded selector in a staging copy, then test the normal Android game UI."""
import hashlib
from pathlib import Path
import shutil
import subprocess
import sys

stage = Path(sys.argv[1]).resolve()
source = Path(__file__).resolve().parent / 'scene-transport'
route = source / 'route'
app = stage / 'assets'
checks = stage / 'SOURCE.sha256'
harness = stage / 'native-opening.py'

def sha(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()

changed = [stage / f for f in ('PortActivity.java', 'probe.cpp', 'opinion.h', 'run.sh',
    'native-opening.py', 'assets/app.js', 'assets/ui/offline-inference-port.js',
    'assets/ui/offline-opinion-port.js', 'assets/game/scene-beat.js', 'assets/game/session.js')]
manifest = checks.read_text().splitlines()
prior = {p: sha(p) for p in changed}
for p, old in prior.items():
    record = old + '  ./' + p.relative_to(stage).as_posix()
    assert manifest.count(record) == 1, record

for cwd, patch in [(app, source/'scene-native-js.patch'),
                   (app, route/'scene-app-route.patch'),
                   (stage, route/'scene-native-route.patch')]:
    subprocess.run(['patch','--batch','--forward','--fuzz=0','-p1','-i',str(patch)],cwd=cwd,check=True)
added = {'SceneChoice.java':stage, 'SceneChoiceCheck.java':stage, 'scene-native-contract.test.mjs':app}
for name, dest in added.items():
    assert not (dest/name).exists(), name
    shutil.copyfile(route/name, dest/name)

s=harness.read_text()
s=s.replace("name='Мирный договор и обещание'","name='Мирный договор и детали сцены'")
start=s.index("    absent=next(n for n in s['npcs'] if n['location']!=place['id'])")
head=s.index("    def turn(text,tag,before):",start)
first=s.index("    taught=turn(words,'promise-stored',fresh)",head)
end=s.index("    adventure()\n    continue_starter()",first)
s=s[:start]+s[head:first]+'''    W={
        'Лёгкий туман':'Окрестности окутывает лёгкий туман.',
        'Ясно':'Небо ясное.',
        'Мелкий дождь':'Моросит дождь.',
        'Порывистый ветер':'Ветер дует порывами.',
        'Облачно':'Небо затянуто облаками.'
    }
    def inspect(text,tag,base,ready_count):
        result=turn(text,tag,base)
        row=result['history'][-1]
        assert len(row['results'])==1 and row['results'][0]['type']=='inspect' and row['results'][0]['ok'],row
        assert result['state']['id']==base['state']['id']
        assert result['state']['hero']['location']==base['state']['hero']['location']
        native=logcat()
        (out/(tag+'-native.txt')).write_text(native)
        assert native.count('PORT_SCENE_ACCEPTED')==ready_count,native[-8000:]
        assert native.count('PORT_SCENE_READY')==ready_count,native[-8000:]
        assert 'PORT_OPINION_ACCEPTED' not in native
        assert native.count('PORT_MODEL_VERIFIED bytes=2497280640')==1
        return result,row

    general,control=inspect('Осматриваю окрестности','scene-generic',fresh,0)
    assert control['engine']=='rules' and not control['flavor'],control

    weather,rain=inspect('Осматриваю окрестности и смотрю на погоду','scene-weather',general,1)
    assert rain['engine']=='model' and rain['flavor']==W[weather['state']['weather']],rain

    current,clock=inspect('Осматриваю окрестности и проверяю время','scene-time',weather,2)
    mins=current['state']['time']%1440
    h,m=divmod(mins,60)
    phase='Утро' if 6<=h<11 else 'День' if 11<=h<17 else 'Вечер' if 17<=h<22 else 'Ночь'
    assert clock['engine']=='model' and clock['flavor']==f'{phase} · {h:02}:{m:02}.',clock
    assert rain['flavor']!=clock['flavor']
    assert current['state']['revision']==3
    assert not adb('reverse','--list')
    adb('shell','am','force-stop',package)
    assert first!=launch()
    worlds('scene-cold',name)
    _,restored_scene=export('Экспорт','scene-cold')
    assert restored_scene==current
    assert (out/'scene-cold.json').read_bytes()==(out/'scene-time.json').read_bytes()
    assert bytes_for(fresh_file)==(out/'fresh-opening.json').read_bytes()
    (out/'witness.json').write_text(json.dumps({'world':s['id'],'resident':resident,
        'generic':control['engine'],'weather':rain['flavor'],'time':clock['flavor'],
        'scene_requests':2,'final_revision':current['state']['revision']},ensure_ascii=False))
'''+s[end:]
old='model-named recipient recalls exact promise after cold restart; absent NPC does not know it; starter unchanged.'
assert s.count(old)==1
s=s.replace(old,'native weather and time both match engine facts; no request for generic inspect; cold journal exact; starter unchanged.')
compile(s,str(harness),'exec')
harness.write_text(s)

for p, old in prior.items():
    suffix='  ./'+p.relative_to(stage).as_posix()
    manifest[manifest.index(old+suffix)]=sha(p)+suffix
for name, dest in added.items():
    p=dest/name
    manifest.append(sha(p)+'  ./'+p.relative_to(stage).as_posix())
checks.write_text('\n'.join(manifest)+'\n')
