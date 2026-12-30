"""Foreground station runner. Only signed, user-approved boards reach a fixed local program."""
from __future__ import annotations
import argparse, json, os, signal, subprocess, sys, time, uuid
from pathlib import Path
from transport import load,RequestFailed,sha,envelope
from preview_push import sync as preview_frames
from timeline import profile,SERIES
from gpu_check import validate_record
from asset_files import ROOT as LIBRARY_ROOT, pin, validate_cast
BASE=Path(__file__).resolve().parent
def validate(t,offer):
    for k in ('ticket','lease'):
        if str(uuid.UUID(t[k]))!=t[k]:raise ValueError('bad ticket')
    b=t['board']
    series=b.get('scene') in SERIES
    dynamic=b.get('scene')=='library'
    if sha(envelope(b))!=t['digest'] or not (dynamic or series or b['scene'] in ('coffee','wardrobe')) or b['fps']!=24:raise ValueError('bad board')
    if series and (b['version']!=3 or b.get('variant')!='demo-1') or not (dynamic or series) and b['version']!=2:raise ValueError('asset mismatch')
    p=t.get('production')
    if not p or not offer or offer!=p['offer'] or sha(envelope(offer))!=p['quote']:raise ValueError('no verified capacity')
    if str(uuid.UUID(p['attempt']))!=p['attempt'] or int(time.time()*1000)>p['expires']:raise ValueError('authorization expired')
    if (offer['limit']*offer['hourCents']+3599)//3600+offer['reserveCents']!=p['maxCents']:raise ValueError('budget mismatch')
    if any(p[k]!=v for k,v in profile(p['stage'],b['frames']).items()):raise ValueError('bad output format')
    if not (2<=len(b['shots'])<=16 if dynamic else 3<=len(b['shots'])<=7):raise ValueError('bad shot count')
    if dynamic:
        if set(b)!={'version','scene','variant','library','fps','frames','shots'}:raise ValueError('unknown board fields')
        for shot in b['shots']:
            if set(shot)-{'index','start','frames','view','move','caption','cast','pose','actor','action','camera','delay'}:raise ValueError('unknown shot fields')
            if set(shot['camera'])-{'path','end'}!={'look','span','lens','azimuth','pitch'}:raise ValueError('unknown camera fields')
        book=pin()
        if not offer.get('library')==p.get('assetDigest')==book['digest']:raise ValueError('station library mismatch')
        validate_cast(b,book)
    n=0
    for i,s in enumerate(b['shots']):
        if type(s['frames']) is not int or s['start']!=n or s['index']!=i+1 or not 45<=s['frames']<=(432 if dynamic else 148):raise ValueError('bad timing')
        if s['move'] not in ('push','slide','hold') or s['view'] not in ('wide','medium','detail'):raise ValueError('bad camera')
        if not dynamic and s['action'] not in ['old','obstruct','remove','install','convert','test','after','extend','lift','return']:raise ValueError('bad action')
        if series and (s['action'] in ('remove','install') or s['view']!='wide' or s['move']!='hold'):raise ValueError('outside signed action profile')
        if not isinstance(s.get('delay',0),int) or not 0<=s.get('delay',0)<=min(24,s['frames']//3):raise ValueError('bad delay')
        if not 1<=len(s['caption'])<=32 or set(s['caption']).intersection('\r\n\\{}<>'):raise ValueError('bad caption')
        n+=s['frames']
    if b['frames']!=n:raise ValueError('bad duration')
def put(path,blob):
    tmp=path.with_suffix('.partial')
    tmp.write_bytes(blob)
    tmp.replace(path)
def safe_env():
    return {k:v for k,v in os.environ.items() if k in {'PATH','LANG','LC_ALL','TMPDIR','PYTHONDONTWRITEBYTECODE','SSL_CERT_FILE','CODEX_PROXY_CERT','HTTP_PROXY','HTTPS_PROXY','http_proxy','https_proxy','NO_PROXY','no_proxy'}}
def info(*args):print(*args,flush=True)
def pulse(node,t,n):
    for attempt in range(4):
        try:return node.send('/progress',{'progress':n},t)
        except RequestFailed as exc:
            if exc.status in (401,403,409,423) or attempt==3:raise
            time.sleep(2+attempt)
def run(node,t,args):
    if str(uuid.UUID(t['ticket']))!=t['ticket']:raise ValueError('bad id')
    folder=(args.path/t['ticket']).resolve()
    if folder.parent!=args.path.resolve():raise ValueError('bad path')
    folder.mkdir(exist_ok=True,mode=0o700)
    film=node.kind=='film'
    if film:
        validate(t,args.offer)
        folder=folder/'runs'/t['production']['attempt']
        folder.mkdir(parents=True,exist_ok=True,mode=0o700)
        put(folder/'production.json',envelope(t['production']))
        put(folder/'board.json',envelope(t['board']))
        info('received approved film',t['ticket'],t['board']['scene'],t['board']['frames'],'frames',t['digest'][:16])
    else:
        put(folder/'page.json',envelope({'url':t['url']}))
        info('received authorized page',t['ticket'])
    pulse(node,t,2)
    # The manual start gate exists for supervised station commissioning only.
    if args.gate and not film:
        while not args.gate.is_file():
            pulse(node,t,2)
            time.sleep(22)
    program=BASE/('make_film.py' if film else 'read_page.py')
    started=time.monotonic()
    logfile=folder/'station.log'
    previewed=set();next_offer=0
    def previews(limit):
        nonlocal next_offer
        if not film or time.monotonic()<next_offer:return
        try:preview_frames(node,folder,previewed,limit)
        except Exception:
            next_offer=time.monotonic()+180
            info('optional preview delayed')
    progress=folder/'progress'
    progress.write_text('3')
    home=folder/'sandbox'
    home.mkdir(exist_ok=True,mode=0o700)
    isolated=safe_env() if not film else {k:v for k,v in safe_env().items() if 'proxy' not in k.lower()}
    isolated.update(HOME=str(home),XDG_CACHE_HOME=str(home/'cache'))
    duration=t['production']['offer']['limit'] if film else 110
    if film:
        duration-=max(0,(time.time()*1000-t['production']['started'])/1000)+10
        if duration<1:raise TimeoutError('no rendering time')
    with open(logfile,'a') as log:
        process=subprocess.Popen([str(args.blender_python.resolve()) if film else sys.executable,'-B','-u',str(program),str(folder)],cwd=folder,stdin=subprocess.DEVNULL,stdout=log,stderr=log,env=isolated,start_new_session=True)
        try:
            while process.poll() is None:
                left=duration-(time.monotonic()-started)
                if left<=0:raise TimeoutError('deadline')
                try:process.wait(timeout=min(5 if film else 14,left))
                except subprocess.TimeoutExpired:pass
                try:n=min(96,max(3,int(progress.read_text())))
                except (OSError,ValueError):n=3
                pulse(node,t,n)
                previews(1)
        finally:
            if process.poll() is None:
                os.killpg(process.pid,signal.SIGTERM)
                try:process.wait(timeout=3)
                except subprocess.TimeoutExpired:
                    os.killpg(process.pid,signal.SIGKILL);process.wait(timeout=5)
    if process.returncode:raise RuntimeError('producer exited')
    result=json.loads((folder/'result.json').read_text())
    if film:
        blob=(folder/'master.mp4').read_bytes()
        if not 12000<len(blob)<24*1024**2:raise ValueError('size')
        previews(2)
        pulse(node,t,97)
        for attempt in range(3):
            try:
                remote=node.send('/upload',blob,t)
                break
            except RequestFailed as exc:
                if str(exc.status).startswith('4') or attempt==2:raise
                pulse(node,t,98)
        if remote!={'sha256':sha(blob),'bytes':len(blob)}:raise ValueError('unverified upload')
        info('verified MP4',len(blob),sha(blob))
        result.update(remote,digest=t['digest'])
        result['seconds']=max(result['seconds'],int(time.monotonic()-started+.999))
    if 'error' in result:
        node.send('/error',{'code':result['error']},t);info('page stopped',result['error']);return
    ack=node.send('/complete',result,t)
    info('returned',t['ticket'],ack.get('saved'),ack.get('verified'))
def main():
    p=argparse.ArgumentParser()
    p.add_argument('kind',choices=['film','read'])
    p.add_argument('--path',type=Path,required=True)
    p.add_argument('--gate',type=Path)
    p.add_argument('--once',action='store_true')
    p.add_argument('--gpu-offer',type=Path)
    p.add_argument('--blender-python',type=Path)
    args=p.parse_args()
    os.umask(0o077);args.path.mkdir(mode=0o700,parents=True,exist_ok=True)
    args.offer=None
    if args.kind=='film':
        if not args.gpu_offer or not args.blender_python or not args.blender_python.is_file():raise SystemExit('verified independent GPU and offer required')
        opts=json.loads(args.gpu_offer.read_text())
        proof=json.loads((args.gpu_offer.parent/'probe.json').read_text());validate_record(proof)
        if opts.get('operatorApproved') is not True or opts.get('currency')!='USD':raise SystemExit('operator approval required')
        # Order is identical to sfDevice() for the cross-runtime quote fingerprint.
        args.offer={k:proof[k] if k in proof else opts[k] for k in ('card','backend','slot','memory','probeMs','samples','hourCents','reserveCents','limit','program','currency','gpuOnly')}
        if (LIBRARY_ROOT/'manifest.json').is_file():args.offer['library']=pin(full=True)['digest']
    node=load(args.kind)
    if node.send('/check').get('api')!=2:raise SystemExit('station inactive')
    info('online',args.kind)
    misses=0
    while True:
        t=None
        try:
            if args.offer and int(time.time())-proof['created']>=86400:raise SystemExit('device probe expired')
            t=node.send('/claim',{'gpu':args.offer} if args.offer else {})
            if t.get('ticket'):run(node,t,args)
            misses=0
        except RequestFailed as exc:
            info('service',exc.status)
            if exc.status in (401,403):raise SystemExit('pairing expired')
            misses+=1
        except Exception as exc:
            info('job failed',type(exc).__name__)
            if t and t.get('ticket'):
                try:node.send('/error',{'code':'render' if args.kind=='film' else 'offline'},t)
                except RequestFailed:pass
        if args.once:return
        time.sleep(min(48,24+6*misses))
if __name__=='__main__':main()
