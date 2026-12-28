"""Cycles runner, with deterministic hot-frame storage and verified shot ratios."""
import sys, os, time, json, hashlib
from pathlib import Path
import scene as art
from preview_frames import picks
def write_state(path,value):
    t=path.with_suffix('.tmp')
    t.write_text(str(value))
    t.replace(path)
def position(ob):
    return [round(float(a),7) for a in ob.location[:]]+[round(float(a),7) for a in ob.rotation_euler[:]]+[int(ob.hide_render)]
def motion_signature(scene):
    group=[art.camera]+([art.machine,art.oldbase,art.outer,art.inner,art.pivot,art.tray,art.tank] if scene=='coffee' else art.dynamic)
    values=[position(x) for x in group]+[[art.camera.data.lens,art.camera.data.dof.focus_distance,art.camera.data.dof.aperture_fstop,art.camera.data.dof.use_dof]]
    return json.dumps(values,separators=(',',':'))
def apply_pose(scene,shot,t):
    if scene=='library':
        import library_scene
        key=library_scene.pose(shot,t)
        return json.dumps([key,position(art.camera),art.camera.data.lens],separators=(',',':'),sort_keys=True)
    art.pose(scene,shot,t)
    return motion_signature(scene)
def render_order(board,plan):
    # A shot's chosen frame may sit in a hold, including one shared across
    # cuts. Prioritise its actual transform and publish its requested index.
    first={}
    for shot,index,_ in picks(board):
        frame,representative,part,_=plan[index]
        if frame!=index or part['index']!=shot['index']:
            raise ValueError('invalid preview index')
        first.setdefault(representative,[]).append(index)
    for index,aliases in first.items():
        yield plan[index],aliases
    for step in plan:
        if step[0]==step[1] and step[0] not in first:
            yield step,[]
def attach_hold(original,destination):
    if original==destination or (destination.exists() and original.samefile(destination)):return
    partial=destination.with_suffix('.link')
    partial.unlink(missing_ok=True)
    os.link(original,partial)
    partial.replace(destination)
def prepare(board,output,scope):
    from timeline import sequence,slot
    scene=board['scene']
    cache={};plan=[];keys={}
    for order,s,t in sequence(board,output):
        signature=apply_pose(scene,s,t)
        if signature not in cache:
            cache[signature]=order
            keys[order]=slot(scope,signature)
        plan.append((order,cache[signature],s,t))
    return plan,keys

def valid(path,w,h):
    import struct
    if not path.is_file() or path.stat().st_size<4096:return False
    raw=path.read_bytes();sig=path.with_suffix('.sha256')
    return (raw[:8]==b'\x89PNG\r\n\x1a\n' and raw[-8:]==b'IEND\xaeB\x60\x82' and
            struct.unpack_from('>II',raw,16)==(w,h) and sig.is_file() and
            sig.read_text()==hashlib.sha256(raw).hexdigest())
def animate(folder):
    from timeline import render_program,profile,project,cache_scope
    from gpu_check import gpu,active_gpu_mib,visible_device_mib
    baseline=visible_device_mib() if (folder/'dedicated').is_file() else None
    board=json.loads((folder/'board.json').read_bytes())
    p=json.loads((folder/'production.json').read_bytes())
    expected=profile(p['stage'],board['frames'])
    if not all(p.get(k)==v for k,v in expected.items()) or p['offer']['program']!=render_program():raise ValueError('wrong render settings')
    if folder.parent.name!='runs' or folder.name!=p['attempt']:raise ValueError('invalid task path')
    scene=board['scene']
    if scene=='library':
        import library_scene
        library_scene.build(board)
    else:art.build(scene)
    device=gpu(art.bpy,p['offer'])
    if (folder/'dedicated').is_file() and device['backend']=='OPTIX':
        try:
            art.SC.cycles.denoiser='OPTIX'
            art.SC.cycles.use_denoising=True
        except (AttributeError,TypeError):
            pass
    device.update(slot=p['offer']['slot'],program=p['offer']['program'])
    output=project(board,p['fps']);width=p['width'];samples=p['samples']
    engine='.'.join(map(str,art.bpy.app.version))
    art.SC.frame_start=1;art.SC.frame_end=board['frames']
    scope=cache_scope(board,p,engine)
    dest=folder/'frames';dest.mkdir(exist_ok=True)
    shared=folder.parent.parent/'pose-cache'/scope
    shared.mkdir(parents=True,exist_ok=True,mode=0o700)
    plan,keys=prepare(board,output,scope)
    def name(k):return dest/f'f{k:05d}.png'
    unique=list(render_order(output,plan))
    started=time.monotonic();made=0;peak=0
    for j,((idx,ref,s,t),previews) in enumerate(unique):
        slot=shared/(keys[idx]+'.png')
        if not valid(slot,width,p['height']):
            apply_pose(scene,s,t)
            tmp=dest/'working.png'
            if art.SC.cycles.device!='GPU':raise RuntimeError('GPU required')
            art.render_frame(tmp,width,samples)
            if made==0 or not j%20:peak=max(peak,active_gpu_mib(baseline))
            if not peak:raise RuntimeError('GPU use not verified')
            tmp.replace(slot)
            write_state(slot.with_suffix('.sha256'),hashlib.sha256(slot.read_bytes()).hexdigest())
            if not valid(slot,width,p['height']):raise ValueError('damaged frame')
            made+=1
        attach_hold(slot,name(idx))
        for preview in previews:attach_hold(slot,name(preview))
        write_state(folder/'progress',3+int(90*(j+1)/len(unique)))
        if j<10 or j%10==0:print('frame',idx,j+1,'/',len(unique),'elapsed',round(time.monotonic()-started,1),flush=True)
    for idx,ref,s,t in plan:
        if idx!=ref:attach_hold(name(ref),name(idx))
    record=dict(hash=scope,blender=engine,device=device,peakMiB=peak,newFrames=made,reused=output['frames']-made,**expected)
    write_state(folder/'manifest.json',json.dumps(record))
    print('Cycles',engine,'unique poses',len(unique),'output frames',output['frames'],flush=True)
if __name__=='__main__':animate(Path(sys.argv[1]))
