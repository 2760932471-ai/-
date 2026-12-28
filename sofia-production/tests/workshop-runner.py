"""Validate the exact station package on a synthetic, decrypted selection.
Usage: python3 -B tests/workshop-runner.py /path/to/isolated-transfer
"""
from pathlib import Path
from zipfile import ZipFile
from tempfile import TemporaryDirectory
import sys,hashlib,json,copy,struct
source=Path(sys.argv[1])
script=Path('studio/link-worker.zip')
seal=json.loads(Path('studio/link-build.json').read_bytes())
sha=lambda b:hashlib.sha256(b).hexdigest()
assert sha(script.read_bytes())==seal['runner']
def blocked(fn):
    try:fn()
    except (ValueError,TypeError,KeyError):return
    raise AssertionError('tampered payload accepted')
with TemporaryDirectory() as folder:
    root=Path(folder)
    with ZipFile(script) as z:
        assert not z.testzip()
        assert all(not name.startswith('/') and '..' not in name.split('/') for name in z.namelist())
        z.extractall(root)
    sys.path.insert(0,str(root/'renderer'))
    from timeline import render_program
    from link_job import materialize
    from asset_files import ROOT,pin,member,checked_shape,validate_cast
    assert render_program()==seal['program'] and ROOT==root/'archive/v4r1'
    book=pin()
    board=json.loads((source/'board.json').read_text())
    items=[c for s in board['shots'] for c in s['cast']]
    files=list(dict.fromkeys(c['id'] for c in items))
    class Selected:
        def get(self,name):return (source/name).read_bytes()
    blocked(lambda:materialize(Selected(),ROOT,book,board,files+['unselected']))
    materialize(Selected(),ROOT,book,board,files)
    assert len(list(root.rglob('*.glb')))==len(files)==5
    assert len(list((ROOT.parent/'made').glob('*.glb')))==2
    for c in items:assert sha(member(book,c))==c.get('fit',c['sha'])
    for key,value in [('id','../unlisted'),('rig','doors'),('mount','remote'),('sha','X'*64),('fit','0'*64)]:
        altered=copy.deepcopy(board)
        altered['shots'][-1]['cast'][0][key]=value
        blocked(lambda:validate_cast(altered,book))
    c=board['shots'][-1]['cast'][0]
    raw=member(book,c)
    blocked(lambda:checked_shape(raw,'0'*64))
    # Resealing bad fixtures must not let the sender smuggle external resources.
    n=struct.unpack_from('<I',raw,12)[0]
    for edit in ['external','infinite','index','oversize','extent','skin']:
        doc=json.loads(raw[20:20+n])
        binary=bytearray(raw[28+n:])
        if edit=='external':doc['buffers'][0]['uri']='https://invalid.example/item.bin'
        if edit=='infinite':struct.pack_into('<f',binary,0,float('nan'))
        if edit=='index':struct.pack_into('<I',binary,doc['bufferViews'][2]['byteOffset'],2**32-1)
        if edit=='oversize':doc['accessors'][0]['count']=10**8
        if edit=='extent':doc['bufferViews'][1]['byteOffset']=0
        if edit=='skin':doc['skins']=[{}]
        d=json.dumps(doc).encode()
        d+=b' '*((-len(d))%4)
        framed=struct.pack('<4sIII4s',b'glTF',2,len(d)+28+len(binary),len(d),b'JSON')+d+raw[20+n:28+n]+binary
        blocked(lambda:checked_shape(framed,sha(framed)))
    print('PASS · sealed runner reconstructed 5 selected models and rejected all 13 negative fixtures')
    if '--blender' in sys.argv:
        import bpy,library_scene
        imported=library_scene.build(board)
        for s in board['shots']:
            for t in [0,.5,1]:
                library_scene.pose(s,t)
                bpy.context.view_layer.update()
                assert {k for k,model in imported.items() if model['visible']}=={o['id'] for o in s['cast']}
        print('PASS · actual Blender',bpy.app.version_string,'imported the 5 encrypted selections, posed 15 times')
