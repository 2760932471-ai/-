import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {reportEntries} from '../src/browser/report-sites.js';

const options={skip:!process.env.BROWSER_TEST_PLAYWRIGHT&&'Set BROWSER_TEST_PLAYWRIGHT'};
const table='<table><tr><th>排名</th><th>商品</th><th>支付买家数</th></tr><tr><td>1</td><td>厨房水槽</td><td>50~100</td></tr></table>';
const price='<div><span>价格带</span><label><input type="radio" name="p" checked>不限</label><label id="target"><input type="radio" name="p">165~350</label></div>';
const notice='<section class="sycm-popup" style="position:fixed;right:0;bottom:0;padding:12px;background:white">';
const close='<span class="icon-close" role="button" aria-label="关闭弹幕">×</span>';
async function fixture(t){
 const {chromium}=await import(process.env.BROWSER_TEST_PLAYWRIGHT);
 const browser=await chromium.launch({executablePath:process.env.BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox']});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:1180,height:720}});
 await page.route('**/*',async route=>{
  const file=new URL(route.request().url()).pathname.match(/^\/([a-z-]+\.js)$/)?.[1];
  return file?route.fulfill({contentType:'text/javascript',body:await readFile(new URL('../src/browser/'+file,import.meta.url))}):
   route.fulfill({contentType:'text/html;charset=utf-8',body:'<!doctype html><body></body>'});
 });
 const entry=reportEntries.sycm;
 const open=async (content,ranking=true)=>{
  await page.goto(new URL('/mc/free/market_rank?activeKey=item',entry).href);
  await page.evaluate(async ({entry,content,ranking})=>{
   const {observeScreen,interactScreen}=await import('/report-screen.js');
   document.body.innerHTML='<style>body{margin:0}#target,.icon-close{display:inline-block;padding:8px}</style>'+content;
   const args=['sycm',entry,'task-session'];
   window.read=()=>observeScreen(...args,'默认报表',false,ranking);
   window.act=ref=>interactScreen(...args,ref);
   window.clicks=[];
   document.addEventListener('click',event=>{
    clicks.push(event.target.id||event.target.className||event.target.tagName);
    if(event.target.matches('.icon-close'))event.target.parentElement.remove();
   },true);
  },{entry,content,ranking});
 };
 const find=async label=>{
  const screen=await page.evaluate(()=>read());
  const control=screen.controls?.find(c=>c.label===label);
  assert.ok(control,JSON.stringify(screen));
  return control.ref;
 };
 return {page,open,find};
}

test('生意参谋吸顶栏盖住价格带时移到可见处并复核，绝不点穿或操作替换后的控件',options,async t=>{
 const {page,open,find}=await fixture(t);
 const content='<header style="position:fixed;top:0;width:100%;height:110px;background:white;z-index:10">生意参谋 市场排行</header>'+
  '<div style="height:620px"></div>'+price+table+'<div style="height:850px"></div>';
 for(const change of [false,true]){
  await open(content);
  await page.evaluate(()=>scrollTo(0,590));
  const ref=await find('价格带 · 165-350');
  await page.evaluate(change=>{
   const el=document.querySelector('#target'),box=el.getBoundingClientRect();
   if(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2).tagName!=='HEADER')throw Error('missing header');
   if(change)window.onscroll=()=>{if(scrollY!==590)el.replaceWith(el.cloneNode(true));};
  },change);
  assert.equal(await page.evaluate(ref=>act(ref),ref),change?'changed':'acted');
  assert.equal(await page.evaluate(()=>document.querySelector('#target input').checked),!change);
  assert.ok(await page.evaluate(()=>document.querySelector('#target').getBoundingClientRect().top>=110));
  assert.deepEqual(await page.evaluate(()=>clicks),change?[]:['target','INPUT']);
 }
});

test('生意参谋角落的问答提示不触发接管，已知弹幕和公告只点明确的关闭入口',options,async t=>{
 const {page,open}=await fixture(t);
 await open(table+notice+'<span>问</span>数据不一致</section>');
 const screen=await page.evaluate(()=>read());
 assert.equal(screen.condition,'ok');
 assert.equal(screen.tables[0][1][1],'厨房水槽');
 assert.deepEqual(await page.evaluate(()=>clicks),[]);
 for(const body of ['<h3>弹幕提醒</h3>市场排行功能更新'+close,
  '<h3>市场排行改版公告</h3><i class="icon-close" title="关闭">X</i>',
  '<h3>新手引导</h3><span class="icon-close">×</span>']){
  await open(table+notice+body+'</section>');
  assert.equal((await page.evaluate(()=>read())).condition,'loading');
  assert.equal((await page.evaluate(()=>read())).condition,'ok');
  assert.deepEqual(await page.evaluate(()=>clicks),['icon-close']);
 }
});

test('生意参谋待确认弹窗、遮罩与障碍物仍须停下，不能误点后面报表',options,async t=>{
 const {page,open,find}=await fixture(t);
 for(const extra of ['需支付费用','选择店铺','确认订购','同意条款','授权','<input>','<button>去看看</button>',close]){
  await open(table+notice+'<h3>弹幕提醒</h3>'+extra+close+'</section>');
  assert.equal((await page.evaluate(()=>read())).condition,'popup');
  assert.deepEqual(await page.evaluate(()=>clicks),[]);
 }
 for(const extra of ['<div class="mask" style="position:fixed;inset:0"></div>','<div role="dialog">问数据不一致</div>']){
  await open(table+notice+'问数据不一致</section>'+extra);
  assert.equal((await page.evaluate(()=>read())).condition,'popup');
  assert.deepEqual(await page.evaluate(()=>clicks),[]);
 }
 for(const transient of [false,true]){
  await open('<h2>市场排行</h2>'+price+table);
  const ref=await find('价格带 · 165-350');
  await page.evaluate(transient=>{
   const layer=document.createElement('div');
   layer.style='position:fixed;top:50px;left:0;width:420px;height:80px;background:white';
   document.body.append(layer);
   if(transient)setTimeout(()=>layer.remove(),60);
  },transient);
  assert.equal(await page.evaluate(ref=>act(ref),ref),transient?'acted':'popup');
  assert.deepEqual(await page.evaluate(()=>clicks),transient?['target','INPUT']:[]);
 }
});

test('生意参谋角落浮标盖住下一页时只使用榜单相邻的可见页码',options,async t=>{
 const {page,open,find}=await fixture(t);
 const pager='<div class="pagination" style="position:absolute;right:0;bottom:0">'+
  '<button aria-current="page">1</button><button id="second">2</button>'+
  '<button style="margin-right:250px">3</button><button id="next">下一页</button></div>';
 await open(table+pager+notice+'问数据不一致</section>');
 const ref=await find('下一页');
 assert.equal(await page.evaluate(ref=>act(ref),ref),'acted');
 assert.deepEqual(await page.evaluate(()=>clicks),['second']);
 await open(table+pager.replace('id="second"','disabled')+notice+'问数据不一致</section>');
 const obscured=await find('下一页');
 assert.equal(await page.evaluate(ref=>act(ref),obscured),'popup');
 assert.deepEqual(await page.evaluate(()=>clicks),[]);
});

test('生意参谋操作前的短暂遮罩和公告退出只等一次，控件失效后不能点击旧控件',options,async t=>{
 const {page,open,find}=await fixture(t);
 for(const issue of ['mask','notice','remount','verify','persistent','consent']){
  await open('<h2>市场排行</h2>'+price+table);
  const ref=await find('价格带 · 165-350');
  await page.evaluate(({issue,notice,close})=>{
   if(issue==='notice'||issue==='consent'){
    document.body.insertAdjacentHTML('beforeend',notice+'<h3>弹幕提醒</h3>'+(issue==='consent'?'请确认协议':'')+close+'</section>');
    return;
   }
   const layer=document.createElement('div');
   layer.style='position:fixed;inset:0;z-index:20';
   layer.className='mask';
   document.body.append(layer);
   if(issue!=='persistent')setTimeout(()=>{
    layer.remove();
    if(issue==='verify')document.body.insertAdjacentHTML('beforeend','<p>请完成安全验证</p>');
    if(issue==='remount'){
     const node=document.querySelector('#target');
     node.replaceWith(node.cloneNode(true));
    }
   },70);
  },{issue,notice,close});
  const expected={mask:'acted',notice:'acted',remount:'changed',verify:'login',persistent:'popup',consent:'popup'};
  assert.equal(await page.evaluate(ref=>act(ref),ref),expected[issue],issue);
  assert.deepEqual(await page.evaluate(()=>clicks),issue==='notice'?['icon-close','target','INPUT']:issue==='mask'?['target','INPUT']:[],issue);
  if(expected[issue]==='acted')assert.equal(await page.evaluate(ref=>act(ref),ref),'changed');
 }
});
