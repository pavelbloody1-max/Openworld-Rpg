from pathlib import Path
import sys
p=Path(sys.argv[1])
s=p.read_text()
a="   const input=$('#action-input');"
assert s.count(a)==1
s=s.replace(a,"""   $('#manual-save').click();
   await until(async()=>await library.load(id,true).catch(()=>null),'no manual pin from game');
   same(await library.load(id,true),copy,'manual snapshot does not match imported state');
"""+a)
a="return {copy:advanced,gzip,badRejected:true};"
assert s.count(a)==1
s=s.replace(a,"return {copy:advanced,manual:copy,gzip,badRejected:true};")
a=" assert(candidate.badRejected,'no failed import evidence');"
assert s.count(a)==1
s=s.replace(a,""" same(await library.load(id,true),candidate.manual,'manual pin changed after cold restart');
 const restore=await until(()=>$('[data-checkpoint="'+id+'"]'),'manual menu restore absent');
 restore.click();
 const restored=await until(async()=>(await stored()).find(x=>x.snapshot.id!==source),'no ordinary recovery copy');
 const copyId=restored.snapshot.id;
 assert(copyId!==source&&copyId!==id,'restore reused an existing world');
 same(restored.snapshot.current,{...candidate.manual.state,id:copyId},'restored world mismatch');
 same(restored.journal,candidate.manual.history.map(row=>({...row,campaignId:copyId})),'restored journal mismatch');
 same(await library.load(id),candidate.copy,'restoration rolled back live copy');
 same((await stored()).find(x=>x.snapshot.id===source),baseline.old,'restore changed original');
"""+a)
s=s.replace('storedTurn:true,segmented:true','storedTurn:true,segmented:true,manualMenuRestore:true')
p.write_text(s)
