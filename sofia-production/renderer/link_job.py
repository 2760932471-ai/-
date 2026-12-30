"""One authorised render. A hard OS watchdog also covers network stalls."""
from __future__ import annotations
import json, re, hashlib, math, time, subprocess, signal, os, shutil, uuid
from pathlib import Path
from asset_files import pin, member, require, validate_cast, FITS, MADE, checked_shape
from timeline import render_program,profile
from link_encode import encode
sha=lambda b:hashlib.sha256(b).hexdigest()

def materialize(link,base,book,board,files):
    validate_cast(board,book)
    selected=list(dict.fromkeys(v['id'] for s in board['shots'] for v in s['cast']))
    require(selected==files and 0<len(files)<=18,'incorrect asset list')
    members={v['id']:v for s in board['shots'] for v in s['cast']}
    for i,code in enumerate(files):
        print('选材',i+1,'/',len(files),code,flush=True)
        data=link.get('file'+str(i))
        if MADE.fullmatch(code):
            checked_shape(data,members[code]['sha'])
            directory=base.parent/'made'
            directory.mkdir(mode=0o700,exist_ok=True)
            require(not directory.is_symlink(),'unsafe archive')
            with (directory/(code+'.glb')).open('xb') as f:
                f.write(data)
            member(book,members[code],base)
            continue
        row=book['by_id'][code];entry=book['media'][row['file']]
        if 'fit' in members[code]:
            fit=FITS[code]
            require(data and len(data)==fit['bytes'] and sha(data)==fit['sha'],'variant checksum')
            directory=base.parent/'fittings'
            directory.mkdir(exist_ok=True)
            (directory/(code+'.glb')).write_bytes(data)
            member(book,members[code],base)
            continue
        require(data and len(data)==entry['bytes'] and sha(data)==row['sha'],'asset checksum')
        # Rehydrate only authorised member extents. Other members do not exist.
        offset=entry['offset'];pos=0
        while pos<len(data):
            index,inside=divmod(offset,book['block'])
            end=min(len(data),pos+book['block']-inside)
            file=base/f'{index:02d}.bin'
            with file.open('r+b' if file.exists() else 'w+b') as target:
                target.seek(inside);target.write(data[pos:end])
            offset+=end-pos;pos=end
        member(book,row,base)

def execute(link,home,blender,font):
    link.step='assets'
    spec=json.loads(link.get('pack'))
    board=json.loads(spec['boardText'])
    require(sha(spec['boardText'].encode())==spec['digest'],'board changed')
    require(board['scene']=='library' and board['fps']==24 and 2<=len(board['shots'])<=16,'unexpected storyboard')
    require(type(spec['seconds']) is int and spec['seconds'] in (300,600,1200,2100) and spec['schema']==1 and type(spec['master']) is bool,'invalid time limit')
    require(spec['master'] is False or spec['seconds'] in (1200,2100),'master permit')
    require(spec['session']==link.channel and spec['runnerProgram']==render_program(),'program mismatch')
    frames=0
    for i,shot in enumerate(board['shots']):
        require(shot['index']==i+1 and shot['start']==frames and 2<=shot['frames']<=432,'bad frame range')
        require(shot['view'] in ('wide','medium','detail') and shot['move'] in ('slide','push','hold'),'invalid camera')
        require(isinstance(shot['caption'],str) and len(shot['caption'])<=32 and not re.search(r'[<>{}\\\x00-\x1f]',shot['caption']),'invalid caption')
        frames+=shot['frames']
    require(board['frames']==frames and 0<frames<=2160,'incorrect length')
    def send(phase,progress=0):
        link.put('status',dict(phase=phase,progress=progress,ts=int(time.time())),tries=2)
    def stop_if_needed():
        if link.get('halt',tries=1) is not None:
            link.step='stopped';raise InterruptedError('任务已由私站停止')
    send('assets')
    base=home/'archive/v4r1';book=pin(base)
    require(book['digest']==board['library'],'asset revision mismatch')
    materialize(link,base,book,board,spec['files'])
    start=time.monotonic()
    deadline=start+spec['seconds']
    print('本次程序总时限',spec['seconds']//60,'分钟，基准、预演和正式片共用。',flush=True)
    def seconds_left():
        remain=math.floor(deadline-time.monotonic())
        if remain<8:
            link.step='time';raise TimeoutError('达到本轮时限，未追加渲染')
        return remain
    def blender_job(mode,folder):
        link.step=mode
        (folder/'board.json').write_text(spec['boardText'])
        stop_if_needed();send(mode,1)
        seconds=min(148,seconds_left()-5) if mode=='benchmark' else seconds_left()-5
        command=['timeout','-k','3s',str(seconds)+'s',str(blender),'-b','-t','4','--factory-startup','--disable-autoexec',
                 '--python-exit-code','7','-P',str(home/'renderer/link_blender.py'),'--',mode,str(folder)]
        variables={k:v for k,v in os.environ.items() if k not in ('PYTHONPATH','PYTHONHOME','PYTHONSTARTUP') and not k.startswith('BLENDER_')}
        variables.update(HOME=str(home),TMPDIR=str(home),PYTHONDONTWRITEBYTECODE='1',OMP_NUM_THREADS='4',OPENBLAS_NUM_THREADS='1')
        log=folder/'cycles.log'
        print('开始',mode,'最多',seconds,'秒',flush=True)
        with log.open('wb') as stream:
            proc=subprocess.Popen(command,stdout=stream,stderr=subprocess.STDOUT,cwd=folder,env=variables,start_new_session=True)
            try:
                while proc.poll() is None:
                    try:proc.wait(timeout=8)
                    except subprocess.TimeoutExpired:
                        value=folder/'progress'
                        progress=int((value.read_text().strip() if value.is_file() else '') or '1')
                        print(mode,progress,'%',flush=True)
                        stop_if_needed();send(mode,progress);seconds_left()
            finally:
                if proc.poll() is None:
                    try:os.killpg(proc.pid,signal.SIGKILL)
                    except ProcessLookupError:pass
                    proc.wait()
            if proc.returncode:
                detail=log.read_text(errors='replace').splitlines()[-16:]
                print('\n'.join(s[:185] for s in detail if not s.startswith('  File')),flush=True)
                if proc.returncode in (124,137):link.step='time'
                raise RuntimeError('Blender 未完成 '+mode)
    folder=home/'benchmark';folder.mkdir()
    blender_job('benchmark',folder)
    gpu=json.loads((folder/'benchmark.json').read_text())
    require('4090' in gpu['card'] and gpu['gpuOnly'] and gpu['backend']=='OPTIX' and
            gpu['samples']==24 and gpu['program']==render_program() and gpu['peakMiB']>0,'device verification')
    print('PROBE_OK',gpu['card'],gpu['backend'],gpu['probeMs'],'ms',gpu['peakMiB'],'MiB',flush=True)
    link.put('device',gpu)
    runs=home/'runs';runs.mkdir()
    for stage in (['preview','master'] if spec['master'] else ['preview']):
        attempt=spec[stage+'Id']; require(str(uuid.UUID(attempt))==attempt,'wrong stage')
        path=runs/attempt;path.mkdir()
        offer=dict(gpu,slot=link.channel)
        cfg=dict(profile(stage,frames),offer=offer,attempt=attempt,assetDigest=board['library'])
        (path/'production.json').write_text(json.dumps(cfg))
        (path/'dedicated').touch()
        start_stage=time.monotonic()
        blender_job(stage,path)
        info=json.loads((path/'manifest.json').read_bytes())
        require(info['device']=={k:offer[k] for k in info['device']} and info['peakMiB']>0 and info['newFrames']>0,'GPU receipt')
        link.step='encode';send(stage,95);stop_if_needed()
        raw,metadata=encode(path,board,cfg,font)
        link.step='return';stop_if_needed();send(stage,98)
        elapsed=math.ceil(time.monotonic()-start)
        require(0<elapsed<=spec['seconds'],'time limit')
        metadata.update({k:info[k] for k in ('device','newFrames','reused','blender','peakMiB')})
        metadata.update(digest=spec['digest'],attempt=attempt,stage=stage,elapsed=elapsed,
                        seconds=math.ceil(time.monotonic()-start_stage))
        link.put(stage,raw)
        link.put(stage+'-ok',metadata)
        print('已上传加密文件',stage,metadata['frames'],'frames',metadata['bytes'],'bytes',elapsed,'s',flush=True)
        if stage=='preview' and spec['master']:
            link.step='approve'
            print('等待私站核对预演，请保持任务页打开',flush=True)
            ack_until=min(deadline-15,time.monotonic()+135)
            while time.monotonic()<ack_until:
                stop_if_needed()
                ack=link.get('master-go')
                if ack:
                    accepted=json.loads(ack)
                    require(accepted['preview']==metadata['sha256'] and accepted['digest']==spec['digest'] and
                            accepted['attempt']==spec['masterId'],'preview not authorised')
                    break
                time.sleep(3)
            else:raise TimeoutError('私站尚未确认预演，已停止。')
    print('SEND_OK · GPU 程序已退出。请到私站确认回传，并在控制台手动关机。',flush=True)
