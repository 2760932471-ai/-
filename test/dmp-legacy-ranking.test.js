import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {reportEntries} from '../src/browser/report-sites.js';

const category='家装主材/厨房/水槽套餐';
const header='<tr><th>排名</th><th>宝贝名称</th><th>所属店铺</th><th>成交件数</th><th>付费点击量</th><th>付费点击量环比</th><th>操作</th></tr>';
const row='<tr><td>1</td><td>厨房水槽套餐<span>ID: 106035107970</span><span>上架158天</span></td><td>厨卫店</td><td>250~500</td><td>1万~2.5万</td><td>+0%~10%</td><td>添加关注</td></tr>';
const table='<table>'+header+row+'</table>';
const pane=html=>'<div id="list" style="height:230px;overflow-y:auto;padding-top:0"><div style="height:295px"></div>'+html+'</div>';
const board=hot=>'<h1>市场榜单</h1><div><span>分析类目</span><button>'+category+'</button></div>'+
 '<div><span>榜单主体</span><span><span>店铺</span><span><strong class="active">宝贝</strong></span></span></div>'+
 '<div><span>榜单类型</span><span><span>销量明星</span><span>搜索热门</span><span>营销明星</span>'+hot+'</span></div>';
const assertRow=p=>{
 assert.equal(p.condition,'ok');
 assert.equal(p.market?.category,category);
 assert.equal(p.market?.subject,'宝贝');
 assert.ok(p.section.includes('热销新品'));
 assert.equal(p.tables.length,1);
 const [columns,values]=p.tables[0],get=name=>values[columns.indexOf(name)];
 assert.equal(get('宝贝名称'),'厨房水槽套餐');
 assert.equal(get('商品ID'),'106035107970');
 assert.equal(get('上架天数'),'158');
 assert.equal(get('成交件数'),'250~500');
 assert.equal(get('榜单'),'热销新品');
 assert.doesNotMatch(JSON.stringify(p),/添加关注/);
};

test('旧版达摩盘水槽榜可核对嵌套选中项和筛选栏下方的独立滚动表格',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT');
 const {chromium}=await import(process.env.BROWSER_TEST_PLAYWRIGHT);
 const browser=await chromium.launch({executablePath:process.env.BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox']});
 t.after(()=>browser.close());
 const tab=await browser.newPage({viewport:{width:1240,height:820}});
 await tab.route('**/*',async route=>{
  const file=new URL(route.request().url()).pathname.match(/^\/([a-z-]+\.js)$/)?.[1];
  if(file)return route.fulfill({contentType:'text/javascript',body:await readFile(new URL('../src/browser/'+file,import.meta.url))});
  return route.fulfill({contentType:'text/html;charset=utf-8',body:'<!doctype html><body></body>'});
 });
 const entry=reportEntries.dmp;
 await tab.goto(entry);
 const setup=async (hot,body=table,selector='热销新品')=>{
  await tab.setContent('<style>body{margin:0;line-height:2}</style>'+board(hot)+body);
  await tab.evaluate(async({entry,selector})=>{
   const {observeScreen,interactScreen}=await import('/report-screen.js');
   const session=crypto.randomUUID();
   window.read=()=>observeScreen('dmp',entry,session,selector,false,true);
   window.down=()=>interactScreen('dmp',entry,session,undefined,'down');
  },{entry,selector});
 };
 const read=()=>tab.evaluate(()=>window.read());
 const active='<span><strong class="active">热销新品</strong></span>';
 await t.test('起始厨房水槽榜接受完整面包屑，不能截取其他目录的一部分',async()=>{
  await setup(active);
  const path=label=>tab.locator('button').first().evaluate((el,text)=>{el.textContent=text;},label);
  for(const label of ['家装主材-厨房-水槽套餐','家装主材 → 厨房 → 水槽套餐']){
   await path(label);
   assertRow(await read());
  }
  await path('其他-家装主材-厨房-水槽套餐');
  assert.notEqual((await read()).market?.category,category);
 });
 await t.test('保留完整子标题及同组单选按钮的真实选中状态',async()=>{
  for(const hot of [active,active.replaceAll('strong','i'),'<label><input type="radio" checked>热销新品</label>',
   '<span style="color:#5363fa;background:rgba(255,255,255,.95);border-radius:18px">热销新品</span>']){
   await setup(hot);
   const page=await read();
   assertRow(page);
   assert.ok(!page.controls.some(c=>c.label==='热销新品'));
  }
  await setup(active,table.replace('ID:','ID ').replace('上架158天','已上架：158天'),'默认报表');
  assertRow(await read());
 });
 await t.test('未选中、矛盾标记、单独图标和外部表单不能提供热销新品依据',async()=>{
  for(const hot of ['<label><input type="radio">热销新品</label>','<span><i class="active"></i>热销新品</span>',
   '<span aria-selected="false"><strong class="active">热销新品</strong></span>',
   '<label for="outside"><input type="radio" checked>热销新品</label><input id="outside" type="radio">']){
   await setup(hot);
   const page=await read();
   assert.ok(!page.section.includes('热销新品'));
   assert.deepEqual(page.tables,[]);
  }
 });
 await t.test('有侧栏也只滚动榜单区域，屏内出现原行后才记录',async()=>{
  for(const html of [pane(table),'<section><div class="ant-table-header"><table><thead>'+header+'</thead></table></div>'+
    pane('<table><tbody>'+row+'</tbody></table>').replace('id="list"','id="list" class="ant-table-body"')+'</section>']){
   await setup(active,'<nav style="float:left;width:180px;height:280px;overflow:auto"><div style="height:1500px">市场</div></nav>'+html);
   const start=await read();
   assert.deepEqual(start.tables,[]);
   assert.equal(start.scroll.down,true);
   assert.equal(await tab.evaluate(()=>window.down()),'acted');
   assert.equal(await tab.locator('nav').evaluate(el=>el.scrollTop),0);
   assert.ok(await tab.locator('#list').evaluate(el=>el.scrollTop)>0);
   assertRow(await read());
  }
 });
});
