"""Finish an approved independent take with its real narration. No generated speech here.

The rendering, delivery and audio checks are separate so an interrupted encoder
can be replaced without paying for a new script, a new voice or another render.
"""
from __future__ import annotations
import argparse
from dataclasses import dataclass
import json
import math
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from run_checks import approved_run, hash_bytes
from delivery import (check, check_images, check_sources, cues_for, finish_report,
                      speech_plan, read, write)

RATE=48000


def tool(exe,*args,pipe=None):
    run=subprocess.run([exe,"-hide_banner","-loglevel","error",*map(str,args)],
                       input=pipe,stdout=subprocess.PIPE,stderr=subprocess.PIPE,check=False)
    if run.returncode:
        raise RuntimeError(run.stderr.decode(errors="replace")[-1000:])
    return run.stdout


def video_probe(path):
    return json.loads(tool("ffprobe","-show_streams","-show_format","-of","json",path))


def decoded(path):
    raw=tool("ffmpeg","-i",path,"-map","0:a:0","-ar",RATE,"-ac",1,"-f","f32le","-")
    a=np.frombuffer(raw,dtype="<f4")
    check(len(a)>0 and np.isfinite(a).all(),"Audio not usable")
    return a


def rms_db(x):
    return round(10*math.log10(max(1e-15,float(np.mean(x*x,dtype=np.float64)))),2)


def check_loudness(pcm,cues,fps):
    db=[]
    for c in cues:
        start=c["start"]*RATE//fps
        end=(c["start"]+c["frames"])*RATE//fps
        audio=pcm[start:end]
        level=rms_db(audio) if audio.size else -150
        check(level>=-43 and level<=-5,f"Silent or clipped cue at frame {c['start']}")
        db.append(level)
    return db


def fit_voice(wav,board,cues,anchors=None):
    # Optional human-reviewed pause boundaries (seconds) split an existing
    # reading, never alter or synthesize words. Do not force speed changes
    # when total length already matches the approved speech plan.
    audio=decoded(wav)
    fps=board["fps"]
    duration=board["frames"]/fps
    samples=round(duration*RATE)
    if anchors is None:
        check(abs(len(audio)-samples)<=RATE*.201,"Review narration timing before fitting")
        if samples<len(audio):
            check(rms_db(audio[samples:])<-44,"Speech is audible after the last frame")
        ret=np.zeros(samples,dtype="<f4")
        ret[:min(samples,len(audio))]=audio[:samples]
        return ret
    check(len(anchors)==len(cues)+1 and all(isinstance(t,(float,int)) and math.isfinite(t) for t in anchors),
          "Supply one pause boundary per spoken cue plus start and end")
    boundaries=[round(RATE*t) for t in anchors]
    check(boundaries[0]==0 and abs(boundaries[-1]-len(audio))<=RATE*.02,"Anchors must keep all speech")
    boundaries[-1]=len(audio)
    ret=np.zeros(samples,dtype="<f4")
    for k,c in enumerate(cues):
        a,b=boundaries[k:k+2]
        check(a<b,"Pause order")
        if k:
            check(rms_db(audio[a-288:a+288])<-34,"Editing outside a pause")
        segment=audio[a:b]
        start=round(c["start"]*RATE/fps)
        n=round(c["frames"]*RATE/fps)
        # Remove only sustained quiet from the two edges. Leave at least
        # 90 ms before and 150 ms after any non-quiet sample.
        loud=np.nonzero(np.abs(segment)>.006)[0]
        check(len(loud)>RATE*.008,"Empty cue")
        cut=segment[max(0,loud[0]-4320):min(len(segment),loud[-1]+7200)]
        if len(cut)>n:
            speed=len(cut)/n*1.016
            check(speed<=1.17,"Narration too long for natural phrasing")
            stream=tool("ffmpeg","-ar",RATE,"-ac",1,"-f","f32le","-i","-",
                        "-af",f"atempo={speed:.6f}","-f","f32le","-",pipe=cut.tobytes())
            cut=np.frombuffer(stream,dtype="<f4")
        check(len(cut)<=n,"Voice segment still too long")
        lead=min(round(.21*RATE),round((n-len(cut))*.41))
        ret[start+lead:start+lead+len(cut)]=cut
    return ret


def text_balance(text,font,limit):
    # Choose a natural, balanced two-line split, keeping opening and closing
    # punctuation attached. The display retains every character.
    width=font.getlength
    if width(text)<=limit:
        return [text]
    choices=[]
    for j in range(1,len(text)):
        l,r=text[:j],text[j:]
        if l[-1] in "（《「“【" or r[0] in "。，？！；：、）】》”」.,?!":
            continue
        wl,wr=width(l),width(r)
        if max(wl,wr)>limit:
            continue
        cost=abs(wl-wr)+(.29*limit if l[-1] not in "。，？！、；：" else 0)
        choices.append((cost,[l,r]))
    return min(choices,key=lambda pair:pair[0])[1] if choices else None


@dataclass(frozen=True)
class TypeSet:
    font:Path
    regular:Path
    index:int=2

    def make(self,width,caption):
        for pt in range(round(width*.052),round(width*.036)-1,-1):
            font=ImageFont.truetype(str(self.font),pt,index=self.index)
            lines=text_balance(caption,font,width*.865)
            if lines:
                return font,lines
        raise ValueError("Caption does not fit the approved reading area")


def caption_layer(caption,w,h,typography,chapter=None,examples=0):
    # A new transparent vector/text layer only. The source is the unedited
    # Blender sequence. Composite it and the voice in the delivery encoder.
    font,lines=typography.make(w,caption)
    dy=round(font.size*1.38)
    baseline=round(h*.824)-dy*(len(lines)-1)
    fade=Image.new("RGBA",(1,h))
    for y in range(h):
        q=min(1,max(0,(y-(baseline-dy*2.45))/(dy*3.18)))
        opacity=round(149*q*q*(3-2*q))
        fade.putpixel((0,y),(17,15,14,opacity))
    base=fade.resize((w,h))
    letters=Image.new("RGBA",(w,h))
    shadow=Image.new("RGBA",(w,h))
    ink=ImageDraw.Draw(letters)
    shade=ImageDraw.Draw(shadow)
    for k,s in enumerate(lines):
        y=baseline+k*dy
        shade.text((w//2,y+round(w*.003)),s,fill=(0,0,0,162),anchor="mm",font=font)
        ink.text((w//2,y),s,font=font,fill=(255,254,249,255),anchor="mm",
                 stroke_width=max(1,round(w*.00135)),stroke_fill=(31,23,15,66))
    # Derive chapter labels from the take itself. Only use negative
    # space which the active subject leaves clear for the entire cut.
    hint=ImageFont.truetype(str(typography.regular),max(10,round(w*.033)),index=typography.index)
    x=round(w*.067)
    y=round(h*.067)
    t=f"三维示意 · 仅对比片中 {examples} 款" if examples>1 else "三维示意"
    if chapter:
        index,total,name,room=chapter
        indicator=f"{index:02}  /  {total:02}"
        show=bool(name and room>.2)
        depth=round(h*(.242 if show else .127))
        band=Image.new('RGBA',(1,depth))
        for k in range(depth):
            q=1-min(1,max(0,(k/depth-.29)/.71))
            band.putpixel((0,k),(18,26,23,round(149*q*q*(3-2*q))))
        base.alpha_composite(band.resize((w,depth)))
        ink.text((w-x,y),indicator,font=hint,anchor="rm",fill=(255,255,249,244))
        if show:
            for fsize in range(round(w*.074),round(w*.042)-1,-1):
                big=ImageFont.truetype(str(typography.font),fsize,index=typography.index)
                if big.getlength(name)<w-2*x:
                    shade.text((x,round(h*.134)),name,font=big,fill=(23,29,26,112),anchor="lm")
                    ink.text((x,round(h*.132)),name,font=big,fill=(255,254,248,255),anchor="lm")
                    break
        track=round(h*.867)
        space=round(w*.009)
        each=(w-2*x-space*(total-1))/total
        for i in range(total):
            begin=x+round(i*(each+space))
            ink.rounded_rectangle((begin,track,begin+round(each),track+max(1,round(w*.003))),
                   radius=2,fill=(154,235,211,255) if i==index-1 else (246,249,242,112))
    line=round(w*.039)
    ink.line((x,y,x+line,y),fill=(155,235,211,255),width=max(2,round(w*.006)))
    dx=x+line+round(w*.022)
    ink.text((dx,y),t,font=hint,anchor="lm",fill=(255,254,248,249))
    shade.text((dx,y+1),t,font=hint,anchor="lm",fill=(26,21,15,140))
    return Image.alpha_composite(Image.alpha_composite(base,shadow.filter(ImageFilter.GaussianBlur(w*.005))),letters)


def front_guides(lines,w,h):
    """Trim steep terminal side faces equally throughout a shot.
    Interior corners and raw projection receipts are never modified.
    Keep in sync with the in-browser frontGuides.
    """
    if not lines:
        return []
    n=len(lines[0])
    if not n or any(len(line)!=n for line in lines):
        return [[] for _ in lines]
    limit=(n-1)//10
    def trim(reverse):
        cut=0
        def steep(line,i,slope,minimum):
            x,y=line[n-1-i if reverse else i]
            a,b=line[n-i if reverse else i-1]
            return (y-b)*h>max(minimum,abs(x-a)*w*slope)
        for line in lines:
            for i in range(1,limit+1):
                if steep(line,i,4,h*.01):
                    cut=max(cut,i)
        if cut:
            for i in range(cut+1,limit+1):
                if not any(steep(line,i,2,0) for line in lines):
                    break
                cut=i
        return cut
    left,right=trim(False),trim(True)
    return [line[left:n-right] for line in lines] if left or right else lines


def edge_prefix(points,part,w,h):
    """Reveal by pixel distance, including long steep segments."""
    if part<=0 or len(points)<2:
        return []
    if part>=1:
        return points
    lengths=[math.hypot((a-x)*w,(b-y)*h) for (x,y),(a,b) in zip(points,points[1:])]
    left=sum(lengths)*part
    if not left:
        return []
    for i,length in enumerate(lengths):
        if length>0 and left<=length:
            (x,y),(a,b)=points[i],points[i+1]
            t=left/length
            return [*points[:i+1],(x+(a-x)*t,y+(b-y)*t)]
        left-=length
    return points


def edge_layer(cover,line,phase):
    # Projected vertices arrive in camera coordinates. The cue reveals
    # their near boundary without bending, retiming or replacing the image.
    w,h=cover.size
    scale=3
    width=w*scale
    height=h*scale
    p=min(1,max(0,(phase-.055)/.63))
    prefix=edge_prefix(line,p*p*(3-2*p),w,h)
    if len(prefix)<2:
        return cover
    points=[(round(x*width),round(y*height)) for x,y in prefix]
    margin=round(width*.025)
    x0=max(0,min(a for a,b in points)//scale-margin//scale)
    x1=min(w,max(a for a,b in points)//scale+margin//scale)
    y0=max(0,min(b for a,b in points)//scale-margin//scale)
    y1=min(h,max(b for a,b in points)//scale+margin//scale)
    points=[(a-x0*scale,b-y0*scale) for a,b in points]
    field=Image.new("RGBA",((x1-x0)*scale,(y1-y0)*scale))
    draw=ImageDraw.Draw(field)
    for color,stroke,r in [((255,251,238,247),.0105,.015),((12,106,89,255),.0058,.0105)]:
        draw.line(points,fill=color,width=max(2,round(width*stroke)),joint="curve")
        radius=max(1,round(width*r))
        for x,y in [points[0],points[-1]]:
            draw.ellipse((x-radius,y-radius,x+radius,y+radius),fill=color)
    layer=cover.copy()
    layer.alpha_composite(field.resize((x1-x0,y1-y0),Image.Resampling.LANCZOS),(x0,y0))
    return layer


def subtitles(folder,cues,w,h,types,data=None,frame_folder=None):
    folder.mkdir()
    evidence={}
    shots=[]
    if data and frame_folder:
        shots=data["board"]["shots"]
        evidence={r["frame"]:r for r in map(json.loads,(frame_folder/"frames.jsonl").read_text().splitlines())}
    # A marker must stay in bounds throughout its shot. A clipped
    # projection in any frame suppresses the guide for the whole shot.
    guided=set()
    fronts={}
    for shot in shots:
        indices=range(shot["start"],shot["start"]+shot["frames"])
        lines=front_guides([evidence[n].get("contour",[]) for n in indices],w,h)
        if all(lines):
            guided.add(shot["index"])
            fronts.update(zip(indices,lines))
    # Limit shape observations to the examples actually shown. A single
    # unscreened model in a shot does not count as a second comparison.
    examples=len({s["cast"][0]["id"] for s in shots if s["index"] in guided and len(s.get("cast",[]))==1})
    copies={}
    for c in cues:
        start=c["start"]
        last=None
        for n in range(start,start+c["frames"]):
            row=evidence.get(n,{})
            shot=shots[row["shot"]-1] if row else None
            key=(start,row.get("shot"))
            if key!=last:
                chapter=None
                if shot:
                    idx=shot["index"]
                    room=min(evidence[i]["focus"][1] for i in range(shot["start"],shot["start"]+shot["frames"]))
                    label=shot.get("subject","")
                    if len(label)>15 or label.startswith("MAKE-"):
                        label=""
                    chapter=(idx,len(shots),label,room)
                cover=caption_layer(c["text"],w,h,types,chapter,
                                    examples if row.get("shot") in guided else 0)
                last=key
            line=fronts.get(n)
            phase=0 if not shot else (n-shot["start"])/max(1,shot["frames"]-1)
            identity=key+(json.dumps(line),min(.71,phase) if line else 0)
            path=folder/f"{n:05d}.png"
            if identity in copies:
                os.link(copies[identity],path)
            else:
                layer=edge_layer(cover,line,phase) if line else cover
                layer.save(path,compress_level=2)
                copies[identity]=path


def encode(frames,folder,pcm,output,board):
    fps=board["fps"]
    total=board["frames"]/fps
    raw=folder/"speech.pcm"
    raw.write_bytes(pcm.astype("<f4").tobytes())
    vf="[0:v]format=rgb24[image];[image][1:v]overlay=format=rgb:shortest=1,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p[film]"
    af="[2:a]highpass=f=60,loudnorm=I=-16:LRA=9:TP=-1.8,aresample=48000,apad[audio]"
    tool("ffmpeg","-nostdin","-filter_complex_threads",2,"-threads",2,"-framerate",fps,
         "-i",frames/"%05d.png","-framerate",fps,"-threads",2,"-i",folder/"text/%05d.png",
         "-f","f32le","-ar",RATE,"-ac",1,"-i",raw,"-filter_complex",vf+";"+af,
         "-map","[film]","-map","[audio]","-t",f"{total:.8f}","-map_metadata","-1",
         "-c:v","libx264","-preset","medium","-threads",4,"-crf",16,"-g",fps*2,"-pix_fmt","yuv420p",
         "-colorspace","bt709","-color_primaries","bt709","-color_trc","bt709",
         "-c:a","aac","-b:a","144k","-ar",RATE,"-metadata:s:a:0","language=zho",
         "-movflags","+faststart",output)


def inspect_mp4(mp4,board,cues):
    # Probe the file that the viewer receives, not the source audio object.
    info=video_probe(mp4)
    check(len(info["streams"])==2,"Unexpected extra tracks")
    video,audio=info["streams"]
    fps=board["fps"]
    total=board["frames"]/fps
    check(video["codec_name"]=="h264" and video["pix_fmt"]=="yuv420p" and audio["codec_name"]=="aac"
          and video["avg_frame_rate"]==f"{fps}/1" and int(video["nb_frames"])==board["frames"] and
          video["width"]*16==video["height"]*9 and int(audio["sample_rate"])==RATE,"Wrong delivery format")
    for stream in (video,audio):
        check(abs(float(stream["start_time"]))<.025 and abs(float(stream["duration"])-total)<.045,
              "Audio and video duration mismatch")
    tool("ffmpeg","-xerror","-threads",3,"-i",mp4,"-map","0","-f","null","-")
    payload=mp4.read_bytes()
    check(len(payload)<=120*1024*1024 and 0<payload.index(b"moov")<payload.index(b"mdat"),"Review streaming format")
    pcm=decoded(mp4)
    levels=check_loudness(pcm,cues,fps)
    shots=check_loudness(pcm,board["shots"],fps)
    check(float(np.max(np.abs(pcm)))<1,"Clipping in delivered track")
    check(-31<rms_db(pcm)<-9,"Overall audio level")
    return (dict(frames=board["frames"],fps=fps,bytes=len(payload),sha256=hash_bytes(payload),
                 width=video["width"],height=video["height"],video="H.264",audio="AAC",
                 duration=float(info["format"]["duration"])),
            dict(verified=True,sampleRate=RATE,rms=rms_db(pcm),cueRms=levels,shotRms=shots,
                 peak=float(round(np.max(np.abs(pcm)).item(),4)),duration=float(audio["duration"])))


def stills(frames,out,board):
    f=[frames/f"{s['start']+s['frames']//2:05d}.png" for s in board["shots"]]
    tool("ffmpeg","-i",f[0],"-c:v","libwebp","-quality",88,"-frames:v",1,out/"poster.webp")
    cmd=[]
    for file in f:
        cmd.extend(["-i",file])
    args=[f"[{i}:v]crop=iw:iw,scale=200:200:flags=lanczos,setsar=1[v{i}]" for i in range(len(f))]
    row="".join(f"[v{i}]" for i in range(len(f)))+("hstack=inputs="+str(len(f))+"," if len(f)>1 else "")
    args.append(row+"pad=1200:200:0:0:color=black[out]")
    tool("ffmpeg","-filter_complex_threads",2,*cmd,"-filter_complex",";".join(args),"-map","[out]",
         "-frames:v",1,"-c:v","libwebp","-quality",90,out/"chapters.webp")


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("run",type=Path)
    parser.add_argument("--speech-plan",type=Path,help="check the two calls and print timed lines, then stop")
    for name in ("frames","voice","output","pauses","reference","review"):
        parser.add_argument("--"+name,type=Path)
    parser.add_argument("--provider")
    parser.add_argument("--font",type=Path,default=Path("/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc"))
    parser.add_argument("--regular",type=Path,default=Path("/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc"))
    parser.add_argument("--font-index",type=int,default=2)
    a=parser.parse_args()
    os.umask(0o077)
    root=a.run.resolve()
    board,data,run=approved_run(root)
    check_sources(root,data,run)
    if a.speech_plan:
        check(not a.speech_plan.exists(),"Keep existing timing")
        write(a.speech_plan,speech_plan(board,data))
        return
    check(a.frames and a.voice and a.output and a.provider and a.voice.is_file(),"Supply the approved take, voice and provider")
    check(not a.output.exists(),"Keep prior editions and export to a new folder")
    render=check_images(a.frames,root,board,data)
    cues=cues_for(board,data)
    pcm=fit_voice(a.voice,board,cues,read(a.pauses) if a.pauses else None)
    check_loudness(pcm,cues,board["fps"])
    types=TypeSet(a.font,a.regular,a.font_index)
    a.output.parent.mkdir(parents=True,exist_ok=True)
    with TemporaryDirectory(dir=a.output.parent) as temp:
        folder=Path(temp)
        delivery=folder/"result"
        delivery.mkdir()
        subtitles(folder/"text",cues,render["width"],round(render["width"]*16/9),types,data,a.frames)
        movie=delivery/"film.mp4"
        encode(a.frames,folder,pcm,movie,board)
        clip,voice=inspect_mp4(movie,board,cues)
        voice.update(provider=a.provider,source=hash_bytes(a.voice.read_bytes()),
                     aligned="pauses" if a.pauses else "approved timing")
        stills(a.frames,delivery,board)
        finish_report(delivery,root,board,data,run,render,clip,voice,a.reference,read(a.review) if a.review else None)
        delivery.rename(a.output)
        print(json.dumps({"clip":clip,"voice":voice},ensure_ascii=False))


if __name__=="__main__":
    main()
