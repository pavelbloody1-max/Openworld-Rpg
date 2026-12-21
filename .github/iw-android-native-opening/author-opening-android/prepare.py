from pathlib import Path
import hashlib
import sys
stage=Path(sys.argv[1]); suite=Path(__file__).parent
manifest=stage/'SOURCE.sha256'
harness=stage/'native-opening.py'
s=harness.read_text()
a=s.index('def main():'); b=s.index('\ntry:main()',a)
s=s[:a]+(suite/'role-journey.py').read_text()+'\n'+s[b:]
old="expression=re.compile(r'Ивар Ветреный добавляет: «([^»]+)»')"
assert s.count(old)==1
s=s.replace(old,old.replace('Ивар Ветреный','Мира Ларен'))
compile(s,str(harness),'exec')
harness.write_text(s)
paths=[line.split('  ',1)[1] for line in manifest.read_text().splitlines()]
# No test payload in app assets; tests run separately before packaging.
kept=[name for name in paths if not (name.startswith('./assets/') and name.endswith('.mjs'))]
for test in (stage/'assets').glob('*.mjs'):test.unlink()
manifest.write_text(''.join(hashlib.sha256((stage/name).read_bytes()).hexdigest()+'  '+name+'\n' for name in kept))
