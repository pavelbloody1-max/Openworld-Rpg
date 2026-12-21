def digest(name):
    return hashlib.sha256(bytes_for(name)).hexdigest()

ACTION='Осматриваю окрестности'

def turn_once():
    # Use the actual suggested action so the rules engine recognizes the turn.
    for _ in range(5):
        try:
            suggestion=app_button(ACTION,seconds=3)
            break
        except TimeoutError:
            adb('shell','input','swipe','350','1900','350','600','400')
    else:
        raise TimeoutError('No suggested action after scrolling')
    tap(suggestion)
    typed=wait({package},lambda n:n.get('class')=='android.widget.EditText' and n.get('text')==ACTION,'chosen action')
    assert typed
    # Back is only needed if the IME is open.
    ime=adb('shell','dumpsys','input_method')
    if 'mInputShown=true' in ime or 'mShowRequested=true' in ime:
        adb('shell','input','keyevent','KEYCODE_BACK')
    hit=app_button('Сделать ход',seconds=8)
    retain('before-turn')
    tap(hit)
    app_button('Сделать ход',seconds=40)

def show_top_menu():
    # On a narrow screen, WebView reports inverted bounds for offscreen tabs.
    # Scroll without sending another game action, then find the normal Worlds button.
    for _ in range(5):
        try:
            app_button('Миры',seconds=2)
            return
        except TimeoutError:
            viewport=wait({package},lambda n:n.get('class')=='android.webkit.WebView' and
                          same_label(n,'Infinite Worlds — текстовая RPG'),'named game scroll viewport',seconds=5)
            l,t,r,b=viewport
            x=(l+r)//2
            adb('shell','input','swipe',x,t+(b-t)//5,x,t+4*(b-t)//5,380)
    raise TimeoutError('Worlds tab did not return after scrolling')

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
    show_top_menu()
    worlds('after-turn')
    moved_name,moved=export('Сжатый архив','after-turn',archive=True)
    assert moved['state']['id']==target and moved['state']['revision']==1
    assert moved['history'][:-1]==copy['history']
    assert moved['history'][-1]['action']==ACTION
    # The helper detects newly created flags by filename. Preserve the pre-restart
    # archive under a different name so DocumentsUI cannot overwrite the witness.
    played_hash=digest(moved_name)
    moved_path='/sdcard/Download/'+moved_name
    recorded_path='/sdcard/Download/witness-before-restart.json.gz'
    adb('shell','test','!','-e',recorded_path)
    adb('shell','mv',moved_path,recorded_path)
    assert moved_name not in files()
    assert hashlib.sha256(adb('exec-out','cat',recorded_path,raw=True)).hexdigest()==played_hash
    adb('shell','am','force-stop',package)
    cold=launch()
    assert first!=cold
    worlds('cold')
    cold_name,reopened=export('Сжатый архив','cold-copy',archive=True)
    assert cold_name==moved_name and reopened==moved
    assert hashlib.sha256(adb('exec-out','cat',recorded_path,raw=True)).hexdigest()==played_hash
    assert digest(old_name)==old_hash
    assert not adb('reverse','--list')
    record={'exactImportedCopy':True,'nativePicker':True,'oneTurn':True,'cold':True,
            'exactReopen':True,'oldFileUnchanged':True,'copyId':target,
            'firstPid':int(first),'coldPid':int(cold),'oldSha256':old_hash,'playedSha256':played_hash,'coldSha256':digest(cold_name)}
    (out/'witness.json').write_text(json.dumps(record)+'\n')
    log(json.dumps(record))
try:main()
except Exception:
    snap('failure-screen')
    try:dump();retain('failure')
    except Exception:pass
    raise
