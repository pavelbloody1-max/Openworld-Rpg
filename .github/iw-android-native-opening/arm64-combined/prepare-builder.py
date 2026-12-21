"""Reuse the verified ARM64 build recipe without changing the prior APK."""
from pathlib import Path
import sys

def once(source, old, new):
    if source.count(old) != 1:
        raise ValueError(f'Expected exactly one occurrence of {old!r}')
    return source.replace(old, new)

def prepare(legacy, output):
    output.mkdir()
    build = (legacy / 'build-candidate.sh').read_text()
    verify = (legacy / 'verify-candidate.py').read_text()
    build = once(build, 'com.infiniteworlds.offlinecandidate', 'com.infiniteworlds.integrationpreview')
    build = once(build, '0.6.1-arm64-preview', '0.6.1-arm64-integration')
    build = once(build, 'Infinite-Worlds-0.6.1-ARM64-QA.apk', 'Infinite-Worlds-0.6.1-ARM64-Integration-QA.apk')
    verify = once(verify, r'com\.infiniteworlds\.offlinecandidate', r'com\.infiniteworlds\.integrationpreview')
    (output / 'build-candidate.sh').write_text(build)
    (output / 'verify-candidate.py').write_text(verify)

if __name__ == '__main__':
    prepare(Path(sys.argv[1]), Path(sys.argv[2]))
