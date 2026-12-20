"""Reuse the separately verified native QA runner scaffolding, not its app assets."""
from pathlib import Path
import sys
import xml.etree.ElementTree as ET
stage, pattern, here=map(Path,sys.argv[1:])
def update(text,old,new):
    assert text.count(old)==1,old
    return text.replace(old,new,1)
manifest=stage/'AndroidManifest.xml'
original=manifest.read_text()
package='com.infiniteworlds.largesaveqa'
manifest.write_text(update(original,'package="com.infiniteworlds.offlinepreview"',f'package="{package}"'))
root=ET.parse(manifest).getroot()
assert not root.findall('uses-permission') and root.attrib['package']==package
assert root.find('application').get('{http://schemas.android.com/apk/res/android}debuggable')=='false'
assert "connect-src 'none'" in (stage/'assets/index.html').read_text()
# No runtime code, transport limits, or app UI changes; package isolation only.
(stage/'assets/verify-source.mjs').unlink()
for path in (stage/'assets').glob('*.test.mjs'):path.unlink()
assert not list((stage/'assets').rglob('*.mjs'))
run=(pattern/'run.sh').read_text()
run=update(run,'sha256sum -c SOURCE.sha256','test -f AndroidManifest.xml')
run=update(run,'classes PortActivity.java','classes PortActivity.java OfflineSession.java SceneChoice.java')
run=update(run,'package: com.infiniteworlds.offlinepreview','package: '+package)
run=update(run,'python3 native-save.py "$out" "$a" "$serial"','python3 native-save.py "$out" "$a" "$serial" "$2"')
(stage/'run-large-save.sh').write_text(run)
helper=(pattern/'native-save.py').read_text().split('\ndef main():\n',1)[0]
assert 'try:main()' not in helper
helper=update(helper,"package='com.infiniteworlds.offlinepreview'","package='"+package+"'")
helper=update(helper,"'Save document')","'Save document',seconds=120)")
helper=update(helper,'end=time.monotonic()+24','end=time.monotonic()+100')
helper=update(helper,"return adb('exec-out','cat','/sdcard/Download/'+name,raw=True)","return adb('exec-out','cat','/sdcard/Download/'+name,raw=True,timeout=90)")
helper=update(helper,"(out/(tag+('.json.gz' if archive else '.json'))).write_bytes(data)","\n                if not archive:(out/(tag+'.json')).write_bytes(data)")
helper=update(helper,"    app('Сумеречные земли',seconds=40)","    app('Сумеречные земли',seconds=120,top=True)")
native=helper+'\n'+(here/'native-tail.py').read_text()
compile(native,'native-save.py','exec')
(stage/'native-save.py').write_text(native)
