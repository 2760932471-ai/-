import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {reportEntries} from '../src/browser/report-sites.js';

test('边界 BI 触发真实上新监控卡片并核对页面变化，不把外层已派发当作已取数',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT');
 const {chromium}=await import(process.env.BROWSER_TEST_PLAYWRIGHT);
 const browser=await chromium.launch({executablePath:process.env.BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox']});
 t.after(()=>browser.close());
 const page=await browser.newPage(),entry=reportEntries.bi;
 await page.route('**/*',r=>r.fulfill({contentType:'text/html;charset=utf-8',body:'<body></body>'}));
 await page.goto(entry);
 await page.addScriptTag({content:await readFile(new URL('../browser-connector/report-reader.js',import.meta.url),'utf8')});
 const see=()=>page.evaluate(e=>globalThis.muyajuObserve('bi',e,'tile','默认报表'),entry);
 const click=ref=>page.evaluate(([e,r])=>globalThis.muyajuInteract('bi',e,'tile',r),[entry,ref]);
 const details='<p>实时追踪新品市场表现，快速调整营销与生产策略以适应市场反馈。</p>';
 const tile='<div class="app-card" id="target"><div>上新监控</div>'+details+'</div>';
 const show=body=>page.evaluate(([e,html])=>{
  history.replaceState(null,'',e);
  document.body.innerHTML='<h2>竞争分析</h2>'+html;
  window.activated=0;
  document.getElementById('target').addEventListener('click',()=>{
   window.activated++;
   history.pushState(null,'','/app/#/reports/newGoods');
   document.body.innerHTML='<h2>上新监控</h2><table><tr><th>店铺</th><th>商品名称</th><th>上新日期</th></tr>'+
    '<tr><td>样品店</td><td>手持花洒</td><td>2026-01-13</td></tr></table>';
  });
 },[entry,body]);

 // 1.14.6 returned "acted" for an inert wrapping div, never dispatching
 // to the real app tile. Assert its listener and data, not only the receipt.
 for(const html of [
  '<div>'+tile+'</div>',
  '<div class="module">'+tile.replace('app-card','item')+'</div>',
  '<div class="layout-item">'+tile+'</div>',
  '<div style="cursor:pointer">'+tile+'</div>',
  '<div class="module">'+tile.replace('<div>上新监控','<span>NEW</span><div>上新监控')+'</div>',
  '<div class="module">'+tile+'<div>AI助手</div></div>',
  '<div class="module">'+tile.replace(details,'')+'</div>'
 ]){
  await show(html);
  const before=await see();
  assert.deepEqual(before.controls.map(c=>c.label),['上新监控'],html);
  assert.equal(await click(before.controls[0].ref),'acted');
  assert.equal(await page.evaluate(()=>window.activated),1,html);
  const after=await see();
  assert.equal(after.tables[0][1][1],'手持花洒');
  assert.match(after.url,/reports\/newGoods$/);
 }
 await show('<div class="module">'+tile+'</div>');
 const before=await see();
 await page.evaluate(()=>{
  const target=document.getElementById('target');
  target.replaceWith(target.cloneNode(true));
 });
 assert.equal(await click(before.controls[0].ref),'changed');
 for(const invalid of [
  '<div class="module">'+tile+'<div>立即购买</div></div>',
  '<div class="module">'+tile.replace('id="target"','id="target" title="开通权限"')+'</div>',
  '<div class="module">'+tile.replace('id="target"','id="target" style="pointer-events:none"')+'</div>',
  '<a href="https://example.org/">'+tile+'</a>'
 ]){
  await show(invalid);
  assert.deepEqual((await see()).controls,[],invalid);
 }
});
