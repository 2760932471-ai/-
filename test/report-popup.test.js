import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {reportEntries} from '../src/browser/report-sites.js';

const table='<table><tr><th>商品名称</th><th>排名</th></tr><tr><td>花洒</td><td>2</td></tr></table>';
const notice='<div class="ant-modal" role="dialog" style="position:fixed;top:20%;left:40%"><h3>系统公告</h3>示例更新<button aria-label="关闭">×</button></div>';
const options={skip:!process.env.BROWSER_TEST_PLAYWRIGHT&&'Set BROWSER_TEST_PLAYWRIGHT'};
async function fixture(t){
 const {chromium}=await import(process.env.BROWSER_TEST_PLAYWRIGHT);
 const browser=await chromium.launch({executablePath:process.env.BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox']});
 t.after(()=>browser.close());
 const page=await browser.newPage();
 await page.route('**/*',async route=>{
  const file=new URL(route.request().url()).pathname.match(/^\/([a-z-]+\.js)$/)?.[1];
  return file?route.fulfill({contentType:'text/javascript',body:await readFile(new URL('../src/browser/'+file,import.meta.url))}):
   route.fulfill({contentType:'text/html;charset=utf-8',body:'<!doctype html><body></body>'});
 });
 async function open(site,content){
  const entry=reportEntries[site];
  await page.goto(entry);
  await page.evaluate(async ([site,entry,content])=>{
   const {observeScreen,interactScreen}=await import('/report-screen.js');
   const {inspectReportPage}=await import('/report-page.js');
   const {dmpStep}=await import('/dmp-navigation.js');
   document.body.innerHTML=content;
   const args=[site,entry,'task-session'];
   window.see=()=>observeScreen(...args,'默认报表');
   window.loginCheck=()=>observeScreen(...args);
   window.readFixed=()=>inspectReportPage(site,entry,'默认报表');
   window.routeStep=dmpStep;
   window.act=(ref,scroll)=>interactScreen(...args,ref,scroll);
   window.clicks=[];
   document.addEventListener('click',e=>clicks.push(e.target.textContent),true);
  },[site,entry,content]);
 }
 return {page,open};
}

test('three dashboards dismiss a plain notice and observe fresh rows, without operating a login check or a fixed reader',options,async t=>{
 const {page,open}=await fixture(t);
 for(const site of ['dmp','sycm','bi']){
  const dialog=site==='dmp'?'<div class="next-dialog"><div class="next-dialog-header">新手指引</div><a role="button" aria-label="关闭">×</a></div>':notice;
  await open(site,table+dialog);
  await page.evaluate(()=>document.querySelector('button,[role=button]').onclick=()=>{
   document.querySelector('[role=dialog],.next-dialog').remove();
   document.querySelector('td').textContent='新花洒';
  });
  assert.deepEqual(await page.evaluate(()=>loginCheck()),{condition:'popup'});
  assert.deepEqual(await page.evaluate(()=>readFixed()),{condition:'popup'});
  if(site==='dmp')assert.equal(await page.evaluate(()=>routeStep()),'popup');
  assert.deepEqual(await page.evaluate(()=>clicks),[]);
  assert.deepEqual(await page.evaluate(()=>see()),{condition:'loading'});
  const screen=await page.evaluate(()=>see());
  assert.equal(screen.condition,'ok');
  assert.deepEqual(screen.tables,[[['商品名称','排名'],['新花洒','2']]]);
  assert.doesNotMatch(JSON.stringify(screen),/系统公告|示例更新/);
  assert.deepEqual(await page.evaluate(()=>clicks),['×']);
 }
});

test('consent, account choice, sensitive controls, ambiguous notices and occluding masks stop before any read or click',options,async t=>{
 const {page,open}=await fixture(t);
 await open('sycm','');
 const close='<button>关闭</button>';
 for(const [content,condition='popup'] of [
  [notice.replace('示例更新','选择店铺账号')],[notice.replace('示例更新','服务条款及隐私协议')],
  [notice.replace('示例更新','购买服务')],[notice.replace('示例更新','请先登录'),'login'],
  [notice.replace('示例更新','请完成安全验证'),'login'],
  [notice+notice],['<dialog open>是否继续'+close+'</dialog>'],
  ['<div class="mask" style="position:fixed;inset:0"></div>'],
  ['<div style="position:fixed;inset:0"></div>'],
  [notice+'<div style="position:fixed;inset:0"></div>'],
  ...['<input type="checkbox">'+close,'<button type="submit">关闭</button>',
   '<button title="订购">关闭</button>','<button data-action="pay">关闭</button>',
   '<button>我知道了</button>','<a role="button" href="/pay">关闭</a>',close+'<button>继续</button>']
   .map(body=>['<div role="dialog"><h2>新手指引</h2>'+body+'</div>'])
 ]){
  await page.evaluate(content=>document.body.innerHTML=content,table+content);
  assert.deepEqual(await page.evaluate(()=>see()),{condition},content);
  assert.deepEqual(await page.evaluate(()=>clicks),[],content);
 }
 await page.evaluate(()=>document.querySelector('[role=dialog]').hidden=true);
 assert.equal((await page.evaluate(()=>see())).condition,'ok');
});

test('a late popup invalidates handles, interrupts hover and scroll, and a persistent prompt cannot repeat a click',options,async t=>{
 const {page,open}=await fixture(t);
 await open('dmp','<nav><button id="menu">市场</button></nav>'+table+'<div style="height:2000px"></div>');
 const initial=await page.evaluate(()=>see());
 await page.evaluate(content=>document.body.insertAdjacentHTML('beforeend',content),notice);
 assert.equal(await page.evaluate(()=>act(null,'down')),'loading');
 await page.waitForTimeout(850);
 assert.deepEqual(await page.evaluate(()=>see()),{condition:'popup'});
 assert.deepEqual(await page.evaluate(()=>[scrollY,clicks]),[0,['×']]);
 await page.evaluate(()=>document.querySelector('[role=dialog]').remove());
 assert.equal(await page.evaluate(ref=>act(ref),initial.controls[0].ref),'changed');
 const fresh=await page.evaluate(()=>see());
 await page.evaluate(()=>document.querySelector('#menu').onmouseover=()=>{
  document.body.insertAdjacentHTML('beforeend','<dialog open style="position:fixed;top:20%">确认开通<button>关闭</button></dialog>');
 });
 assert.equal(await page.evaluate(ref=>act(ref),fresh.controls[0].ref),'popup');
 assert.deepEqual(await page.evaluate(()=>clicks),['×']);
});

test('a small floating blocker prevents click-through and a visible filter list remains usable',options,async t=>{
 const {page,open}=await fixture(t);
 await open('sycm','<button>搜索排行</button>'+table);
 const menu=await page.evaluate(()=>see());
 await page.evaluate(()=>document.body.insertAdjacentHTML('beforeend','<div id="block" style="position:fixed;top:0;left:0;width:200px;height:50px">临时提示</div>'));
 assert.equal(await page.evaluate(ref=>act(ref),menu.controls[0].ref),'popup');
 assert.deepEqual(await page.evaluate(()=>clicks),[]);
 await page.evaluate(()=>{
  document.getElementById('block').remove();
  document.body.insertAdjacentHTML('beforeend','<div role="listbox" class="popup" aria-label="类目" style="position:fixed;inset:0"><div role="option">花洒</div></div>');
 });
 const filters=await page.evaluate(()=>see());
 assert.equal(filters.condition,'ok');
 const option=filters.controls.find(c=>c.label==='类目 · 花洒');
 assert.equal(await page.evaluate(ref=>act(ref),option.ref),'acted');
 assert.deepEqual(await page.evaluate(()=>clicks),['花洒']);
});

const anchoredTour='<div class="mask" style="position:fixed;inset:0;z-index:12;background:rgba(0,0,0,.4)"></div>'+
 '<div id="tour" style="position:absolute;left:13%;top:15%;width:300px;z-index:13;background:white">'+
 '<div><b>1</b> / 5</div><p>原「消费者」板块已迁入「人群」板块</p>'+
 '<button type="button">下一步</button><span id="exit">关闭引导</span></div>';

test('生意参谋关闭公告和新版提示后只读取新页面，跳过推广入口和业务确认',options,async t=>{
 const {page,open}=await fixture(t);
 const box=(title,content)=>'<div class="oui-dialog" style="position:fixed;left:40%;top:15%"><h3>'+title+'</h3>'+content+'</div>';
 const close='<i class="oui-dialog-close" style="display:inline-block;width:25px;height:25px"></i>';
 await open('sycm',table);
 await page.evaluate(()=>document.addEventListener('click',e=>{
  if(e.target.closest('.oui-dialog')){
   document.querySelector('.oui-dialog').remove();
   document.querySelector('td').textContent='新版商品';
  }
 }));
 for(const unsafe of [box('升级通知','需同意服务协议'+close),box('新功能上线','选择店铺'+close),
      box('系统公告','前往订购'+close),box('新版本介绍','<button>继续办理</button>'+close),
      box('账号确认','<button>我知道了</button>'),box('新功能上线',close+close)]){
  await page.evaluate(html=>document.body.innerHTML=html,table+unsafe);
  assert.equal((await page.evaluate(()=>see())).condition,'popup');
  assert.deepEqual(await page.evaluate(()=>clicks),[]);
 }
 for(const popup of [box('市场排行改版公告','<a href="/mc/intro">查看详情</a>'+close),
     box('新功能上线','市场洞察新功能已上线<button type="button">我知道了</button>')]){
  await page.evaluate(html=>document.body.innerHTML=html,table+popup);
  assert.equal((await page.evaluate(()=>see())).condition,'loading');
  assert.equal((await page.evaluate(()=>see())).tables[0][1][0],'新版商品');
 }
 assert.deepEqual(await page.evaluate(()=>clicks),['','我知道了']);
});

test('the DMP offset 1/5 tour closes only the explicit exit, without walking the tour or a covered report',options,async t=>{
 const {page,open}=await fixture(t);
 for(const tour of [anchoredTour,anchoredTour.replace('<span id="exit">关闭引导</span>','<button id="exit"><span>关闭引导</span></button>')]){
  // Revisiting DMP's fragment route can preserve the same document and
  // one-shot dismissal guard. These are two independent merchant pages.
  await page.goto('about:blank');
  await open('dmp',table+tour);
  await page.evaluate(()=>document.querySelector('#exit').addEventListener('click',()=>{
   document.querySelector('#tour').remove();
   document.querySelector('.mask').remove();
   document.querySelector('td').textContent='关闭后显示的手持花洒';
  }));
  assert.deepEqual(await page.evaluate(()=>loginCheck()),{condition:'popup'});
  assert.deepEqual(await page.evaluate(()=>readFixed()),{condition:'popup'});
  assert.equal(await page.evaluate(()=>routeStep()),'popup');
  assert.deepEqual(await page.evaluate(()=>clicks),[]);
  assert.deepEqual(await page.evaluate(()=>see()),{condition:'loading'});
  const result=await page.evaluate(()=>see());
  assert.equal(result.condition,'ok');
  assert.equal(result.tables[0][1][0],'关闭后显示的手持花洒');
  assert.doesNotMatch(JSON.stringify(result),/消费者|人群|引导|下一步/);
  assert.deepEqual(await page.evaluate(()=>clicks),['关闭引导']);
 }
});

test('guided reader refuses ambiguous or sensitive tours and avoids repeated dismissals on remount',options,async t=>{
 const {page,open}=await fixture(t);
 await open('dmp',table);
 for(const addition of ['<span>关闭引导</span>','<button>我知道了</button>','请确认是否同意协议','授权开通服务',
  '切换店铺','立即订购','<input>','<a href="/buy">下一步</a>','<button aria-label="购买">下一步</button>']){
  const content=anchoredTour.replace('<p>', '<p>'+addition);
  await page.evaluate(content=>document.body.innerHTML=content,table+content);
  assert.deepEqual(await page.evaluate(()=>see()),{condition:'popup'},addition);
  assert.deepEqual(await page.evaluate(()=>clicks),[],addition);
 }
 for(const content of [anchoredTour.replace('id="exit"','id="exit" data-action="submit"'),
     anchoredTour.replace('id="exit"','id="exit" title="立即授权"'),
     anchoredTour.replace('关闭引导','确认'),anchoredTour.replace('/ 5','/ 0'),anchoredTour+notice]){
  await page.evaluate(content=>document.body.innerHTML=content,table+content);
  assert.deepEqual(await page.evaluate(()=>see()),{condition:'popup'},content);
  assert.deepEqual(await page.evaluate(()=>clicks),[],content);
 }
 await page.evaluate(content=>document.body.innerHTML=content,table+anchoredTour);
 assert.deepEqual(await page.evaluate(()=>see()),{condition:'loading'});
 await page.evaluate(content=>document.body.innerHTML=content,table+anchoredTour);
 await page.waitForTimeout(850);
 assert.deepEqual(await page.evaluate(()=>see()),{condition:'popup'});
 assert.deepEqual(await page.evaluate(()=>clicks),['关闭引导']);
});
