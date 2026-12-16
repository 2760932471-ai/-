import test from 'node:test';
import assert from 'node:assert/strict';
import {readTmallPage} from '../browser-connector/tmall-page.js';
import {tmallSearchUrl,tmallProductUrl} from '../src/workforce/consumer-evidence.js';
import {browserTools} from '../src/browser/protocol.js';
import {validateToolOutput} from '../src/connectors-mcp.js';

test('Tmall extension runs in Chromium against controlled search and product DOM',async t=>{
 let chromium;
 try{({chromium}=await import(process.env.BROWSER_TEST_PLAYWRIGHT||'playwright'));}
 catch{t.skip('Run npm run setup:browser to enable the real-browser test');return;}
 const browser=await chromium.launch({headless:true,...(process.env.BROWSER_TEST_EXECUTABLE?{executablePath:process.env.BROWSER_TEST_EXECUTABLE}:{})});
 t.after(()=>browser.close());
 const context=await browser.newContext({serviceWorkers:'block'});
 const search=tmallSearchUrl('花洒'),product=tmallProductUrl('https://detail.tmall.com/item.htm?id=131');
 const page=await context.newPage();
 await context.route('**/*',r=>r.fulfill({contentType:'text/html;charset=utf-8',body:'<!doctype html><title>private</title><body></body>'}));
 const observe=(nextId,extra={},entryUrl=product)=>page.evaluate(readTmallPage,{entryUrl,nextId,...extra});
 const click=(id,ref='r0')=>({action:'click',snapshotId:id,ref});
 const check=(data,url)=>validateToolOutput({...data,sessionId:'dom',snapshotId:'a',url,title:'天猫',observedAt:new Date().toISOString()},browserTools[0].outputSchema);

 await page.goto(search+'&search=1');
 await page.setContent(`<a href="https://fake.detail.tmall.com/item.htm?id=129">假链接</a>
  <a href="//detail.tmall.com/item.htm?id=101&id=103">歧义</a>
  <a hidden href="//detail.tmall.com/item.htm?id=141">隐藏链接</a>
  <a style="opacity:0" href="//detail.tmall.com/item.htm?id=143">透明链接</a>
  <a href="//detail.tmall.com/item.htm?id=131&spm=tracking"><span class="title--1">单头花洒</span>私人字段</a>
  <a href="//detail.tmall.com/item.htm?id=131">重复</a><button>全部评价</button>`);
 assert.deepEqual(await observe('test',{probe:true},search),{readable:true});
 const found=await observe('s0',{},search);
 check(found,search);
 assert.deepEqual(found.tables,[[['商品标题','天猫链接'],['单头花洒',product]]]);
 assert.deepEqual(found.controls,[]);
 assert((await observe('s1',click('s0'),search)).error);
 assert((await observe('s2',{},tmallSearchUrl('水龙头'))).error);

 await page.goto(product+'&spm=tracking');
 await page.setContent(`<p>宣发文案</p>
  <form><button>全部评价</button></form><button aria-label="下单购买">评价</button>
  <button disabled>全部评价</button><button>发布评价</button><button>评价并购买</button>
  <a href="/buy"><button>全部评价</button></a><button hidden>宝贝评价</button>
  <button id="show" onclick="setTimeout(()=>document.querySelector('article').hidden=false,400)">查看全部评价</button>
  <article data-review-item hidden><span>昵称：私人字段</span>
    <div data-merchant-reply><p data-review-content>商家回复</p></div>
    <p data-review-content>第二天漏水，电话 13800138000<span data-review-author>私人昵称</span><span class="reply--seller">商家回复</span><span style="opacity:0">隐藏评论</span></p><span data-review-sku>黑色</span><time>2026-01-01</time></article>
  <article data-review-item hidden><p data-review-content>隐藏评论</p></article>`);
 await page.evaluate(()=>document.body.insertAdjacentHTML('beforeend','<div id="verify">Please drag the slider to verify<br>Verify to ensure normal access</div>'));
 assert.deepEqual(await observe('empty',{probe:true}),{readable:false});
 assert.deepEqual(await observe('empty',{probe:'status'}),{readable:false,reason:'verification'});
 const stopped=await observe('challenge');
 assert.match(stopped.blocked,/验证/);
 assert.deepEqual(stopped.tables,[]);
 assert.deepEqual(stopped.controls,[]);
 assert.equal(stopped.text,'');
 await page.locator('#verify').evaluate(el=>el.remove());
 const initial=await observe('p0');
 assert.deepEqual(initial.controls,[{ref:'r0',label:'查看全部评价',actions:['click']}]);
 check(initial,product);
 assert((await observe('p1',click('p0','#show'))).error);
 await observe('p2');
 await page.evaluate(()=>document.querySelector('#show').outerHTML=document.querySelector('#show').outerHTML);
 assert((await observe('p3',click('p2'))).error);
 await observe('p4');
 await page.evaluate(()=>document.querySelector('#show').innerText='提交订单');
 assert((await observe('p5',click('p4'))).error);
 await page.evaluate(()=>document.querySelector('#show').innerText='全部评价');
 await observe('p6');
 assert((await observe('p7',{...click('p6'),action:'fill',value:'login'})).error);
 await observe('p8');
 assert.deepEqual(await observe('probe',{probe:true}),{readable:true});
 const clicked=await observe('p9',click('p8'));
 check(clicked,product);
 assert.deepEqual(clicked.tables,[[['评价内容','SKU','日期'],['第二天漏水，电话 [已隐藏]','黑色','2026-01-01']]]);
 assert.doesNotMatch(JSON.stringify(clicked),/13800138000|昵称|private|私人|追踪|宣传|宣发|隐藏评论|商家回复/);
 assert((await observe('p10',click('p8'))).error);

 await page.evaluate(()=>document.body.innerHTML='<input type=password value=secret><button>全部评价</button>');
 const blocked=await observe('p11');
 assert.deepEqual(await observe('paused',{probe:'status'}),{readable:false,reason:'login'});
 assert.match(blocked.blocked,/登录/);
 assert.deepEqual(blocked.tables,[]);
 assert.deepEqual(blocked.controls,[]);
 assert.doesNotMatch(JSON.stringify(blocked),/secret/);
 await page.evaluate(()=>document.body.innerHTML='<h1>商品详情</h1>');
 assert.deepEqual(await observe('empty',{probe:'status'}),{readable:false,reason:'unreadable'});
 await page.evaluate(()=>document.body.innerHTML='<div class="Comment--1"><span class="content--a">安装方便</span></div><div style="height:2000px"></div>');
 assert.equal((await observe('p12')).tables[0][1][0],'安装方便');
 const pageAfterScroll=await observe('p13',{action:'scroll',snapshotId:'p12',value:'down'});
 assert.equal(pageAfterScroll.tables[0][1][0],'安装方便');
 assert.equal(await page.evaluate(()=>scrollY),600);
 await page.evaluate(()=>history.pushState({},'', '/item.htm?id=777'));
 assert((await observe('p14',{action:'scroll',snapshotId:'p13',value:'up'})).error);
 assert.equal(await page.evaluate(()=>scrollY),600);
});
