#!/bin/bash
set -euo pipefail
d=$1; out=$2; cd "$d"
sha256sum -c SOURCE.sha256
python - native-opening.py run.sh <<'PY'
import pathlib,sys
py,sh=map(pathlib.Path,sys.argv[1:])
h=py.read_text()
a=h.index('def bytes_for('); b=h.index('def unpack(',a)
h=h[:a]+'''def bytes_for(name):
    assert name in files()
    remote='/sdcard/Download/'+name
    # Compare legacy read with a sync-protocol pull, which does not parse a remote shell path.
    old=adb('exec-out','cat',shlex.quote(remote),raw=True)
    target=out/'transport-copy.tmp'
    target.unlink(missing_ok=True)
    result=adb('pull',remote,target)
    data=target.read_bytes()
    target.unlink()
    log(f'transport {name!r}: legacy={len(old)} pull={len(data)} equal={old==data}; {result}')
    if old!=data and len(old)<256:
        log(f'legacy transport output: {old!r}')
    return data

'''+h[b:]
a=h.index('def main():'); b=h.index('try:main()',a)
h=h[:a]+'''def main():
    assert adb('shell','getprop','ro.kernel.qemu')=='1'
    assert not adb('reverse','--list')
    pid=launch()
    worlds('first')
    first,state=export('Экспорт','first')
    second,repeated=export('Экспорт','same-revision')
    assert second!=first and repeated==state
    adb('shell','am','force-stop',package)
    assert pid!=launch()
    worlds('cold')
    third,cold=export('Экспорт','cold')
    assert len({first,second,third})==3 and cold==state
    assert bytes_for(first)==(out/'first.json').read_bytes()
    assert bytes_for(second)==(out/'same-revision.json').read_bytes()
    assert not re.search(r'PORT_(OPENING|OPINION|MODEL)_',logcat())
    (out/'summary.txt').write_text('PASS: three distinct exact files, same revision, after cold restart. No model used.\\n')

'''+h[b:]
py.write_text(h)
r=sh.read_text()
r=r[:r.index('a shell cat /proc/cpuinfo')]+r[r.index('tools="$sdk/build-tools'):r.index('a shell df -k /data')]+ 'python3 native-opening.py "$out" "$a" "$serial"\n'
r=r.replace('sha256sum -c SOURCE.sha256\n','').replace('classes.dex lib assets','classes.dex assets')
sh.write_text(r)
compile(h,str(py),'exec')
PY
bash "$d/run.sh" "$out"
