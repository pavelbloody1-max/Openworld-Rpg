"""Fail closed unless distribution is a separate, no-network ARM64 QA APK."""
import hashlib
from pathlib import Path
import re
import sys
import zipfile

def verify(apk, badging):
    assert re.search(r"^package: name='com\.infiniteworlds\.offlinecandidate' versionCode='1' ",badging,re.M)
    assert re.search(r"^native-code: 'arm64-v8a'\s*$",badging,re.M)
    assert not re.search(r'^uses-permission|^application-debuggable',badging,re.M)
    with zipfile.ZipFile(apk) as z:
        names=z.namelist()
        assert len(names)==len(set(names))
        native=[n for n in names if n.startswith('lib/') and n.endswith('.so')]
        assert native==['lib/arm64-v8a/libiwprobe.so']
        assert z.getinfo(native[0]).compress_type==zipfile.ZIP_STORED
        assert 'classes.dex' in names and 'classes2.dex' not in names
        web=[n for n in names if n.startswith('assets/') and not n.endswith('/')]
        assert {'assets/app.js','assets/index.html','assets/ui/offline-inference-port.js'}<=set(web)
        for n in web:
            assert re.fullmatch(r'assets/(?:[a-z0-9-]+/){0,3}[a-z0-9-]+\.(?:html|css|js|png|webp|webmanifest)',n),n
            assert not re.search(r'(^|[-/])(test|fixture|qa|probe)([-./]|$)',n),n
        page=z.read('assets/index.html').decode('utf-8')
        assert "connect-src 'none'" in page
    return hashlib.sha256(Path(apk).read_bytes()).hexdigest()

if __name__=='__main__':
    print(verify(sys.argv[1],Path(sys.argv[2]).read_text()))
