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
