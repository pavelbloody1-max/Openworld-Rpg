def main():
    name='Ярмарка после бури'
    location='Городская площадь'
    premise='Персонаж: Мира Ларен | генерал'
    action='Говорю с «Мира Ларен»: Что ты думаешь об открытии городской ярмарки после бури?'
    assert not adb('reverse','--list')
    install_ime()
    first=launch()
    worlds('starter-before')
    starter_file,starter=export('Экспорт','starter-before')

    def make(name,tag):
        adventure()
        tap(app_button('Новый мир'))
        wait({package},is_world_dialog,'new world form')
        options=world_name_boxes(dump())
        assert len(options)==1,options
        fill_field(options[0],name,tag+'-name')
        tree=dump()
        labels=nodes(tree,{package},lambda n:same_label(n,'Начальная локация'))
        following=nodes(tree,{package},lambda n:same_label(n,'Описание мира'))
        assert len(labels)==len(following)==1,(labels,following)
        left,_,_,bottom=labels[0]
        editors=nodes(tree,{package},lambda n:n.get('class')=='android.widget.EditText' and
            bounds(n)[0]==left and bottom<=bounds(n)[1]<bounds(n)[3]<=following[0][1])
        assert len(editors)==1,editors
        fill_field(editors[0],location,tag+'-location')
        fill_field(description_box(),premise,tag+'-premise')
        start=app_button('Начать историю')
        assert 275<=start[1]<start[3]<=2330,start
        tap(start)
        app('Повествование',seconds=40,top=True)
        worlds(tag,name)
        _,fresh=export('Экспорт',tag)
        s=fresh['state']; entry=fresh['history'][0]
        assert s['revision']==0 and len(fresh['history'])==1 and s['id']!=starter['state']['id']
        assert s['world']['genre']=='fantasy' and s['world']['description']==premise
        first_npc=s['npcs'][0]
        assert first_npc['id']=='npc-0' and first_npc['location']==s['hero']['location']
        assert entry['engine']=='rules' and premise in entry['story']
        assert next(p for p in s['locations'] if p['id']==s['hero']['location'])['name']==location
        return fresh,first_npc['name']


    fresh,resident=make(name,'authored-before')
    assert resident=='Мира Ларен' and fresh['state']['npcs'][0]['occupation']=='генерал'
    adb('shell','am','force-stop',package)
    second=launch()
    assert first!=second
    worlds('authored-cold-before',name)
    _,before=export('Экспорт','authored-cold-before')
    assert before==fresh
    adventure()
    adb('logcat','-c')
    tap(model_button('Выбрать офлайн-модель'))
    select_model_from_downloads()
    wait_log(r'PORT_MODEL_VERIFIED bytes=2497280640','verified-model',120)
    submit_once(action,index=0)
    logs=wait_log(r'PORT_OPINION_READY','native-opinion',12)
    assert logs.count('PORT_OPINION_ACCEPTED')==logs.count('PORT_OPINION_READY')==1
    assert not re.search(r'PORT_(?:QUEST|SCENE|OPENING|INITIATIVE)_ACCEPTED',logs)
    quote=visible_quote('authored-opinion-visible')
    for _ in range(3):adb('shell','input','swipe','550','760','550','1550','250')
    worlds('authored-after',name)
    _,played=export('Экспорт','authored-after')
    assert played['state']['revision']==1 and played['history'][-1]['engine']=='model'
    assert played['history'][-1]['flavor']=='Мира Ларен добавляет: «'+quote+'»'
    adb('shell','am','force-stop',package)
    third=launch()
    assert second!=third
    assert visible_quote('authored-cold-visible')==quote
    for _ in range(3):adb('shell','input','swipe','550','760','550','1550','250')
    worlds('authored-cold-after',name)
    _,loaded=export('Экспорт','authored-cold-after')
    assert loaded==played
    resume_world(starter['state']['world']['name'])
    worlds('starter-restored')
    _,restored=export('Экспорт','starter-restored')
    assert restored==starter and bytes_for(starter_file)==(out/'starter-before.json').read_bytes()
    assert not adb('reverse','--list')
    (out/'witness.json').write_text(json.dumps({'pids':[first,second,third],'resident':resident,
        'quote':quote,'nativeCalls':1,'cold':True},ensure_ascii=False))
