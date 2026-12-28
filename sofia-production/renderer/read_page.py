"""Public-page reader used by the Sofia station, isolated from the actor's session.
The worker deliberately supplies only the specific public URL, no cookies or model secrets.
"""
import json, os, re, shutil, sys, subprocess, tempfile
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, Error as BrowserError
PAGES={
 'www.sfygroup.com':r'/products/[a-zA-Z0-9_-]+/\d+\.html',
 'www.douyin.com':r'/video/[0-9]{10,24}/?',
 'www.xiaohongshu.com':r'/(?:explore|discovery/item)/[0-9a-f]{24}/?'
}
MAIN={
 'www.sfygroup.com':['main','article','.proDetail','.pro-detail','.product-detail','.page-detail','#content','.content','.container','.wrap','body'],
 'www.douyin.com':['[data-e2e="video-desc"]','[data-e2e="feed-video-desc"]','article h1','main h1'],
 'www.xiaohongshu.com':['#detail-title','#detail-desc','.note-content .title','.note-content .desc']
}
BUNDLES={'www.sfygroup.com':set(),'www.douyin.com':{'lf-douyin-pc-web.douyinstatic.com','lf-cdn-tos.bytescm.com'},'www.xiaohongshu.com':{'fe-static.xhscdn.com','fe-video-qc.xhscdn.com'}}
STOP=re.compile(r'请先登录|登录后(?:再试|查看|阅读|继续)|登录即可查看|请登录后|安全验证|请完成验证|拖动滑块|短信验证码|访问频繁|验证中心|验证码登录|captcha|access denied|verify you are human',re.I)
SKIP=re.compile(r'备案|版权|订阅|在线客服|联系我们|评论区|下载APP|隐私政策|用户协议|@|版权所有|联系地址|咨询电话|客服热线|©|(?:https?|file|javascript):|[<>]|[\d -]{8,}|(?:微信|手机|电话|邮箱|地址|二维码|扫码)[：:]|sk-[a-zA-Z0-9_-]{18,}',re.I)
def allowed(url):
    try:
        p=urlsplit(url)
        return isinstance(url,str) and len(url)<=480 and not re.search(r'[\s\\?#]',url) and p.scheme=='https' and p.netloc in PAGES and bool(re.fullmatch(PAGES[p.netloc],p.path))
    except (ValueError,TypeError):return False
def clean(lines):
    found=[]
    for line in lines:
        line=' '.join(line.strip().split())
        if SKIP.search(line) or STOP.search(line) or len(line)<5 or not re.search(r'[\u4e00-\u9fff]',line):continue
        if line not in found:found.append(line)
    return ' · '.join(found)[:1150]
def fetch_page(page,url,host):
    response=page.goto(url,wait_until='domcontentloaded',timeout=30000)
    if not response or response.status>=400:
        return {'error':('http'+str(response.status)) if response and 400<=response.status<=599 else 'offline'}
    if page.url!=url:return {'error':'denied'}
    page.wait_for_timeout(1200)
    raw=[]; scrolls=0
    for step in range(6):
        if page.url!=url:return {'error':'denied'}
        if STOP.search(page.locator('body').inner_text(timeout=2500)[:4500]):return {'error':'login'}
        for sel in MAIN[host]:
            chunks=page.locator(sel+':visible').evaluate_all("""els=>els.slice(0,5).flatMap(el=>{
             const out=[],walk=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
             let item,n=0;
             while((item=walk.nextNode()) && n++<1200){
              const p=item.parentElement;
              if(!p||p.closest('header,nav,footer,aside,form,input,textarea,button,script,style,iframe,dialog,[role=dialog],[class*=comment],[class*=recommend],[class*=suggest],[class*=copyright],[class*=footer],[class*=phone]'))continue;
              const r=p.getBoundingClientRect(),s=getComputedStyle(p);
              if(r.bottom<0 || r.top>innerHeight || r.width<1 || r.height<1 || r.right<0 || r.left>innerWidth || s.visibility!=='visible' || +s.opacity===0)continue;
              if(p.checkVisibility&&!p.checkVisibility({visibilityProperty:true,opacityProperty:true}))continue;
              const text=item.textContent.trim();
              if(text.length>=4)out.push(text.slice(0,720));
             }
             return out.slice(0,60)
            })""")
            raw.extend(chunks)
            if chunks and host=='www.sfygroup.com' and len(clean(chunks))>=24:break
        if step==5 or len(clean(raw))>=880:break
        start=page.evaluate('()=>window.scrollY')
        page.mouse.wheel(0,626)
        page.wait_for_timeout(450)
        if page.evaluate('()=>window.scrollY')==start:break
        scrolls+=1
    title=' '.join(page.title().strip().split())[:88]
    if STOP.search(title):return {'error':'login'}
    text=clean(raw)
    if not title or SKIP.search(title) or len(text)<24 or len(''.join(text.replace(title,'').split()))<20:return {'error':'empty'}
    return {'url':url,'title':title,'text':text,'scrolls':scrolls}
def browser_home(home):
    # Chromium uses NSS in this container. Trust only an already-installed
    # system root, once, inside this task's temporary, isolated browser profile.
    cert=os.environ.get('CODEX_PROXY_CERT')
    if not cert or not os.path.isfile(cert) or not shutil.which('certutil') or not shutil.which('openssl'):return
    stop=dict(stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=8)
    if subprocess.run(['openssl','verify','-CAfile','/etc/ssl/certs/ca-certificates.crt',cert],**stop).returncode:return
    if b'CA:TRUE' not in subprocess.check_output(['openssl','x509','-in',cert,'-noout','-ext','basicConstraints'],timeout=5):return
    db=home/'.local/share/pki/nssdb'
    db.mkdir(parents=True,mode=0o700,exist_ok=True)
    cmd=['certutil','-d','sql:'+str(db)]
    subprocess.run(cmd+['-N','--empty-password'],check=True,**stop)
    subprocess.run(cmd+['-A','-t','C,,','-n','System HTTPS proxy root','-i',cert],check=True,**stop)
    old=home/'.pki'
    old.mkdir(mode=0o700,exist_ok=True)
    (old/'nssdb').symlink_to(db,target_is_directory=True)
def read(url):
    with tempfile.TemporaryDirectory(prefix='reader-') as profile:
        isolated=Path(profile)
        browser_home(isolated)
        return execute(url,isolated)
def execute(url,isolated):
    if not allowed(url):return {'error':'denied'}
    host=urlsplit(url).hostname
    browser_path=shutil.which('chromium') or shutil.which('google-chrome')
    args={'env':{k:v for k,v in os.environ.items() if k in ('LANG','LC_ALL','PATH','TMPDIR','TZ')}|{'HOME':str(isolated),'XDG_CACHE_HOME':str(isolated/'cache')},'headless':True,'chromium_sandbox':True,
          'args':['--disable-background-networking','--disable-sync','--disable-extensions','--disable-component-update','--disable-quic','--disable-dev-shm-usage','--no-first-run']}
    if browser_path:args['executable_path']=browser_path
    if os.environ.get('HTTPS_PROXY'):
        proxy=urlsplit(os.environ['HTTPS_PROXY'])
        if proxy.username or proxy.password or not proxy.hostname:return {'error':'offline'}
        args['proxy']={'server':proxy.scheme+'://'+proxy.netloc}
    with sync_playwright() as driver:
        browser=driver.chromium.launch(**args)
        try:
            ctx=browser.new_context(accept_downloads=False,permissions=[],service_workers='block',viewport={'width':1280,'height':840},locale='zh-CN')
            page=ctx.new_page();page.set_default_timeout(4200)
            page.on('dialog',lambda d:d.dismiss())
            def route(req):
                r=req.request
                u=urlsplit(r.url)
                permitted=(u.scheme=='https' and r.method=='GET' and r.frame==page.main_frame and
                  ((r.resource_type=='document' and r.url==url)
                  or (u.netloc in BUNDLES[host]|{host} and r.resource_type in ('script','stylesheet','font'))
                  or (u.netloc==host and r.resource_type in ('xhr','fetch') and not re.search(r'log(?:in|out)|track|comment|account',u.path,re.I))))
                if not permitted or r.redirected_from:return req.abort()
                return req.continue_()
            ctx.route('**/*',route)
            ctx.route_web_socket('**/*',lambda socket:socket.close())
            return fetch_page(page,url,host)
        finally:browser.close()
def main(folder):
    url=json.loads((folder/'page.json').read_text())['url']
    try:res=read(url)
    except BrowserError as e:
        print('Browser engine offline',type(e).__name__,re.findall(r'net::ERR_[A-Z_]+',str(e))[:1])
        res={'error':'certificate' if 'ERR_CERT_' in str(e) else 'reach_timeout' if 'Timeout' in str(e) else 'offline'}
    (folder/'result.json').write_text(json.dumps(res,ensure_ascii=False))
if __name__=='__main__':main(Path(sys.argv[1]))
