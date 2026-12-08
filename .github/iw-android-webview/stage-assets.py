import argparse, json, pathlib, shutil

p=argparse.ArgumentParser()
p.add_argument('android_tree',type=pathlib.Path)
p.add_argument('web_dist',type=pathlib.Path)
p.add_argument('input',type=pathlib.Path)
p.add_argument('stage',type=pathlib.Path)
a=p.parse_args()
here=pathlib.Path(__file__).resolve().parent
a.stage.mkdir()
shutil.copytree(a.android_tree/'android',a.stage/'android')
dist=a.stage/'dist'
(dist/'qa-input').mkdir(parents=True)
shutil.copytree(a.web_dist/'game',dist/'dist'/'game')
shutil.copytree(a.android_tree/'dist'/'assets',dist/'assets')
# Node check uses .mjs; Android assets use .js and remain ESM.
for name in ['atomic-prototype','journal-audit','profile-reopen','webview-entry']:
    script=(here/(name+'.mjs')).read_text().replace(".mjs'",".js'")
    (dist/(name+'.js')).write_text(script)
(dist/'index.html').write_text('<!doctype html><meta charset="utf-8"><title>Infinite Worlds storage QA</title><p id="qa-status">Starting QA</p><script type="module" src="/webview-entry.js"></script>\n')
for name in ['reference.json','checkpoint-300.json','checkpoint-500.json']:
    shutil.copyfile(a.input/name,dist/'qa-input'/name)
shutil.copyfile(here/'audit-page-reference.json',dist/'qa-input'/'audit-page-reference.json')
reference=json.loads((a.input/'reference.json').read_text())
for r in reference:
    year=r['year']
    if year not in (300,500): continue
    need=r['journalBytes']
    with (a.input/'journal.ndjson').open('rb') as src, (dist/'qa-input'/f'journal-{year}.iwqa').open('wb') as dst:
        while need:
            block=src.read(min(need,65536))
            if not block: raise ValueError('incomplete journal')
            dst.write(block);need-=len(block)
base=a.stage/'android'
build=base/'build.sh'
source=build.read_text()
old='javac -source 8 -target 8 -bootclasspath "$android_jar" -d'
if source.count(old)!=1:
    raise ValueError('Pinned Android Java compiler invocation changed')
build.write_text(source.replace(old,'javac -source 8 -target 8 -bootclasspath "$android_jar" -classpath "$tools_dir/core-lambda-stubs.jar" -d',1))
manifest=base/'AndroidManifest.xml'
def exact(s,old,new):
    if s.count(old)!=1: raise ValueError(f'Android shell has changed: {old}')
    return s.replace(old,new,1)
content=manifest.read_text()
content=exact(content,'package="com.infiniteworlds.rpg"','package="com.infiniteworlds.rpg.storageqa"')
# Name the class explicitly without renaming Java package (these sources have no R references).
content=exact(content,'android:name=".MainActivity"','android:name="com.infiniteworlds.rpg.MainActivity"')
content=exact(content,'    <uses-permission android:name="android.permission.INTERNET" />\n','')
content=content.replace('android:label="Infinite Worlds"','android:label="Infinite Worlds Storage QA"')
manifest.write_text(content)
activity=base/'src/com/infiniteworlds/rpg/MainActivity.java'
content=activity.read_text()
content=exact(content,'        web.addJavascriptInterface(new SaveBridge(), "IWAndroid");','        // Storage QA has no JavaScript file-picker/export bridge.')
content=exact(content,'                if (WebPolicy.connection(uri.getScheme(), uri.getHost(), uri.getUserInfo())) return null;','                // Storage QA does not allow network access.')
content=exact(content,'        web.setWebChromeClient(new WebChromeClient() {','''        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onConsoleMessage(android.webkit.ConsoleMessage m) {
                if (m.message().startsWith("IW_WEBVIEW_QA "))
                    android.util.Log.i("IWStorageQA", m.message());
                return true;
            }''')
content=exact(content,'            @Override public boolean shouldOverrideUrlLoading','''            @Override public boolean onRenderProcessGone(WebView view, android.webkit.RenderProcessGoneDetail detail) {
                android.util.Log.e("IWStorageQA", "RENDERER_GONE crashed=" + detail.didCrash());
                finish();
                return true;
            }
            @Override public boolean shouldOverrideUrlLoading''')
content=exact(content,'        if (lower.endsWith(".js")) return "text/javascript";','''        if (lower.endsWith(".js")) return "text/javascript";
        if (lower.endsWith(".json")) return "application/json";
        if (lower.endsWith(".iwqa")) return "application/octet-stream";''')
content=exact(content,'String encoding = type.startsWith("image/") ? null : "utf-8";','String encoding = type.startsWith("image/") || type.equals("application/octet-stream") ? null : "utf-8";')
activity.write_text(content)
policy=base/'src/com/infiniteworlds/rpg/WebPolicy.java'
content=policy.read_text()
content=exact(content,'connect-src https: http://localhost:* http://127.0.0.1:*;',"connect-src 'self';")
policy.write_text(content)
