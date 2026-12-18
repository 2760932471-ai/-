import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {reportEntries} from '../src/browser/report-sites.js';

const category='家装主材/卫浴五金/面盆龙头/台盆龙头/浴室柜龙头';
const frame=`<style>
 .track{display:inline-flex;position:relative;background:#eee}
 .track span{display:inline-block;padding:10px;position:relative;z-index:0}
 .pill{color:#5363fa;pointer-events:none}
 .pill::before{content:"";position:absolute;inset:2px;background:white;border-radius:20px;z-index:-1}
 .cells{display:grid;grid-template-columns:1fr 4fr 2fr 2fr 2fr 2fr 1fr;min-height:46px}
 </style>
 <h2>市场榜单</h2><div><span>分析类目</span><button>${category}</button></div>
 <div><span>榜单主体</span><div class="track"><span>店铺</span><span class="pill">宝贝</span></div>
 <span>榜单类型</span><div class="track"><span>销量明星</span><span>搜索热门</span><span>营销明星</span><span class="pill">热销新品</span></div></div>`;
const headings=['排名','宝贝名称','所属店铺','成交件数','付费点击量','付费点击量环比','操作'];
const product='<span>抽拉面盆龙头</span><div>ID: 106035107970　上架158天</div>';
const values=['1',product,'测试厨卫店','250~500','1万~2.5万','+0%~10%','<button>添加关注</button>'];
const cells=(fields,tag='div')=>fields.map(v=>'<'+tag+'>'+v+'</'+tag+'>').join('');
const grid=(body=values,header=headings)=>`<section><div class="cells">${cells(header)}</div>
 <div class="list"><div class="cells">${cells(body)}</div></div></section>`;
test('达摩盘热销新品按完整表头核实自绘商品行，核对滑块及同一商品的上架和成交',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT');
 const {chromium}=await import(process.env.BROWSER_TEST_PLAYWRIGHT);
 const browser=await chromium.launch({executablePath:process.env.BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox']});
 t.after(()=>browser.close());
 const tab=await browser.newPage({viewport:{width:1500,height:850}});
 await tab.route('**/*',async route=>{
  const file=new URL(route.request().url()).pathname.match(/^\/([a-z-]+\.js)$/)?.[1];
  if(file)return route.fulfill({contentType:'text/javascript',body:await readFile(new URL('../src/browser/'+file,import.meta.url))});
  return route.fulfill({contentType:'text/html;charset=utf-8',body:'<!doctype html><body></body>'});
 });
 const entry=reportEntries.dmp;
 await tab.goto(entry);
 const read=async(html,layout=frame,selector='热销新品')=>{
  await tab.setContent(layout+html);
  return tab.evaluate(async({entry,selector})=>{
   const {observeScreen}=await import('/report-screen.js');
   return observeScreen('dmp',entry,crypto.randomUUID(),selector,false,true);
  },{entry,selector});
 };
 const assertRow=p=>{
  assert.equal(p.condition,'ok');
  assert.equal(p.market?.category,category);
  assert.equal(p.market?.subject,'宝贝');
  assert.ok(p.section.includes('热销新品'));
  assert.equal(p.tables.length,1);
  const [h,row]=p.tables[0],at=name=>row[h.indexOf(name)];
  assert.equal(at('宝贝名称'),'抽拉面盆龙头');
  assert.equal(at('所属店铺'),'测试厨卫店');
  assert.equal(at('商品ID'),'106035107970');
  assert.equal(at('上架天数'),'158');
  assert.equal(at('成交件数'),'250~500');
  assert.equal(at('付费点击量'),'1万~2.5万');
  assert.equal(at('榜单'),'热销新品');
  assert.doesNotMatch(JSON.stringify(p),/添加关注/);
 };
 await t.test('独立白色背景与点击禁用的当前项可用于核对，不发布点击入口',async()=>{
  const p=await read('<table><thead><tr>'+cells(headings,'th')+'</tr></thead><tbody><tr>'+cells(values,'td')+'</tr></tbody></table>');
  assertRow(p);
  assert.ok(!p.controls.some(c=>['热销新品','榜单主体 · 宝贝'].includes(c.label)));
 });
 await t.test('任意类名的自绘标题和表体，及分离的固定表头与表体',async()=>{
  assertRow(await read(grid()));
  assertRow(await read(grid(values.map(s=>s.replace('上架158天',' | 已上架158天').replace('ID:', ' '.repeat(160)+'ID:')))));
  assertRow(await read('<section><div><table><thead><tr>'+cells(headings,'th')+'</tr></thead></table></div>'+
   '<div><table><tbody><tr>'+cells(values,'td')+'</tr><tr>'+cells(values.map(x=>x.replace('106035107970','106035107971')),'td')+'</tr></tbody></table></div></section>'));
  const seven=grid().replace('<div class="list"><div class="cells">'+cells(values)+'</div>',
   '<div class="list">'+Array.from({length:7},(_,i)=>'<div class="cells">'+cells(values.map(x=>x.replace('106035107970',String(106035107970+i))))+'</div>').join(''));
  const p=await read(seven);
  assertRow(p);
  assert.equal(p.tables[0].length,8);
  assert.equal(p.tables[0][7][p.tables[0][0].indexOf('商品ID')],'106035107976');
 });
 await t.test('缺失 ID 或上架天数、有敏感列、重复表头、未展示或错列都不能按自绘商品处理',async()=>{
  for(const html of [grid(values.map(s=>s.replace('上架158天',''))),grid(values.map(s=>s.replace('ID: 106035107970',''))),
    grid(values,headings.map(h=>h==='所属店铺'?'会员姓名':h)),grid()+grid(),grid(values.slice(1)),
    '<div style="display:none">'+grid()+'</div>','<div style="margin-top:900px">'+grid()+'</div>']){
   assert.deepEqual((await read(html)).tables,[]);
  }
 });
 await t.test('只有颜色、禁用态或矛盾标记均不能给热销新品归因',async()=>{
  for(const variant of [frame.replace('.pill::before','.nothing::before'),frame.replace('class="pill">热销新品','class="pill" aria-selected="false">热销新品'),
   frame.replace('<span>销量明星','<span class="pill">销量明星')]){
   const p=await read(grid(),variant);
   assert.deepEqual(p.tables,[]);
   assert.ok(!p.section.includes('热销新品'));
  }
 });
});
