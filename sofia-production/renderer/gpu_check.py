"""No provider SDK or instance operations. No rendering unless the operator
explicitly invokes --benchmark with an approved, non-customer, six-shot board.
"""
from __future__ import annotations
from pathlib import Path
import argparse,hashlib,json,os,subprocess,shutil,sys,time
from timeline import render_program,sample_indices
def list_cards():
    if not shutil.which('nvidia-smi'):return []
    text=subprocess.check_output(['nvidia-smi','--query-gpu=name,memory.total','--format=csv,noheader,nounits'],timeout=8,text=True)
    return [(line.rsplit(',',1)[0].strip(),int(line.rsplit(',',1)[1])) for line in text.splitlines() if line.strip()]
def gpu(bpy,expected=None):
    cards=list_cards()
    if not cards:raise RuntimeError('NVIDIA GPU required')
    prefs=bpy.context.preferences.addons['cycles'].preferences
    for backend in ([expected['backend']] if expected else ['OPTIX','CUDA']):
        if backend not in ('OPTIX','CUDA'):continue
        try:
            prefs.compute_device_type=backend
            prefs.refresh_devices()
        except (TypeError,RuntimeError):continue
        ready=[d for d in prefs.devices if d.type==backend and any(d.name==name for name,_ in cards)]
        chosen=next((d for d in ready if not expected or d.name==expected['card']),None)
        if not chosen:continue
        for d in prefs.devices:d.use=(d==chosen)
        bpy.context.scene.render.engine='CYCLES';bpy.context.scene.cycles.device='GPU'
        if [d.type for d in prefs.devices if d.use]!=[backend] or bpy.context.scene.cycles.device!='GPU':raise RuntimeError('GPU-only selection failed')
        return dict(card=chosen.name,backend=backend,memory=dict(cards)[chosen.name],gpuOnly=True)
    raise RuntimeError('No approved Cycles GPU. CPU fallback disabled.')
def validate_record(probe):
    if probe.get('program')!=render_program() or probe.get('samples')!=24 or probe.get('gpuOnly') is not True:raise ValueError('missing 24-frame proof')
    if (probe.get('card'),probe.get('memory')) not in list_cards():raise ValueError('card changed')
    if not 0<=int(time.time())-probe.get('created',0)<86400:raise ValueError('expired proof')
    if probe.get('backend') not in ('OPTIX','CUDA') or probe.get('probeMs',0)<=0:raise ValueError('unverified device')
    return True
def visible_device_mib():
    """Only count a dedicated GPU heap delta when CUDA PIDs are namespaced."""
    try:
        raw=subprocess.check_output(['nvidia-smi','--query-gpu=memory.used','--format=csv,noheader,nounits'],timeout=6,text=True)
        readings=raw.strip().splitlines()
        if len(readings)==1 and readings[0].strip().isdigit():return int(readings[0])
    except (OSError,subprocess.SubprocessError):
        pass
    return None

def active_gpu_mib(baseline=None):
    text=subprocess.check_output(['nvidia-smi','--query-compute-apps=pid,used_memory','--format=csv,noheader,nounits'],timeout=9,text=True)
    own={str(os.getpid())}
    status=Path('/proc/self/status')
    if status.is_file():
        for line in status.read_text().splitlines():
            if line.startswith('NSpid:'):own.update(line.split()[1:])
    for line in text.splitlines():
        if ',' not in line:continue
        pid,mem=line.split(',',1)
        if pid.strip() in own and mem.strip().isdigit():return int(mem)
    if baseline is not None:
        # Isolated 4090 instances may expose host CUDA PIDs to nvidia-smi only.
        # Require a cold idle device, a new process if visible and a heap delta.
        after=visible_device_mib()
        count=len([r for r in text.splitlines() if r.strip()])
        if after is not None and baseline<256 and after-baseline>=64 and count<=1:
            return after-baseline
    return 0
def benchmark(boardfile,dest):
    import scene as a
    b=json.loads(boardfile.read_text())
    if b['scene']!='coffee' or len(b['shots'])!=6 or b['frames']!=511 or b['fps']!=24:raise ValueError('approved six-shot control required')
    if [s['action'] for s in b['shots']]!=['old','obstruct','remove','install','test','after']:raise ValueError('wrong benchmark')
    dest.mkdir(mode=0o700,parents=True,exist_ok=False)
    a.build(b['scene']);receipt=gpu(a.bpy)
    times=[];vram=[];digests=[]
    for j,(s,i,t) in enumerate(sample_indices(b)):
        beg=time.monotonic()
        a.pose('coffee',s,t);file=dest/f'proof-{j:02}.png'
        a.render_frame(file,540,10)
        vram.append(active_gpu_mib())
        times.append(max(1,round(1000*(time.monotonic()-beg))))
        if file.stat().st_size<4096:raise ValueError('empty frame')
        digests.append(hashlib.sha256(file.read_bytes()).hexdigest())
    if max(vram)<=0 or len(times)!=24 or len(set(digests))<6:raise RuntimeError('GPU or sampled renders not verifiable')
    receipt.update(created=int(time.time()),program=render_program(),samples=24,probeMs=sum(times),frameMs=times,
                   peakMiB=max(vram),hashes=digests,control=hashlib.sha256(boardfile.read_bytes()).hexdigest())
    (dest/'probe.json').write_text(json.dumps(receipt,indent=2))
    print('PASS hardware probe',receipt['card'],sum(times),'ms',flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--benchmark',type=Path);p.add_argument('--dest',type=Path)
    x=p.parse_args()
    if not x.benchmark:print(json.dumps({'devices':list_cards(),'active':False,'cpuFallback':False}))
    elif x.dest:benchmark(x.benchmark,x.dest)
    else:raise SystemExit('give a new destination for the benchmark')
