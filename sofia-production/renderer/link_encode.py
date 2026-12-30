"""Offline H.264 assembly and inspection of Blender PNGs. No model or sound calls."""
import hashlib, math
from pathlib import Path
from fractions import Fraction
from make_film import caption_text, video_rate_limits
from timeline import project

def encode(folder,board,cfg,fontfile):
    import av
    from PIL import Image, ImageDraw, ImageFont
    output=project(board,cfg['fps'])
    width,height=cfg['width'],cfg['height']
    rate=cfg['fps']
    total=output['frames']
    # Lay out at the final title-safe area. Only the approved copy is burned in.
    def font(px):
        return ImageFont.truetype(str(fontfile),max(10,round(px*width/540)),index=2 if 'NotoSansCJK' in str(fontfile) else 0)
    def overlay(shot):
        layer=Image.new('RGBA',(width,height))
        draw=ImageDraw.Draw(layer)
        for i in range(int(.66*height),height):
            a=int(max(0,min(169,(i/height-.66)*625)))
            draw.line((0,i,width,i),fill=(6,11,19,a))
        text=caption_text(shot).split(r'\N')
        if not 1<=len(text)<=2:raise ValueError('caption length')
        scale=6 if width==270 else 10
        size=34
        while max(draw.textlength(v,font=font(size)) for v in text)>.885*width and size>21:size-=1
        if max(draw.textlength(v,font=font(size)) for v in text)>.90*width:raise ValueError('subtitle overflow')
        for j,part in enumerate(reversed(text)):
            draw.text((width//2,round(height*(.86-.047*j))),part,font=font(size),anchor='mm',
                      fill='#ffffff',stroke_width=1 if width<500 else 2,stroke_fill=(20,24,32,205))
        note=str(shot['index']).zfill(2)+'   空间设计  /  示意'
        draw.text((scale*3,round(.07*height)),note,font=font(18),anchor='lm',fill='#ffffff',
                  stroke_width=1,stroke_fill=(23,29,36,133))
        return layer
    movie=folder/'out.mp4'
    with av.open(str(movie),mode='w',options={'movflags':'+faststart'}) as mp4:
        stream=mp4.add_stream('libx264',rate=rate)
        stream.width=width;stream.height=height;stream.pix_fmt='yuv420p'
        stream.thread_count=4
        maximum,buffer=video_rate_limits(total,rate,16*1024**2)
        stream.options={'crf':'17','preset':'fast','g':str(2*rate),
                        'x264-params':f'vbv-maxrate={maximum}:vbv-bufsize={buffer}'}
        for s in output['shots']:
            layer=overlay(s)
            for i in range(s['start'],s['start']+s['frames']):
                with Image.open(folder/'frames'/f'f{i:05d}.png') as raw:
                    if raw.size!=(width,height):raise RuntimeError('wrong frame size')
                    image=raw.convert('RGBA')
                # Check the raw render before overlaying any text.
                if i==s['start']+s['frames']//2:
                    gray=image.convert('L').resize((48,80))
                    lo,hi=gray.getextrema()
                    if hi-lo<12 or lo>248 or hi<20:raise RuntimeError('blank frame')
                image.alpha_composite(layer)
                frame=av.VideoFrame.from_image(image.convert('RGB'))
                frame.pts=i;frame.time_base=Fraction(1,rate)
                for packet in stream.encode(frame):mp4.mux(packet)
        for packet in stream.encode():mp4.mux(packet)
    with av.open(str(movie)) as mp4:
        stream=mp4.streams.video[0]
        if (len(mp4.streams)!=1 or stream.codec_context.name!='h264' or stream.average_rate!=rate or
            (stream.width,stream.height)!=(width,height) or stream.frames!=total or
            abs(float(stream.duration*stream.time_base)-total/rate)>.001):
            raise RuntimeError('movie header mismatch')
        got=0
        for i,frame in enumerate(mp4.decode(stream)):
            if frame.pts*frame.time_base!=Fraction(i,rate):raise RuntimeError('movie clock mismatch')
            got+=1
        if got!=total:raise RuntimeError('decode mismatch')
    raw=movie.read_bytes()
    if not 12000<=len(raw)<=16*1024**2 or raw[4:8]!=b'ftyp':
        raise RuntimeError('check output size')
    return raw,dict(sha256=hashlib.sha256(raw).hexdigest(),bytes=len(raw),width=width,height=height,
                    frames=total,fps=rate,decoded=got)
