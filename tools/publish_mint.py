"""Publish only public mint settings on an independent, fast-forward Git branch.
Run with Git credentials that have write access to cianmanrun/ZecMod.
Examples: python tools/publish_mint.py test <MINT> | live <MINT> | clear
"""
import json, subprocess, sys, time, urllib.request
from pathlib import Path
from datetime import datetime,timezone

def git(*args, data=None):
    return subprocess.check_output(['git',*args],input=data,cwd=Path(__file__).resolve().parents[1]).decode().strip()

def valid(s):
    alphabet="123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"
    if not 32<=len(s)<=44 or any(c not in alphabet for c in s):return False
    value=0
    for c in s:value=value*58+alphabet.index(c)
    return (value.bit_length()+7)//8+len(s)-len(s.lstrip('1'))==32

def publish(mode, mint=None):
    if mode not in ('clear','test','live') or (mode=='clear' and mint is not None) or (mode!='clear' and not valid(mint or '')):
        sys.exit('Use test <MINT>, live <MINT>, or clear.')
    if git('remote','get-url','origin').removesuffix('.git') not in ('https://github.com/cianmanrun/ZecMod','git@github.com:cianmanrun/ZecMod'):
        sys.exit('Unexpected remote')
    ref='refs/heads/runtime'
    parent=[]
    previous=0
    if git('ls-remote','--heads','origin',ref):
        git('fetch','-q','origin',ref)
        head=git('rev-parse','FETCH_HEAD')
        parent=['-p',head]
        previous=json.loads(git('show',head+':mint.json'))['revision']
    revision=max(time.time_ns()//1000000,previous+1)
    config=dict(mode=mode,mint=mint,revision=revision,publishedAt=datetime.now(timezone.utc).isoformat())
    blob=git('hash-object','-w','--stdin',data=(json.dumps(config)+'\n').encode())
    tree=git('mktree',data=('100644 blob '+blob+'\tmint.json\n').encode())
    commit=git('commit-tree',tree,*parent,'-m','Set public mint mode to '+mode)
    git('push','origin',commit+':'+ref)
    start=time.monotonic()
    print('Published',commit,config,flush=True)
    try:
        # No address or secret is sent. Clients use this only to refetch from GitHub.
        req=urllib.request.Request('https://ntfy.sh/zecmod-sync-d678ad43a3144c98bab70d61',data=str(revision).encode(),headers={'Content-Type':'text/plain'})
        with urllib.request.urlopen(req,timeout=6) as notification:
            print("Refresh signal:",notification.status,flush=True)
    except OSError:
        print('Notification unavailable. Clients will reconcile on a scheduled check.')
    while time.monotonic()-start<30:
        try:
            url=urllib.request.Request('https://api.github.com/repos/cianmanrun/ZecMod/contents/mint.json?ref=runtime&check='+str(time.time_ns()),headers={'Accept':'application/vnd.github.raw+json'})
            with urllib.request.urlopen(url,timeout=4) as reply:
                if json.load(reply)==config:
                    print('Read-back OK after %.2f s since push returned'%(time.monotonic()-start));return
        except (OSError,ValueError):pass
        time.sleep(1)
    sys.exit('Push succeeded. Public read-back still pending, check the runtime branch.')

if __name__=='__main__':publish(*sys.argv[1:])
