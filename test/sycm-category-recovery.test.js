import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {reportEntries} from '../src/browser/report-sites.js';
import {createSelectionGuide} from '../src/workforce/selection-guide.js';

const guide=()=>createSelectionGuide('sycm',{category:'卫浴五金',channelGuide:'muyaju',qualitative:true},
 {subject:'product',question:'市场排行核对商品交易总量'},'近期哪些卫浴五金值得打样');
const page=(path,labels=[],scroll={})=>({
 section:['市场排行','商品','交易总量',...(path?['分析类目 · '+path]:[])],
 controls:labels.map(label=>({label,ref:randomUUID(),actions:['click']})),
 tables:[[['商品名称','支付买家数'],['厨房单槽','100~250']]],text:'厨房单槽',
 scroll:{position:0,up:false,down:false,report:true,...scroll}
});

test('生意参谋离开水槽分支，按新生效的上级重开筛选，优先选择目标，最终只采用核实的五金商品',()=>{
 const g=guide();
 const step=(path,labels,expected)=>{
  const frame=page(path,labels);
  const move=g.inspect(frame,false,frame.controls.find(c=>c.label==='类目 · 瓷砖'));
  assert.equal(move?.label,expected);
  assert.equal(move?.ref,frame.controls.find(c=>c.label===expected)?.ref);
  assert.deepEqual(frame.tables,[]);
  assert.equal(frame.text,'');
 };
 step('水槽单品',['类目 · 水槽套餐','分析类目'],'分析类目');
 step('水槽单品',['类目 · 家装主材','类目 · 厨房/水槽单品'],'类目 · 家装主材');
 step('家装主材',['分析类目'],'分析类目');
 step('家装主材',['类目 · 瓷砖','类目 · 卫浴五金','类目 · 厨房/水龙头'],'类目 · 卫浴五金');
 const good=page('家装主材/卫浴五金');
 good.tables[0].push(['增压手持花洒','12']);
 g.inspect(good);
 assert.deepEqual(good.tables[0].slice(1),[['增压手持花洒','12']]);
});

test('回找类目时滚动必须向上取得进展，不重发旧点击，缺失类目标题时不把旧行算作新证据',()=>{
 const g=guide();
 for(const [position,expected] of [[950,'up'],[350,'up'],[350,undefined],[800,undefined]]){
  const frame=page('水槽单品',['下一页'],{position,up:true});
  assert.equal(g.inspect(frame)?.value,expected);
  assert.deepEqual(frame.tables,[]);
 }
 assert.match(g.gap(),/尚未切换.*水槽单品.*没有可操作/);
 const first=page('水槽单品',['分析类目']);
 assert.equal(g.inspect(first).ref,first.controls[0].ref);
 const stuck=page('水槽单品',['分析类目']);
 assert.equal(g.inspect(stuck),undefined);
 assert.match(g.gap(),/未展开或切换未生效/);
 const missing=page('', ['下一页']);
 missing.tables[0][1][0]='手持花洒';
 assert.equal(g.inspect(missing),undefined);
 assert.deepEqual(missing.tables,[]);
});

test('水槽分支菜单展开时沿菜单滚动，不点背后的排行，停在同一位置时不循环',()=>{
 const g=guide();
 for(const [position,expected] of [[0,'down'],[310,'down'],[310,undefined]]){
  const frame=page('水槽单品',['分析类目','类目 · 水槽套餐','下一页'],{filter:'category',position,down:true});
  assert.equal(g.inspect(frame)?.value,expected);
  assert.deepEqual(frame.tables,[]);
 }
 assert.match(g.gap(),/类目菜单/);
});

test('生意参谋保留在榜单中部时，真实阅读器从水槽单品回到页首，用新入口切换卫浴五金',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT');
 const {chromium}=await import(process.env.BROWSER_TEST_PLAYWRIGHT);
 const browser=await chromium.launch({executablePath:process.env.BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox']});
 t.after(()=>browser.close());
 const tab=await browser.newPage({viewport:{width:1200,height:650}});
 const html='<!doctype html><meta charset="utf-8"><style>td{height:36px}table{width:90%}</style>'+
  '<nav><button class="active">市场排行</button></nav><div><span>切换类目</span><button id="picker">家装主材 ...&gt; 水槽单品</button></div>'+
  '<ul id="menu" role="listbox" aria-label="商品类目" hidden><li role="option">卫浴五金</li></ul>'+
  '<button role="tab" aria-selected="true">商品</button><section><b>榜单类型</b><button class="active">交易总量</button></section>'+
  '<table><thead><tr><th>排名</th><th>商品</th><th>所属店铺</th><th>支付买家数</th></tr></thead><tbody id="rows"></tbody></table>';
 await tab.route('**/*',route=>route.fulfill({contentType:'text/html;charset=utf-8',body:html}));
 const entry=reportEntries.sycm,session=randomUUID();
 await tab.goto(entry+'mc/free/market_rank');
 await tab.addScriptTag({content:await readFile(new URL('../browser-connector/report-reader.js',import.meta.url),'utf8')});
 await tab.evaluate(()=>{
  const picker=document.querySelector('#picker'),menu=document.querySelector('#menu'),rows=document.querySelector('#rows');
  const row=(i,name)=>'<tr><td>'+i+'</td><td>'+name+'</td><td>样例店</td><td>10~50</td></tr>';
  rows.innerHTML=Array.from({length:29},(_,i)=>row(i+1,'厨房水槽'+i)).join('');
  picker.onclick=()=>{menu.hidden=false;};
  menu.firstElementChild.onclick=()=>{menu.hidden=true;picker.textContent='家装主材/卫浴五金';rows.innerHTML=row(1,'手持花洒');};
  window.scrollTo(0,360);
 });
 const g=guide();
 const see=()=>tab.evaluate(args=>muyajuObserve(...args),['sycm',entry,session,'市场排行',false,true]);
 for(const label of ['向上滚动','分析类目','类目 · 卫浴五金']){
  const frame=await see();
  assert.equal(frame.condition,'ok');
  const step=g.inspect(frame);
  assert.equal(step?.label,label,JSON.stringify({section:frame.section,controls:frame.controls,gap:g.gap(),scroll:frame.scroll}));
  assert.deepEqual(frame.tables,[]);
  assert.equal(await tab.evaluate(args=>muyajuInteract(...args),['sycm',entry,session,step.ref,step.value]),'acted');
 }
 const final=await see();
 g.inspect(final);
 assert.match(JSON.stringify(final.tables),/手持花洒/);
 assert.doesNotMatch(JSON.stringify(final.tables),/厨房水槽/);
});
