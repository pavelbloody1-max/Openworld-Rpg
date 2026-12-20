from pathlib import Path
import sys
import xml.etree.ElementTree as ET
stage,pattern,here=map(Path,sys.argv[1:])
def update(text,old,new):
    assert text.count(old)==1,old
    return text.replace(old,new,1)
manifest=stage/'AndroidManifest.xml'
package='com.infiniteworlds.retainedrecallqa'
manifest.write_text(update(manifest.read_text(),'package="com.infiniteworlds.offlinepreview"',f'package="{package}"'))
root=ET.parse(manifest).getroot()
assert not root.findall('uses-permission') and root.attrib['package']==package
assert root.find('application').get('{http://schemas.android.com/apk/res/android}debuggable')=='false'
assert "connect-src 'none'" in (stage/'assets/index.html').read_text()
# The pinned binary only accepts the offline-preview editor package. Rebuild
# the separate emulator keyboard with this one exact package, not an allow-all.
keyboard=stage/'ime'/'QaKeyboard.java'
keyboard.write_text(update(keyboard.read_text(),
    '!"com.infiniteworlds.offlinepreview".equals(editor.packageName)',
    f'!"{package}".equals(editor.packageName)'))
assert '!"'+package+'".equals(editor.packageName)' in keyboard.read_text()
(stage/'qa-keyboard.apk').unlink()
for f in (stage/'assets').glob('*.mjs'):f.unlink()
helper=(stage/'native-opening.py').read_text().split('\ndef main():\n',1)[0]
assert 'try:main()' not in helper
helper=update(helper,"package='com.infiniteworlds.offlinepreview'","package='"+package+"'")
h=helper+'\n'+(here/'native-tail.py').read_text()
compile(h,'native-retained.py','exec')
(stage/'native-retained.py').write_text(h)
run=(pattern/'run.sh').read_text()
run=update(run,'sha256sum -c SOURCE.sha256','test -f AndroidManifest.xml')
run=update(run,'classes PortActivity.java','classes PortActivity.java OfflineSession.java SceneChoice.java')
run=update(run,'python3 native-save.py', 'bash ime/build.sh "$d/qa-keyboard.apk"\npython3 native-save.py')
run=update(run,'package: com.infiniteworlds.offlinepreview','package: '+package)
run=update(run,'python3 native-save.py "$out" "$a" "$serial"','python3 native-retained.py "$out" "$a" "$serial" "$2"')
(stage/'run-retained.sh').write_text(run)
