"""One-shot outbound renderer. All secrets stay in memory, never CLI args."""
from __future__ import annotations
import base64, getpass, hashlib, io, json, os, platform, secrets, shutil, ssl
import subprocess, sys, tempfile, time, urllib.error, urllib.request, zipfile
from pathlib import Path

# Injected by the checked client build. The node will never load code named by
# a job, including .blend, plugin files or Python expressions in a storyboard.
ORIGIN = '__SITE_ORIGIN__'
RUNNER = '__RUNNER_DIGEST__'
WHEELS = []  # filled by build
FONT_HASH = '239163df984eea5c9da3b551aee374936222cdbd67f1a1be3cdcf3d76143ad66'
FONT_PATH = 'debian/pool/main/f/fonts-wqy-microhei/fonts-wqy-microhei_0.2.0-beta-3.1_all.deb'
sha = lambda buf: hashlib.sha256(buf).hexdigest()

class Direct(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **kw):
        raise ValueError('Unexpected redirect on relay')
http = urllib.request.build_opener(Direct, urllib.request.HTTPSHandler(context=ssl.create_default_context()))

def verify(ok, label):
    if not ok:
        raise ValueError(label)

def fetch_verified(paths, root, checksum):
    file = root / checksum
    if file.is_file() and sha(file.read_bytes()) == checksum:
        return file
    for address in paths:
        try:
            with urllib.request.urlopen(address, timeout=18) as src:
                verify(src.geturl().startswith('https://'), 'HTTPS required')
                data=src.read(52000000)
                verify(sha(data)==checksum, 'dependency check')
            file.write_bytes(data)
            return file
        except Exception:
            pass
    raise RuntimeError('下载失败或校验不一致 '+paths[0].split('/')[-1])

def unpack(raw, path):
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        for name in z.namelist():
            verify(not name.startswith('/') and '..' not in Path(name).parts and '\\' not in name, 'unsafe path')
        z.extractall(path)

def dependencies(root, target):
    verify(sys.version_info[:2]==(3,10) and platform.machine()=='x86_64','需要 Python 3.10 和 Linux x86_64')
    for i,(path,digest) in enumerate(WHEELS):
        print('准备依赖',i+1,'/',len(WHEELS),path.rsplit('/',1)[1].split('-')[0],flush=True)
        urls=[h+path for h in ['https://files.pythonhosted.org/','https://pypi.tuna.tsinghua.edu.cn/','https://mirrors.aliyun.com/pypi/']]
        unpack(fetch_verified(urls,root,digest).read_bytes(),target)
    sys.path.insert(0,str(target))
    from PIL import ImageFont
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    import av
    av.codec.Codec('libx264','w')
    fonts=[Path('/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'),Path('/usr/share/fonts/truetype/wqy/wqy-microhei.ttc')]
    if not any(f.is_file() for f in fonts):
        package=fetch_verified(['https://'+host+'/'+FONT_PATH for host in ('deb.debian.org','mirrors.tuna.tsinghua.edu.cn','mirrors.ustc.edu.cn')],root,FONT_HASH)
        subprocess.run(['dpkg-deb','-x',str(package),str(target/'font')],check=True,timeout=25)
        fonts.append(target/'font/usr/share/fonts/truetype/wqy/wqy-microhei.ttc')
    font=next(p for p in fonts if p.is_file())
    ImageFont.truetype(str(font),42)
    return font

class Link:
    def __init__(self,code):
        from cryptography.hazmat.primitives.ciphers.aead import AESGCM
        parts=base64.urlsafe_b64decode(code.strip()+'==')
        verify(len(parts)==84,'配对码长度有误')
        self.channel=parts[:16].hex()
        self.until=int.from_bytes(parts[16:20],'big')
        self.nonce=secrets.token_hex(32)
        self.ticket=f'{self.channel}.{self.until}.gpu.{parts[20:52].hex()}'
        self.cipher=AESGCM(parts[52:])
        self.first=time.monotonic()
        verify(0 < self.until-time.time() <= 3700,'配对已过期，或系统时钟有误')
    def request(self,name,verb='GET',data=None,tries=3):
        headers={'X-Render-Ticket':self.ticket,'X-Render-Lease':self.nonce,'Content-Type':'application/octet-stream','Cache-Control':'no-store'}
        pkt=urllib.request.Request(ORIGIN+'/v1/'+name,method=verb,data=data,headers=headers)
        for attempt in range(tries):
            verify(time.time()<self.until,'配对已过期')
            try:
                with http.open(pkt,timeout=9 if name in ('status','halt') else 26) as res:
                    return None if res.status==204 else res.read(17000000)
            except urllib.error.HTTPError as err:
                if err.code<500:
                    raise RuntimeError('中转拒绝请求 HTTP '+str(err.code)+' · '+name) from None
            except OSError:
                pass
            if attempt+1<tries:time.sleep(1+attempt)
        raise ConnectionError('中转未响应 · '+name)
    def aad(self,k):
        return ('sf10|'+self.channel+'|'+k).encode()
    def get(self,name,tries=3):
        b=self.request(name,tries=tries)
        if b is None:return None
        return self.cipher.decrypt(b[:12],b[12:],self.aad(name))
    def put(self,name,value,tries=3):
        if not isinstance(value,bytes):
            value=json.dumps(value,ensure_ascii=False,separators=(',',':')).encode()
        nonce=os.urandom(12)
        self.request(name,'PUT',nonce+self.cipher.encrypt(nonce,value,self.aad(name)),tries)

def run():
    os.umask(0o077)
    home=Path.cwd().resolve()
    blender=home/'blender-5.1.2-linux-x64'/'blender'
    verify(blender.is_file() and os.access(blender,os.X_OK),'找不到已自检的 Blender 5.1.2，请在原目录启动。')
    verify(shutil.which('nvidia-smi') and '4090' in subprocess.check_output(['nvidia-smi','--query-gpu=name','--format=csv,noheader'],text=True,timeout=6),'未发现 4090')
    verify(shutil.disk_usage(home).free>1800000000,'请预留至少 1.8 GB 空间')
    with http.open(ORIGIN+'/health',timeout=15) as health:
        verify(json.load(health)['api']==1,'中转未就绪')
    root=home/'sofia-link-deps'
    if root.is_symlink():raise RuntimeError('目录异常')
    root.mkdir(exist_ok=True,mode=0o700)
    with tempfile.TemporaryDirectory(dir=home,prefix='sf-session-') as tmp:
        private=Path(tmp)
        font=dependencies(root,private/'deps')
        print('NODE_READY · 依赖及中转正常。尚未开始试渲。',flush=True)
        if '--check' in sys.argv:return
        verify(sys.stdin.isatty(),'请直接在 WebShell 运行，不要使用管道输入配对码')
        code=getpass.getpass('粘贴私站一次性配对码，按回车（不显示） ')
        link=Link(code);del code
        link.request('claim','POST',b'')
        print('PAIRED · 仅领取本次授权',flush=True)
        try:
            runner=link.get('runner')
            verify(runner is not None and sha(runner)==RUNNER,'渲染程序版本不一致')
            unpack(runner,private)
            sys.path.insert(0,str(private/'renderer'))
            from link_job import execute
            execute(link,private,blender,font)
        except BaseException as exc:
            try:link.put('status',dict(phase='failed',code=getattr(link,'step','setup'),ts=int(time.time())),tries=1)
            except Exception:pass
            raise exc

if __name__=='__main__':
    try:run()
    except KeyboardInterrupt:print('已停止，不会重新领取。');sys.exit(130)
    except Exception as exc:
        print('NODE_ERROR',type(exc).__name__,str(exc)[:220],flush=True)
        sys.exit(1)
