"""Render the private supplementary catalogue stills with Blender 5.1.2.
Usage: run from the private project root with a separate output directory.
"""
from pathlib import Path
import math,json,sys,os,hashlib
import bpy
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view
import scene as a
from asset_files import checked_blob
dir=Path(sys.argv[1]).resolve()
dir.mkdir(exist_ok=True)
book=json.loads(Path('renderer/fit-index.json').read_bytes())
def setup(code,angle,tilt):
    a.init()
    a.finishes()
    path=Path('archive/fittings')/(code+'.glb')
    checked_blob(path.read_bytes(),book[code]['sha'])
    assert 'FINISHED' in bpy.ops.import_scene.gltf(filepath=str(path.resolve()),import_shading='NORMALS')
    meshes=[m for m in bpy.data.objects if m.type=='MESH']
    def limits():
        bpy.context.view_layer.update()
        points=[o.matrix_world@Vector(p) for o in meshes for p in o.bound_box]
        mn=Vector(min(v[i] for v in points) for i in range(3));mx=Vector(max(v[i] for v in points) for i in range(3))
        return points,mn,mx
    _,lower,upper=limits()
    dims=upper-lower
    if code=='FAYVEN.X02':
        for sign,name in [(-1,'Left hinge'),(1,'Right hinge')]:
            ob=bpy.data.objects[name]
            ob.rotation_mode='XYZ';ob.rotation_euler.z=math.radians(sign*97)
    if code=='FAYVEN.K01':
        bpy.data.objects['Travel through runner'].location.y-=.406
    points,mn,mx=limits()
    sc=a.SC
    sc.view_settings.exposure=-.28
    sc.world.node_tree.nodes['Background'].inputs[1].default_value=.52
    wall=a.mat('Satin ivory','d9d1c4',.81)
    stone=a.mat('Studio mineral surface','d2c6b7',.62)
    s=max(dims)
    a.box('Base plane',(0,0,mn.z-.02),(s*30,s*30,.04),stone,0)
    a.box('Back plane',(0,.8*s,2*s),(s*30,.03,8*s),wall,0)
    aim=(mn+mx)*.5
    def pt(x,y,z):return aim+Vector((x*s,y*s,z*s))
    a.light_area('Soft key',pt(-1.2,-1,1.75),aim,s*s*94,(1,.94,.89),1.28*s,1.7*s)
    a.light_area('Side strip',pt(1.05,.45,.85),aim,s*s*88,(.86,.91,1),.65*s,1.3*s)
    a.light_area('Front fill',pt(.72,-1.6,.84),aim,s*s*35,(1.,1.,1.),.83*s,1.2*s)
    a.light_area('Top rim',pt(-.22,.35,1.2),aim,s*s*44,(1,.90,.77),.9*s,.3*s)
    if code=='SINK.01':
        a.light_area('Faucet reflection',pt(-.73,-.79,.15),aim,s*s*9,(.94,.98,1.),.085*s,.91*s)
    if code=='SINK.01':
        # Show the separate accessory on a worktop with an actual opening.
        quartz=a.mat('Exhibit slab','ab9b87',.36,.12)
        slab=a.box('Display cutout',(0,.048,-.023),(1.85,.688,.046),quartz,0)
        hole=a.box('Template',(0,0,0),(.607,.416,.29),a.warm,.025)
        bpy.context.view_layer.objects.active=slab
        cut=slab.modifiers.new('Fit inset','BOOLEAN');cut.operation='DIFFERENCE';cut.object=hole
        bpy.ops.object.modifier_apply(modifier=cut.name)
        bpy.data.objects.remove(hole,do_unlink=True);a.bevel(slab,.002)
        rift=a.mat('Walnut sample','6e4e35',.34)
        # Keep the volume underneath the bowl hollow. Only show the front
        # and two side panels on this mounting jig.
        a.box('Cabinet front',(0,-.261,-.115),(1.79,.019,.136),rift,.003)
        for side in (-1,1):
            a.box('Side panel',(.883*side,.051,-.115),(.018,.605,.136),rift,.002)
        a.box('Backsplash',(0,.41,.214),(1.87,.036,.445),quartz,.002)
        a.box('Lip',(0,.390,.014),(1.84,.008,.027),a.cham,.001)
        aim.z+=.03
    cam=bpy.data.cameras.new('Product prime');cam.lens=73;cam.sensor_fit='HORIZONTAL';cam.sensor_width=36
    o=bpy.data.objects.new('Product',cam);sc.collection.objects.link(o);sc.camera=o
    sc.render.image_settings.file_format='JPEG';sc.render.image_settings.quality=92
    sc.render.resolution_x=800;sc.render.resolution_y=650
    sc.cycles.samples=18
    sc.cycles.adaptive_threshold=.045
    sc.cycles.use_denoising=True
    A=math.radians(angle);B=math.radians(tilt)
    direction=Vector((math.sin(A)*math.cos(B),-math.cos(A)*math.cos(B),math.sin(B)))
    o.rotation_euler=(-direction).to_track_quat('-Z','Y').to_euler()
    distance=s*3
    for k in range(5):
        o.location=aim+direction*distance
        bpy.context.view_layer.update()
        vs=[world_to_camera_view(sc,o,v) for v in points]
        l,r,b,t=min(v.x for v in vs),max(v.x for v in vs),min(v.y for v in vs),max(v.y for v in vs)
        aim+=o.matrix_world.to_quaternion()@Vector((((l+r)/2-.5)*36/73*distance,((b+t)/2-.5)*36/73*distance*650/800,0))
        distance*=max((r-l)/.84,(t-b)/.845)
    sc.render.filepath=str(dir/(code+'.jpg'))
    assert 'FINISHED' in bpy.ops.render.render(write_still=True)
    data=dict(dims=[round(v,5) for v in dims],pieces=len(meshes),sha=hashlib.sha256((dir/(code+'.jpg')).read_bytes()).hexdigest())
    (dir/(code+'.json')).write_text(json.dumps(data))
    print('PRESENT',code,data,flush=True)
for code,k in [('SINK.01',(-30,39)),('FAYVEN.K01',(23,22)),('FAYVEN.X02',(-11,11)),('FAYVEN.I01',(29,30))]:
    if len(sys.argv)==2 or code in sys.argv[2:]:setup(code,*k)
