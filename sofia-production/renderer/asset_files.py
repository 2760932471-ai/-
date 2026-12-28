"""Read a pinned member of R1. Incoming jobs never supply a host, file or script."""
from __future__ import annotations
import hashlib
import json
from pathlib import Path
import re
import struct

ROOT = Path(__file__).resolve().parent.parent / 'archive' / 'v4r1'
KEY = re.compile(r'[A-Z]{3,10}\.[A-Z]\d\d')
HEX = re.compile('[0-9a-f]{64}')
RIG = {'FAYVEN.X01':'doors','CALE.W01':'drawer','NINI.P01':'tray'}
FITS = json.loads(Path(__file__).with_name('fit-index.json').read_bytes())
FIT_RIG={'FAYVEN.K01':'drawer','FAYVEN.I01':'still','FAYVEN.X02':'doors'}
SEATS = {'ROYAL.S01','ROYAL.X06','NINI.X09','CALE.X06'}


def require(value, reason):
    if not value:
        raise ValueError(reason)


def pin(root=ROOT, full=False):
    root = Path(root)
    manifest = root/'manifest.json'
    require(not manifest.is_symlink(), 'external manifest')
    raw = json.loads(manifest.read_bytes())
    require(HEX.fullmatch(raw['digest']) and raw['block']==4194304, 'wrong archive')
    index = {row['id']:row for row in raw['rows']}
    require(len(index)==len(raw['rows'])==81, 'incomplete GLB set')
    for code,row in index.items():
        require(KEY.fullmatch(code) and row['file']=='glb/'+code+'.glb', 'bad member')
        entry = raw['media'][row['file']]
        require(entry['sha256']==row['sha'] and HEX.fullmatch(row['sha']), 'bad model seal')
        require(0<=entry['offset']<raw['size'] and 0<entry['bytes']<=16000000 and
                entry['offset']+entry['bytes']<=raw['size'], 'bad model extent')
    if full:
        h = hashlib.sha256()
        for i,part in enumerate(raw['blocks']):
            p=root/f'{i:02d}.bin'
            require(not p.is_symlink(), 'external file')
            buf=p.read_bytes()
            require(len(buf)==part['bytes'] and hashlib.sha256(buf).hexdigest()==part['sha256'], 'block damaged')
            h.update(buf)
        require(h.hexdigest()==raw['digest'], 'archive damaged')
    raw['by_id']=index
    return raw


def member(book, item, root=ROOT):
    if MADE.fullmatch(item['id']):
        require('fit' not in item and item.get('rig')=='still','unexpected rig')
        folder=Path(root).parent/'made'
        path=folder/(item['id']+'.glb')
        require(not folder.is_symlink() and not path.is_symlink() and path.is_file() and
                path.stat().st_size<=1900000,'missing private geometry')
        return checked_shape(path.read_bytes(),item['sha'])
    row=book['by_id'].get(item['id'])
    require(row and row['sha']==item['sha'], 'not in pinned library')
    if 'fit' in item:
        entry=FITS.get(row['id'],{})
        require(row['id'] in FIT_RIG and row['sha']==entry['base'] and item['fit']==entry['sha'],'unapproved variant')
        path=Path(root).parent/'fittings'/(row['id']+'.glb')
        require(not path.is_symlink() and path.is_file() and path.stat().st_size==entry['bytes'],'missing variant')
        return checked_blob(path.read_bytes(),entry['sha'])
    entry=book['media'][row['file']]
    cursor,remaining=entry['offset'],entry['bytes']
    blob=bytearray()
    while remaining:
        i,at=divmod(cursor,book['block'])
        p=Path(root)/f'{i:02d}.bin'
        require(not p.is_symlink(),'external file')
        with p.open('rb') as f:
            f.seek(at)
            b=f.read(min(remaining,book['block']-at))
        require(b,'missing GLB bytes')
        blob.extend(b)
        cursor+=len(b)
        remaining-=len(b)
    return checked_blob(blob,row['sha'])


def checked_blob(blob,digest):
    require(hashlib.sha256(blob).hexdigest()==digest,'model checksum')
    magic,v,n,size,tag=struct.unpack_from('<4sIII4s',blob)
    require(magic==b'glTF' and v==2 and n==len(blob) and tag==b'JSON','invalid GLB')
    doc=json.loads(blob[20:20+size])
    require(doc.get('meshes') and not doc.get('animations') and
            not any('uri' in o for k in ['images','buffers'] for o in doc.get(k,[])), 'non-local GLB')
    return bytes(blob)


def ints(v,limit):
    return isinstance(v,list) and len(v)==3 and all(type(n) is int and abs(n)<=limit for n in v)


def validate_cast(board,book):
    require(board.get('version')==4 and board.get('scene')=='library' and board.get('variant')=='v4r1'
            and board.get('library')==book['digest'], 'wrong library edition')
    last={};editions={}
    for shot in board['shots']:
        require(not shot.get('gap') and isinstance(shot.get('cast'),list) and
                1<=len(shot['cast'])<=3, 'shot needs review')
        mark=shot['camera']
        require(ints(mark['look'],12000) and all(type(mark.get(k)) is int and lo<=mark[k]<=hi
                for k,lo,hi in [('span',50,38000),('lens',32,85),('azimuth',4,30),('pitch',0,78)]),
                'unsafe camera')
        require(not (set(mark)-{'look','span','lens','pitch','azimuth','path','end'}) and
                ('end' not in mark or ints(mark['end'],12000)) and
                ('path' not in mark or (mark['path'] in ['trail','share'] and len(shot['cast'])==3 and
                 all('fit' in o for o in shot['cast']))), 'unknown motion marker')
        actors={}
        for item in shot['cast']:
            require(isinstance(item,dict) and set(item)-{'fit','mount'}=={'id','sha','rig','at','turn','pedestal','from','to'},
                    'unknown placement fields')
            code=item['id']
            ref=book['by_id'].get(code)
            if MADE.fullmatch(code):
                require('fit' not in item and HEX.fullmatch(item['sha']) and item.get('mount') in ('floor','wall','counter'),
                        'invalid private placement')
                binding=(item['sha'],item['mount'])
                require(editions.setdefault(('made',code),binding)==binding,'private edition changed')
                ref={'sha':item['sha']}
            else:
                require('mount' not in item,'unexpected mount')
            rig=RIG.get(code,'chair' if code in SEATS else 'still')
            if 'fit' in item:
                require(code in FIT_RIG and FITS.get(code,{}).get('sha')==item['fit'] and
                        ref and FITS[code]['base']==ref['sha'],'unknown fitted part')
                rig=FIT_RIG[code]
            require(editions.setdefault(code,item.get('fit'))==item.get('fit'),'variant changed between cuts')
            require(ref and code not in actors and item['sha']==ref['sha'] and item['rig']==rig,'incorrect casting')
            require(ints(item['at'],10000) and item['at'][2]>=0 and type(item['turn']) is int and
                    item['turn'] in (0,180) and type(item['pedestal']) is int and item['pedestal'] in (0,735), 'unsupported placement')
            a,b=item['from'],item['to']
            require(type(a) is int and type(b) is int and a in (0,1) and b in (0,1) and
                    last.get(code,a)==a and (rig!='still' or a==b==0),'discontinuous pose')
            actors[code]=rig
            last[code]=b
            require(a==b or shot['actor']==code,'unexpected movement')
        if shot['action']=='show':
            require(shot['pose']=='show' and shot['actor'] is None,'unexpected actor')
        else:
            require(shot['action'] in ('doors','chair','drawer','tray') and
                    actors.get(shot['actor'])==shot['action'] and shot['pose'] in ('open','close','hold','cycle'),
                    'unsupported motion')
            moving=next(x for x in shot['cast'] if x['id']==shot['actor'])
            a,b=moving['from'],moving['to']
            require((shot['pose']=='cycle' and b==0) or (shot['pose']=='open' and (a,b)==(0,1))
                    or (shot['pose']=='close' and (a,b)==(1,0)) or (shot['pose']=='hold' and a==b==1),
                    'pose does not match movement')

# The private compiler is the only producer. Treat even decrypted geometry
# as untrusted input, and accept only its small, inert subset of GLB 2.0.
MADE=re.compile(r'MAKE-[a-f0-9]{24}')
def checked_shape(blob, digest):
    import math
    require(64<=len(blob)<=1900000 and hashlib.sha256(blob).hexdigest()==digest,'unsealed geometry')
    magic,v,n,k,tag=struct.unpack_from('<4sIII4s',blob)
    require(magic==b'glTF' and v==2 and n==len(blob) and k<64000 and k%4==0 and k+28<n
            and tag==b'JSON','malformed private GLB')
    size,kind=struct.unpack_from('<I4s',blob,20+k)
    require(kind==b'BIN\x00' and size+28+k==n and size<=1800000,'unbounded geometry')
    doc=json.loads(blob[20:20+k])
    require(set(doc)==set('asset scene scenes nodes meshes buffers materials bufferViews accessors'.split())
            and doc['asset']=={'version':'2.0','generator':'Sofia Shapes 1'} and doc['scene']==0
            and doc['scenes']==[{'nodes':[0]}] and doc['nodes']==[{'mesh':0}]
            and doc['buffers']==[{'byteLength':size}]
            and len(doc['meshes'])==1 and set(doc['meshes'][0])=={'primitives'}, 'unexpected scene')
    primitives=doc['meshes'][0]['primitives']
    require(1<=len(primitives)<=13 and len(doc['materials'])==len(primitives)
            and len(doc['bufferViews'])==len(doc['accessors'])==3*len(primitives),'unexpected arrays')
    data=memoryview(blob)[k+28:]
    def fraction(v):return type(v) in (int,float) and 0<=v<=1
    cursor=0
    for i,prim in enumerate(primitives):
        j=i*3
        require(prim=={'attributes':{'POSITION':j,'NORMAL':j+1},'indices':j+2,'material':i},'unexpected primitive')
        mat=doc['materials'][i]
        require(set(mat)=={'pbrMetallicRoughness'},'unexpected material')
        pbr=mat['pbrMetallicRoughness']
        require(set(pbr)=={'baseColorFactor','roughnessFactor','metallicFactor'} and
                len(pbr['baseColorFactor'])==4 and pbr['baseColorFactor'][-1]==1 and
                all(map(fraction,pbr['baseColorFactor'])) and fraction(pbr['roughnessFactor']) and
                fraction(pbr['metallicFactor']),'unsafe material')
        for kind in range(3):
            idx=j+kind
            a=doc['accessors'][idx]
            count=a['count']
            require(type(count) is int and 3<=count<=450000, 'bad array length')
            width=4 if kind==2 else 12
            length=count*width
            require(cursor+length<=size and
                    doc['bufferViews'][idx]==dict(buffer=0,byteOffset=cursor,byteLength=length,
                    target=34963 if kind==2 else 34962), 'bad buffer extent')
            attrs=dict(bufferView=idx,count=count,componentType=5125 if kind==2 else 5126,
                       type='SCALAR' if kind==2 else 'VEC3')
            view=data[cursor:cursor+length]
            if kind==2:
                require(count%3==0 and all(n[0]<vertices for n in struct.iter_unpack('<I',view)), 'out of range index')
            else:
                vectors=list(struct.iter_unpack('<fff',view))
                require(all(math.isfinite(f) and abs(f)<4 for vec in vectors for f in vec), 'invalid vector')
                if kind==0:
                    vertices=count
                    attrs.update(min=[min(a) for a in zip(*vectors)],max=[max(a) for a in zip(*vectors)])
                else:
                    require(count==vertices and all(.98<sum(x*x for x in v)<1.02 for v in vectors),'invalid normals')
            require(a==attrs,'unsupported accessor')
            cursor+=length
    require(cursor==size,'extra bytes')
    return bytes(blob)
