"""Make private, additive R1 study variants. Never writes to the R1 archive.
Use with the matching Blender/bpy and an already verified local asset library.
Metres are composition estimates, not dimensions of a purchased product.
"""
from pathlib import Path
from math import pi,cos,sin
import json,hashlib
import bpy
import scene as a
from scene import empty,shape,box,cyl,uv,lathe,tube,loop
from library_scene import import_model
from asset_files import pin

ROOT=Path(__file__).resolve().parents[1]
def band(name,centre,profile,material):
    # Counter-clockwise corner arcs and a separate inner contour. The bowl
    # is actually recessed and has an opening, rim, base and rounded sides.
    vs=[];fs=[];segments=10;step=4*(segments+1)
    for i,(w,d,r,z) in enumerate(profile):
        for j,(sx,sy) in enumerate([(1,1),(-1,1),(-1,-1),(1,-1)]):
            for k in range(segments+1):
                alpha=pi*(j+k/segments)/2
                vs.append((sx*(w/2-r)+r*cos(alpha),sy*(d/2-r)+r*sin(alpha),z))
        if i:
            for j in range(step):
                p=(i-1)*step+j;q=(i-1)*step+(j+1)%step
                fs.append((p,q,q+step,p+step))
    return shape(name,vs,fs,material,p=centre,smooth=True)

def sink(cx,cy,z):
    def at(x,y,h):return cx+x,cy+y,z+h
    nickel=a.mat('Brushed pewter','a2acaf',.28,.68)
    dark=a.mat('Smoked nickel','374348',.23,.62)
    band('Rolled edge and deep bowl',at(0,0,0),[
        (.635,.445,.050,-.030),(.635,.445,.050,.000),(.633,.443,.049,.003),
        (.630,.440,.047,.004),(.602,.412,.036,.004),(.596,.406,.034,.003),
        (.590,.400,.033,-.002),(.588,.398,.032,-.008),(.580,.390,.034,-.147),
        (.574,.384,.035,-.159),(.562,.372,.039,-.166),(.544,.354,.043,-.169),
        (.518,.328,.046,-.170),(.086,.086,.042,-.176)],nickel)
    cyl('Drain gasket',at(0,0,-.177),.046,.006,a.black,n=48)
    cyl('Drain ring',at(0,0,-.173),.042,.004,a.chrome,n=48)
    cyl('Drain cup',at(0,0,-.170),.034,.004,dark)
    for k in range(14):
        angle=k*pi/7
        box('Basket strainer',at(.023*cos(angle),.023*sin(angle),-.167),(.016,.004,.002),a.silver,.0007,rot=(0,0,angle))
    cyl('Stopper',at(0,0,-.164),.014,.008,a.silver,b=.002)
    # Keep the spout below the original ledge. It swivels forward of it.
    x=.109;y=.275
    cyl('Faucet mount',at(x,y,.006),.039,.014,dark,b=.002)
    cyl('Faucet cartridge',at(x,y,.065),.026,.115,dark,b=.004)
    cyl('Bronze collar',at(x,y,.118),.027,.006,a.cham)
    path=[at(x,y,.113),at(x,y,.165)]
    for i in range(17):
        theta=i*pi/16
        path.append(at(x,y-.103+.103*cos(theta),.176+.103*sin(theta)))
    path.append(at(x,y-.206,.144))
    tube('Gooseneck',path,.013,dark)
    cyl('Aerator',at(x,y-.206,.139),.017,.041,dark,b=.0015)
    cyl('Aerator bezel',at(x,y-.206,.119),.017,.005,a.cham)
    cyl('Lever socket',at(x+.032,y,.082),.019,.034,dark,rot=a.XAX)
    cyl('Lever',at(x+.046,y,.128),.005,.094,a.cham,b=.002)
    # Wash-zone styling is independent of the sink, with a matching pump.
    cyl('Soap vessel',at(-.24,.273,.058),.035,.116,a.glaze,b=.009)
    cyl('Soap pump',at(-.24,.273,.132),.012,.035,a.cham)
    box('Pump tip',at(-.222,.273,.150),(.058,.011,.009),a.black)

def hide(*names):
    for n in names:
        obj=bpy.data.objects.get(n)
        if obj is None:raise RuntimeError('unexpected source mesh '+n)
        bpy.data.objects.remove(obj,do_unlink=True)

def parent_world(o,parent):
    m=o.matrix_world.copy()
    o.parent=parent
    o.matrix_world=m

def kitchen():
    hide('Worktop','Low run','Base drawer.003','Gola.003','Lit ledge')
    cx,cy=-.935,-.003
    # Continuous slab with an actual cut through the worktop.
    slab=box('Honed quartz',(-.3035,.0385,.8435),(2.435,.625,.043),a.warm,0)
    hole=box('Cutout',(cx,cy,.835),(.607,.416,.29),a.warm,.025)
    bpy.context.view_layer.objects.active=slab
    cut=slab.modifiers.new('Fit inset','BOOLEAN');cut.operation='DIFFERENCE';cut.object=hole
    bpy.ops.object.modifier_apply(modifier=cut.name)
    bpy.data.objects.remove(hole,do_unlink=True);a.bevel(slab,.002)
    sink(cx,cy,.865)
    box('Kick space back',(-.3035,.311,.463),(2.435,.038,.716),a.iron)
    box('Under sink unit',(-.61,.032,.342),(1.821,.507,.48),a.iron)
    for x in [-1.51,.301,.905]:
        box('Base stile',(x,.032,.460),(.014,.507,.710),a.iron)
    box('Lower front',(.610,-.236,.344),(.60,.031,.462),a.iron,.004)
    box('Gola grip',(.610,-.258,.532),(.588,.01,.014),a.cham)
    runner=empty('Travel through runner')
    box('Cutlery drawer face',(.610,-.236,.70),(.600,.031,.232),a.iron,.005,runner)
    box('Drawer handle',(.610,-.258,.769),(.588,.010,.013),a.cham,.002,runner)
    box('Drawer bottom',(.610,.011,.607),(.552,.461,.018),a.horiz,.003,runner)
    for x in [.341,.879]:
        box('Oak cheek',(x,.011,.675),(.016,.460,.135),a.oak,.002,runner)
        box('Slider',(x,.011,.64),(.023,.447,.019),a.mid,.003,runner)
    box('Drawer back',(.610,.234,.675),(.551,.017,.135),a.oak,.002,runner)
    for x in [.604,.704,.812]:box('Divider',(x,.014,.653),(.008,.435,.082),a.oak,.002,runner)
    for i in range(4):
        lathe('Stacked plates',(.477,-.044,.617+i*.017),[(.0001,.001),(.073,.002),(.102,.017),(.114,.027),(.113,.031),(.101,.026),(.067,.008),(.0001,.008)],a.white,runner)
    for x in [.632,.669,.733,.77]:
        box('Flatware handle',(x,-.071,.625),(.012,.171,.006),a.silver,.003,runner)
        uv('Silver spoon',(x,.038,.628),(.016,.029,.004),a.silver,runner)
    for x in [.83,.843,.856]:
        cyl('Chopstick',(x,-.057,.626),.004,.231,a.oak,runner,rot=a.YAX,n=10)

def cold():
    hide('Refrigerator')
    liner=a.mat('Ceramic liner','d3dedf',.34,.12)
    box('Lower freezer', (0,.039,.335),(.902,.658,.670),a.iron,.015)
    box('Chill panel',(0,.338,1.265),(.902,.059,1.207),a.iron,.009)
    box('Liner back',(0,.301,1.265),(.84,.025,1.145),liner)
    for z in [.693,1.846]:
        box('Chill box',(0,.021,z),(.90,.582,.045),a.iron,.009)
        box('Liner',(0,.025,z+(.025 if z<1 else -.025)),(.824,.529,.010),liner)
    for sign in [-1,1]:
        box('Door jamb',(sign*.431,.032,1.268),(.040,.577,1.144),a.iron,.008)
        box('Insulation',(sign*.407,.025,1.270),(.012,.536,1.1),liner)
        box('Cool lighting',(sign*.395,-.06,1.28),(.010,.022,1.025),a.led)
    for z in [.916,1.218,1.507]:
        box('Shelf',(0,.074,z),(.8,.42,.014),liner,.002)
        box('Shelf band',(0,-.138,z),(.798,.01,.023),a.mid)
    for x in [-.31,-.22,-.13]:
        lathe('Cool drink',(x,-.029,1.225),[(.0001,0),(.037,0),(.038,.14),(.016,.181),(.014,.213),(.0001,.215)],a.glaze,n=24)
        cyl('Bottle cap',(x,-.029,1.445),.016,.013,a.cham,n=16)
        cyl('Paper sleeve',(x,-.029,1.303),.0385,.065,a.silk,n=24)
    for x,z in [(-.19,1.514),(.18,.923),(.17,1.225)]:
        lathe('Serving bowl',(x,-.001,z),[(.0001,0),(.067,0),(.117,.05),(.132,.102),(.126,.101),(.115,.058),(.060,.01),(.0001,.01)],a.white,n=26)
        for j in range(4):
            theta=j*pi/2+.5
            uv('Produce',(x+.063*cos(theta),.063*sin(theta),z+.097),(.046,.046,.05),[a.green,a.moss,a.russet][j%3])
    for x in [-.2,.2]:
        box('Produce bin',(x,.049,.804),(.37,.437,.156),a.celadon,.014)
        box('Bin front',(x,-.175,.847),(.32,.019,.014),a.mid)
    for sign,names in [(-1,['French door','Recess pull','Readout','Screen']),(1,['French door.001','Recess pull.001'])]:
        hinge=empty('Left hinge' if sign<0 else 'Right hinge',(sign*.443,-.309,0))
        bpy.context.view_layer.update()
        for name in names:parent_world(bpy.data.objects[name],hinge)
        o=box('Insulated door',(sign*.211,-.247,1.27),(.40,.028,1.122),liner,.012)
        bpy.context.view_layer.update()
        parent_world(o,hinge)
        for z in [1.016,1.523]:
            o=box('Catch shelf',(sign*.211,-.207,z),(.357,.067,.081),a.warm,.006)
            bpy.context.view_layer.update()
            parent_world(o,hinge)

def prep():
    hide('Trim','Inlay',*['Bond'+(('.%03d'%i) if i else '') for i in range(4)],*['Stopper'+(('.%03d'%i) if i else '') for i in range(4)],
         *['Turned bottle'+(('.%03d'%i) if i else '') for i in range(4)])
    x=-.523
    box('Chopping board',(x,.079,.943),(.66,.406,.042),a.horiz,.015)
    box('Juice groove',(x,.079,.964),(.577,.352,.002),a.oak,.0008)
    for dx in [-.251,.248]:
        box('End grain',(x+dx,.076,.965),(.018,.347,.002),a.cham,.0007)
    for i in range(3):
        uv('Plum tomato',(x-.14+i*.060,.142+.022*(i%2),1.002),(.031,.027,.035),a.russet)
        cyl('Tomato stem',(x-.14+i*.060,.142+.022*(i%2),1.038),.006,.01,a.green,n=8)
    for i in range(5):
        cyl('Zucchini',(x+.085+i*.020,.054,.990),.027,.014,a.green,rot=a.XAX,n=20)
    cyl('Vegetable',(x+.042,.054,.993),.031,.066,a.glaze,rot=a.XAX,n=24)

def make(folder):
    book=pin(full=True)
    folder.mkdir(exist_ok=True,parents=True)
    kit={}
    for code,modifier in [('FAYVEN.K01',kitchen),('FAYVEN.I01',prep),('FAYVEN.X02',cold),('SINK.01',None)]:
        a.init();a.finishes()
        if modifier:
            orig=book['by_id'][code]
            import_model(book,dict(id=code,sha=orig['sha'],rig='still'))
            bpy.context.view_layer.update()
            modifier()
        else:sink(0,0,0)
        bpy.context.view_layer.update()
        path=folder/(code+'.glb')
        result=bpy.ops.export_scene.gltf(filepath=str(path),export_format='GLB',export_animations=False,
             export_cameras=False,export_lights=False,export_apply=True,export_yup=True,export_texcoords=False,
             export_extras=False,export_attributes=False,export_image_format='NONE')
        if 'FINISHED' not in result:raise RuntimeError('export problem')
        payload=path.read_bytes()
        kit[code]=dict(sha=hashlib.sha256(payload).hexdigest(),bytes=len(payload))
        if modifier:kit[code]['base']=orig['sha']
        print('FIT',code,len(payload),kit[code]['sha'][:12])
    (ROOT/'renderer/fit-index.json').write_text(json.dumps(kit,indent=2)+'\n')

if __name__=='__main__':make(ROOT/'archive'/'fittings')
