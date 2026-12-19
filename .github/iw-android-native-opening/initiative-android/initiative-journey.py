def select_model_from_downloads():
    filename='iw-valid.gguf'
    assert adb('shell','stat','-c','%s','/sdcard/Download/'+filename)=='2497280640'
    downloads()
    for attempt in range(7):
        tree=dump()
        # DocumentsUI collapses the breadcrumb on scroll; its Downloads section header remains.
        def download_marker(n):
            key=n.get('resource-id','')
            return n.get('package') in docs and (
                key.endswith(':id/breadcrumb_text') and any(same_label(n,x) for x in ('Downloads','Загрузки'))
                or key.endswith(':id/header_title') and any(same_label(n,x) for x in ('Files in Downloads','Файлы в папке «Загрузки»')))
        assert any(map(download_marker,tree)), 'Not in Downloads'
        matches=nodes(tree,docs,lambda n:is_exported_file(n,filename))
        assert len(matches)<=1,(filename,matches)
        if matches and 510<=matches[0][1]<matches[0][3]<=2260:
            retain('model-picker')
            tap(matches[0])
            return
        if attempt==6:break
        retain('model-picker-scroll-'+str(attempt))
        adb('shell','input','swipe','550','1880','550','845','300')
    raise TimeoutError('Exact model file not visible after bounded Downloads scroll')

def resume_world(name):
    for _ in range(7):
        tree=dump()
        xml=ET.parse(out/'last-ui.txt')
        parent={c:n for n in xml.iter() for c in n}
        titles=[n for n in xml.iter('node') if n.get('package')==package and same_label(n.attrib,name)]
        if len(titles)==1:
            node=titles[0]
            while node in parent:
                node=parent[node]
                actions=nodes([n.attrib for n in node.iter('node')],{package},lambda n:n.get('class')=='android.widget.Button' and same_label(n,'Продолжить'))
                if len(actions)>1:break
                if len(actions)==1:
                    b=actions[0]
                    if 275<=b[1]<b[3]<=2260:
                        tap(b)
                        app(name,seconds=40)
                        return
                    break
        adb('shell','input','swipe','550','1880','550','1100','280')
    raise AssertionError('No unambiguous Continue for '+name)

def main():
    known_name='Свадебное утро: обещание'
    control_name='Свадебное утро: без обещания'
    location='Общие покои'
    premise='Мирный договор скрепили браком. Утром генерал в общих покоях насторожена. О тайнике знает только герой.'
    assert adb('shell','getprop','ro.kernel.qemu')=='1'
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

    def turn(text,tag,before,name,visible=None):
        adventure()
        submit_once(text,index=before['state']['revision'])
        if visible:visible(tag)
        for _ in range(3):
            adb('shell','input','swipe','550','760','550','1550','250')
        worlds(tag,name)
        _,value=export('Экспорт',tag)
        assert value['state']['revision']==before['state']['revision']+1
        assert value['history'][-1]['action']==text
        return value

    known_fresh,resident=make(known_name,'known-fresh')
    promise='Обещаю «'+resident+'» оставить дверь незапертой'
    taught=turn(promise,'known-taught',known_fresh,known_name)
    assert taught['history'][-1]['results'][0]['type']=='promise'
    assert taught['history'][-1]['results'][0]['ok']
    control,_=make(control_name,'control-fresh')
    assert taught['state']['id']!=control['state']['id']
    adb('shell','am','force-stop',package)
    second=launch()
    assert first!=second
    worlds('control-cold-before',control_name)
    _,control_cold=export('Экспорт','control-cold-before')
    assert control_cold==control
    adventure()
    adb('logcat','-c')
    tap(model_button('Выбрать офлайн-модель'))
    select_model_from_downloads()
    wait_log(r'PORT_MODEL_VERIFIED bytes=2497280640','verified-model',120)
    row=turn('Жду','control-wait',control_cold,control_name)['history'][-1]
    assert row['engine']=='rules' and row['flavor']=='' and row['results'][0]['type']=='wait'
    assert not re.search(r'PORT_(?:INITIATIVE|QUEST|SCENE|OPENING|OPINION)_ACCEPTED',logcat())

    resume_world(known_name)
    worlds('known-cold-before',known_name)
    _,known_cold=export('Экспорт','known-cold-before')
    assert known_cold==taught
    expected=resident+' спрашивает: «Ваше обещание ещё в силе?»'
    def see_choice(tag):
        logs=wait_log(r'PORT_INITIATIVE_CHOICE (?:quiet|ask-promise)','initiative-native',15)
        assert logs.count('PORT_INITIATIVE_ACCEPTED')==logs.count('PORT_INITIATIVE_READY')==1
        assert not re.search(r'PORT_(?:QUEST|SCENE|OPENING|OPINION)_ACCEPTED',logs)
        if 'PORT_INITIATIVE_CHOICE ask-promise' not in logs:return
        for _ in range(7):
            if any(expected in n.get('text','') for n in fresh_story_tree() if n.get('package')==package):
                retain(tag+'-initiative-visible')
                return
            adb('shell','input','swipe','550','1020','550','1650','350')
        raise AssertionError('Initiative selected but exact NPC line not visible')
    played=turn('Жду','known-wait',known_cold,known_name,see_choice)
    mode=re.findall(r'PORT_INITIATIVE_CHOICE (quiet|ask-promise)',logcat())
    assert len(mode)==1,mode
    choice=mode[0]
    row=played['history'][-1]
    assert row['flavor']==(expected if choice=='ask-promise' else '')
    assert row['engine']==('model' if choice=='ask-promise' else 'rules')
    assert row['results'][0]['type']=='wait' and row['results'][0]['ok']
    assert not adb('reverse','--list')
    adb('shell','am','force-stop',package)
    assert second!=launch()
    worlds('known-cold-after',known_name)
    _,restored=export('Экспорт','known-cold-after')
    assert restored==played
    assert (out/'known-cold-after.json').read_bytes()==(out/'known-wait.json').read_bytes()
    resume_world(starter['state']['world']['name'])
    worlds('starter-restored')
    _,restored=export('Экспорт','starter-restored')
    assert restored==starter
    assert bytes_for(starter_file)==(out/'starter-before.json').read_bytes()
    assert not adb('reverse','--list')
    (out/'witness.json').write_text(json.dumps({'resident':resident,'choice':choice,
        'controlCalls':0,'positiveCalls':1,'positiveVisible':choice=='ask-promise'},ensure_ascii=False))
