"""Native, task-bound shot frames. This module renders no text and requests no model."""
import math
def picks(board):
    # Show assembly before the rack has concealed the hardware.
    at={'remove':.724,'install':.43,'convert':.56,'extend':.84,'lift':.87,'return':.32}
    for s in board['shots']:
        i=math.floor((s['frames']-1)*at.get(s['action'],.56)+.5)
        yield s,s['start']+i,i/(s['frames']-1)
def name(frame):return f'f{frame:05d}.png'
def source(folder,frame):
    base=folder/'frames'/name(frame)
    return base if base.exists() else folder/'story'/name(frame)
if __name__=='__main__':
    raise SystemExit('Legacy standalone renders are disabled. Use the approved GPU station.')
