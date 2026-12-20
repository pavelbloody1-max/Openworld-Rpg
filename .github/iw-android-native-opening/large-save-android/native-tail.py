def import_file(name,tag):
    tap(app_button('Импорт'))
    downloads()
    retain(tag+'-picker')
    tap(wait(docs,lambda n:is_exported_file(n,name),'exact archive '+name,seconds=40))
    app('Повествование',seconds=120,top=True)
    retain(tag+'-play')

def digest_file(name):
    value=adb('shell','sha256sum','/sdcard/Download/'+name)
    return value.split()[0]

def normalize(payload,expected):
    state,history=payload['state'],payload['history']
    assert state['revision']==30418 and len(history)==30419
    assert all(row['revision']==i for i,row in enumerate(history))
    assert state['id']!=expected
    state['id']=expected
    for row in history:row['campaignId']=expected
    return payload

def main():
    seed=pathlib.Path(sys.argv[4]).resolve()
    report=json.loads((seed.parent/'legacy.encode.json').read_text())
    assert report['rows']==30419 and report['expanded']['bytes']==119800491
    seed_name='infinite-worlds-7b53f080-turn-30418.json.gz'
    seed_digest=report['gzip']['sha256']
    assert hashlib.sha256(seed.read_bytes()).hexdigest()==seed_digest
    assert adb('shell','getprop','ro.kernel.qemu')=='1'
    assert not files()
    assert not adb('reverse','--list')
    adb('logcat','-c')
    first=launch()
    worlds('starter')
    starter_name,starter=export('Экспорт','starter-before')
    assert starter['state']['revision']==0
    adb('push',seed,'/sdcard/Download/'+seed_name,timeout=90)
    adb('shell','am','broadcast','-a','android.intent.action.MEDIA_SCANNER_SCAN_FILE',
        '-d','file:///sdcard/Download/'+seed_name)
    assert digest_file(seed_name)==seed_digest
    import_file(seed_name,'seed-import')
    worlds('large-original')
    marker=wait({package},lambda n:'Ход 30418' in n.get('text',''),'large world revision')
    assert marker
    # Ordinary Export should switch automatically from JSON to GZIP over 32 MiB.
    first_name,first_copy=export('Экспорт','large-auto-export',archive=True)
    assert first_name!=seed_name
    first_copy_id=first_copy['state']['id']
    expected=unpack(seed.read_bytes(),True)
    assert first_copy_id!=expected['state']['id']
    assert normalize(first_copy,expected['state']['id'])==expected
    first_digest=digest_file(first_name)
    # Back in the normal Worlds view after save, choose the exported file, not the seed.
    import_file(first_name,'export-import')
    adb('shell','am','force-stop',package)
    cold=launch()
    assert cold!=first
    worlds('cold-copy')
    second_name,second_copy=export('Сжатый архив','cold-re-export',archive=True)
    assert second_name not in (seed_name,first_name)
    second_copy_id=second_copy['state']['id']
    assert len({second_copy_id,first_copy_id,expected['state']['id']})==3
    assert normalize(second_copy,expected['state']['id'])==expected
    assert digest_file(seed_name)==seed_digest and digest_file(first_name)==first_digest
    assert digest_file(starter_name)==hashlib.sha256((out/'starter-before.json').read_bytes()).hexdigest()
    assert not adb('reverse','--list')
    logcat=adb('logcat','-d','-t','1500',timeout=40)
    assert not re.search(r'PORT_MODEL_(?:COPY|OK)|PORT_NATIVE_(?:HANDLED|FAILED)',logcat)
    record={'profile':'android-emulator-test-only','rows':30419,'autoCompressed':True,
        'seedUnchanged':True,'exportUnchanged':True,'starterFileUnchanged':True,
        'coldProcess':True,'firstPid':int(first),'coldPid':int(cold),
        'firstCampaign':first_copy_id,'coldCampaign':second_copy_id,
        'exactComparedRows':True,'seedSha256':seed_digest,
        'exportSha256':first_digest,'coldSha256':digest_file(second_name)}
    (out/'witness.json').write_text(json.dumps(record)+'\n')
    log(json.dumps(record))
try:main()
except Exception:
    snap('failure-screen')
    try:dump();retain('failure')
    except Exception:pass
    raise
