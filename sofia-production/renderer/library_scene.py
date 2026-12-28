"""V4 R1 GLB stage. The same marks and poses drive the private web preview."""
import math
from pathlib import Path
from tempfile import TemporaryDirectory
import bpy
from mathutils import Vector
import scene as art
from asset_files import pin,member,validate_cast

def blend(t):
    u=max(0,min(1,t))
    return u*u*u*(10+u*(6*u-15))

def amount(item,s,t):
    a,b=item['from'],item['to']
    if item['id']!=s['actor']:
        return a
    if s['pose']=='cycle':
        return a+(1-a)*blend((t-.045)/.37)-blend((t-.58)/.37)
    return a+(b-a)*blend((t-.10)/.72)

def import_model(book,item):
    code=item['id']
    blob=member(book,item)
    before=set(bpy.data.objects)
    # Only load self-contained, pinned geometry. No path is supplied by a plan.
    with TemporaryDirectory(prefix='v4-shot-') as local:
        file=Path(local)/'member.glb'
        file.write_bytes(blob)
        if 'FINISHED' not in bpy.ops.import_scene.gltf(filepath=str(file),import_shading='NORMALS'):
            raise RuntimeError('could not read '+code)
    parts=list(set(bpy.data.objects)-before)
    bpy.context.view_layer.update()
    vertices=[o.matrix_world@Vector(p) for o in parts if o.type=='MESH' for p in o.bound_box]
    if not vertices:raise ValueError('empty model '+code)
    lo=Vector(min(v[i] for v in vertices) for i in range(3))
    hi=Vector(max(v[i] for v in vertices) for i in range(3))
    if any(not math.isfinite(a) or a<=.001 or a>9 for a in hi-lo):raise ValueError('invalid dimensions')
    offset=(lo+hi)*.5
    offset.z=lo.z
    root=art.empty('Shot / '+code)
    root['model_id']=code
    root['asset_sha256']=item['sha']
    for ob in parts:
        if not ob.parent:
            ob.parent=root
            ob.location-=offset
    children={'doors':['Left hinge','Right hinge'],'drawer':['Travel through runner']}.get(item['rig'],[])
    joints=[]
    for base in children:
        group=[ob for ob in parts if ob.name==base or ob.name.startswith(base+'.')]
        if len(group)!=1 or not group[0].children:raise ValueError('missing joint '+base)
        joint=group[0];joint.rotation_mode='XYZ'
        joints.append((joint,joint.location.copy(),joint.rotation_euler.copy()))
    return dict(root=root,parts=parts,joints=joints,size=hi-lo,visible=None)

def stage():
    # A quiet, full-height product studio. A broad side light and a tighter
    # grazing light keep the fronts, handles and wall returns legible.
    art.SC.view_settings.exposure=-.10
    art.SC.world.node_tree.nodes['Background'].inputs[1].default_value=.46
    floor=art.mat('Honed concrete','d1c3b0',.53)
    plaster=art.mat('Chalk plaster','e4ded5',.83)
    timber=art.mat('Oak band','927058',.52)
    inlay=art.mat('Recess','98795d',.68)
    art.box('Floor',(0,0,-.061),(80,80,.12),floor,0)
    art.box('Gallery wall',(0,2.39,6.1),(52,.18,12.3),plaster,0)
    art.box('Shadow line',(0,2.28,.021),(40,.06,.052),inlay,.001)
    for x in (-3.08,3.08):
        art.box('Wall reveal',(x,2.21,5),(.77,.18,10),timber,.012)
        for k in range(12):
            art.box('Battens',(x-.33+k*.06,2.086,5),(.045,.082,10),timber,.005)
    art.light_area('North glazing',(-3.5,-2.9,4.6),(0,0,1.16),520,(1,.924,.84),3.2,4.3)
    art.light_area('Fill bounce',(3.8,-2.35,3.6),(0,-.2,.95),300,(.85,.90,1.),2.1,3.75)
    art.light_area('Cove',(0,1.48,4.3),(0,1.56,1),164,(1,.80,.62),5.7,.48)
    art.light_area('Front softbox',(.12,-4.5,2.24),(0,0,.8),127,(1,.98,.97),2.55,1.8)
    d=bpy.data.lights.new('Window sun','SUN')
    d.energy=1.05;d.angle=math.radians(6);d.color=(1.,.93,.81)
    sun=bpy.data.objects.new('Warm daylight',d)
    art.SC.collection.objects.link(sun)
    sun.rotation_euler=Vector((.9,.68,-.96)).to_track_quat('-Z','Y').to_euler()
    d=bpy.data.cameras.new('Continuity prime')
    d.sensor_fit='VERTICAL';d.sensor_height=36;d.clip_start=.003;d.clip_end=130
    art.camera=bpy.data.objects.new('Shot camera',d)
    art.SC.collection.objects.link(art.camera);art.SC.camera=art.camera
    return plaster

# Motion cues are real geometry. Two distinguishable space reservations show
# where the cook would have to give way to an open drawer, without people.
TRAIL=[(-1.55,.986),(-1.085,.812),(-.41,.76),(-.48,1.054),(.207,.838),(.64,.91),(.731,1.096)]
def guides():
    ink=art.mat('Walking route','fff7e8',.45,0,0,1.4)
    teal=art.mat('Cook','167772',.29,.05,.1,.22)
    gold=art.mat('Second place','d78232',.31,.04,.08,.20)
    dashes=[]
    for (x,y),(u,v) in zip(TRAIL,TRAIL[1:]):
        count=max(1,int(math.hypot(u-x,v-y)/.128))
        for i in range(count):
            t=(i+.5)/count
            dashes.append(art.box('Dash',(x+(u-x)*t,-y-(v-y)*t,.006),(.080,.022,.004),ink,.002,rot=(0,0,-math.atan2(v-y,u-x))))
    marks=[]
    for color in [teal,gold]:
        p=art.empty('Position')
        art.cyl('Target',(0,0,.013),.18,.012,color,p,b=.002,n=56)
        art.loop('Target edge',(0,0,.020),.16,.009,ink,p)
        art.cyl('Dot',(0,0,.023),.037,.008,ink,p,b=.001,n=24)
        art.loop('Clearance',(0,0,.013),.237,.009,color,p)
        marks.append(p)
    return dashes,marks

def trace(s,t):
    if not route:return None
    path=s['camera'].get('path')
    dashes,(first,second)=route
    for o in dashes:o.hide_render=not path
    for o in first.children:o.hide_render=not path
    for o in second.children:o.hide_render=path!='share'
    if not path:return None
    stop=path=='share' and s['action']=='drawer'
    u=blend((t-.07)/.80)*(len(TRAIL)-1)
    if stop:u=4+blend(t)*1.64
    i=min(int(u),len(TRAIL)-2);r=u-i
    (x,y),(a,b)=TRAIL[i:i+2]
    first.location=(x+(a-x)*r,-y-(b-y)*r,0)
    second.location=(1.191,-.983,0)
    return [path,round(u,7)]

def build(board):
    global library,route,mount_wall
    book=pin()
    validate_cast(board,book)
    art.init()
    plaster=stage()
    if any(c.get('fit') for s in board['shots'] for c in s['cast']):
        for o in list(bpy.data.objects):
            if o.name.startswith(('Gallery wall','Bat','Shadow line','Wall reveal')):
                o.location.y-=1.836
    library={}
    mount_wall=None
    if any(c.get('mount') for s in board['shots'] for c in s['cast']):
        grey=art.mat('Limestone studio','73818a',.76)
        mount_wall=art.box('Studio mount',(0,0,5.95),(30,.056,12),grey,0)
    route=guides() if any(s["camera"].get("path") for s in board["shots"]) else None
    for s in board['shots']:
        for item in s['cast']:
            code=item['id']
            if code in library:continue
            obj=import_model(book,item)
            library[code]=obj
            w,d,h=obj['size']
            obj['base']=art.box('Plinth / '+code,(0,0,-3),(max(w+.14,.36),max(d+.14,.32),.735),plaster,.009)
            obj['base'].hide_render=True
    pose(board['shots'][0],0)
    return library

def pose(s,t):
    active={v['id']:v for v in s['cast']}
    if mount_wall:
        backs=[library[c]['size'].y*.5-item['at'][1]/1000 for c,item in active.items() if item.get('mount')=='wall']
        isolated=all(c.get('mount') for c in active.values())
        art.SC.view_settings.exposure=-1.02 if isolated else -.10
        mount_wall.hide_render=not (backs or isolated)
        if backs:mount_wall.location.y=max(backs)+.0276
        elif isolated:mount_wall.location.y=max(library[k]['size'].y*.5-v['at'][1]/1000 for k,v in active.items())+.31
    for code,model in library.items():
        if (code in active)!=model['visible']:
            model['visible']=code in active
            for ob in model['parts']:ob.hide_render=not model['visible']
            if not model['visible']:model['base'].hide_render=True
        if code not in active:continue
        item=active[code]
        x,y,z=[v/1000 for v in item['at']]
        ob=model['root']
        ob.location=(x,-y,z)
        ob.rotation_euler.z=math.radians(item['turn'])
        model['base'].hide_render=not item['pedestal']
        if item['pedestal']:model['base'].location=(x,-y,.3675)
        u=amount(item,s,t)
        if item['rig']=='doors':
            for i,(hinge,_,rest) in enumerate(model['joints']):
                hinge.rotation_euler.z=rest.z+(-1 if i==0 else 1)*math.radians(110)*u
        if item['rig']=='drawer':
            joint,loc,_=model['joints'][0]
            joint.location.y=loc.y-.425*u
        if item['rig']=='chair':ob.location.y-=.40*u
        if item['rig']=='tray':ob.location.z+=.187*u
    mark=s['camera']
    x,y,z=(i/1000 for i in mark['look'])
    phase=blend(t)
    if 'end' in mark:
        u=blend((t-(.37 if s['action']=='doors' else .14))/(.55 if s['action']=='doors' else .73))
        x,y,z=[a*(1-u)+b*u/1000 for a,b in zip((x,y,z),mark['end'])]
    target=Vector((x,-y,z))
    track=trace(s,t)
    azimuth=math.radians(mark['azimuth']+((phase-.5)*10 if s['move']=='slide' else 0))
    pitch=math.radians(mark['pitch'])
    distance=mark['span']*.001*mark['lens']/36*(1.05-.105*phase if s['move']=='push' else 1)
    direction=Vector((math.sin(azimuth)*math.cos(pitch),-math.cos(azimuth)*math.cos(pitch),math.sin(pitch)))
    cam=art.camera
    cam.location=target+direction*distance
    cam.data.lens=mark['lens']
    cam.rotation_euler=(-direction).to_track_quat('-Z','Y').to_euler()
    return [s['cast'],s['camera'],s['action'],track,[round(amount(item,s,t),7) for item in s['cast']]]
