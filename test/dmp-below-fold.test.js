import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {reportEntries} from '../src/browser/report-sites.js';
import {createMarketTarget} from '../src/workforce/report-market.js';

test('达摩盘在有独立滚动菜单的工作台核对榜单、下探到商品行并继续读取',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT');
 const {chromium}=await import(process.env.BROWSER_TEST_PLAYWRIGHT);
 const browser=await chromium.launch({executablePath:process.env.BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox']});
 t.after(()=>browser.close());
 const tab=await browser.newPage({viewport:{width:1180,height:680}});
 await tab.route('**/*',async route=>{
  const file=new URL(route.request().url()).pathname.match(/^\/([a-z-]+\.js)$/)?.[1];
  if(file)return route.fulfill({contentType:'text/javascript',body:await readFile(new URL('../src/browser/'+file,import.meta.url))});
  return route.fulfill({contentType:'text/html;charset=utf-8',body:'<!doctype html><body></body>'});
 });
 const entry=reportEntries.dmp;
 await tab.goto(entry);
 await tab.setContent(`<style>
   body{display:flex;margin:0;overflow:hidden} nav,main{height:650px;overflow:auto}
   main{width:960px} nav{width:190px} .track{display:inline-flex;background:#eee;position:relative}
   .track span{width:100px;text-align:center;position:relative;height:32px;line-height:32px}
   .track .marked{color:#5363fa}
   .track i{position:absolute;height:32px;width:100px;background:white;border-radius:16px}
   tr{height:90px} table{width:90%}
  </style>
  <nav><div style="height:1900px">市场分析</div></nav>
  <main><h2>市场榜单</h2>
   <div><span>分析类目</span><button>家装主材/卫浴五金/花洒</button></div>
   <div><span>榜单主体</span><div class="track"><i aria-hidden="true" style="left:100px"></i><span>店铺</span><span class="marked">宝贝</span></div>
   <span>榜单类型</span><div class="track"><i aria-hidden="true" style="left:300px"></i><span>销量明星</span><span>搜索热门</span><span>营销明星</span><span class="marked">热销新品</span></div></div>
   <div style="height:820px">价格带、人群和筛选条件</div>
   <table><thead><tr><th>排名</th><th>宝贝名称</th><th>所属店铺</th><th>成交件数</th><th>付费点击量</th><th>操作</th></tr></thead>
   <tbody>${Array.from({length:14},(_,i)=>`<tr><td>${i+1}</td><td><span>增压花洒${i}</span><div>ID: ${1000000000000+i}　上架${10+i}天</div></td><td>测试店</td><td>250~500</td><td>1万~2.5万</td><td><button>添加关注</button></td></tr>`).join('')}</tbody></table>
  </main>`);
 await tab.evaluate(async entry=>{
  const {observeScreen,interactScreen}=await import('/report-screen.js');
  window.read=()=>observeScreen('dmp',entry,'rank','默认报表',false,true);
  window.down=()=>interactScreen('dmp',entry,'rank',undefined,'down');
  window.up=()=>interactScreen('dmp',entry,'rank',undefined,'up');
  window.pressed=0;
  document.addEventListener('click',()=>window.pressed++);
 },entry);
 const read=()=>tab.evaluate(()=>window.read());
 const target=createMarketTarget('近期有哪些方向值得打样','卫浴五金',()=>[],()=>{},'product',true,
  {question:'逐一核对卫浴五金子类的热销新品，优先花洒'});
 const decide=page=>{
  const frame={...page,controls:page.controls.map(c=>({...c,actions:['click']}))};
  const step=target.inspect(frame);
  assert.deepEqual(frame.tables,page.tables,'已核实的商品批次应保留');
  if(page.scroll.down)assert.deepEqual(step,{action:'scroll',value:'down',label:'向下滚动'});
  return step;
 };
 const first=await read();
 assert.equal(first.condition,'ok');
 assert.equal(first.tables.length,0);
 assert.equal(first.scroll.down,true);
 decide(first);
 assert.equal(await tab.evaluate(()=>window.down()),'acted');
 const top=await tab.evaluate(()=>['nav','main'].map(s=>document.querySelector(s).scrollTop));
 assert.equal(top[0],0,'不能把页面侧边栏当成榜单滚动');
 assert.ok(top[1]>0);
 const ids=new Set();
 for(let pass=0;pass<9;pass++){
  const page=await read();
  assert.equal(page.condition,'ok');
  assert.equal(page.market.category,'家装主材/卫浴五金/花洒');
  assert.equal(page.market.subject,'宝贝');
  assert.ok(page.section.includes('热销新品'));
  const next=decide(page);
  for(const [header,...rows] of page.tables)for(const values of rows){
   const row=Object.fromEntries(header.map((key,i)=>[key,values[i]]));
   ids.add(row.商品ID);
   assert.equal(row.成交件数,'250~500');
   assert.equal(row.榜单,'热销新品');
   assert.equal(row.上架天数,String(Number(row.商品ID)-1000000000000+10));
  }
  if(!page.scroll.down){
   assert.equal(next?.value,'up');
   assert.equal(await tab.evaluate(()=>window.up()),'acted');
   assert.equal(await tab.evaluate(()=>document.querySelector('main').scrollTop),0);
   const frame=await read();
   assert.equal(target.inspect(frame)?.label,'分析类目','本类榜单读到底后才找下一类');
   assert.deepEqual(frame.tables,[],'返程不重复采纳旧榜数据');
   break;
  }
  assert.equal(await tab.evaluate(()=>window.down()),'acted');
 }
 assert.equal(ids.size,14);
 assert.deepEqual(target.position().visited,['花洒']);
 assert.equal(await tab.evaluate(()=>window.pressed),0);
 // A detached or moving highlight between options does not prove the blue text is active.
 await tab.evaluate(()=>{document.querySelector('.track:last-child i').style.left='230px';});
 assert.ok(!(await read()).section.includes('热销新品'));
});
