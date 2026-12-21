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
    staged = sorted(p.relative_to(stage).as_posix() for p in (stage / 'assets').rglob('*') if p.is_file())
    staged_hashes = {n: sha256((stage / n).read_bytes()).hexdigest() for n in staged}
    def digest(paths, hashes):
        return sha256(''.join(f'./{n} {hashes[n]}\n' for n in paths).encode()).hexdigest()
    assert len(staged) == manifest['runtimeAssets']
    assert digest(staged, staged_hashes) == manifest['digest']
    # The inherited builder intentionally omits this unused QA-only UI tree.
    qa_only = {'assets/ui/android-qa/' + n for n in (
        'data-budget.js', 'interaction.css', 'interaction.js', 'scoped-action.js', 'screens.js',
    )}
    assert {n for n in staged if n.startswith('assets/ui/android-qa/')} == qa_only
    assets = [n for n in staged if n not in qa_only]
    with ZipFile(apk) as bundle:
        actual = [n for n in bundle.namelist() if n.startswith('assets/') and not n.endswith('/')]
        assert sorted(actual) == assets, f'APK WebView file set differs: missing={sorted(set(assets)-set(actual))}; unexpected={sorted(set(actual)-set(assets))}'
        hashes = {}
        for n in assets:
            hashes[n] = sha256(bundle.read(n)).hexdigest()
            assert hashes[n] == staged_hashes[n], f'APK bytes differ: {n}'
    return {'exactRuntimeAssetDigest': digest(assets, hashes), 'stagedAssetDigest': manifest['digest'],
            'assetCount': len(assets), 'excludedQaAssets': sorted(qa_only), 'exactStagedAssets': True}

if __name__ == '__main__':
    print(json.dumps(verify(Path(sys.argv[1]), Path(sys.argv[2])), indent=2))
