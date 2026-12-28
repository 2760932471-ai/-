"""Trusted CLI for a single v4r1 shot list. Never execute imported auto-scripts."""
import hashlib, json, os, sys, time
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))

def check(board,folder):
    from gpu_check import visible_device_mib,active_gpu_mib,gpu
    import library_scene
    import scene as art
    from timeline import render_program
    if len(board['shots'])<2 or board['version']!=4:raise RuntimeError('invalid storyboard')
    baseline=visible_device_mib()
    library_scene.build(board)
    card=gpu(art.bpy)
    if '4090' not in card['card'] or card['backend']!='OPTIX':raise RuntimeError('Expected 4090 and OptiX')
    art.SC.cycles.denoiser='OPTIX'
    art.SC.cycles.use_denoising=True
    start=time.monotonic();peak=0;digests=[]
    for i in range(24):
        index=i*len(board['shots'])//24
        s=board['shots'][index]
        t=(i*len(board['shots'])%24)/24
        library_scene.pose(s,t)
        f=folder/'sample.png'
        if art.SC.cycles.device!='GPU':raise RuntimeError('GPU required')
        art.render_frame(f,270,4)
        raw=f.read_bytes()
        if raw[:8]!=b'\x89PNG\r\n\x1a\n' or len(raw)<4096:raise ValueError('benchmark image failed')
        digests.append(hashlib.sha256(raw).digest())
        if i in (0,12,23):peak=max(peak,active_gpu_mib(baseline))
        (folder/'progress').write_text(str(round((i+1)*100/24)))
    if peak<1:raise RuntimeError('GPU memory use not verified')
    record=dict(**card,blender=art.bpy.app.version_string,program=render_program(),samples=24,peakMiB=peak,
                sampleSha=hashlib.sha256(b''.join(digests)).hexdigest(),probeMs=max(1,round(1000*(time.monotonic()-start))))
    (folder/'benchmark.json').write_text(json.dumps(record))

if __name__=='__main__':
    mode,where=sys.argv[sys.argv.index('--')+1:]
    path=Path(where).resolve(strict=True)
    if mode=='benchmark':
        check(json.loads((path/'board.json').read_bytes()),path)
    elif mode in ('preview','master'):
        from animate import animate
        animate(path)
    else:
        raise ValueError('unknown stage')
