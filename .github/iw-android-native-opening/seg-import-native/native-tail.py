def digest(name):
    return hashlib.sha256(bytes_for(name)).hexdigest()

def turn_once():
    # Allow scrolling to the existing form, but submit the mutation exactly once.
    def find_form():
        return wait({package},lambda n:n.get('class')=='android.widget.EditText','action entry',seconds=3)
    for _ in range(5):
        try:
            field=find_form()
            break
        except TimeoutError:
            adb('shell','input','swipe','350','900','350','400','400')
    else:
        raise TimeoutError('No action entry after scrolling')
    tap(field)
    adb('shell','input','text','Observe')
    typed=wait({package},lambda n:n.get('class')=='android.widget.EditText' and n.get('text')=='Observe','entered action')
    assert typed
    adb('shell','input','keyevent','KEYCODE_BACK')
    hit=app_button('Сделать ход',seconds=8)
    retain('before-turn')
    tap(hit)
    app_button('Сделать ход',seconds=40)

def main():
    assert adb('shell','getprop','ro.kernel.qemu')=='1'
    assert not files() and not adb('reverse','--list')
    first=launch()
    worlds('first')
    old_name,old=export('Сжатый архив','starter',archive=True)
    old_hash=digest(old_name)
    assert old['state']['revision']==0
    tap(app_button('Импорт'))
    downloads()
    retain('native-picker')
    tap(wait(docs,lambda n:is_exported_file(n,old_name),'exact source archive'))
    app('Повествование',seconds=60,top=True)
    worlds('first-import')
    copy_name,copy=export('Сжатый архив','first-copy',archive=True)
    target='9628fc5e-1111-4ad0-9383-1d3d4de56bd1'
    assert copy['state']['id']==target and copy_name!=old_name
    assert copy=={
        'state':{**old['state'],'id':target},
        'history':[{**row,'campaignId':target} for row in old['history']]
    }
    # The current row's Continue/Open label is not needed: the Play tab keeps the active copy.
    tap(app_button('Приключение'))
    app('Повествование',seconds=35,top=True)
    turn_once()
    worlds('after-turn')
    moved_name,moved=export('Сжатый архив','after-turn',archive=True)
    assert moved['state']['id']==target and moved['state']['revision']==1
    assert moved['history'][:-1]==copy['history']
    assert moved['history'][-1]['action']=='Observe'
    adb('shell','am','force-stop',package)
    cold=launch()
    assert first!=cold
    worlds('cold')
    _,reopened=export('Сжатый архив','cold-copy',archive=True)
    assert reopened==moved
    assert digest(old_name)==old_hash
    assert not adb('reverse','--list')
    record={'exactImportedCopy':True,'nativePicker':True,'oneTurn':True,'cold':True,
            'exactReopen':True,'oldFileUnchanged':True,'copyId':target,
            'firstPid':int(first),'coldPid':int(cold),'oldSha256':old_hash,'playedSha256':digest(moved_name)}
    (out/'witness.json').write_text(json.dumps(record)+'\n')
    log(json.dumps(record))
try:main()
except Exception:
    snap('failure-screen')
    try:dump();retain('failure')
    except Exception:pass
    raise
