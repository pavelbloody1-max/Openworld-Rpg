"""Activate the opt-in quest path and native UI witness on an isolated QA staging copy."""
from pathlib import Path
import hashlib
import shutil
import subprocess as sp
import sys
stage=Path(sys.argv[1]).resolve()
source=Path(__file__).resolve().parent
quest=source.parent/'quest-advice'
assets=stage/'assets'
manifest=stage/'SOURCE.sha256'
sp.run(['sha256sum','-c','SOURCE.sha256'],cwd=stage,check=True,stdout=sp.DEVNULL)
for base,patch in [(assets,quest/'session.patch'),(assets,source/'webview.patch'),(stage,source/'native.patch')]:
    sp.run(['patch','--batch','--forward','--fuzz=0','-p1','-i',str(patch)],cwd=base,check=True)
added={quest/'quest-advice.js':assets/'game'/'quest-advice.js',
       quest/'quest-advice.test.mjs':assets/'quest-advice.test.mjs',
       source/'quest-transport.test.mjs':assets/'quest-transport.test.mjs',
       source/'quest-choice.h':stage/'quest-choice.h',
       source/'quest-choice-check.cpp':stage/'quest-choice-check.cpp'}

def replace(text,old,new):
    assert text.count(old)==1,old
    return text.replace(old,new)

for src,dest in added.items():
    assert not dest.exists()
    shutil.copyfile(src,dest)
app=assets/'app.js'
s=app.read_text()
s=replace(s,'availableOpeningResident,availableSceneBeat}', 'availableOpeningResident,availableSceneBeat,availableQuestAdvice}')
s=replace(s,"  const npcReply=settings.mode==='rules'?availableNPCOpinion():null;",
'''  const scopedQuest=/^(?:я\\s+)?говорю с [^:\\n]{1,80}:\\s*Как продолжить это дело[?.!]?$/iu.test(action);
  const questAdvice=settings.mode==='rules'&&scopedQuest?availableQuestAdvice():null;
  const npcReply=settings.mode==='rules'&&!scopedQuest?availableNPCOpinion():null;''')
s=replace(s,"(!npcReply&&settings.mode==='rules')","(!npcReply&&!questAdvice&&settings.mode==='rules')")
s=replace(s,'npcReply,sceneBeat,sceneBeatTimeoutMs:25000}', 'npcReply,sceneBeat,sceneBeatTimeoutMs:25000,questAdvice}')
app.write_text(s)

native=stage/'PortActivity.java'
s=native.read_text()
s=replace(s,'                    reply(port,id,decoded);','                    if(quest&&decoded!=null)Log.i("IWPortProbe","PORT_QUEST_CHOICE "+decoded);\n                    reply(port,id,decoded);')
native.write_text(s)
harness=stage/'native-opening.py'
s=harness.read_text()
s=replace(s,'index=0):\n    ed,_=action_fields()', 'index=0,prefilled=False):\n    ed,_=action_fields()')
lo=s.index('    tap(ed)\n',s.index('def submit_once'))
hi=s.index('    hide_ime()\n',lo)
s=s[:lo]+'    if not prefilled:\n'+''.join('    '+ln for ln in s[lo:hi].splitlines(keepends=True))+'''    else:
        wait({package},lambda n:n.get('class')=='android.widget.EditText' and n.get('text')==text,'exact suggestion in editor')
'''+s[hi:]
s=replace(s,"name='Мирный договор и детали сцены'","name='Дело у северных ворот'")
s=replace(s,"premise='Мирный договор скрепили браком. Утром женщина-генерал опасается, что её считают заложницей. Герой просыпается в общих покоях.'",
          "premise='У северных ворот ищут новые следы. Письмо в тайнике известно только герою.'")
lo=s.index("    adb('logcat','-c')\n",s.index('def main():'))
hi=s.index("    tap(app_button('Новый мир'))",lo)
model_load=s[lo:hi]
s=s[:lo]+s[hi:]
s=replace(s,"fill_field(editors[0],'Общие покои','location')","fill_field(editors[0],'Северные ворота','location')")
lo=s.index("    log=wait_log(r'PORT_OPENING_READY'",s.index('def main():'))
hi=s.index("    app('Повествование'",lo)
s=s[:lo]+s[hi:]
lo=s.index("    assert re.fullmatch",s.index("    resident=first_npc['name']"))
hi=s.index("    def turn",lo)
s=s[:lo]+'''    assert entry['engine']=='rules' and premise in entry['story']
    assert s['quests'][0]['status']=='open' and s['quests'][0]['progress']==0
    assert next(p for p in s['locations'] if p['id']==s['hero']['location'])['name']=='Северные ворота'
    adventure()
'''+model_load+s[hi:]
s=replace(s,'    def turn(text,tag,before):\n        adventure()\n        submit_once(text,index=before[\'state\'][\'revision\'])','''    def turn(text,tag,before,prefilled=False):
        if not prefilled: adventure()
        submit_once(text,index=before['state']['revision'],prefilled=prefilled)''')
lo=s.index('    W={',s.index('def main():'))
hi=s.index('    continue_starter()',lo)
s=s[:lo]+'''    question='Говорю с «'+resident+'»: Как продолжить это дело?'
    base=fresh
    for attempt in range(4):
        advised=turn(question,'quest-talk-'+str(attempt),base)
        row=advised['history'][-1]
        assert len(row['results'])==1 and row['results'][0]['type']=='talk',row
        if row['results'][0]['ok']:break
        assert 'PORT_QUEST_ACCEPTED' not in logcat()
        base=advised
    else: raise AssertionError('No accepted conversation in four ordinary attempts')
    logs=wait_log(r'PORT_QUEST_CHOICE (?:inspect|explore)','quest-native',15)
    assert logs.count('PORT_QUEST_ACCEPTED')==logs.count('PORT_QUEST_READY')==1
    assert 'PORT_OPINION_ACCEPTED' not in logs and 'PORT_OPENING_ACCEPTED' not in logs
    mode=re.findall(r'PORT_QUEST_CHOICE (inspect|explore)',logs)
    assert len(mode)==1,logs[-8000:]
    chosen=mode[0]
    expected={'inspect':'Осматриваю окрестности','explore':'Исследую окрестности в поисках тропы'}[chosen]
    assert row['suggestions'][0]==expected and row['engine']=='rules'
    assert advised['state']['quests'][0]['status']=='open'
    assert advised['state']['quests'][0]['evidence']==['npc-0']
    adventure()
    for _ in range(6):
        tree=dump()
        buttons=nodes(tree,{package},lambda n:n.get('class')=='android.widget.Button' and same_label(n,expected))
        if len(buttons)==1 and 150<=buttons[0][1]<buttons[0][3]<=2260:break
        adb('shell','input','swipe','550','1880','550','1140','350')
    else:raise AssertionError('First advice button not safely visible: '+expected)
    retain('quest-suggestion')
    tap(buttons[0])
    played=turn(expected,'quest-manual',advised,prefilled=True)
    turn_result=played['history'][-1]['results'][0]
    assert turn_result['type']==chosen and played['state']['id']==s['id']
    expected_status='resolved' if turn_result['ok'] else 'open'
    assert played['state']['quests'][0]['status']==expected_status
    assert logcat().count('PORT_QUEST_ACCEPTED')==1
    assert not adb('reverse','--list')
    adb('shell','am','force-stop',package)
    assert first!=launch()
    worlds('quest-cold',name)
    _,restored_quest=export('Экспорт','quest-cold')
    assert restored_quest==played
    assert (out/'quest-cold.json').read_bytes()==(out/'quest-manual.json').read_bytes()
    assert bytes_for(fresh_file)==(out/'fresh-opening.json').read_bytes()
    (out/'witness.json').write_text(json.dumps({'world':s['id'],'resident':resident,'choice':chosen,
        'advice_file':'quest-talk-'+str(attempt)+'.json','manual_ok':turn_result['ok'],
        'quest_status':expected_status,'final_revision':played['state']['revision']},ensure_ascii=False))
    adventure()
'''+s[hi:]
lo=s.index("    (out/'summary.txt').write_text(")
hi=s.index('\n\ntry:main()',lo)
s=s[:lo]+'''    (out/'summary.txt').write_text('PASS: native quest advice ranks an existing option; explicit tap + submit apply game rules; cold save exact; starter unchanged.\\n')'''+s[hi:]
compile(s,str(harness),'exec')
harness.write_text(s)

def record(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()+'  ./'+p.relative_to(stage).as_posix()
modified=[app,native,harness,stage/'opinion.h',stage/'probe.cpp',assets/'game/session.js',
          assets/'ui/offline-inference-port.js',assets/'ui/offline-opinion-port.js']
by_path={'./'+p.relative_to(stage).as_posix():p for p in modified}
lines=[]
for line in manifest.read_text().splitlines():
    path=line.split('  ',1)[1]
    lines.append(record(by_path.pop(path)) if path in by_path else line)
assert not by_path,by_path
lines.extend(record(p) for p in added.values())
manifest.write_text('\n'.join(lines)+'\n')
