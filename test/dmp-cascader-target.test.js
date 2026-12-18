import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {reportEntries} from '../src/browser/report-sites.js';

const entry=reportEntries.dmp;
const markup=`<!doctype html><style>li,button,div{line-height:30px}ul{display:inline-block;vertical-align:top}</style>
<h2>市场榜单</h2><div><span>分析类目</span><button id="picker" aria-controls="panel">家装主材/厨房/水槽套餐</button></div>
<div id="panel" hidden>
 <ul><li class="active">家装主材</li><li>五金/工具</li></ul>
 <ul><li id="old" class="active">厨房</li><li id="hardware"><div><span id="caption">卫浴五金</span><i>›</i></div></li></ul>
 <ul id="children"><li>水槽套餐</li><li>厨房龙头</li></ul>
</div>`;
async function fixture(t){
 const {chromium}=await import(process.env.BROWSER_TEST_PLAYWRIGHT);
 const browser=await chromium.launch({executablePath:process.env.BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox']});
 t.after(()=>browser.close());
 const tab=await browser.newPage();
 await tab.route('**/*',async route=>{
  const file=new URL(route.request().url()).pathname.match(/^\/([a-z-]+\.js)$/)?.[1];
  if(file)return route.fulfill({contentType:'text/javascript',body:await readFile(new URL('../src/browser/'+file,import.meta.url))});
  return route.fulfill({contentType:'text/html;charset=utf-8',body:markup});
 });
 await tab.goto(entry);
 await tab.evaluate(async url=>{
  const {observeScreen,interactScreen}=await import('/report-screen.js');
  window.observe=()=>observeScreen('dmp',url,'fixture','默认报表',false,true);
  window.act=ref=>interactScreen('dmp',url,'fixture',ref);
  window.clicks=[];
  picker.onclick=()=>panel.hidden=!panel.hidden;
  window.expand=()=>{
   old.classList.remove('active');
   caption.classList.add('active');
   document.querySelector('#children').innerHTML='<li id="shower"><span id="leaf">花洒</span></li><li>地漏</li>';
  };
  window.applyShower=()=>{
   clicks.push('花洒');
   picker.textContent='家装主材/卫浴五金/花洒';
   panel.hidden=true;
  };
 },entry);
 const select=async label=>{
  const before=await tab.evaluate(()=>observe());
  const found=before.controls.filter(c=>c.label===label);
  assert.equal(found.length,1,JSON.stringify({label,controls:before.controls.map(c=>c.label),section:before.section}));
  assert.equal(await tab.evaluate(ref=>act(ref),found[0].ref),'acted');
 };
 await select('分析类目');
 return {tab,select};
}
const skip=!process.env.BROWSER_TEST_PLAYWRIGHT&&'Set BROWSER_TEST_PLAYWRIGHT';
test('达摩盘在嵌套标题悬停后等待下级挂载，使用实际父级区分花洒，按下后不重复切换', {skip},async t=>{
 const {tab,select}=await fixture(t);
 await tab.evaluate(()=>{
  caption.addEventListener('mouseenter',()=>setTimeout(()=>{
   expand();
   leaf.addEventListener('mousedown',applyShower);
   leaf.addEventListener('click',()=>clicks.push('重复点击'));
  },260));
  hardware.addEventListener('click',()=>clicks.push('误点父级'));
 });
 await select('类目 · 卫浴五金');
 await select('类目 · 卫浴五金/花洒');
 assert.deepEqual(await tab.evaluate(()=>clicks),['花洒']);
 assert.equal((await tab.evaluate(()=>observe())).market.category,'家装主材/卫浴五金/花洒');
});

test('达摩盘悬停仅高亮行时仍点击同一可见标题，叶子切换后校验路径', {skip},async t=>{
 const {tab,select}=await fixture(t);
 await tab.evaluate(()=>{
  hardware.addEventListener('mouseover',()=>hardware.classList.add('active'));
  caption.addEventListener('click',()=>{
   clicks.push('卫浴五金');
   expand();
   shower.addEventListener('mouseenter',()=>shower.classList.add('active'));
   leaf.addEventListener('click',applyShower);
  });
 });
 await select('类目 · 卫浴五金');
 await select('类目 · 卫浴五金/花洒');
 assert.deepEqual(await tab.evaluate(()=>clicks),['卫浴五金','花洒']);
 assert.equal((await tab.evaluate(()=>observe())).market.category,'家装主材/卫浴五金/花洒');
});

test('达摩盘已选厨房仍高亮时，按唯一展开父级关联内层按钮，只提供一个花洒入口', {skip},async t=>{
 const {tab,select}=await fixture(t);
 await tab.evaluate(()=>{
  caption.addEventListener('pointerenter',()=>{
   expand();
   caption.setAttribute('aria-expanded','true');
   old.classList.add('active');
   leaf.setAttribute('mx-click','apply()');
   leaf.setAttribute('title','家装主材/卫浴五金/花洒');
   leaf.addEventListener('click',applyShower);
  });
 });
 await select('类目 · 卫浴五金');
 assert.deepEqual(await tab.evaluate(async()=>(await observe()).controls.filter(c=>/花洒/.test(c.label)).map(c=>c.label)),['类目 · 卫浴五金/花洒']);
 await select('类目 · 卫浴五金/花洒');
 assert.deepEqual(await tab.evaluate(()=>clicks),['花洒']);
});

test('达摩盘类目悬停中替换的节点、外部链接和写操作不能接收点击', {skip},async t=>{
 const {tab}=await fixture(t);
 await tab.evaluate(()=>{
  hardware.addEventListener('mouseover',()=>caption.replaceWith(caption.cloneNode(true)));
  hardware.addEventListener('click',()=>clicks.push('旧目标'));
  document.querySelector('#children').innerHTML='<li><span data-url="/delete">卫浴配件</span></li><li><a href="https://example.org/">花洒</a></li>';
 });
 const before=await tab.evaluate(()=>observe());
 assert.ok(!before.controls.some(c=>/花洒|卫浴配件/.test(c.label)));
 const parent=before.controls.find(c=>c.label==='类目 · 卫浴五金');
 assert.equal(await tab.evaluate(ref=>act(ref),parent.ref),'changed');
 assert.deepEqual(await tab.evaluate(()=>clicks),[]);
});
