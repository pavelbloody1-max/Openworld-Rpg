#!/bin/bash
set -euo pipefail
root=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
d=$1; out=$2; cd "$d"
sha256sum -c SOURCE.sha256
patch --batch --forward --fuzz=0 -p1 -d "$d/assets" < "$root/location.patch"
printf '%s  %s\n' 116be17eb56742518c4a866622ebc6a1b62ac50d27157f5aaf1c923b24f5b439 "$d/assets/game/session.js" | sha256sum -c -
python3 "$root/use-sync-export.py" "$d"
python - native-opening.py run.sh <<'PY'
import pathlib,sys
py,sh=map(pathlib.Path,sys.argv[1:])
h=py.read_text()
a=h.index('def main():'); b=h.index('try:main()',a)
h=h[:a]+'''def start_world(name,premise,loc,tag):
    tap(app_button('Новый мир'))
    wait({package},is_world_dialog,'new world form')
    options=world_name_boxes(dump())
    assert len(options)==1, options
    fill_field(options[0],name,tag+'-name')
    if loc:
        tree=dump()
        labels=nodes(tree,{package},lambda n:same_label(n,'Начальная локация'))
        following=nodes(tree,{package},lambda n:same_label(n,'Описание мира'))
        assert len(labels)==len(following)==1,(labels,following)
        left,_,_,bottom=labels[0]
        editors=nodes(tree,{package},lambda n:n.get('class')=='android.widget.EditText' and
            bounds(n)[0]==left and bottom<=bounds(n)[1]<bounds(n)[3]<=following[0][1])
        assert len(editors)==1,editors
        box=editors[0]
        fill_field(box,loc,tag+'-location')
    fill_field(description_box(),premise,tag+'-premise')
    start=app_button('Начать историю')
    assert 275<=start[1]<start[3]<=2330, start
    tap(start)

def verify_scene(tag,name,location,premise):
    app(name,seconds=40)
    app(location,seconds=15,top=True)
    tree=dump()
    text=' '.join(n.get('text','') for n in tree if n.get('package')==package)
    assert premise in text and 'У ворот Туманной заставы' not in text, tag
    retain(tag+'-scene')

def main():
    assert adb('shell','getprop','ro.kernel.qemu')=='1'
    assert not adb('reverse','--list')
    install_ime()
    pid=launch()
    worlds('starter-before')
    _,starter=export('Экспорт','starter-before')
    ids={starter['state']['id']}
    for tag,name,loc,wanted,premise in [
      ('library','Пауза в библиотеке',None,'Место начала','Библиотека открыта. На столе лежит раскрытая книга. Герой ждёт у окна.'),
      ('wedding','Утро после свадьбы','Общие покои','Общие покои','Мирный договор скрепили браком. Утром женщина-генерал опасается, что её считают заложницей. Герой просыпается в общих покоях.')
    ]:
        adventure()
        start_world(name,premise,loc,tag)
        verify_scene(tag+'-fresh',name,wanted,premise)
        worlds(tag+'-fresh',name)
        filename,fresh=export('Экспорт',tag+'-fresh')
        st=fresh['state']; entry=fresh['history'][0]
        assert st['id'] not in ids and st['revision']==0
        ids.add(st['id'])
        place=next(p for p in st['locations'] if p['id']==st['hero']['location'])
        assert place['name']==wanted and place['description']=='Исходная сцена задана игроком.'
        assert st['world']['description']==premise and premise in entry['story'] and entry['engine']=='rules'
        assert 'повозка без возницы' not in entry['story']
        adb('shell','am','force-stop',package)
        reboot=launch()
        assert reboot!=pid
        pid=reboot
        verify_scene(tag+'-cold',name,wanted,premise)
        worlds(tag+'-cold',name)
        second,cold=export('Экспорт',tag+'-cold')
        assert second!=filename and cold==fresh
        assert bytes_for(filename)==(out/(tag+'-fresh.json')).read_bytes()
    adventure()
    continue_starter()
    worlds('starter-restored')
    _,restored=export('Экспорт','starter-restored')
    assert restored==starter
    assert not re.search(r'PORT_(OPENING|OPINION|MODEL)_',logcat())
    assert not adb('reverse','--list')
    (out/'summary.txt').write_text('PASS: native New World retains authored premise, neutral or explicit place, both exact after cold restart; starter unchanged. No model used.\\n')

'''+h[b:]
py.write_text(h)
r=sh.read_text()
r=r[:r.index('a shell cat /proc/cpuinfo')]+r[r.index('tools="$sdk/build-tools'):r.index('a shell df -k /data')]+ 'python3 native-opening.py "$out" "$a" "$serial"\n'
r=r.replace('sha256sum -c SOURCE.sha256\n','').replace('classes.dex lib assets','classes.dex assets')
sh.write_text(r)
compile(h,str(py),'exec')
PY
bash "$d/run.sh" "$out"
