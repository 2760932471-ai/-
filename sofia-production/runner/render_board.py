"""CPU delivery for isolated, verified runs. Render only the signed-off actors.

Input: runner folder, a new frame folder and an approved shot list.
The station importer validates GLB content and interprets every camera and rig.
No arbitrary scene, image, Python expression or asset URL enters this path.
"""
from __future__ import annotations
import argparse
import json
import math
import re
import os
from pathlib import Path
import sys
import subprocess
import time

import bpy
import numpy as np
from mathutils import Vector


from run_checks import approved_run, digest, hash_bytes


def finish_surfaces(actors,finishes):
    # Fine surface detail only. Keep imported base colors, dimensions,
    # moving hierarchies, attachment points and silhouettes intact.
    done=set()
    for code,bundle in actors.items():
        for ob in bundle["parts"]:
            if ob.type!="MESH":
                continue
            if len(ob.data.polygons)<100:
                edge=ob.modifiers.new("Edge highlight","BEVEL")
                edge.width=min(.0035,min(ob.dimensions)*.055)
                edge.segments=3
                edge.limit_method='ANGLE'
                edge.harden_normals=True
            for m in ob.data.materials:
                if not m or m in done or not m.node_tree:
                    continue
                done.add(m)
                nodes=m.node_tree.nodes
                link=m.node_tree.links.new
                b=next((x for x in nodes if x.type=="BSDF_PRINCIPLED"),None)
                if not b or b.inputs["Normal"].is_linked or b.inputs["Metallic"].default_value>.28:
                    continue
                rough=b.inputs["Roughness"].default_value
                props=[*b.inputs["Base Color"].default_value[:3],
                       b.inputs["Metallic"].default_value,rough]
                soft=any(k and all(abs(x-y)<1.e-5 for x,y in zip(k,props))
                         for k in finishes.get(code,()))
                if soft:
                    b.inputs["Metallic"].default_value=0
                    b.inputs["Roughness"].default_value=rough=.83
                    b.inputs["Specular IOR Level"].default_value=.28
                if rough<.41 or b.inputs["Transmission Weight"].default_value>.12:
                    continue
                coord=nodes.new("ShaderNodeTexCoord")
                grain=nodes.new("ShaderNodeTexNoise")
                grain.inputs["Scale"].default_value=218 if rough>.64 else 134
                grain.inputs["Detail"].default_value=1.45
                grain.inputs["Roughness"].default_value=.61
                node=nodes.new('ShaderNodeBump')
                node.inputs['Strength'].default_value=.29 if rough>.64 else .085
                node.inputs['Distance'].default_value=.00056
                link(coord.outputs["Object"],grain.inputs["Vector"])
                link(grain.outputs['Fac'],node.inputs['Height'])
                link(node.outputs['Normal'],b.inputs['Normal'])
                if soft:
                    # Mixed light and dark fibres, retaining the original hue.
                    ramp=nodes.new("ShaderNodeValToRGB")
                    for i,(level,coefficient) in enumerate(((.28,.65),(.72,1.12))):
                        stop=ramp.color_ramp.elements[i]
                        stop.position=level
                        stop.color=(*[v*coefficient for v in props[:3]],1)
                    link(grain.outputs["Fac"],ramp.inputs["Fac"])
                    link(ramp.outputs["Color"],b.inputs["Base Color"])
                    node.inputs["Distance"].default_value=.00085
                if rough>.64:
                    b.inputs["Sheen Weight"].default_value=.22
                    b.inputs["Sheen Roughness"].default_value=.48


def studio(board, art, stage, files, finishes):
    book=files.pin(full=True)
    files.validate_cast(board,book)
    art.init()
    sc=art.SC
    sc.cycles.device="CPU"
    sc.cycles.max_bounces=3
    sc.cycles.diffuse_bounces=2
    sc.cycles.glossy_bounces=2
    sc.cycles.use_adaptive_sampling=False
    sc.cycles.use_animated_seed=False
    sc.view_settings.exposure=-1.62
    bg=sc.world.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value=(.85,.92,1,1)
    bg.inputs["Strength"].default_value=.46
    camera=bpy.data.cameras.new("Approved view")
    camera.sensor_fit="VERTICAL"
    camera.sensor_height=36
    camera.clip_start=.003
    camera.clip_end=180
    sc.camera=art.camera=bpy.data.objects.new("Product camera",camera)
    sc.collection.objects.link(sc.camera)
    actors={}
    stone=art.varied("Unpolished stone",[(.04,"8c8078"),(.94,"b2a69a")],(.95,1.12,1.1),2.8,.74,.08,.00046,.27)
    stage.library=actors
    stage.mount_wall=None
    stage.route=None
    extents=[]
    for s in board["shots"]:
        for item in s["cast"]:
            key=item["id"]
            if key not in actors:
                result=stage.import_model(book,item)
                w,d,h=result["size"]
                result["base"]=art.box("Support",(0,0,-5),(max(w+.15,.45),max(d+.15,.39),.735),stone,.014)
                result["base"].hide_render=True
                actors[key]=result
            x,y,z=(a*.001 for a in item["at"])
            w,d,h=actors[key]["size"]
            extents.append((x-w*.5,x+w*.5,-y+d*.5,z+h))
    finish_surfaces(actors,finishes)
    # Derive the cyclorama, shadow falloff and the light positions from
    # actual extents. There are no prefurnished rooms or item placements.
    left=min(a[0] for a in extents)
    right=max(a[1] for a in extents)
    back=max(a[2] for a in extents)
    height=max(a[3] for a in extents)
    centre=(left+right)*.5
    size=max(1.35,min(8,max(right-left,height*1.22,back)))
    gap=max(height*.47,.48)
    y=back+gap
    plaster=art.varied("Mineral wash",[(.08,"928679"),(.95,"c6b8a5")],(.6,.52,.9),2.2,.82,.035,.0004,.38)
    art.box("Ground",(centre,0,-.061),(100,100,.12),stone,0)
    wall=art.box("Wall",(centre,y+.071,12),(100,.14,24.08),plaster,0)
    if any(c.get("mount")=="wall" for s in board["shots"] for c in s["cast"]):
        stage.mount_wall=art.box("Attachment",(centre,y,8),(50,.056,16),plaster,.002)
    if any(s["camera"].get("path") for s in board["shots"]):
        stage.route=stage.guides()
    target=(centre,0,max(.22,height*.46))
    power=size*size
    art.light_area("Softbox",(left-size*.63,-size*.68,size*1.13+height*.37),target,
                   power*44,(.91,.96,1),size*.87,size*1.43)
    art.light_area("Sky fill",(right+size*.39,-size*.41,height+.27*size),target,
                   power*9,(.76,.87,1),size*.88,size*.72)
    art.light_area("Rim",(centre+size*.25,back+gap*.65,height+.74*size),target,
                   power*39,(1,.93,.83),size*.92,size*.24)
    sunshine=bpy.data.lights.new("Daylight","SUN")
    sunshine.energy=7.4
    sunshine.angle=math.radians(2.45)
    sunshine.color=(1,.865,.70)
    sun=bpy.data.objects.new("Daylight",sunshine)
    sc.collection.objects.link(sun)
    sun.rotation_euler=Vector((1,.66,-.96)).to_track_quat('-Z','Y').to_euler()
    # Lighting flags stay outside frame. The cast list is the only source
    # of visible subject geometry.
    flag=art.mat("Light control","45433e")
    # Flags are shadow casters. Scale the spread with the measured set
    # width, keeping the main cast in the lit part of the window.
    for offset,thickness in ((-1.05,.57),(-.57,.062),(.44,.09),(1.04,.64)):
        side=left-size*.93
        f=art.box("Flag",(side,(side-centre)*.66+offset*size,size*1.25),
                  (.02,size*thickness,size*4),flag,0)
        f.visible_camera=False
        f.visible_glossy=False
        f.visible_transmission=False
    sc.render.image_settings.compression=15
    return actors


def projection(camera, bundle, cache, aspect):
    """Project real mesh vertices in the live camera, x right and y down.
    This tests cropping, not occlusion or the truth of a spoken claim.
    Only local coordinates are cached. Rig joints and the camera can move.
    """
    bpy.context.view_layer.update()
    view=camera.matrix_world.inverted()
    k=camera.data.lens/camera.data.sensor_height
    axes=[]
    for part in bundle['parts']:
        if part.type!='MESH' or part.hide_render or not part.data.vertices:
            continue
        if part.data not in cache:
            xyz=np.empty(len(part.data.vertices)*3,dtype=np.float32)
            part.data.vertices.foreach_get('co',xyz)
            cache[part.data]=xyz.reshape(-1,3)
        transform=np.asarray(view@part.matrix_world,dtype=np.float64)
        p=cache[part.data]@transform[:3,:3].T+transform[:3,3]
        z=-p[:,2]
        if z.min()<=camera.data.clip_start or z.max()>=camera.data.clip_end:
            raise ValueError("Subject crosses the near or far clipping plane")
        x=.5+p[:,0]*k/aspect/z
        y=.5-p[:,1]*k/z
        axes.append((x.min(),y.min(),x.max(),y.max()))
    if not axes or not np.all(np.isfinite(axes)):
        raise ValueError("Missing or invalid subject in projection check")
    box=[round(float(op(a[i] for a in axes)),6) for i,op in enumerate((min,min,max,max))]
    if max(0,box[0])>=min(1,box[2]) or max(0,box[1])>=min(1,box[3]):
        raise ValueError("Main subject outside frame")
    return box


def contour(camera,bundle,cache,aspect,shot,box):
    """Read the forward edge of a floor projection from the approved mesh.
    Restrict this visual aid to an elevated view of a single static product.
    Do not draw a travel path, dimension, scale or unsupported annotation.
    """
    item=shot['cast'][0]
    if (len(shot['cast'])!=1 or shot.get("motion")!="still" or shot.get("action")!="show" or
        shot.get("view")=="detail" or shot["camera"].get("path") or item["at"][2]!=0 or
        item.get("mount") in ("wall","counter") or item.get("pedestal") or
        shot["camera"]["pitch"]<32 or abs(shot["camera"]["azimuth"])>36 or
        box[0]<.015 or box[2]>.985 or box[3]>.72 or
        not re.search(r"占地|占位|前端|前沿|前缘|前(?:后)?边(?:缘|线)|边线.{0,5}直|深浅|进深|弧线|曲线|直线|弧形|轮廓|向前|靠前|往前|前伸|伸出|一头|两端|拐角|俯视|排成|平面",shot["caption"])):
        return []
    view=np.asarray(camera.matrix_world.inverted(),dtype=float)
    k=camera.data.lens/camera.data.sensor_height
    spans=[]
    for part in bundle["parts"]:
        if part.type!="MESH" or part.hide_render or not part.data.edges:
            continue
        mesh=part.data
        if mesh not in cache:
            return []
        key=("edges",mesh)
        if key not in cache:
            edges=np.empty(2*len(mesh.edges),dtype=np.int32)
            mesh.edges.foreach_get("vertices",edges)
            cache[key]=edges.reshape(-1,2)
        world=np.asarray(part.matrix_world,dtype=float).copy()
        world[2,:]=0
        transform=view@world
        v=cache[mesh]@transform[:3,:3].T+transform[:3,3]
        if np.any(v[:,2]>=0):
            return []
        xy=np.column_stack((.5-k*v[:,0]/v[:,2]/aspect,.5+k*v[:,1]/v[:,2]))
        spans.append(xy[cache[key]])
    if not spans:
        return []
    edge=np.concatenate(spans,axis=0)
    left=edge[:,0,0];right=edge[:,1,0]
    bottom=edge[:,0,1];delta=edge[:,1,1]-bottom
    start=float(min(left.min(),right.min()))
    end=float(max(left.max(),right.max()))
    if not .03<start<end<.97 or end-start<.2:
        return []
    line=[]
    for u in np.linspace(start+.002,end-.002,87):
        hit=(left<u)!=(right<u)
        if not hit.any():
            return []
        t=(u-left[hit])/(right[hit]-left[hit])
        y=float(np.max(bottom[hit]+t*delta[hit]))+.009
        # Two subtitle lines start below .76h. Leave space for the
        # stroke, its end marker and an additional margin.
        if not .13<y<.733:
            return []
        line.append((round(float(u),5),round(y,5)))
    return line


def check_frame(shot,box):
    if shot["view"]=="wide" and (min(box[:2])<0 or max(box[2:])>1):
        raise ValueError("Wide view crops its main subject in shot "+str(shot["index"]))


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("run",type=Path)
    parser.add_argument("output",type=Path)
    parser.add_argument("--width",type=int,default=540)
    parser.add_argument("--samples",type=int,default=6)
    parser.add_argument("--test",action="store_true")
    parser.add_argument("--check-framing",action="store_true")
    parser.add_argument("--from-frame",type=int,default=0)
    parser.add_argument("--to-frame",type=int,default=1000000)
    args=parser.parse_args(sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else None)
    board,state,_=approved_run(args.run)
    sys.path.insert(0,str(args.run.resolve()/"renderer"))
    import scene as art
    import library_scene as stage
    import asset_files as files
    if not (180<=args.width<=1080 and args.width%2==0 and 1<=args.samples<=128):
        raise ValueError("Invalid quality settings")
    start=time.monotonic()
    resolver=Path(__file__).with_name('surfaces.mjs')
    info=[{k:r.get(k) for k in ("id","name","origin","sha")} for r in state.get("workshop",{}).get("rows",[])]
    finishes=json.loads(subprocess.run(["node",str(resolver)],input=json.dumps(info),text=True,
                                     stdout=subprocess.PIPE,timeout=45,check=True).stdout)
    models=studio(board,art,stage,files,finishes)
    state_shots=state["board"]["shots"]
    vertices={}
    aspect=args.width/round(args.width*16/9)
    if args.check_framing:
        for s in board["shots"]:
            boxes=[]
            for n in range(s["frames"]):
                stage.pose(s,n/max(1,s["frames"]-1))
                box=projection(art.camera,models[s["cast"][0]["id"]],vertices,aspect)
                check_frame(s,box)
                boxes.append(box)
            print("PROJECT",s["index"],len(boxes),[round(op(b[i] for b in boxes),4)
                  for i,op in enumerate((min,min,max,max))],flush=True)
        return
    out=args.output.resolve()
    out.mkdir(exist_ok=True,parents=True)
    manifest={"finishes":digest(finishes),"resolver":hash_bytes(resolver.read_bytes()),
              "board":state["digest"],"renderer":hash_bytes(Path(__file__).read_bytes()),
              "engine":bpy.app.version_string,"device":art.SC.cycles.device,
              "denoising":bool(art.SC.cycles.use_denoising),
              "libraries":{n:hash_bytes((args.run/"renderer"/n).read_bytes()) for n in
                           ("scene.py","library_scene.py","asset_files.py")},
              "actors":{k:list(x["size"]) for k,x in models.items()},
              "width":args.width,"samples":args.samples,"test":args.test,"fps":board["fps"]}
    meta=out/"receipt.json"
    if meta.exists() and json.loads(meta.read_text())!=manifest:
        raise ValueError("Refusing to mix different takes")
    meta.write_text(json.dumps(manifest,ensure_ascii=False,indent=2))
    seen={}
    prior={}
    records=out/"frames.jsonl"
    if records.is_file():
        for line in records.read_text().splitlines():
            entry=json.loads(line)
            if entry["frame"] in prior:
                raise ValueError("Duplicate frame in partial run")
            prior[entry["frame"]]=entry
    log=records.open("a")
    for shot in board["shots"]:
        count=shot["frames"]
        for f in ([count//2] if args.test else range(count)):
            n=shot["start"]+f
            if not args.from_frame<=n<args.to_frame:
                continue
            if (args.run/"STOP").exists():
                raise SystemExit("Task stopped")
            state=stage.pose(shot,f/max(count-1,1))
            art.SC.view_settings.exposure=-1.62
            frame=out/f"{n:05d}.png"
            # The station pose contains the camera recipe. It does not
            # contain the interpolated transform for a push or a slide.
            key=digest([state, list(art.camera.location), list(art.camera.rotation_euler),
                        art.camera.data.lens, art.SC.view_settings.exposure])
            ts=time.monotonic()
            box=projection(art.camera,models[shot["cast"][0]["id"]],vertices,aspect)
            check_frame(shot,box)
            spec=state_shots[shot["index"]-1]
            line=contour(art.camera,models[shot["cast"][0]["id"]],vertices,aspect,spec,box)
            if n in prior:
                entry=prior[n]
                if (entry["pose"]!=key or entry["shot"]!=shot["index"] or entry.get("focus")!=box or digest(entry.get("contour",[]))!=digest(line) or
                    frame.is_symlink() or hash_bytes(frame.read_bytes())!=entry["image"]):
                    raise ValueError("Refusing to reuse a changed frame")
                seen[key]=frame
                continue
            if frame.exists() or frame.is_symlink():
                raise ValueError("Unreceipted frame in output folder")
            if key in seen:
                os.link(seen[key],frame)
            else:
                temp=out/f"pending-{n}.png"
                art.render_frame(temp,args.width,args.samples)
                temp.replace(frame)
                seen[key]=frame
            row={"contour":line,"focus":box,"frame":n,"shot":shot["index"],"pose":key,"image":hash_bytes(frame.read_bytes()),
                 "seconds":round(time.monotonic()-ts,3)}
            print(json.dumps(row),file=log,flush=True)
            if args.test or n%12==0:
                print("FRAME",n,shot["index"],len(seen),row["seconds"],round(time.monotonic()-start,1),flush=True)
    log.close()


if __name__=="__main__":
    main()
