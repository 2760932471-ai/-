import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {createBrowserWorker} from '../src/browser/worker.js';

test('real Chromium query loop enforces selectors, stale refs, retry identity and task isolation',async t=>{
 let chromium;
 try{({chromium}=await import(process.env.BROWSER_TEST_PLAYWRIGHT||'playwright'));}
 catch{t.skip('Run npm run setup:browser to enable the real-browser test');return;}
 const server=http.createServer((_req,res)=>res.end('<!doctype html><meta charset="utf-8"><title>BI fixture</title><input id="query" aria-label="查询关键词"><button id="search">查询</button><button id="remove">删除</button><input id="secret" type="password"><table><tr><th>成交量</th></tr><tr><td id="amount">0</td></tr></table><script>document.querySelector("#search").onclick=()=>{document.querySelector("#amount").textContent="120"}</script>'));
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
 const browser=await chromium.launch({headless:true,...(process.env.BROWSER_TEST_EXECUTABLE?{executablePath:process.env.BROWSER_TEST_EXECUTABLE}:{})});t.after(()=>browser.close());
 const context=await browser.newContext({serviceWorkers:'block'});
 const origin='http://127.0.0.1:'+server.address().port;
 const worker=createBrowserWorker({context,policy:{entryUrl:origin,allowedOrigins:[origin],controls:[
  {selector:'#query',actions:['fill']},{selector:'#search',actions:['click']},{selector:'#secret',actions:['fill']}
 ]}});t.after(()=>worker.close());
 const first=await worker.call('workbench_browser_snapshot',{sessionId:'a'});
 assert.equal(first.controls.length,2);assert(!first.controls.some(row=>row.label==='删除'));
 assert.match(first.blocked,/登录/);
 // Human completes login in the dedicated browser; the agent cannot fill credentials.
 await context.pages()[0].locator('#secret').evaluate(el=>el.remove());
 const current=await worker.call('workbench_browser_snapshot',{sessionId:'a'});
 await assert.rejects(worker.call('workbench_browser_snapshot',{sessionId:'b'}),/其他任务/);
 await assert.rejects(worker.call('workbench_browser_action',{sessionId:'a',snapshotId:first.snapshotId,commandId:'old',action:'click',ref:'r1'}),/过期/);
 await assert.rejects(worker.call('workbench_browser_action',{sessionId:'a',snapshotId:current.snapshotId,commandId:'bad',action:'click',ref:'#remove'}),/授权/);
 const command={sessionId:'a',snapshotId:current.snapshotId,commandId:'query',action:'click',ref:'r1'};
 const queried=await worker.call('workbench_browser_action',command);
 assert.match(queried.text,/120/);assert.deepEqual(queried.tables[0],[['成交量'],['120']]);
 assert.deepEqual(await worker.call('workbench_browser_action',command),queried);
 await assert.rejects(worker.call('workbench_browser_action',{...command,action:'fill',value:'different'}),/不同动作/);
 await worker.call('workbench_browser_release',{sessionId:'a'});
 await assert.rejects(worker.call('workbench_browser_snapshot',{sessionId:'b',entryUrl:'https://outside.example/'}),/授权站点/);
 assert((await worker.call('workbench_browser_snapshot',{sessionId:'b'})).sessionId==='b');
});

test('real Chromium reads only visible review fields on the same authorized Tmall item',async t=>{
 let chromium;
 try{({chromium}=await import(process.env.BROWSER_TEST_PLAYWRIGHT||'playwright'));}
 catch{t.skip('Run npm run setup:browser to enable the real-browser test');return;}
 const browser=await chromium.launch({headless:true,...(process.env.BROWSER_TEST_EXECUTABLE?{executablePath:process.env.BROWSER_TEST_EXECUTABLE}:{})});
 t.after(()=>browser.close());
 const context=await browser.newContext({serviceWorkers:'block'});
 const origin='https://detail.tmall.com',url=origin+'/item.htm?id=131';
 const worker=createBrowserWorker({context,policy:{entryUrl:origin,allowedOrigins:[origin],controls:[{selector:'button',actions:['click','fill']}]}});
 t.after(()=>worker.close());
 // A local page at the expected origin exercises DOM extraction; no network request leaves the browser.
 await context.route('**/*',route=>route.fulfill({contentType:'text/html;charset=utf-8',body:'<!doctype html><meta charset=utf-8><title>private</title>'+
  '<button>写评价</button><button onclick="document.querySelectorAll('+"'article'"+')[0].hidden=false">全部评价</button><button>下单</button>'+
  '宣传页'.repeat(3000)+'<article data-review-item hidden><span>用户名：不应发送</span><p data-review-content>安装后两天开始漏水，联系电话 13800138000</p><span data-review-sku>银色</span><time>2026-08-08</time></article>'+
  '<article data-review-item hidden><p data-review-content>隐藏商品内容</p></article>'}));
 const first=await worker.call('workbench_browser_snapshot',{sessionId:'read',entryUrl:url+'&spm=tracking',reviewMode:'tmall'});
 assert.equal(first.url,url);assert.equal(first.controls.length,1);assert.deepEqual(first.controls[0].actions,['click']);
 assert.deepEqual(first.tables,[]);
 const page=await worker.call('workbench_browser_action',{sessionId:'read',snapshotId:first.snapshotId,commandId:'show',action:'click',ref:'r0'});
 assert.equal(page.url,url);assert.match(page.tables[0][1][0],/两天开始漏水/);assert.equal(page.tables[0][1][1],'银色');
 assert(!/不应发送|电话 138|13800138000|隐藏商品|private|宣传页|tracking/.test(JSON.stringify(page)));
 await context.pages()[0].evaluate(()=>history.pushState({},'', '/item.htm?id=777'));
 await assert.rejects(worker.call('workbench_browser_snapshot',{sessionId:'read',entryUrl:url,reviewMode:'tmall'}),/指定商品/);
});

test('Tmall search extracts visible candidate titles and canonical ids only, no off-site targets or account data',async t=>{
 let chromium;
 try{({chromium}=await import(process.env.BROWSER_TEST_PLAYWRIGHT||'playwright'));}
 catch{t.skip('Run npm run setup:browser to enable the real-browser test');return;}
 const browser=await chromium.launch({headless:true,...(process.env.BROWSER_TEST_EXECUTABLE?{executablePath:process.env.BROWSER_TEST_EXECUTABLE}:{})});t.after(()=>browser.close());
 const context=await browser.newContext({serviceWorkers:'block'});
 const origin='https://list.tmall.com',entry=origin+'/search_product.htm?q='+encodeURIComponent('花洒');
 const worker=createBrowserWorker({context,policy:{entryUrl:origin,allowedOrigins:[origin,'https://detail.tmall.com'],resourceOrigins:['https://assets.alicdn.com'],controls:[{selector:'button',actions:['click']}]}});
 t.after(()=>worker.close());
 await context.route('**/*',route=>route.fulfill({contentType:'text/html;charset=utf-8',body:'<!doctype html><title>登录账号</title><button>购物车</button>'+
  '<a href="//detail.tmall.com/item.htm?sku=foo&id=131&spm=bar">单头花洒</a><a href="https://detail.tmall.com/item.htm?id=131">已重复</a>'+
  '<a hidden href="//detail.tmall.com/item.htm?id=777">隐藏链接</a><a href="https://fake.detail.tmall.com/item.htm?id=111">别的站点</a>'}));
 const args={sessionId:'search',entryUrl:entry,reviewMode:'tmall_search'};
 await assert.rejects(worker.call('workbench_browser_snapshot',{...args,entryUrl:entry+'&other=unsafe'}),/仅允许/);
 await assert.rejects(worker.call('workbench_browser_snapshot',{...args,entryUrl:'https://assets.alicdn.com/'}),/授权站点/);
 const page=await worker.call('workbench_browser_snapshot',args);
 assert.deepEqual(page.tables,[[['商品标题','天猫链接'],['单头花洒','https://detail.tmall.com/item.htm?id=131']]]);
 assert(!/登录账号|隐藏链接|购物车|spm|已重复/.test(JSON.stringify(page)));
 assert.deepEqual(page.controls,[]);
 await assert.rejects(worker.call('workbench_browser_snapshot',{sessionId:'search',entryUrl:entry}),/切换/);
});
