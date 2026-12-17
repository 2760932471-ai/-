import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {reportEntries} from '../src/browser/report-sites.js';
import {reportTables} from '../src/browser/report-page.js';
import {rankingContext,createSelectionGuide} from '../src/workforce/selection-guide.js';

test('精确价带只采用委托指定的数字，跨档第一档为空也继续第二档',()=>{
 assert.equal(rankingContext('sycm','99–199 元手持花洒，哪些可打样','99–199 元'),'99-199');
 for(const [task,band] of [['手持花洒','99–199'],['99–199 元，不要自定义价格','99–199'],['99–199 元','100-1000'],['上新','9;10'],['99–199','0-99999']])
  assert.equal(rankingContext('sycm',task,band),true);
 const inspect=createSelectionGuide('sycm',{channelGuide:'muyaju',priceBand:'99-199元'},{subject:'product'}).inspect;
 const action=inspect({tables:[],section:['商品','交易总量','价格带 · 45-145'],
  controls:[{label:'价格带 · 145-360',actions:['click'],ref:'x'}]});
 assert.equal(action.ref,'x');
});

test('生意参谋自定义价格与达摩盘榜单保留实际统计期，隔离表单和失效控件',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT');
 const {chromium}=await import(process.env.BROWSER_TEST_PLAYWRIGHT);
 const browser=await chromium.launch({executablePath:process.env.BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox']});
 t.after(()=>browser.close());
 const tab=await browser.newPage();
 const script=await readFile(new URL('../browser-connector/report-reader.js',import.meta.url),'utf8');
 await tab.route('**/*',route=>route.fulfill({contentType:'text/html;charset=utf-8',body:'<!doctype html><body></body>'}));
 const see=(site='sycm',ranking='99-199')=>tab.evaluate(([site,entry,ranking])=>window.muyajuObserve(site,entry,'reading','默认报表',false,ranking),[site,reportEntries[site],ranking]);
 const click=async(page,label,expected='acted')=>{
  const ref=page.controls.find(c=>c.label===label)?.ref;
  assert.ok(ref,label+JSON.stringify(page));
  assert.equal(await tab.evaluate(([e,r])=>window.muyajuInteract('sycm',e,'reading',r),[reportEntries.sycm,ref]),expected);
 };
 await tab.goto(new URL('/mc/free/market_rank',reportEntries.sycm).href);
 await tab.evaluate(script);
 await tab.setContent('<nav><button class="active">市场排行</button></nav><section><span>切换类目</span><button>手持花洒</button></section>'+
  '<div role="tablist"><button role="tab" aria-selected="true">商品</button></div><div>统计时间 2025-12-10 ~ 2025-12-16</div>'+
  '<div>榜单类型<label><input type=radio name=b checked>交易总量</label><label><input type=radio name=b>交易增速</label></div>'+
  '<div><span>价格带</span><label><input type=radio name=p checked>不限</label><label><input type=radio name=p>45~145</label><label><input type=radio name=p>145~360</label>'+
  '<div><label><input type=radio name=p>自定义价格</label><div id=price hidden><input type=number placeholder="最低价"><input type=number placeholder="最高价"><button type=button>确定</button></div></div></div>'+
  '<table><tr><th>商品</th><th>店铺</th><th>支付买家数</th></tr><tr><td>手持花洒</td><td>卫浴店</td><td id=count>10~50</td></tr></table>');
 await tab.evaluate(()=>{
  document.querySelectorAll('[name=p]')[3].onchange=()=>document.querySelector('#price').hidden=false;
  document.querySelector('#price button').addEventListener('click',()=>document.querySelector('#count').innerText='50~100');
 });
 for(const range of [true,false,'199-99','99-199xyz','99-10000'])assert.ok(!(await see('sycm',range)).controls.some(c=>c.label.includes('自定义')));
 const open=await see();
 await click(open,'价格带 · 自定义');
 const apply=await see();
 await click(apply,'价格带 · 应用指定范围');
 const selected=await see();
 assert.ok(selected.section.includes('价格带 · 99-199'),JSON.stringify(selected));
 assert.deepEqual(reportTables(selected.tables)[0][1],['手持花洒','卫浴店','50~100','99-199','手持花洒','交易总量','2025-12-10~2025-12-16']);
 assert.deepEqual(await tab.locator('input[type=number]').evaluateAll(items=>items.map(i=>i.value)),['99','199']);
 await tab.evaluate(()=>{document.querySelector('#price input').value='12';});
 const again=await see();
 await tab.evaluate(()=>{document.querySelector('#price input').type='password';});
 await click(again,'价格带 · 应用指定范围','login');
 assert.equal(await tab.locator('#price input').first().inputValue(),'12');
 await tab.goto(reportEntries.dmp);
 await tab.evaluate(script);
 await tab.setContent('<h2>市场榜单</h2><div><span>分析类目</span><button>家装主材/卫浴/花洒</button></div>'+
  '<div><span>分析周期</span><button>近7天</button></div><div>榜单主体<label><input type=radio checked>宝贝</label></div>'+
  '<div>榜单类型<button class=active>热销新品</button></div><span>分析周期：2025-12-09~2025-12-15</span><span>对比周期：2025-12-02~2025-12-08</span>'+
  '<table><tr><th>排名</th><th>宝贝名称</th><th>所属店铺</th><th>成交件数</th><th>付费点击量</th><th>付费点击量环比</th></tr>'+
  '<tr><td>1</td><td>三档手持花洒 ID: 1063035107970 上架157天</td><td>卫浴店</td><td>250~500</td><td>1万~2.5万</td><td>+0%~10%</td></tr></table>');
 const dmp=await see('dmp',true);
 assert.ok(dmp.tables.length,JSON.stringify(dmp));
 const [header,cells]=reportTables(dmp.tables)[0];
 const read=Object.fromEntries(header.map((key,i)=>[key,cells[i]]));
 assert.equal(read.统计周期,'2025-12-09~2025-12-15');
 assert.equal(read.上架天数,'157');
 assert.equal(read.商品ID,'1063035107970');
 assert.equal(read.榜单,'热销新品');
 assert.equal(read.类目,'家装主材/卫浴/花洒');
 assert.equal(read.成交件数,'250~500');
});
