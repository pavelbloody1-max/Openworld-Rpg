from pathlib import Path
import sys
base, runner, target = map(Path, sys.argv[1:])
def exactly(text, before, after):
    if text.count(before)!=1:
        raise ValueError(f'Expected exactly one occurrence of {before}')
    return text.replace(before,after)
app=base/'app.js'
source=app.read_text()
app.write_text(exactly(source,'  library=await openLibrary();',
    "  library=await (await import('./lab-library.js')).openPilotLibrary();"))
text=exactly(runner.read_text(),'/indexeddb-witness.html','/pilot.html')
start=text.index(' if(!after.cold')
end=text.index(' await writeFile',start)
text=text[:start]+''' if(!after.cold||!after.menuTurn||!after.manualRestore||!after.preSwitchRestore||!after.ordinaryUnchanged)throw Error('incomplete UI pilot evidence');
 const report={...after,oldSha:sha(before.old),liveSha:sha(before.after),manualSha:sha(before.manualSave)};
'''+text[end:]
text=exactly(text,"path.endsWith('.html')?'text/html':'text/javascript'",
    "({'html':'text/html','js':'text/javascript','css':'text/css','svg':'image/svg+xml','png':'image/png','webmanifest':'application/manifest+json'})[path.split('.').at(-1)]??'application/octet-stream'")
target.write_text(text)
