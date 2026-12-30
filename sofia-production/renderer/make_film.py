"""Encode a proof-checked board from native Blender Cycles renders. Silent MP4."""
from pathlib import Path
import sys, os, textwrap, shutil, json, subprocess, time, re
BASE=Path(__file__).resolve().parent
def asstime(frame,fps):
    cs=round(100*frame/fps);h,cs=divmod(cs,360000);m,cs=divmod(cs,6000);s,cs=divmod(cs,100)
    return f'{h}:{m:02d}:{s:02d}.{cs:02d}'
def caption_text(s):
    c=s['caption'].strip()
    assert not any(k in c for k in '<>{}\\\r\n')
    if len(c)<=16:return c
    choices=[i+1 for i,char in enumerate(c[:-1]) if char in '，、？。！；：' and min(i+1,len(c)-i-1)>=4]
    cut=min(choices,key=lambda j:abs(j-len(c)/2)) if choices else (len(c)+1)//2
    return c[:cut]+r'\N'+c[cut:]
def titles(board):
    lines=[r"""[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
ScaledBorderAndShadow: yes
WrapStyle: 2
YCbCr Matrix: TV.709
[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Text,Noto Sans CJK SC,75,&H00F6FBFF,&H00FFFFFF,&H40202421,&H700E100D,-1,0,0,0,100,100,1.2,0,1,1.8,2.1,2,36,36,196,1
Style: Index,Noto Sans CJK SC,40,&H00DDFFFF,&H00FFFFFF,&H550C1D13,&H800C1D13,-1,0,0,0,100,100,2,0,1,0,0,7,0,0,0,1
Style: Plate,Arial,36,&H28211B12,&H00000000,&Hff000000,&Hff000000,0,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1
[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text"""]
    def add(style,text,i,j,layer=1):
        lines.append(f'Dialogue: {layer},{asstime(i,board["fps"])},{asstime(j,board["fps"])},{style},,0,0,0,,{text}')
    scene={'library':'空间设计  /  示意','coffee':'餐边柜  /  咖啡角','wardrobe':'衣柜  /  抽屉分格','royal':'皇家  /  餐厨通道','cale':'卡乐  /  梳妆抽屉','fayven':'高柜  /  双门联动','nini':'首饰  /  中岛取放','noah':'诺亚  /  咖啡台面'}[board['scene']]
    add('Plate',r'{\pos(52,82)\p1\1c&H241C13&\1a&H42&}m 0 0 l 417 0 417 68 0 68',0,board['frames'],0)
    add('Plate',r'{\pos(52,82)\p1\1c&H9FCFE3&\1a&H00&}m 0 0 l 7 0 7 68 0 68',0,board['frames'],1)
    for s in board['shots']:
        i=s['start'];j=i+s['frames'];c=caption_text(s)
        add('Index',r'{\pos(78,95)}'+str(s['index']).zfill(2)+'   '+scene,i,j,2)
        # Lower title-safe area. No brand, price, or performance claim is added.
        add('Text',r'{\fad(75,85)}'+c,i,j)
    return '\n'.join(lines)+'\n'
def video_rate_limits(frames, fps, ceiling):
    """Cap CRF bursts within the return envelope, including the initial VBV."""
    if frames < 1 or fps < 1 or ceiling < 1024**2:
        raise ValueError('invalid media budget')
    # Reserve 5% for muxing and rate-control variation, and allow a
    # two-second burst inside the budget. x264 uses decimal kilobits.
    kbps = int(ceiling * 8 * 0.95 / (frames / fps + 2) / 1000)
    return kbps, 2 * kbps

def encode(folder,board):
    (folder/'caption.ass').write_text(titles(board))
    ass='ass=caption.ass'
    total=board['frames'];fps=board['fps']
    # Soft bottom gradient is burned into a native camera render for legibility.
    vf="[0:v]format=yuv420p[frames];[1:v]format=yuva420p,geq=lum='16':cb='128':cr='128':a='max(0,min(170,(Y/H-0.686)*690))'[shade];[frames][shade]overlay=0:0:shortest=1,"+ass+',format=yuv420p[out]'
    manifest=json.loads((folder/'manifest.json').read_text())
    w,h=manifest['width'],manifest['height']
    maximum,buffer=video_rate_limits(total,fps,24*1024**2)
    cmd=['ffmpeg','-loglevel','error','-nostdin','-y','-framerate',str(fps),'-i','frames/f%05d.png','-f','lavfi','-i',f'color=c=black:s={w}x{h}:r={fps}','-filter_complex',vf,'-map','[out]','-frames:v',str(total),'-an','-c:v','libx264','-crf','16','-maxrate',f'{maximum}k','-bufsize',f'{buffer}k','-threads','4','-preset','medium','-pix_fmt','yuv420p','-movflags','+faststart','-metadata','title=Sofia | Spatial study','master.mp4']
    subprocess.run(cmd,cwd=folder,check=True)
    disk=json.loads(subprocess.check_output(['ffprobe','-v','error','-select_streams','v:0','-show_entries','stream=codec_name,width,height,nb_frames,r_frame_rate,duration','-of','json','master.mp4'],cwd=folder))['streams'][0]
    if disk['codec_name']!='h264' or (disk['width'],disk['height'])!=(w,h) or disk['r_frame_rate']!=f'{fps}/1' or int(disk['nb_frames'])!=total or abs(float(disk['duration'])-total/fps)>.001:raise ValueError('wrong encoded metadata')
    return {k:manifest[k] for k in ('blender','width','height')}
def main(folder):
    start=time.monotonic()
    board=json.loads((folder/'board.json').read_text())
    assert board['frames']==sum(x['frames'] for x in board['shots']) and board['fps']==24
    from timeline import project
    settings=json.loads((folder/'production.json').read_bytes())
    # Only the trusted node selects sys.executable, never the job.
    subprocess.run([sys.executable,'-B','-u',str(BASE/'animate.py'),str(folder)],cwd=folder,check=True)
    manifest=json.loads((folder/'manifest.json').read_bytes())
    (folder/'progress').write_text('94')
    output=project(board,settings['fps'])
    result=encode(folder,output)
    result.update({key:manifest[key] for key in ['newFrames','reused','device','peakMiB']})
    result.update({'fps':output['fps'],'frames':output['frames'],'attempt':settings['attempt'],'seconds':max(1,round(time.monotonic()-start))})
    (folder/'result.json').write_text(json.dumps(result))
    print('verified delivery',result,flush=True)
if __name__=='__main__':main(Path(sys.argv[1]).resolve())
