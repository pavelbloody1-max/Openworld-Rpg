"""Activate initiative only in the Android QA staging copy already prepared for quest advice."""
from pathlib import Path
import hashlib
import shutil
import subprocess as sp
import sys

stage=Path(sys.argv[1]).resolve()
source=Path(__file__).resolve().parent
root=source.parent
assets=stage/'assets'
manifest=stage/'SOURCE.sha256'
sp.run(['sha256sum','-c','SOURCE.sha256'],cwd=stage,check=True,stdout=sp.DEVNULL)
def patch(cwd,path):
    sp.run(['patch','--batch','--forward','--fuzz=0','-p1','-i',str(root/path)],cwd=cwd,check=True)
patch(assets,'npc-initiative/session.patch')
shutil.copyfile(root/'npc-initiative/npc-initiative.js',assets/'game/npc-initiative.js')
shutil.copyfile(root/'npc-initiative/initiative.test.mjs',assets/'initiative.test.mjs')
patch(assets,'npc-initiative-guards/priorities.patch')
patch(assets,'initiative-transport/initiative-webview.patch')
patch(stage,'initiative-transport/initiative-native.patch')
for f in ['initiative-choice.h','initiative-choice-check.cpp']:
    shutil.copyfile(root/'initiative-transport'/f,stage/f)
shutil.copyfile(root/'initiative-transport/initiative-port.test.mjs',assets/'initiative-port.test.mjs')
app=assets/'app.js'
s=app.read_text()
def replace(s,old,new):
    assert s.count(old)==1,old
    return s.replace(old,new)
s=replace(s,'availableSceneBeat,availableQuestAdvice}', 'availableSceneBeat,availableQuestAdvice,availableNpcInitiative}')
s=replace(s,"  const npcReply=settings.mode==='rules'&&!scopedQuest?availableNPCOpinion():null;",'''  const npcReply=settings.mode==='rules'&&!scopedQuest?availableNPCOpinion():null;
  const npcInitiative=settings.mode==='rules'&&/^(?:я )?(?:жду|осматриваюсь)[.!]?$/iu.test(action.trim())?availableNpcInitiative():null;''')
s=replace(s,'sceneBeatTimeoutMs:25000,questAdvice}', 'sceneBeatTimeoutMs:25000,questAdvice,npcInitiative,npcInitiativeTimeoutMs:20000}')
app.write_text(s)
harness=stage/'native-opening.py'
s=harness.read_text()
start=s.index('def main():')
end=s.index('\ntry:main()',start)
s=s[:start]+(source/'initiative-journey.py').read_text()+'\n'+s[end:]
compile(s,str(harness),'exec')
harness.write_text(s)
def record(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()+'  ./'+p.relative_to(stage).as_posix()
modified=[app,harness,stage/'PortActivity.java',stage/'opinion.h',stage/'probe.cpp',assets/'game/session.js',
          assets/'ui/offline-inference-port.js',assets/'ui/offline-opinion-port.js']
added=[stage/'initiative-choice.h',stage/'initiative-choice-check.cpp',assets/'initiative.test.mjs',
       assets/'initiative-port.test.mjs',assets/'game/npc-initiative.js']
by_path={'./'+p.relative_to(stage).as_posix():p for p in modified}
lines=[]
for line in manifest.read_text().splitlines():
    path=line.split('  ',1)[1]
    lines.append(record(by_path.pop(path)) if path in by_path else line)
assert not by_path,by_path
lines.extend(record(p) for p in added)
manifest.write_text('\n'.join(lines)+'\n')
