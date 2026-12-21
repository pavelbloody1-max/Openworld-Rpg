"""Compare the entire packaged WebView tree with the tested source manifest."""
from hashlib import sha256
import json
from pathlib import Path
from zipfile import ZipFile
import sys

def verify(stage, apk):
    manifest = json.loads((stage / 'INTEGRATION-EVIDENCE.json').read_text())
    assert manifest['profile'] == 'combined-qa-source-not-a-release'
    assert sha256((stage / 'SOURCE.sha256').read_bytes()).hexdigest() == manifest['sourceListSha']
    assert manifest['digest'] == '700a2851f0d10cda4019f3b54042c65818b54516160f0e115dba1a476579f12d'
    assets = sorted(p.relative_to(stage).as_posix() for p in (stage / 'assets').rglob('*') if p.is_file())
    with ZipFile(apk) as bundle:
        actual = [n for n in bundle.namelist() if n.startswith('assets/') and not n.endswith('/')]
        assert sorted(actual) == assets, 'APK WebView file set differs from tested source'
        facts = []
        for n in assets:
            assert bundle.read(n) == (stage / n).read_bytes(), f'APK bytes differ: {n}'
            facts.append(f'./{n} {sha256(bundle.read(n)).hexdigest()}\n')
        digest = sha256(''.join(facts).encode()).hexdigest()
    assert len(assets) == manifest['runtimeAssets']
    assert digest == manifest['digest']
    return {'exactRuntimeAssetDigest': digest, 'assetCount': len(assets), 'exactStagedAssets': True}

if __name__ == '__main__':
    print(json.dumps(verify(Path(sys.argv[1]), Path(sys.argv[2])), indent=2))
