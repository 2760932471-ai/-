import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {reportEntries,reportView} from '../src/browser/report-sites.js';
import {reportTables,readReport,inspectReportPage} from '../src/browser/report-page.js';
import {dashboardState} from '../src/browser/report-access.js';

const source=await readFile(new URL('../browser-connector/report-reader.js',import.meta.url),'utf8');
const table='<table><tr><th>商品</th><th>排名</th><th>账号</th></tr>'+
 '<tr><td>花洒<span hidden>隐藏</span></td><td>2</td><td>私密</td></tr>'+
 '<tr aria-hidden="true"><td>不可见</td><td>1</td><td>私密</td></tr></table>';

test('the isolated report script bundles the same checks and table projection as the workbench',()=>{
 for(const fn of [reportTables,readReport,reportView,dashboardState,inspectReportPage])assert(source.includes(String(fn)));
 assert.doesNotMatch(source,/\beval\s*\(|new Function\b|\bfetch\s*\(|document\.cookie|\b(?:session|local)Storage\b/);
});

async function fixture(t){
 const {chromium}=await import(process.env.BROWSER_TEST_PLAYWRIGHT);
 const browser=await chromium.launch({executablePath:process.env.BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox']});
 t.after(()=>browser.close());
 const page=await browser.newPage();
 await page.route('**/*',route=>route.fulfill({contentType:'text/html;charset=utf-8',body:'<!doctype html><body></body>'}));
 const open=async(url,html)=>{
  await page.goto(url);
  await page.evaluate(content=>{document.body.innerHTML=content;},html);
  // executeScript({files}) may run repeatedly in one isolated world.
  await page.addScriptTag({content:source});
  await page.addScriptTag({content:source});
 };
 const read=(site,entry=reportEntries[site],selector='首页',scroll)=>
  page.evaluate(args=>globalThis.muyajuReadReport(...args),[site,entry,selector,scroll]);
 return {page,open,read};
}

test('the Chrome reader distinguishes portal, gate and report and returns no unrelated page data',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT');
 const {page,open,read}=await fixture(t);
 const {dmp,bi}=reportEntries;
 await open('https://dmp.taobao.com/','<h1>达摩盘</h1> 虚构店铺 进入后台');
 assert.deepEqual(await read('dmp'),{condition:'portal'});
 await open(dmp,'<div class="spinner">达摩盘</div>');
 assert.deepEqual(await read('dmp'),{condition:'loading'});
 await open(dmp,'<input type="password" value="private">'+table);
 assert.deepEqual(await read('dmp'),{condition:'login'});
 await open(bi,'您好，-- IP 归属地：新加坡 Singapore');
 assert.deepEqual(await read('bi'),{condition:'region'});
 await open(bi,'无权访问'+table);
 assert.deepEqual(await read('bi'),{condition:'permission'});
 await open('https://dmp.taobao.com.example.org/',table);
 assert.deepEqual(await read('dmp','https://dmp.taobao.com.example.org/'),{condition:'unavailable'});
 await open(dmp.replace('#','?token=private#'),table);
 assert.deepEqual(await read('dmp'),{condition:'changed'});
 await open(dmp.replace('#','?spm=tracking#'),'<div>私密</div>'+table);
 assert.deepEqual(await read('dmp'),{condition:'ok',url:dmp,tables:[[['商品','排名'],['花洒','2']]],section:''});
 assert.deepEqual(await read('dmp',dmp,'#unapproved'),{condition:'changed'});
 assert.deepEqual(await read('dmp',dmp,'首页','left'),{condition:'changed'});
 await page.evaluate(()=>{
  document.body.style.minHeight='4000px';
  addEventListener('scroll',()=>history.replaceState(null,'','/elsewhere'),{once:true});
 });
 assert.deepEqual(await read('dmp',dmp,'首页','down'),{condition:'changed'});
});

test('the Chrome reader follows only known visible report menus and blocks auth changes mid-read',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT');
 const {page,open,read}=await fixture(t);
 const {sycm,dmp}=reportEntries;
 const [rank,home]=reportView('sycm','市场排行').routes.map(route=>route.url);
 await open(sycm,'<a href="/admin">市场排行</a><a hidden href="'+rank+'">市场排行</a><a href="'+home+'?spm=ad">市场洞察</a>');
 assert.deepEqual(await read('sycm',sycm,'市场排行'),{condition:'next',index:1});
 await open(home,'<a href="'+home+'">市场洞察</a><a href="'+rank+'">市场排行</a>');
 assert.deepEqual(await read('sycm',home,'市场排行'),{condition:'next',index:0});
 await open(rank,table+'<a href="'+home+'">市场洞察</a>');
 assert.deepEqual(await read('sycm',rank,'市场排行'),{condition:'ok',url:rank,tables:[[['商品','排名'],['花洒','2']]],section:''});
 await open(dmp,'<div role="tablist"><button role="tab" aria-controls="rank" aria-selected="true">热销新品</button></div>'+
  '<section id="rank" role="tabpanel">'+table+'</section>');
 assert.deepEqual(await read('dmp',dmp,'热销新品'),{condition:'ok',url:dmp,tables:[[['商品','排名','榜单'],['花洒','2','热销新品']]],section:'热销新品'});
 await page.evaluate(()=>{
  const tab=document.querySelector('button');
  tab.setAttribute('aria-selected','false');
  tab.addEventListener('click',()=>{
   tab.setAttribute('aria-selected','true');
   document.body.insertAdjacentHTML('afterbegin','<input type="password">');
  });
 });
 assert.deepEqual(await read('dmp',dmp,'热销新品'),{condition:'login'});
});

test('DMP identifies only one visible authorized entrance and refuses unrelated actions or sign-in walls',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT');
 const {open,page,read}=await fixture(t);
 const home='https://dmp.taobao.com/';
 const step=action=>page.evaluate(arg=>globalThis.muyajuDmpStep(arg),action);
 await open(home,'<button>进入达摩盘</button><div role="button" id="shop"><span>进入后台</span></div>'+
  '<button>退出账户</button><button hidden>进入后台</button><footer><a href="/logout">进入后台</a></footer>'+table);
 await page.evaluate(()=>{
  globalThis.log=[];
  document.addEventListener('click',e=>log.push(e.target.closest('button,[role=button]')?.id));
 });
 assert.deepEqual(await read('dmp'),{condition:'portal'});
 assert.equal(await step(),'enter-0');
 assert.equal(await step('enter-1'),'changed');
 assert.equal(await step('enter-0'),'clicked');
 assert.deepEqual(await page.evaluate(()=>log),['shop']);
 for(const [body,expected] of [
  ['<button>进入后台</button><button>进入后台</button>','ambiguous'],
  ['<a href="https://dmp.taobao.com.example.org">进入后台</a>','unapproved'],
  ['<a href="/delete">进入后台</a>','unapproved'],
  ['<a href="/index_new.html?session=abc">进入后台</a>','unapproved'],
  ['<a href="javascript:submit()">进入后台</a>','unapproved'],
  ['<button disabled>进入后台</button>','portal'],
  ['<form><button>进入后台</button></form>','portal'],
  ['<button>进入后台</button><input type="password">','login'],
  ['<button>进入后台</button>无权访问','permission'],
  ['<a target="_blank" href="/index_new.html#!/home">进入达摩盘</a>','enter-1']
 ]){
  await open(home,body);
  assert.equal(await step(),expected,body);
 }
 await open(home+'index_new.html#!/home','<button role="menuitem">市场排行</button>');
 assert.equal(await step(),'rank-0');
 await open(home+'index_new.html#!/home','<a href="/logout">市场排行</a>');
 assert.equal(await step(),'unapproved');
 await open(home+'manage/profile','<button>进入后台</button>');
 assert.equal(await step(),'changed');
 await open(reportEntries.dmp,'<button>进入后台</button><button>进入达摩盘</button>'+table);
 assert.deepEqual(await read('dmp'),{condition:'portal'});
});

test('a non-ARIA DMP board must be selected and refreshed before its table can be cited',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT');
 const {open,page,read}=await fixture(t),{dmp}=reportEntries;
 const header='<ul><li class="selected">热销新品</li><li id="wanted"><span>搜索热门</span></li><li>销量明星</li></ul>';
 const select=async refresh=>page.evaluate(change=>{
  globalThis.clicks=0;
  const wanted=document.querySelector('#wanted');
  wanted.addEventListener('click',()=>{
   clicks++;
   document.querySelector('.selected').className='';
   wanted.className='is-active';
   // Simulate a framework replacing the table with a clone that still
   // contains the old business cells but has refreshed non-report data.
   const table=document.querySelector('table');
   table.outerHTML=table.outerHTML.replaceAll('私密','其他字段');
   if(change)setTimeout(()=>{
    document.querySelector('td').textContent='目标花洒';
   },420);
  });
 },refresh);
 await open(dmp,header+table);
 await select(true);
 const result=await read('dmp',dmp,'搜索热门');
 assert.deepEqual(result,{condition:'ok',url:dmp,section:'搜索热门',tables:[[['商品','排名','榜单'],['目标花洒','2','搜索热门']]]});
 assert.equal(await page.evaluate(()=>clicks),1);
 await open(dmp,header+table);
 await select(false);
 assert.deepEqual(await read('dmp',dmp,'搜索热门'),{condition:'empty'});
 assert.equal(await page.evaluate(()=>clicks),1);
 await open(dmp,header+header+table);
 assert.deepEqual(await read('dmp',dmp,'搜索热门'),{condition:'ambiguous'});
 await open(dmp,header.replace('<span>搜索热门</span>','<a href="/pay">搜索热门</a>')+table);
 assert.deepEqual(await read('dmp',dmp,'搜索热门'),{condition:'ambiguous'});
 assert.equal(page.url(),dmp);
});
