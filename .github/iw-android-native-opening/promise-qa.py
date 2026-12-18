"""Isolated QA: integrate the known scene and promise patches; keep the APK untouched otherwise."""
import hashlib
from pathlib import Path
import subprocess
import sys

stage = Path(sys.argv[1]).resolve()
checks = stage / 'SOURCE.sha256'
manifest = checks.read_text()
app = stage / 'assets'
harness = stage / 'native-opening.py'
originals = [harness, app / 'game/narrative.js', app / 'game/session.js']
def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()
prior = {p: digest(p) for p in originals}
for patch in ('location.patch', 'promise-recall.patch'):
    subprocess.run(['patch','--batch','--forward','--fuzz=0','-p1','-i',
                  str(Path(__file__).with_name(patch).resolve())],cwd=app,check=True)
assert digest(app/'game/narrative.js')=='629060c3877d72aa8f7bbd684015663f256a00cba66bb74473b42fc2458f3f7e'
assert digest(app/'game/session.js')=='c896768b99f9b68aa624d0c658222f7d828c66daef9920fe26bcfcc1faf479be'

s=harness.read_text()
s=s.replace("name='Пауза в библиотеке'","name='Мирный договор и обещание'")
s=s.replace("premise='Библиотека открыта. На столе лежит раскрытая книга. Герой ждёт у окна.'",
            "premise='Мирный договор скрепили браком. Утром женщина-генерал опасается, что её считают заложницей. Герой просыпается в общих покоях.'")
line="    fill_field(options[0],name,'name')\n"
assert s.count(line)==1
s=s.replace(line,line+'''    tree=dump()
    labels=nodes(tree,{package},lambda n:same_label(n,'Начальная локация'))
    following=nodes(tree,{package},lambda n:same_label(n,'Описание мира'))
    assert len(labels)==len(following)==1,(labels,following)
    left,_,_,bottom=labels[0]
    editors=nodes(tree,{package},lambda n:n.get('class')=='android.widget.EditText' and
        bounds(n)[0]==left and bottom<=bounds(n)[1]<bounds(n)[3]<=following[0][1])
    assert len(editors)==1,editors
    fill_field(editors[0],'Общие покои','location')
''')
start=s.index("    adb('shell','am','force-stop',package);")
stop=s.index("    adventure()\n    continue_starter()",start)
s=s[:start]+'''    place=next(p for p in s['locations'] if p['id']==s['hero']['location'])
    assert place['name']=='Общие покои'
    absent=next(n for n in s['npcs'] if n['location']!=place['id'])
    destination=next(p['name'] for p in s['locations'] if p['id']==absent['location'])
    detail='оставить дверь в общие покои незапертой'
    words='Обещаю «'+resident+'» '+detail

    def turn(text,tag,before):
        adventure()
        submit_once(text,index=before['state']['revision'])
        # Restore the normal header viewport if the action editor had to be scrolled.
        for _ in range(3):
            adb('shell','input','swipe','550','760','550','1550','250')
        worlds(tag,name)
        _,result=export('Экспорт',tag)
        assert result['state']['revision']==before['state']['revision']+1
        assert result['history'][-1]['action']==text
        return result

    taught=turn(words,'promise-stored',fresh)
    promises=taught['state']['obligations']
    assert len(promises)==1 and promises[0]['npc']==first_npc['id']
    assert promises[0]['actorId']==s['hero']['id'] and promises[0]['detail']==words and promises[0]['status']=='open'
    assert any('Обещание:' in m['text'] and detail in m['text'] for m in taught['state']['npcs'][0]['memories'])
    adb('shell','am','force-stop',package)
    adb('logcat','-c')
    assert first!=launch()
    worlds('cold',name)
    _,restored_promise=export('Экспорт','promise-cold')
    assert restored_promise==taught

    def ask(npc,tag,base):
        question='Говорю с «'+npc['name']+'»: Напомни, что я тебе обещал.'
        for attempt in range(1,5):
            base=turn(question,tag+'-'+str(attempt),base)
            row=base['history'][-1]
            assert len(row['results'])==1 and row['results'][0]['npc']==npc['id']
            if row['results'][0]['ok']:
                return base
            # Re-ask as a new turn only after a recorded refusal, never replay a committed tap.
            assert 'Мне нужно время' in row['results'][0]['text'] and not row['flavor'],row
        raise AssertionError('Four separately recorded refusals prevented testing '+tag)

    known=ask(first_npc,'recipient',restored_promise)
    remembered=known['history'][-1]
    assert remembered['engine']=='rules' and remembered['flavor']==resident+' добавляет: «Ты обещал: '+detail+'.»'
    moved=turn('Иду в «'+destination+'»','travel',known)
    assert moved['state']['hero']['location']==absent['location']
    other=ask(absent,'nonwitness',moved)
    unknown=other['history'][-1]
    assert unknown['engine']=='rules' and unknown['flavor']==absent['name']+' добавляет: «Не помню, чтобы ты давал мне такое обещание.»'
    assert detail not in unknown['flavor'] and other['state']['obligations']==promises
    assert not re.search(r'PORT_(OPENING|OPINION|MODEL)_',logcat())
    assert bytes_for(fresh_file)==(out/'fresh-opening.json').read_bytes()
    (out/'witness.json').write_text(json.dumps({'world':s['id'],'recipient':first_npc['id'],
        'nonwitness':absent['id'],'recipient_name':resident,'known':remembered['flavor'],
        'unknown':unknown['flavor'],'final_revision':other['state']['revision']},ensure_ascii=False))
'''+s[stop:]
s=s.replace('unique resident, original premise and cold journal exact; starter world unchanged.',
            'model-named recipient recalls exact promise after cold restart; absent NPC does not know it; starter unchanged.')
compile(s,str(harness),'exec')
harness.write_text(s)
for p, old in prior.items():
    record=old+'  ./'+p.relative_to(stage).as_posix()
    assert manifest.splitlines().count(record)==1,record
    manifest=manifest.replace(record,digest(p)+'  ./'+p.relative_to(stage).as_posix())
checks.write_text(manifest)
