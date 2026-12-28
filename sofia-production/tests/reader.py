"""Exercise only the reader component with local fixture markup. No site or live network."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'renderer'))
from read_page import allowed,clean,fetch_page
from playwright.sync_api import sync_playwright
URL='https://www.sfygroup.com/products/newProducts/15.html'
assert allowed(URL) and allowed('https://www.xiaohongshu.com/explore/'+'a'*24) and allowed('https://www.douyin.com/video/'+'2'*19)
for bad in [URL+'?token=x',URL+'#x',URL.replace('https','http'),URL.replace('com','com.evil.invalid'),URL.replace('com','com:8888'),'file:///etc/hosts','https://127.0.0.1/products/newProducts/15.html']:
    assert not allowed(bad)
assert clean(['电话 13612341234','客户名称及其他内容','https://other.invalid','这里有评论区'])=='客户名称及其他内容'
html="""<!doctype html><html lang="zh"><meta charset="utf-8"><title>本机测试文档</title><body><main><h1>家居展示测试</h1><p>这是确实可见的文章首段，来自离线组件测试，展示柜体的收纳与动线。</p><p style="display:none">不应提取隐藏文本内容</p><div class="comment">不读取观众评论文本</div><div style="height:1010px"></div><p>滚动之后的下一段可见正文也需要保留</p></main></body></html>"""
with sync_playwright() as engine:
    browser=engine.chromium.launch(executable_path='/usr/bin/chromium',chromium_sandbox=True,headless=True,args=['--disable-background-networking','--disable-dev-shm-usage'])
    try:
        ctx=browser.new_context(service_workers='block')
        ctx.route('**/*',lambda r:r.fulfill(status=200,content_type='text/html; charset=utf-8',body=html))
        p=ctx.new_page()
        result=fetch_page(p,URL,'www.sfygroup.com')
        assert result['scrolls']>=1 and '隐藏' not in result['text'] and '观众' not in result['text'] and '下一段' in result['text']
        html='<html><title>test</title><body>请完成验证</body></html>'
        assert fetch_page(p,URL,'www.sfygroup.com')=={'error':'login'}
        platforms=[
            ('www.douyin.com','video/'+'2'*19,'data-e2e="video-desc"'),
            ('www.xiaohongshu.com','explore/'+'e'*24,'id="detail-desc"')
        ]
        for host,path,selector in platforms:
            url='https://'+host+'/'+path
            html=f"""<html><title>本机模拟公开详情</title><body>
               <div>不应抓取推荐流的内容</div>
               <div {selector}>柜门与隔板之间的空间有多大？杯子怎么放才不挤在一起？
               <div class="comments">这里的评论不能作为有效原文</div>
               <span style="opacity:0">透明文本不应抓取</span><div>电话 13800000000</div></div>
               <div style="height:940px"></div><div {selector}>滚动之后核对取杯子的动作</div></body></html>"""
            doc=fetch_page(p,url,host)
            assert doc['url']==url and '杯子怎么放' in doc['text'] and '滚动之后' in doc['text']
            assert doc['scrolls'] and all(w not in doc['text'] for w in ('评论','电话','透明','推荐'))
            html='<html><title>公开内容</title><body><p>登录后查看完整内容</p></body></html>'
            assert fetch_page(p,url,host)=={'error':'login'}
    finally:browser.close()
print('PASS · isolated Chromium for 3 page layouts, scroll, visible text, login stop and URL scope')
