def show_exact(text,tag):
    for _ in range(7):
        tree=fresh_story_tree()
        if any(text in n.get('text','') for n in tree if n.get('package')==package):
            retain(tag)
            return
        adb('shell','input','swipe','550','1020','550','1650','350')
    raise AssertionError('Expected exact NPC line absent from the story')

def main():
    directory=pathlib.Path('deep-fixture')
    case=next(x for x in json.loads((directory/'fixtures.json').read_text()) if x['known'])
    fixture=case['nameOnDisk']
    assert not adb('reverse','--list')
    install_ime()
    first=launch()
    worlds('starter-before')
    starter_file,starter=export('Экспорт','starter-before')
    adb('push',directory/fixture,'/sdcard/Download/'+fixture)
    adb('shell','am','broadcast','-a','android.intent.action.MEDIA_SCANNER_SCAN_FILE',
        '-d','file:///sdcard/Download/'+fixture)
    tap(app_button('Импорт'))
    select_in_picker(fixture,'deep-import')
    app(case['name'],seconds=45)
    adb('shell','am','force-stop',package)
    second=launch()
    assert first!=second
    app(case['name'],seconds=45)
    adb('logcat','-c')
    submit_once(case['action'],index=case['priorRevision'])
    show_exact(case['flavor'],'deep-recall-visible')
    assert not re.search(r'PORT_MODEL_(?:COPY|OK)|PORT_(?:OPINION|QUEST|SCENE|INITIATIVE|OPENING)_ACCEPTED',logcat())
    for _ in range(3):adb('shell','input','swipe','550','760','550','1550','250')
    worlds('deep-before-model',case['name'])
    _,prior=export('Экспорт','authored-cold-before')
    assert prior['state']['revision']==case['priorRevision']+1
    assert prior['state']['npcs'][0]['occupation']=='генерал'
    assert prior['history'][-1]['engine']=='rules' and prior['history'][-1]['flavor']==case['flavor']
    base=unpack((directory/fixture).read_bytes())
    assert [dict(x,campaignId=base['state']['id']) for x in prior['history'][:-1]]==base['history']
    assert prior['state']['npcs'][0]['privateRequests']==base['state']['npcs'][0]['privateRequests']

    adventure()
    adb('logcat','-c')
    tap(model_button('Выбрать офлайн-модель'))
    select_model_from_downloads()
    wait_log(r'PORT_MODEL_VERIFIED bytes=2497280640','verified-model',120)
    action='Говорю с «Мира Ларен»: Что ты думаешь об открытии городской ярмарки после бури?'
    submit_once(action,index=prior['state']['revision'])
    logs=wait_log(r'PORT_OPINION_READY','native-opinion',12)
    assert logs.count('PORT_OPINION_ACCEPTED')==logs.count('PORT_OPINION_READY')==1
    assert not re.search(r'PORT_(?:QUEST|SCENE|OPENING|INITIATIVE)_ACCEPTED',logs)
    for _ in range(3):adb('shell','input','swipe','550','760','550','1550','250')
    worlds('deep-after-model',case['name'])
    _,played=export('Экспорт','authored-after')
    reply=played['history'][-1]
    assert played['state']['revision']==prior['state']['revision']+1
    assert reply['engine']=='model' and reply['action']==action
    assert 'медный лист' not in reply['flavor']
    assert played['state']['npcs'][0]['privateRequests']==prior['state']['npcs'][0]['privateRequests']
    quote=re.fullmatch(r'Мира Ларен добавляет: «([^»]+)»',reply['flavor'])[1]
    adb('shell','am','force-stop',package)
    third=launch()
    assert len({first,second,third})==3
    show_exact(reply['flavor'],'authored-cold-visible')
    for _ in range(3):adb('shell','input','swipe','550','760','550','1550','250')
    worlds('deep-cold-after',case['name'])
    _,loaded=export('Экспорт','authored-cold-after')
    assert loaded==played and hashlib.sha256(bytes_for(fixture)).hexdigest()==case['sha']
    resume_world(starter['state']['world']['name'])
    worlds('starter-restored')
    _,restored=export('Экспорт','starter-restored')
    assert restored==starter and bytes_for(starter_file)==(out/'starter-before.json').read_bytes()
    (out/'witness.json').write_text(json.dumps({'pids':[first,second,third],'resident':'Мира Ларен',
      'quote':quote,'nativeCalls':1,'cold':True,'priorRulesRecall':True,'requestPreserved':True},ensure_ascii=False))
