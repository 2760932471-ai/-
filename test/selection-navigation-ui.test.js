import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {navigationLabel} from '../src/browser/report-navigation.js';
import {reportEntries} from '../src/browser/report-sites.js';

test('report paging exposes bounded page facts and read-only labels only',()=>{
 for(const name of ['第4页','共18页','第一页','下一页'])assert.equal(navigationLabel(name),true,name);
 for(const name of ['4','18','第0页','共018页','第10000页','第4页提交','第一页付款'])assert.equal(navigationLabel(name),false,name);
});

test('the guided extension navigates the visible report pager and cascading category selectors',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT');
 const {chromium}=await import(process.env.BROWSER_TEST_PLAYWRIGHT);
 const browser=await chromium.launch({executablePath:process.env.BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox']});
 t.after(()=>browser.close());
 const tab=await browser.newPage({viewport:{width:1200,height:860}});
 const reader=await readFile(new URL('../browser-connector/report-reader.js',import.meta.url),'utf8');
 await tab.route('**/*',r=>r.fulfill({contentType:'text/html;charset=utf-8',body:'<!doctype html><body></body>'}));
 const show=async(site,html)=>{
  const entry=reportEntries[site];
  await tab.goto(site==='sycm'?new URL('/mc/free/market_rank',entry).href:entry);
  await tab.setContent('<style>li,button,span,div{line-height:28px}li{display:inline-block;padding:4px}table{width:100%}</style>'+html);
  await tab.addScriptTag({content:reader});
  await tab.evaluate(([s,e])=>{
   window.readPage=()=>muyajuObserve(s,e,'study','默认报表',false,true);
   window.useControl=ref=>muyajuInteract(s,e,'study',ref);
   window.writes=0;
  },[site,entry]);
 };
 const see=async()=>{
  const page=await tab.evaluate(()=>readPage());
  assert.equal(page.condition,'ok',JSON.stringify(page));
  return page;
 };
 const labels=page=>page.controls.map(c=>c.label);
 const click=async(page,name,expected='acted')=>{
  const matches=page.controls.filter(c=>c.label===name);
  assert.equal(matches.length,1,name+JSON.stringify(page));
  assert.equal(await tab.evaluate(ref=>useControl(ref),matches[0].ref),expected);
 };
 const grid='<table><tr><th>排名</th><th>商品</th><th>店铺</th><th>支付买家数</th></tr>'+
   '<tr><td id="rank">31</td><td id="product">试验花洒</td><td>甲店</td><td>10~50</td></tr></table>';
 await t.test('SYCM page four, a delayed grid, a numeric neighbour and a first-page button',async()=>{
  await show('sycm','<h2>市场排行</h2><div class="calendar"><button aria-label="下一页" onclick="writes++">›</button></div>'+
   '<div><span>切换类目</span><button id="picker">家装主材 ... 卫浴五金</button></div>'+
   '<button class="active">商品</button>'+grid+
   '<ul class="ant-pagination"><li id="first"><a>1</a></li><li>2</li><li>3</li>'+
   '<li class="ant-pagination-item-active" id="fourth">4</li><li id="fifth">5</li><li id="sixth">6</li>'+
   '<li>…</li><li>18</li><li id="more"><button aria-label="下一页">›</button></li></ul>');
  await tab.evaluate(()=>{
   document.querySelector('#more').onclick=()=>{
    document.querySelector('#fourth').className='';
    document.querySelector('#fifth').className='active';
    document.querySelector('#more').remove();
   };
   document.querySelector('#sixth').onclick=()=>{
    window.numeric=true;
    document.querySelector('#fifth').className='';
    document.querySelector('#sixth').className='active';
   };
   document.querySelector('#first').onclick=()=>{window.rewound=true;};
  });
  const initial=await see();
  assert.ok(initial.section.includes('第4页')&&initial.section.includes('共18页'),JSON.stringify(initial));
  assert.ok(initial.scroll.more&&initial.tables.length);
  assert.ok(labels(initial).includes('第一页'));
  assert.ok(!labels(initial).some(s=>/^\d+$/.test(s)));
  await click(initial,'下一页');
  const stale=await see();
  assert.ok(stale.stale&&!stale.tables.length&&!labels(stale).includes('下一页'));
  await tab.evaluate(()=>document.querySelector('#rank').innerText='41');
  const fifth=await see();
  assert.equal(fifth.scopeHash,initial.scopeHash);
  assert.ok(fifth.section.includes('第5页')&&fifth.tables.length);
  await click(fifth,'下一页');
  assert.deepEqual(await tab.evaluate(()=>[numeric,writes]),[true,0]);
  await tab.evaluate(()=>document.querySelector('#rank').innerText='51');
  await click(await see(),'第一页');
  assert.equal(await tab.evaluate(()=>rewound),true);
 });
 await t.test('SYCM will not jump to a changed, disabled, off-site or unrelated control',async()=>{
  await show('sycm',grid+'<nav aria-label="报表分页"><button aria-current="page">1</button>'+
   '<button id="next" title="下一页" onclick="writes++">下一页</button></nav>');
  const page=await see();
  await tab.evaluate(()=>document.querySelector('#next').disabled=true);
  await click(page,'下一页','changed');
  assert.ok(!labels(await see()).includes('下一页'));
  await tab.evaluate(()=>document.querySelector('#next').outerHTML='<a href="https://example.org/">2</a>');
  assert.ok(!labels(await see()).includes('下一页'));
  for(const [query,allowed] of [['?pageNo=2&cateId=77',false],['?pageNo=3',false],['?pageNo=2',true]]){
   await tab.evaluate(q=>document.querySelector('nav a').href=q,query);
   assert.equal(labels(await see()).includes('下一页'),allowed,query);
  }
  assert.equal(await tab.evaluate(()=>writes),0);
  await tab.evaluate(()=>{
   document.querySelector('nav').outerHTML='<div><button>上一页</button><button class="active">1</button>'+
    '<button>2</button><button id="send">下一页</button></div>';
   document.querySelector('#send').onclick=()=>{document.querySelector('#rank').innerText='42';};
  });
  const compact=await see();
  assert.ok(compact.section.includes('第1页'));
  await click(compact,'下一页');
  const unchanged=await see();
  assert.ok(unchanged.stale&&!unchanged.tables.length);
 });
 await t.test('SYCM switches the abbreviated category before using a ranking',async()=>{
  await show('sycm','<div style="cursor:pointer" id="switch">切换类目 家装主材 ... 甲醛清除剂</div>'+
   '<div hidden id="categories"><div><div>请选择类目</div><div class="active">家装主材</div></div>'+
   '<div><div id="bath">卫浴五金</div><div>厨房</div></div><div id="sub"><div>甲醛清除剂</div><div>全部</div></div></div>'+grid);
  await tab.evaluate(()=>{
   const trigger=document.querySelector('#switch'),categories=document.querySelector('#categories');
   const bath=document.querySelector('#bath'),sub=document.querySelector('#sub');
   trigger.onclick=()=>{categories.hidden=false;};
   bath.onmouseenter=()=>{
    bath.className='active';
    sub.innerHTML='<div>全部</div><div>地漏</div>';
    sub.lastElementChild.onclick=()=>{trigger.innerText='切换类目 家装主材 ... 地漏';categories.hidden=true;};
   };
  });
  const old=await see();
  assert.ok(old.section.includes('分析类目 · 甲醛清除剂'));
  await click(old,'分析类目');
  await click(await see(),'类目 · 卫浴五金');
  await click(await see(),'类目 · 地漏');
  const page=await see();
  assert.ok(page.section.includes('分析类目 · 地漏'));
  assert.ok(page.stale&&!page.tables.length);
 });
 await t.test('DMP follows the middle column by hover and disambiguates the department-wide selection',async()=>{
  await show('dmp','<h2>市场榜单</h2><div style="cursor:pointer" id="filter">分析类目 家装主材/厨房/水槽套餐</div>'+
   '<div><span>榜单主体</span><button class="active">店铺</button><button>宝贝</button></div>'+
   '<div id="options" hidden><div><div>请选择类目</div><div class="active">家装主材</div><div>五金/工具</div></div>'+
   '<div><div class="active" id="kitchen">厨房</div><div id="bath"><span>卫浴五金</span><i>›</i></div><div>卫浴用品/配件</div></div>'+
   '<div id="sub"><div>水槽套餐</div><div>全部</div></div></div>'+grid);
  await tab.evaluate(()=>{
   const filter=document.querySelector('#filter'),pane=document.querySelector('#options'),bath=document.querySelector('#bath');
   filter.onclick=()=>{pane.hidden=false;};
   bath.onclick=()=>writes++;
   bath.onmouseenter=()=>{
    document.querySelector('#kitchen').className='';
    bath.className='active';
    const sub=document.querySelector('#sub');
    sub.innerHTML='<div>全部</div><div>花洒</div><div>地漏</div>';
    sub.firstElementChild.onclick=()=>{filter.innerText='分析类目 家装主材/卫浴五金/全部';pane.hidden=true;};
   };
  });
  const wrong=await see();
  assert.equal(wrong.market.category,'家装主材/厨房/水槽套餐');
  await click(wrong,'分析类目');
  const options=await see();
  assert.ok(labels(options).includes('类目 · 厨房/全部'));
  await click(options,'类目 · 卫浴五金');
  const expanded=await see();
  assert.equal(expanded.market.category,wrong.market.category);
  assert.ok(expanded.section.includes('类目 · 卫浴五金'));
  await click(expanded,'类目 · 卫浴五金/全部');
  const done=await see();
  assert.equal(done.market.category,'家装主材/卫浴五金/全部');
  assert.ok(labels(done).includes('榜单主体 · 宝贝'));
  assert.equal(await tab.evaluate(()=>writes),0);
 });
});
