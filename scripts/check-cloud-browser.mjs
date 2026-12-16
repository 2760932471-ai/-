// Exercise the packaged extension with local pages routed to the two platform hosts.
// Test profile pre-grants the sites and the workbench instead of interacting with Chrome permission UI.
import assert from 'node:assert/strict';
import {mkdtemp,cp,readFile,writeFile,rm} from 'node:fs/promises';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const simulated=process.argv.includes('--simulate-extension-api');
const dir=await mkdtemp('/tmp/cloud-check-'),ext=dir+'/extension';
let ctx,secondTarget,additionalSources;
try{
 await cp('browser-connector',ext,{recursive:true,dereference:true});
 const manifest=JSON.parse(await readFile(ext+'/manifest.json'));
 manifest.host_permissions=[...manifest.host_permissions,...manifest.optional_host_permissions,'http://127.0.0.1/*'];delete manifest.optional_host_permissions;
 await writeFile(ext+'/manifest.json',JSON.stringify(manifest));
 ctx=await chromium.launchPersistentContext(dir+'/profile',{executablePath:'/usr/bin/chromium',headless:true,ignoreDefaultArgs:simulated?[]:['--disable-extensions'],args:['--no-sandbox',...(simulated?[]:['--disable-extensions-except='+ext,'--load-extension='+ext])]});
 const sw=simulated?null:ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker',{timeout:10000});
 const page=await ctx.newPage(),source=await ctx.newPage(),target=await ctx.newPage();
 await page.route('http://127.0.0.1/**',r=>r.fulfill({contentType:'text/html; charset=utf-8',path:'deliverables/ai-platform-preview.html'}));
 await source.route('https://example.meituan.com/**',r=>r.fulfill({contentType:'text/html; charset=utf-8',body:'<h1>周末双人餐</h1><span itemprop="price">98</span><p itemprop="description">限周末预约</p>'}));
 await target.route('https://example.goofish.com/**',r=>r.fulfill({contentType:'text/html; charset=utf-8',body:'<form><input aria-label="商品标题"><textarea aria-label="商品描述"></textarea><input aria-label="销售价"><button type="submit">发布</button></form>'}));
 await source.goto('https://example.meituan.com/deal');await target.goto('https://example.goofish.com/sell');
 await target.evaluate(()=>document.addEventListener('submit',e=>{e.preventDefault();document.title='submitted';}));
 await page.goto('http://127.0.0.1/#ai-config/market');await page.getByRole('button',{name:'云电脑浏览器',exact:true}).click();
 assert.match(await page.getByRole('link',{name:'下载 Chrome 扩展 v1.13.10'}).getAttribute('href'),/^data:application\/zip/);
 await page.bringToFront();
 // Same document-bound binding used after the user grants activeTab in the extension popup.
 if(simulated){
  const opened=[];let listener,external,pair={tabId:1,doc:'document',workspace:'default',scope:'http://127.0.0.1/'};
  const pages=new Map([[2,source],[3,target]]);secondTarget=()=>pages.set(4,target);
  additionalSources=async()=>{
   for(const [id,url,title,price] of [[5,'https://detail.1688.com/offer/123.html','角阀 A','12'],[6,'https://www.goofish.com/item?id=321&tracking=no','角阀 B','18']]){
    const tab=await ctx.newPage();await tab.route(url,r=>r.fulfill({contentType:'text/html; charset=utf-8',body:'<h1>'+title+'</h1><meta itemprop="price" content="'+price+'"><section id="product-attributes"><dl><dt>镜片颜色</dt><dd>灰色</dd></dl></section><meta property="og:image" content="https://cbu01.alicdn.com/img/ibank/sample.jpg">'}));await tab.goto(url);pages.set(id,tab);
   }
   return pages.get(5);
  };
  globalThis.chrome={
   runtime:{onMessage:{addListener:fn=>{listener=fn;}},onMessageExternal:{addListener:fn=>{external=fn;}}},permissions:{contains:async()=>true},
   storage:{session:{get:async()=>({pair}),remove:async()=>{pair=null;}}},
   tabs:{create:async tab=>{opened.push(tab);},query:async({url})=>url==='https://s.1688.com/*'?opened:[...pages].filter(([,p])=>new URL(p.url()).hostname.endsWith(url.includes('meituan')?'meituan.com':url.includes('goofish')?'goofish.com':url.includes('detail.1688')?'detail.1688.com':'s.1688.com')).map(([id,p])=>({id,url:p.url()}))},
   scripting:{executeScript:async({target,func,args})=>[{result:await pages.get(target.tabId).evaluate(func,args[0])}]}
  };
  await import('../browser-connector/worker.js');
  for(const [tabId,workspace,origin] of [[1,'another','http://127.0.0.1/'],[2,'default','http://127.0.0.1/'],[1,'default','http://localhost/']]){
   const reply=await new Promise(resolve=>external({op:'workspaceBrowser',action:'tabs',workspace},{tab:{id:tabId,windowId:1},documentId:'new',url:origin},resolve));
   assert(reply.error);
  }
  const goalSearch={op:'workspaceBrowser',action:'openSearch',workspace:'default',query:'花洒',key:crypto.randomUUID()};
  const request=cmd=>new Promise(resolve=>external(cmd,{tab:{id:1,windowId:9},documentId:'document',url:'http://127.0.0.1/'},resolve));
  assert((await request({...goalSearch,key:'bad'})).error);
  assert.equal((await request(goalSearch)).value,true);assert.equal((await request(goalSearch)).value,true);
  assert.equal(opened.length,1);assert.equal(opened[0].windowId,9);assert.equal(opened[0].active,false);
  const openedUrl=new URL(opened[0].url);assert.equal(openedUrl.host,'s.1688.com');assert.equal(openedUrl.searchParams.get('keywords'),'花洒');assert.equal(openedUrl.hash,'#pick-'+goalSearch.key);
  await page.exposeFunction('simulateMessage',cmd=>new Promise(resolve=>listener(cmd,{tab:{id:1,windowId:1},documentId:'document'},resolve)));
  await page.exposeFunction('externalMessage',cmd=>new Promise(resolve=>external(cmd,{url:'http://127.0.0.1/#ai-config/market',tab:{id:1,windowId:1},frameId:0,documentId:'restored-document'},resolve)));
  const runtime=()=>{window.chrome.runtime={sendMessage:(id,msg,cb)=>typeof id==='string'?window.externalMessage(msg).then(cb):window.simulateMessage(id)};};
  await page.addInitScript(runtime);await page.evaluate(runtime);
  await page.addScriptTag({content:await readFile(ext+'/bridge.js','utf8')});
 }else await sw.evaluate(async()=>{
  const [tab]=await chrome.tabs.query({url:'http://127.0.0.1/*'});
  const [probe]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:()=>document.querySelector('[data-cloud-workspace]').dataset.cloudWorkspace});
  await chrome.storage.session.set({pair:{tabId:tab.id,doc:probe.documentId,workspace:probe.result}});
  await chrome.scripting.executeScript({target:{tabId:tab.id},files:['bridge.js']});
 });
 await page.getByText('当前浏览器已连接',{exact:true}).waitFor();
 if(simulated){
  await page.reload();
  await page.getByText('当前浏览器已连接',{exact:true}).waitFor();
 }
 assert.equal(await page.locator('[data-cloud-workspace] [data-new]').count(),0);
 assert(!await page.getByRole('link',{name:'下载 Chrome 扩展 v1.13.10'}).isVisible());
 await page.locator('.sidebar-create').click();assert.equal(await page.locator('#goal').inputValue(),'');await page.locator('#close-dialog').click();
 assert.equal(await page.locator('#cloud-source').count(),0);
 await page.getByText('读取这件商品',{exact:true}).click();
 await page.locator('#cloud-draft').waitFor();assert.equal(await page.locator('#cloud-draft [name=title]').inputValue(),'周末双人餐');
 assert.equal(await page.locator('#cloud-target').count(),0);
 if(simulated){
  secondTarget();await page.getByRole('button',{name:'刷新连接状态'}).click();
  await page.locator('#cloud-target').waitFor({state:'attached'});assert.equal(await page.locator('#cloud-target').inputValue(),'');assert(await page.locator('#cloud-draft .primary').isDisabled());
  await page.locator('#cloud-target').selectOption('3');
 }
 await page.locator('#cloud-draft [name=price]').fill('110.50');
 await page.locator('#cloud-draft [name=confirmed]').check();
 await target.locator('textarea').fill('已有草稿');
 await page.getByRole('button',{name:'填写到闲鱼，停在发布前'}).click();
 await page.waitForFunction(()=>document.querySelector('[data-cloud-workspace] [role=status]')?.textContent.includes('已有不同内容')||document.querySelector('[data-cloud-workspace] [role=status]')?.textContent.includes('核对目标页面'));
 assert.equal(await target.locator('input').first().inputValue(),'');
 await target.locator('textarea').fill('');
 await page.getByRole('button',{name:'填写到闲鱼，停在发布前'}).click();await page.getByText(/已填入网页的标题/).waitFor();
 assert.deepEqual(await target.locator('input,textarea').evaluateAll(els=>els.map(el=>el.value)),['周末双人餐','限周末预约','110.50']);assert.notEqual(await target.title(),'submitted');
 if(simulated){
  const gallery=await additionalSources();
  const detail=await page.evaluate(()=>window.externalMessage({op:'workspaceBrowser',action:'offerDetail',workspace:'default',sku:'123'}));
  assert.equal(detail.value.sku,'123');assert(detail.value.facts.includes('镜片颜色：灰色'));assert.equal(detail.value.photo,'https://cbu01.alicdn.com/img/ibank/sample.jpg');

  const fixture=await readFile('public/product-demo.png'),realFetch=globalThis.fetch;
  try{
   globalThis.fetch=async(url,options)=>{
    assert.equal(url,detail.value.photo);assert.equal(options.credentials,'omit');
    return new Response(fixture,{headers:{'content-type':'image/png'}});
   };
   const downloaded=await page.evaluate(()=>window.externalMessage({op:'workspaceBrowser',action:'offerDetail',workspace:'default',sku:'123',download:true}));
   assert.equal(downloaded.value.base64,fixture.toString('base64'));
  }finally{globalThis.fetch=realFetch;}
  // Supplier galleries can use opaque class names and display a login banner
  // next to fully public images. Simulate a CDN refusing the extension request.
  const hero='https://cbu01.alicdn.com/img/ibank/O1CN01cat!!221000-0-cib.jpg_790x10000Q75.jpg_.webp';
  await gallery.route('https://cbu01.alicdn.com/**',route=>route.fulfill({
   contentType:'image/png',body:fixture,headers:{'Access-Control-Allow-Origin':'*'}
  }));
  await gallery.setContent(`<h1>猫粮</h1><div style="display:flex;gap:8px"><div style="width:60px">
   <img width="56" height="56" src="${hero}?view=1"><img width="56" height="56" src="${hero}?view=2">
   </div><img width="360" height="360" src="${hero}"></div><p>登录后查看更多优惠</p>
   <input hidden type="password"><footer><img src="${hero}?other"></footer>`);
  await gallery.locator('img').nth(2).evaluate(img=>img.decode());
  try{
   globalThis.fetch=async()=>new Response('',{status:403});
   const result=await page.evaluate(()=>window.externalMessage({op:'workspaceBrowser',action:'offerDetail',workspace:'default',sku:'123',download:true}));
   assert.equal(result.value?.photo,hero);
   assert(Buffer.from(result.value.base64,'base64').subarray(0,2).equals(Buffer.from([0xff,0xd8])));
  }finally{globalThis.fetch=realFetch;await gallery.reload();}
  await page.locator('.sidebar-create').click();await page.locator('#goal').fill('比较候选商品报价');await page.locator('#submit-task').click();
  await page.locator('.goal-tabs [data-tab=tasks]').click();await page.getByRole('button',{name:'读取或补入候选报价'}).click();
  const dialog=page.getByRole('dialog',{name:'比较候选报价'});
  await dialog.getByRole('button',{name:'从浏览器读取'}).click();
  await page.waitForFunction(()=>document.querySelectorAll('.offer-fields').length===3);
  const urls=await dialog.locator('[name=source]').evaluateAll(inputs=>inputs.map(i=>i.value).sort());
  assert.deepEqual(urls,['https://detail.1688.com/offer/123.html','https://example.meituan.com/deal','https://www.goofish.com/item?id=321']);
  await dialog.getByRole('button',{name:'保存并继续比较'}).click();await dialog.waitFor({state:'hidden'});
  await page.getByText('3 / 3 步完成',{exact:true}).waitFor();
  await page.goto('http://127.0.0.1/#ai-config/market');await page.getByText('当前浏览器已连接',{exact:true}).waitFor();
 }
 const disconnect=page.getByRole('button',{name:'断开工作空间连接'});
 if(!await disconnect.isVisible())await page.getByText('安装、更新与连接',{exact:true}).click();
 await disconnect.click();await page.getByText('已断开工作空间连接。',{exact:true}).waitFor();
 console.log((simulated?'SIMULATED EXTENSION API: ':'')+'PASS bound document, tab discovery, product read, existing draft protection, field fill without submit, disconnect');
}finally{await ctx?.close();await rm(dir,{recursive:true,force:true});}
