"""One WebView process attribution for Android emulator QA; fail closed."""
import re
def renderer_pid(services,package,host):
    if not re.fullmatch(r'[A-Za-z0-9._]+',package) or not str(host).isdigit():
        raise ValueError('invalid host identity')
    owner=re.escape(package)
    candidates=set()
    for block in re.split(r'^  \* ServiceRecord\{', services, flags=re.M)[1:]:
        header=block.splitlines()[0]
        if not re.search(r'\bu\d+ '+owner+r'/org\.chromium\.content\.app\.SandboxedProcessService\d+:\d+\b',header):
            continue
        app=re.search(r'^    app=ProcessRecord\{\S+ (\d+):[^\n{}/]*:sandboxed_process\d+:org\.chromium\.content\.app\.SandboxedProcessService\d+:\d+/[^\n{}]+\}',block,re.M)
        if app and re.search(r'Client AppBindRecord\{[^\n{]* ProcessRecord\{\S+ '+str(host)+':'+owner+r'/[^\n{}]+\}',block):
            candidates.add(int(app.group(1)))
    if len(candidates)!=1 or int(host) in candidates:
        raise ValueError(f'expected one live renderer bound to exact host, found {len(candidates)}')
    return candidates.pop()

def pss_kib(meminfo,pid):
    if not re.search(r'^\*\* MEMINFO in pid '+str(pid)+r' \[',meminfo,re.M):
        raise ValueError('sample belongs to wrong PID')
    rows=re.findall(r'^\s*TOTAL PSS:\s*(\d+)\b',meminfo,re.M)
    if len(rows)!=1 or int(rows[0])<=0:
        raise ValueError('missing or ambiguous total PSS')
    return int(rows[0])
