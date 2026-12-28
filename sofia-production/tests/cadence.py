"""Offline, hardware-independent contract checks for the two output profiles."""
import json, sys, tempfile, subprocess, os
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'renderer'))
from timeline import profile,project,position_shot,sequence,cache_scope,slot,sample_indices
from make_film import encode, titles
from preview_frames import picks,name
def make(seq='old obstruct test after',n=71):
    b=dict(scene='royal',version=3,variant='demo-1',fps=24,frames=0,shots=[])
    for j,a in enumerate(seq.split()):
        count=n+2*j
        b['shots'].append(dict(index=j+1,start=b['frames'],frames=count,action=a,caption='演示镜头'+str(j+1),move='hold',view='wide'))
        b['frames']+=count
    return b
b=make()
for fmt in ('preview','master'):
    p=profile(fmt,b['frames'])
    out=project(b,p['fps'])
    assert out['frames']==p['frames']==sum(s['frames'] for s in out['shots'])
    frames=list(sequence(b,out))
    assert [f[0] for f in frames]==list(range(out['frames']))
    assert len(list(picks(out)))==4
    for clip in out['shots']:
        first,end=clip['start'],clip['start']+clip['frames']-1
        assert frames[first][2]==0 and frames[end][2]==1
        assert frames[first][1]['index']==frames[end][1]['index']==clip['index']
    assert abs(out['frames']/out['fps']-b['frames']/24)<=1/24+.00001
    assert position_shot(b,3)['held'] and not position_shot(b,2)['reset']
    assert position_shot(make('test old obstruct convert test'),0)['reset']
    assert len(list(sample_indices(make('old obstruct remove install test after'))))==24
    d=make(); d['shots'][2]['delay']=24
    changed=list(sequence(d,project(d,p['fps'])))
    assert {s['index'] for (_,s,t),(_,_,u) in zip(changed,frames) if t!=u}=={3}
    p.update(offer=dict(backend='OPTIX',card='synthetic',program='a'),assetDigest='r1')
    orig=cache_scope(b,p,'5.1.2')
    e=make();e['shots'][0]['caption']='另一种说法'
    assert orig==cache_scope(e,p,'5.1.2') and titles(e)!=titles(b)
    for key,value in [('assetDigest','new'),('width',728),('samples',23)]:
        assert orig!=cache_scope(b,dict(p,**{key:value}),'5.1.2')
    assert slot(orig,'a')!=slot(orig,'b')
    if '--encode' in sys.argv:
        # Local synthetic frame fixture. No scene, live account or GPU used.
        mini=make('old test after',9)
        out=project(mini,p['fps'])
        with tempfile.TemporaryDirectory() as tmp:
            folder=Path(tmp);frames=folder/'frames';frames.mkdir()
            (folder/'manifest.json').write_text(json.dumps(dict(p,blender='fixture')))
            subprocess.run(['ffmpeg','-v','error','-f','lavfi','-i','color=c=0x888888:s=%dx%d'%(p['width'],p['height']),'-frames:v','1','-threads','1',str(frames/name(0))],check=True)
            for i in range(1,out['frames']):os.link(frames/name(0),frames/name(i))
            result=encode(folder,out)
            assert result['width']==p['width']
    print('PASS',fmt,'cadence and timing','+ verified H.264 encode' if '--encode' in sys.argv else '')
for mutate in ('fps','frames'):
    try:project(dict(b,**{mutate:0}),12)
    except ValueError:pass
    else:raise AssertionError('discontinuous timeline')
