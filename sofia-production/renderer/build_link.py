"""Create the public launcher and the separate sealed-on-send renderer image."""
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
from io import BytesIO
import hashlib, json, sys, re, ast

ROOT=Path(__file__).resolve().parent
FILES=('scene.py','atelier.py','animate.py','timeline.py','gpu_check.py','make_film.py','asset_files.py',
       'library_scene.py','link_blender.py','link_encode.py','link_job.py','preview_frames.py')
def sha(data):return hashlib.sha256(data).hexdigest()
def zipped(contents):
    buf=BytesIO()
    with ZipFile(buf,'w') as z:
        for name,content in sorted(contents.items()):
            z.writestr(ZipInfo(name,date_time=(2026,1,1,0,0,0)),content,compress_type=ZIP_DEFLATED,compresslevel=9)
    return buf.getvalue()

def pack(origin,relay=None):
    from timeline import render_program
    assert re.fullmatch(r'https://[a-z\d.-]+\.chatgpt\.site',origin)
    files={}
    for name in FILES:
        raw=(ROOT/name).read_bytes()
        ast.parse(raw)
        files['renderer/'+name]=raw
    files['renderer/fit-index.json']=(ROOT/'fit-index.json').read_bytes()
    book=json.loads((ROOT.parent/'archive/v4r1/manifest.json').read_bytes())
    # Include only the digest index. GLB bytes are sent separately, per shot.
    small={k:book[k] for k in ('digest','size','block')}
    small['rows']=[{k:x[k] for k in ('id','sha','file')} for x in book['rows']]
    small['media']={x['file']:book['media'][x['file']] for x in small['rows']}
    files['archive/v4r1/manifest.json']=json.dumps(small,separators=(',',':'))
    runner=zipped(files)
    deps=json.loads((ROOT/'link-wheels.json').read_text())
    entry=(ROOT/'link_boot.py').read_text().replace('__SITE_ORIGIN__',origin).replace('__RUNNER_DIGEST__',sha(runner)).replace('WHEELS = []  # filled by build','WHEELS = '+repr(deps))
    ast.parse(entry)
    client=zipped({'__main__.py':entry})
    if relay:(Path(relay)/'client.zip').write_bytes(client)
    out=ROOT.parent/'studio'
    (out/'link-worker.zip').write_bytes(runner)
    guard={name:sha((ROOT/name).read_bytes()) for name in [*FILES,'fit-index.json','link_boot.py','link-wheels.json','build_link.py']}
    (out/'link-build.json').write_text(json.dumps({'runner':sha(runner),'client':sha(client),'program':render_program(),'guard':guard},indent=2)+'\n')
    print('Sealed code package',len(runner),'Signed-off launcher',len(client),sha(client)[:12])

if __name__=='__main__':pack(*sys.argv[1:])
