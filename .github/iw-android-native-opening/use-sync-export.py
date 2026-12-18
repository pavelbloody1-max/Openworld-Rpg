"""QA only: retrieve numbered Downloads files through ADB sync, not a shell."""
import hashlib
from pathlib import Path
import sys
from tempfile import TemporaryDirectory

def bytes_for(name):
    assert name in files()
    with TemporaryDirectory(prefix='iw-export-', dir=out) as tmp:
        target = pathlib.Path(tmp) / 'copy'
        adb('pull', '/sdcard/Download/' + name, target)
        return target.read_bytes()

if __name__ == '__main__':
    d = Path(sys.argv[1])
    path = d / 'native-opening.py'
    old = path.read_bytes()
    checks = d / 'SOURCE.sha256'
    records = checks.read_text()
    record = hashlib.sha256(old).hexdigest() + '  ./native-opening.py'
    assert records.splitlines().count(record) == 1
    text = old.decode()
    start = text.index('def bytes_for(')
    stop = text.index('def unpack(', start)
    overlay = Path(__file__).read_text()
    impl = overlay[overlay.index('def bytes_for('):overlay.index("if __name__")]
    text = text.replace('import shlex\n', 'from tempfile import TemporaryDirectory\n')
    start = text.index('def bytes_for(')
    stop = text.index('def unpack(', start)
    data = (text[:start] + impl + text[stop:]).encode()
    compile(data, str(path), 'exec')
    path.write_bytes(data)
    checks.write_text(records.replace(record, hashlib.sha256(data).hexdigest() + '  ./native-opening.py'))
