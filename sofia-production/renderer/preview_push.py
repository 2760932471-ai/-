"""Optional still publishing. Does not modify a movie, job status, or renderer lease."""
from pathlib import Path
import sys,json
from preview_frames import picks,source
from transport import load,sha
def sync(node,folder,seen=None,limit=7):
    seen=seen if seen is not None else set()
    data=(folder/'board.json').read_bytes()
    from timeline import project
    board=json.loads(data)
    settings=folder/'production.json'
    fps=json.loads(settings.read_bytes())['fps'] if settings.exists() else 24
    output=project(board,fps)
    items=[(s['index'],n,source(folder,k)) for (s,n,t),(_,k,_) in zip(picks(board),picks(output))
           if s['index'] not in seen and source(folder,k).exists()]
    if not items:return
    request={'ticket':folder.parent.parent.name if settings.exists() else folder.name}
    res=node.send('/preview',{'digest':sha(data)},request)
    request['lease']=res['session']
    seen.update(res['existing'])
    todo=[item for item in items if item[0] not in seen][:limit]
    for i,n,p in todo:
        payload=p.read_bytes()
        result=node.send('/still/'+str(i)+'/'+str(n),payload,request)
        if result!={'index':i,'frame':n,'hash':sha(payload),'bytes':len(payload)}:
            raise ValueError('unexpected frame acknowledgement')
        seen.add(i)
        print('verified still',i,n,len(payload),flush=True)
if __name__=='__main__':
    sync(load('film'),Path(sys.argv[1]).resolve())
