"""One 24 fps edit decision list, projected to an output cadence at shot boundaries."""
from __future__ import annotations
import hashlib, json, math
from pathlib import Path
SERIES={'royal','cale','fayven','nini','noah'}
ROOT=Path(__file__).parent
def render_program():
    h=hashlib.sha256()
    for name in ('scene.py','atelier.py','animate.py','timeline.py','gpu_check.py','make_film.py','asset_files.py','library_scene.py','fit-index.json'):
        p=ROOT/name
        if not p.is_file():raise RuntimeError('private scene implementation is missing')
        h.update(name.encode());h.update(p.read_bytes())
    return h.hexdigest()
def profile(stage,n):
    if not isinstance(n,int) or not 1<=n<=1036:raise ValueError('invalid duration')
    if stage=='preview':return dict(stage=stage,width=270,height=480,fps=12,frames=(n+1)//2,samples=4)
    if stage=='master':return dict(stage=stage,width=540,height=960,fps=24,frames=n,samples=10)
    raise ValueError('unsupported render stage')
def project(board,fps):
    if board['fps']!=24 or fps not in (12,24):raise ValueError('bad cadence')
    step=24//fps;timeline=[];end=0
    for j,s in enumerate(board['shots']):
        if end!=s['start'] or s['index']!=j+1 or s['frames']<3:raise ValueError('discontinuous board')
        begin=(end+step-1)//step
        end+=s['frames']
        frames=(end+step-1)//step-begin
        timeline.append(dict(s,start=begin,frames=frames))
    if end!=board['frames']:raise ValueError('wrong duration')
    return dict(board,fps=fps,frames=(end+step-1)//step,shots=timeline)
def position_shot(board,index):
    # The opening flashback returns to its start before showing the old layout.
    # In the comparison hold the final chair position right through the closing cut.
    shots=board['shots'];s=shots[index].copy()
    if board['scene']=='royal':
        s['reset']=s['action']=='test' and index+1<len(shots) and shots[index+1]['action']!='after'
        s['held']=s['action']=='after' and index>0 and shots[index-1]['action']=='test'
    return s
def clock(s,i,output_frames):
    t=i/(output_frames-1)
    delay=s.get('delay',0)
    if delay:t=max(0.,t*(s['frames']-1)-delay)/(s['frames']-1-delay)
    return t
def sequence(board,output):
    # Preserve the exact resting poses even when a cut falls on an odd 24 fps frame.
    for j,clip in enumerate(output['shots']):
        incoming=position_shot(board,j)
        s={k:v for k,v in incoming.items() if k!='delay'}
        for i in range(clip['frames']):
            yield clip['start']+i,s,clock(incoming,i,clip['frames'])
def cache_scope(board,production,blender):
    device=production['offer']
    key=(board['scene'],board.get('variant'),production.get('assetDigest'),
         blender,device['program'],device['backend'],device['card'],production['stage'],
         production['samples'],production['width'],production['height'],production['fps'])
    return hashlib.sha256(json.dumps(key,separators=(',',':')).encode()).hexdigest()
def slot(scope,pose):
    return hashlib.sha256((scope+'\0'+pose).encode()).hexdigest()
def sample_indices(board):
    for s in board['shots']:
        for t in [0,.5,.74,1]:
            yield s,s['start']+round(t*(s['frames']-1)),t
