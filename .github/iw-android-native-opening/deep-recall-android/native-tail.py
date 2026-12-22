def show_line(text,tag):
    for _ in range(6):
        tree=fresh_story_tree()
        if any(text in n.get('text','') for n in tree if n.get('package')==package):
            retain(tag)
            return
        adb('shell','input','swipe','550','1020','550','1650','350')
    raise AssertionError('Expected NPC line absent from the story')

def main():
    directory=pathlib.Path(sys.argv[4])
    cases=json.loads((directory/'fixtures.json').read_text())
    assert len(cases)==2 and not adb('reverse','--list')
    install_ime()
    adb('logcat','-c')
    first=launch()
    worlds('starter')
    first_save,_=export('Экспорт','starter')
    starter_sha=hashlib.sha256(bytes_for(first_save)).hexdigest()
    witnesses=[]
    for i,case in enumerate(cases):
        tag='knows' if case['known'] else 'unaware'
        if i: worlds(tag+'-starting',cases[i-1]['name'])
        fixture=case['nameOnDisk']
        adb('push',directory/fixture,'/sdcard/Download/'+fixture)
        adb('shell','am','broadcast','-a','android.intent.action.MEDIA_SCANNER_SCAN_FILE',
            '-d','file:///sdcard/Download/'+fixture)
        tap(app_button('Импорт'))
        select_in_picker(fixture,tag+'-import')
        app(case['name'],seconds=45)
        before_question=launch()
        adb('shell','am','force-stop',package)
        after_import=launch()
        assert after_import!=before_question
        app(case['name'],seconds=45)
        submit_once(case['action'],index=case['priorRevision'])
        show_line(case['flavor'],tag+'-visible')
        adb('shell','am','force-stop',package)
        after_answer=launch()
        assert after_answer!=after_import
        show_line(case['flavor'],tag+'-cold-visible')
        for _ in range(3):adb('shell','input','swipe','550','760','550','1550','250')
        worlds(tag+'-cold',case['name'])
        name,exported=export('Экспорт',tag+'-cold')
        state=exported['state']
        rows=exported['history']
        base=unpack((directory/fixture).read_bytes())
        assert state['id']!=base['state']['id'] and name!=fixture
        assert state['revision']==case['priorRevision']+1 and len(rows)==len(base['history'])+1
        assert [dict(x,campaignId=base['state']['id']) for x in rows[:-1]]==base['history']
        last=rows[-1]
        assert last['action']==case['action'] and last['flavor']==case['flavor'] and last['engine']=='rules'
        assert last['results'][0]['ok'] and last['results'][0]['npc']==case['npcId']
        assert ('медный лист на восточном подоконнике' in last['flavor'])==case['known']
        assert not re.search(r'оставила|выполнила',last['flavor'])
        listener=next(n for n in state['npcs'] if n['id']==case['npcId'])
        staged_listener=next(n for n in base['state']['npcs'] if n['id']==case['npcId'])
        assert listener.get('privateRequests')==staged_listener.get('privateRequests')
        assert bool(listener.get('privateRequests'))==case['known']
        assert hashlib.sha256(bytes_for(fixture)).hexdigest()==case['sha']
        witnesses.append({'known':case['known'],'speaker':case['npcId'],'revision':state['revision'],'first':before_question,
                          'imported':after_import,'last':after_answer,'oldFileUnchanged':True})
        if i+1<len(cases):adventure()
    assert hashlib.sha256(bytes_for(first_save)).hexdigest()==starter_sha
    assert not re.search(r'PORT_MODEL_(?:COPY|OK)|PORT_NATIVE_(?:HANDLED|FAILED)',logcat())
    result={'scope':'android-emulator-structured-request-recall','witnesses':witnesses,'starterFileUnchanged':True,
            'exactHistoryPrefix':True,'exactVisibleColdReply':True,'modelNotLoaded':True}
    (out/'witness.json').write_text(json.dumps(result)+'\n')
    log(json.dumps(result))
try:main()
except Exception:
    snap('failure-screen')
    try:dump();retain('failure')
    except Exception:pass
    raise
