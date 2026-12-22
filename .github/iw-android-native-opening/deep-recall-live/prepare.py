from pathlib import Path
import hashlib
import sys
stage=Path(sys.argv[1])
suite=Path(__file__).parent
manifest=stage/'SOURCE.sha256'
harness=stage/'native-opening.py'
s=harness.read_text()
a=s.index('def main():'); b=s.index('\ntry:main()',a)
s=s[:a]+(suite/'journey.py').read_text()+'\n'+s[b:]
compile(s,str(harness),'exec')
harness.write_text(s)
paths=[line.split('  ',1)[1] for line in manifest.read_text().splitlines()]
paths+=['./assets/game/private-dialogue.js','./assets/game/private-request.js']
for f in (stage/'assets').glob('*.mjs'): f.unlink()
assert len(set(paths))==len(paths)
manifest.write_text(''.join(hashlib.sha256((stage/n).read_bytes()).hexdigest()+'  '+n+'\n' for n in paths))
