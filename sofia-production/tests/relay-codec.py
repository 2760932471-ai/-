"""Exercise the offline deliverable codec with pattern video only. No GPU or model."""
from pathlib import Path
import json,os,subprocess,sys,hashlib
from tempfile import TemporaryDirectory
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'renderer'))
from timeline import profile
from link_encode import encode

board={'fps':24,'frames':552,'shots':[]}
start=0
for i,frames in enumerate([96,120,120,120,96]):
    board['shots'].append(dict(start=start,index=i+1,caption='动作核对区间，第'+str(i+1)+'段用于编码测试',frames=frames))
    start+=frames
out=Path(sys.argv[1]);font=Path(sys.argv[2])
out.mkdir(exist_ok=True,parents=True)
for stage in ['preview','master']:
    with TemporaryDirectory(dir=out) as tmp:
        p=Path(tmp)
        cfg=profile(stage,start)
        (p/'frames').mkdir()
        size=f"{cfg['width']}x{cfg['height']}"
        subprocess.run(['ffmpeg','-v','error','-f','lavfi','-i','testsrc2=s='+size+':rate=12','-threads','1',
                        '-frames:v','10','-start_number','0',str(p/'frames/f%05d.png')],check=True)
        for n in range(10,cfg['frames']):
            os.link(p/'frames'/f'f{n%10:05d}.png',p/'frames'/f'f{n:05d}.png')
        raw,metadata=encode(p,board,cfg,font)
        assert metadata['sha256']==hashlib.sha256(raw).hexdigest()
        (out/(stage+'.mp4')).write_bytes(raw)
        (out/(stage+'.json')).write_text(json.dumps(metadata))
        print(stage,metadata['frames'],metadata['bytes'],metadata['decoded'],'H264 PASS',flush=True)
