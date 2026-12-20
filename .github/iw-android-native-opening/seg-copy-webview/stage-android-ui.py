from pathlib import Path
import sys
a=Path(sys.argv[1])
def exact(text,old,new):
    if text.count(old)!=1:
        raise ValueError(f'Pinned source changed: {old}')
    return text.replace(old,new,1)
def edit(path,fn):
    path=a/path
    path.write_text(fn(path.read_text()))
edit('android/AndroidManifest.xml',lambda s:
    exact(exact(exact(s,'package="com.infiniteworlds.rpg"','package="com.infiniteworlds.rpg.storageuiqa"'),
      'android:name=".MainActivity"','android:name="com.infiniteworlds.rpg.MainActivity"'),
      '    <uses-permission android:name="android.permission.INTERNET" />\n',''))
edit('android/build.sh',lambda s:exact(s,'javac -source 8 -target 8 -bootclasspath "$android_jar" -d','javac -source 8 -target 8 -bootclasspath "$android_jar" -classpath "$tools_dir/core-lambda-stubs.jar" -d'))
edit('android/src/com/infiniteworlds/rpg/WebPolicy.java',lambda s:
    exact(s,'connect-src https: http://localhost:* http://127.0.0.1:*;', "connect-src 'none';"))
edit('android/src/com/infiniteworlds/rpg/MainActivity.java',lambda s:
    exact(exact(exact(s,'        web.addJavascriptInterface(new SaveBridge(), "IWAndroid");',
         '        // Isolated UI pilot: no bundled save bridge exposed.'),
      '                if (WebPolicy.connection(uri.getScheme(), uri.getHost(), uri.getUserInfo())) return null;',
      '                // Isolated UI pilot denies all network fallback.'),
      '        web.setWebChromeClient(new WebChromeClient() {','''        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onConsoleMessage(android.webkit.ConsoleMessage m) {
                if (m.message().startsWith("IW_STORAGE_UI ")) android.util.Log.i("IWStorageUI",m.message());
                return true;
            }'''))
edit('dist/index.html',lambda s:exact(s,'src="/app.js"','src="/pilot.js"'))
edit('dist/pilot.js',lambda s:exact(s,s[s.index(" const frame=document.createElement"):s.index("\n}",s.index(" const frame=document.createElement"))],''' await import('./app.js');
 return until(()=>document.querySelector('#startup')?.hidden?document:null,'game startup');''')+'''
const reportKey='iw-storage-ui-qa-witness';
(async()=>{
 try{
  const savedWitness=localStorage.getItem(reportKey);
  const witness=await globalThis.runWitness(savedWitness?JSON.parse(savedWitness):null);
  if(!savedWitness)localStorage.setItem(reportKey,JSON.stringify(witness));
  console.info('IW_STORAGE_UI '+JSON.stringify(savedWitness?{phase:'restored',...witness}:{phase:'seeded',menuTurn:true,manualRestore:true,ordinaryUnchanged:true}));
 }catch(error){console.info('IW_STORAGE_UI '+JSON.stringify({phase:'failed',error:String(error?.message??error)}));}
})();
''')
