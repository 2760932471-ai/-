"""Restricted station client. Auth is received on private stdin, never from a job."""
from __future__ import annotations
import base64, hashlib, json, re, sys, time, urllib.error, urllib.request, uuid
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import ec, utils
BUILD='studio.8.2'
def trusted_origin(config):
    value=config.get('origin','')
    if not isinstance(value,str) or not re.fullmatch(r'https://[a-z0-9][a-z0-9-]{1,62}\.[a-z0-9][a-z0-9-]{1,62}\.chatgpt\.site',value):
        raise ValueError('private station origin is required')
    return value
class StopRedirects(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*_args,**_kw):
        return None
class RequestFailed(Exception):
    def __init__(self,status):
        self.status=status
        super().__init__(f'private node request failed ({status})')
def sha(blob):
    return hashlib.sha256(blob).hexdigest()
def envelope(payload):
    return json.dumps(payload,ensure_ascii=False,separators=(',',':')).encode('utf-8')
class PrivateStation:
    def __init__(self, config, kind):
        self.origin=trusted_origin(config)
        self.kind=kind
        self._secret=config['credential']
        self._pair=ec.derive_private_key(int(config['station'],16),ec.SECP256R1())
        self.client=urllib.request.build_opener(StopRedirects())
    def send(self,path,payload=None,ticket=None):
        if self.kind=='archive':
            if not re.fullmatch(r'/archive(?:-(?:status|seal|download)|(?:-check)?/[0-9]{1,2})',path):
                raise ValueError('invalid archive action')
        elif path not in ('/link-test','/link-pump','/check','/claim','/progress','/upload','/complete','/error','/ping','/proof-start','/proof-finish','/proof-status','/proof-close','/preview') and not re.fullmatch(r'/still/(?:[1-9]|1[0-6])/[0-9]{1,4}',path):
            raise ValueError('invalid station action')
        raw=payload if isinstance(payload,bytes) else envelope(payload or {})
        stamp=str(int(time.time()*1000)); nonce=str(uuid.uuid4())
        ticket=ticket or {}
        job=ticket.get('ticket',''); lease=ticket.get('lease','')
        signing='\n'.join([path,stamp,nonce,self.kind,BUILD,job,lease,sha(raw)]).encode()
        sig=self._pair.sign(signing,ec.ECDSA(hashes.SHA256()))
        proof=base64.b64encode(b''.join(n.to_bytes(32,'big') for n in utils.decode_dss_signature(sig))).decode()
        headers={'Content-Type':'application/octet-stream' if path.startswith('/archive/') else 'video/mp4' if path=='/upload' else 'image/png' if path.startswith('/still/') else 'application/json',
            'User-Agent':'Sofia-private-renderer/'+BUILD,'X-Studio-Kind':self.kind,
            'X-Studio-Time':stamp,'X-Studio-Id':nonce,'X-Studio-Build':BUILD,
            'X-Studio-Job':job,'X-Studio-Lease':lease,'X-Studio-Proof':proof,
            'OAI-Sites-Authorization':'Bearer '+self._secret}
        req=urllib.request.Request(self.origin+'/api/sofia-node/v2'+path,raw,headers,method='POST')
        try:
            with self.client.open(req,timeout=150 if path=='/upload' or self.kind=='archive' else 22) as res:
                if res.geturl()!=req.full_url or res.status!=200:raise RequestFailed(res.status)
                if self.kind=='archive' and (path.startswith('/archive-check/') or path=='/archive-download'):
                    return res.read(85*1024**2)
                return json.loads(res.read(80000))
        except urllib.error.HTTPError as e:raise RequestFailed(e.code) from None
        except Exception:raise RequestFailed('transport') from None
def load(kind):
    print('READY_PRIVATE_STATION',flush=True)
    settings=json.loads(sys.stdin.readline())
    return PrivateStation(settings,kind)
if __name__=='__main__':
    agent=load('film')
    try:print(agent.send('/check'))
    except RequestFailed as exc:print(str(exc));sys.exit(1)
