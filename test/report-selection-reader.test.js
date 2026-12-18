import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {reportEntries} from '../src/browser/report-sites.js';
import {reportTables} from '../src/browser/report-page.js';

test('sales lower bounds and provider-specific count columns survive revalidation without private columns',()=>{
 const headers=['商品名称','所属店铺','上架天数','成交件数','已售','直播销量','视频销量','商品卡销量','关联达人','关联视频','数据口径'];
 const values=['花洒','某卫浴店','88','250~500','100+','1万~2.5万','0','0~250','65','36','蝉妈妈预估'];
 assert.deepEqual(reportTables([[[...headers,'联系方式'],[...values,'private']]]),[[headers,values]]);
 assert.deepEqual(reportTables([[['商品名称','已售','数据口径'],['花洒','已售 100+','错误文字']]]),
  [[['商品名称','已售','数据口径'],['花洒','100+','']]]);
});

test('guided reader follows visible selection filters and same-origin commercial links',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT');
 const {chromium}=await import(process.env.BROWSER_TEST_PLAYWRIGHT);
 const browser=await chromium.launch({executablePath:process.env.BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox']});
 t.after(()=>browser.close());
 const tab=await browser.newPage({viewport:{width:1200,height:850}});
 await tab.route('**/*',async route=>{
  const url=new URL(route.request().url());
  const file=url.pathname.match(/^\/([a-z-]+\.js)$/)?.[1];
  if(file)return route.fulfill({contentType:'text/javascript',body:await readFile(new URL('../src/browser/'+file,import.meta.url))});
  return route.fulfill({contentType:'text/html;charset=utf-8',body:'<!doctype html><body></body>'});
 });
 const show=async(site,html,selector='默认报表',path='')=>{
  const entry=reportEntries[site];
  await tab.goto(path?new URL(path,entry).href:entry);
  await tab.setContent('<style>img{width:56px;height:56px}li,button,div,label{line-height:28px}table{width:90%}</style>'+html);
  await tab.evaluate(async ({site,entry,selector})=>{
   const {observeScreen,interactScreen}=await import('/report-screen.js');
   window.see=()=>observeScreen(site,entry,'case',selector);
   window.clickRef=ref=>interactScreen(site,entry,'case',ref);
  },{site,entry,selector});
 };
 const see=async()=>{
  const p=await tab.evaluate(()=>see());
  assert.equal(p.condition,'ok',JSON.stringify(p));
  return p;
 };
 const click=async (page,name,expect='acted')=>{
  const ref=page.controls.find(c=>c.label===name)?.ref;
  assert.ok(ref,name+' not among '+JSON.stringify(page));
  assert.equal(await tab.evaluate(ref=>clickRef(ref),ref),expect);
 };
 const labels=p=>p.controls.map(c=>c.label);
 await t.test('达摩盘命中面包屑内部的类目控件，生意参谋命中静态类目旁的切换按钮',async()=>{
  for(const [site,markup,category] of [
   ['dmp','<span>分析类目</span><div><div role="combobox" id="trigger">家装主材/厨房/水槽套餐</div></div>','家装主材/厨房/水槽套餐'],
   ['sycm','<button id="trigger">切换类目</button><span>家装主材 … 水槽单品</span>','水槽单品']
  ]){
   await show(site,'<h2>'+(site==='dmp'?'市场榜单':'市场排行')+'</h2><section>'+markup+'</section>');
   await tab.evaluate(()=>{
    document.getElementById('trigger').onclick=()=>{
     document.body.insertAdjacentHTML('beforeend','<div role="listbox" aria-label="类目"><li role="option">卫浴五金</li></div>');
    };
   });
   const current=await see();
   assert.equal(labels(current).filter(name=>name==='分析类目').length,1,JSON.stringify(current));
   if(site==='dmp')assert.equal(current.market?.category,category);
   else assert.ok(current.section.includes('分析类目 · '+category),JSON.stringify(current));
   await click(current,'分析类目');
   assert.ok(labels(await see()).includes('类目 · 卫浴五金'));
  }
 });
 await t.test('类目触发器不能提升跳转链接、不同文案按钮或表单提交',async()=>{
  for(const [site,markup] of [
   ['dmp','<span>分析类目</span><div><div role="combobox" data-url="/delete">家装主材/厨房/水槽单品</div></div>'],
   ['dmp','<span>分析类目</span><div>水槽单品<button>支付</button></div>'],
   ['sycm','<form><button>切换类目</button><span>水槽单品</span></form>']
  ]){
   await show(site,'<section>'+markup+'</section>');
   assert.ok(!labels(await see()).includes('分析类目'));
  }
 });
 await t.test('分析类目悬停只触发了无关导航重绘时仍点选原控件，已展开时不会再次点击',async()=>{
  for(const expanded of [false,true]){
   await show('dmp','<h2>市场榜单</h2><div><span>分析类目</span><button id="category" aria-expanded="false">家装主材/厨房/水槽套餐</button></div>'+
    '<nav id="toolbar"></nav><table><tr><th>宝贝名称</th><th>成交件数</th></tr><tr><td>旧水槽套餐</td><td>80</td></tr></table>');
   await tab.evaluate(expanded=>{
    const picker=document.querySelector('#category');
    window.clicks=0;
    picker.onmouseenter=()=>{
     document.querySelector('#toolbar').innerHTML='<button>市场分析</button>';
     if(expanded)picker.setAttribute('aria-expanded','true');
    };
    picker.onclick=()=>window.clicks++;
   },expanded);
   await click(await see(),'分析类目');
   assert.equal(await tab.evaluate(()=>window.clicks),expanded?0:1);
  }
 });
 await t.test('类目入口预留 aria-expanded=true 但没有菜单时仍触发点击并能读取新选项',async()=>{
  await show('dmp','<h2>市场榜单</h2><div><span>分析类目</span><button id="picker" aria-expanded="true">家装主材/厨房/水槽套餐</button></div>');
  await tab.evaluate(()=>{
   window.pickerClicks=0;
   document.getElementById('picker').onclick=()=>{
    window.pickerClicks++;
    document.body.insertAdjacentHTML('beforeend','<div role="listbox" aria-label="类目"><li role="option">卫浴五金</li></div>');
   };
  });
  await click(await see(),'分析类目');
  assert.equal(await tab.evaluate(()=>window.pickerClicks),1);
  assert.ok(labels(await see()).includes('类目 · 卫浴五金'));
 });
 await t.test('达摩盘的分段按钮按实选样式识别宝贝和热销新品，先等待旧行退出',async()=>{
  await show('dmp',`<style>.track{display:inline-flex;background:#eee;padding:5px}
   .track a{padding:6px 12px;cursor:pointer;color:#777}.track .chosen{color:#5363fa;background:white;border-radius:18px;box-shadow:0 1px 4px #0002}</style>
   <div><span>分析类目</span><button>家装主材/厨房/水槽套餐</button></div>
   <div><span>榜单主体</span><div class="track"><a href="javascript:;">店铺</a><a class="chosen" href="javascript:;"><span>宝贝</span></a></div>
    <span>榜单类型</span><div class="track"><a class="chosen">销量明星</a><a>搜索热门</a><a>营销明星</a><a href="javascript:;" id="new"><span>热销新品</span></a></div></div>
   <table><tr><th>宝贝名称</th><th>成交件数</th></tr><tr><td>旧水槽套餐</td><td>80</td></tr></table>`);
  await tab.evaluate(()=>{
   document.querySelector('#new span').onclick=e=>{
    document.querySelector('.track:last-child .chosen').className='';
    e.target.parentNode.className='chosen';
   };
  });
  const first=await see();
  assert.equal(first.market.subject,'宝贝');
  assert.ok(first.section.includes('销量明星'));
  await click(first,'热销新品');
  const waiting=await see();
  assert.ok(waiting.section.includes('热销新品'));
  assert.deepEqual(waiting.tables,[]);
  await tab.evaluate(()=>document.querySelector('td').textContent='新水槽套餐');
  const result=await see();
  assert.deepEqual(result.tables[0][1],['新水槽套餐','80','热销新品']);
  assert.ok(!labels(result).some(s=>s.startsWith('热销新品')));
 });
 await t.test('SYCM groups, category, normalized bands and stale data',async()=>{
  await show('sycm','<nav><button class="active">市场排行<small>NEW</small></button><button>商品</button></nav>'+
   '<section><span>切换类目</span><button id="picker">家装主材 … 手持花洒</button></section>'+
   '<div role="tablist"><button role="tab" aria-selected="true">商品</button><button role="tab">店铺</button><button role="tab">内容</button></div>'+
   '<div><b>榜单类型</b><label><input type="radio" name="t" checked>交易总量</label><label><input type="radio" name="t">交易增速</label></div>'+
   '<section><span>价格带</span><label><input type="radio" name="p" checked>不限</label><label><input type="radio" name="p">45.0~145.0</label>'+
   '<label><input type="radio" name="p">145.0~360.0</label><label><input type="radio" name="p">2380.0以上</label><label>自定义价格<input></label></section>'+
   '<table><tr><th>排名</th><th>商品</th><th>商品关键词</th><th>支付买家数</th><th>操作</th></tr>'+
   '<tr><td>1</td><td>手持花洒</td><td>三档</td><td id="count">50~100</td><td>关注</td></tr></table>','市场排行','/mc/free/market_rank');
  const initial=await see();
  for(const name of ['市场排行','分析类目 · 手持花洒','商品','交易总量','价格带 · 不限'])assert.ok(initial.section.includes(name),JSON.stringify(initial));
  for(const name of ['交易增速','分析类目','价格带 · 45-145','价格带 · 145-360','价格带 · 2380以上'])assert.ok(labels(initial).includes(name),JSON.stringify(initial));
  assert.ok(!labels(initial).some(name=>/自定义/.test(name)));
  await click(initial,'价格带 · 45-145');
  const stale=await see();
  assert.deepEqual(stale.tables,[]);
  await tab.evaluate(()=>document.querySelector('#count').innerText='100~250');
  const filtered=await see();
  assert.deepEqual(filtered.tables,[[['排名','商品','商品关键词','支付买家数','价格带','类目','榜单类型'],
   ['1','手持花洒','三档','100~250','45-145','手持花洒','交易总量']]]);
  await click(filtered,'交易增速');
  await tab.evaluate(()=>document.querySelector('#count').innerText='250~500');
  assert.ok((await see()).section.includes('交易增速'));
  await tab.evaluate(()=>{
   const node=document.querySelector('#picker');
   node.innerText='家装主材 … 甲醛清除剂';
   node.onclick=()=>document.body.insertAdjacentHTML('beforeend','<div role="listbox" aria-label="类目"><li role="option">手持花洒</li></div>');
  });
  const wrong=await see();
  assert.ok(wrong.section.includes('分析类目 · 甲醛清除剂'));
  await click(wrong,'分析类目');
  assert.ok(labels(await see()).includes('类目 · 手持花洒'));
 });
 await t.test('DMP listing age and item ID are distinct from the period and transactions',async()=>{
  await show('dmp','<h2>市场榜单</h2><div><span>分析类目</span><button>家装主材/厨房/水槽套餐</button></div>'+
   '<div><span>分析周期</span><button>近7天</button></div>'+
   '<div>榜单主体<label><input name="s" type="radio" checked>店铺</label><label><input name="s" type="radio">宝贝</label></div>'+
   '<div>榜单类型<button>销量明星</button><button id="new">热销新品</button></div>','热销新品');
  await click(await see(),'榜单主体 · 宝贝');
  const item=await see();
  assert.deepEqual(item.market,{category:'家装主材/厨房/水槽套餐',period:'近7天',subject:'宝贝'});
  await tab.evaluate(()=>document.getElementById('new').onclick=function(){
   this.classList.add('active');
   document.body.insertAdjacentHTML('beforeend','<table><tr><th>排名</th><th>宝贝名称</th><th>所属店铺</th><th>成交件数</th><th>付费点击量</th><th>付费点击量环比</th><th>操作</th></tr>'+
    '<tr><td>1</td><td><b>不锈钢大单槽</b><span>ID: 1063035107970</span><span>上架<span>157</span>天</span></td><td>某厨卫店</td><td>250~500</td><td>1万~2.5万</td><td>+0%~10%</td><td>添加关注</td></tr></table>');
  });
  await click(item,'热销新品');
  const details=await see();
  assert.deepEqual(details.tables,[[['排名','宝贝名称','所属店铺','成交件数','付费点击量','付费点击量环比','上架天数','商品ID','榜单'],
   ['1','不锈钢大单槽','某厨卫店','250~500','1万~2.5万','+0%~10%','157','1063035107970','热销新品']]]);
 });
 await t.test('BI shop controls are anonymous and only recent same-site detail cards are clickable',async()=>{
  await show('bi','<h2>上新监控</h2><div>监控中的店铺 2 家</div><button id="shop">家居官方旗舰店 (76) <div>添加时间:2025/5/1卫浴</div></button>'+
   '<button>另一家旗舰店(10)</button><button>添加监控</button><section id="products"></section>');
  const list=await see();
  assert.doesNotMatch(JSON.stringify(list),/官方旗舰店|添加监控/);
  await tab.evaluate(()=>document.querySelector('#shop').onclick=function(){
   this.classList.add('active');
   document.querySelector('#products').innerHTML='<div><div>2025年6月10日 (上新数 1)</div><a href="/goodsDetail?goodsId=23"><img alt="墙夹"></a></div>'+
    '<div><div>2025年6月11日 (上新数 2)</div><a href="/goodsDetail?goodsId=24"><img alt="拖把夹"></a>'+
    '<a href="https://detail.tmall.com/item.htm?id=23456"><img alt="收纳夹"></a></div>';
  });
  await click(list,'监控店铺（1）');
  let report=await see();
  assert.ok(report.section.includes('监控店铺（1）')&&report.section.includes('上新商品需跨站'),JSON.stringify(report));
  assert.deepEqual(labels(report).filter(name=>name.startsWith('近期上新商品')),['近期上新商品（1）','近期上新商品（2）']);
  assert.deepEqual(report.tables[0][2],['家居官方旗舰店','拖把夹','2025年6月11日','']);
  assert.doesNotMatch(JSON.stringify(report),/detail.tmall|goodsId/);
  await tab.evaluate(()=>document.querySelector('a[href$="24"]').href='https://detail.tmall.com/item.htm?id=56789');
  await click(report,'近期上新商品（1）','changed');
  await tab.evaluate(()=>{
   const link=document.querySelector('a[href$="56789"]');
   link.href='/goodsDetail?goodsId=24';
   link.addEventListener('click',event=>{
    event.preventDefault();
    document.body.innerHTML='<main><h1>拖把夹</h1><p>已售 100+</p><p>用户评价 20</p></main>';
   });
  });
  report=await see();
  await click(report,'近期上新商品（1）');
  const sold=await see();
  assert.deepEqual(sold.tables,[[['店铺名称','商品名称','上新日期','已售'],['','拖把夹','','100+']]]);
 });
 await t.test('Chanmama cascader opens parents without checking them and projects estimate bands',async()=>{
  await show('chanmama','<button id="root">家具建材</button><ul id="left" hidden><li><label><input type="checkbox">厨房卫浴</label></li></ul>'+
   '<ul id="right" hidden><li><label><input type="checkbox">卫浴陶瓷</label></li><li><label><input type="checkbox">卫浴五金</label></li></ul>'+
   '<div>展示数据为所选周期内蝉妈妈的预估数据，仅供参考</div>','默认报表','/product/rank');
  await tab.evaluate(()=>{
   document.querySelector('#root').onmouseenter=()=>document.querySelector('#left').hidden=false;
   document.querySelector('li').onmouseenter=()=>document.querySelector('#right').hidden=false;
  });
  await click(await see(),'家具建材');
  await click(await see(),'厨房卫浴');
  await click(await see(),'卫浴五金');
  assert.deepEqual(await tab.evaluate(()=>Array.from(document.querySelectorAll('input'),i=>i.checked)),[false,false,true]);
  await tab.evaluate(()=>document.body.insertAdjacentHTML('beforeend','<table><tr><th>商品</th><th>昨日销量</th><th>直播销量</th><th>视频销量</th><th>商品卡销量</th><th>关联达人</th><th>关联视频</th></tr>'+
   '<tr><td>增压花洒</td><td><div>1w~2.5w</div><small>5,148</small></td><td>1w~2.5w</td><td>0~250</td><td>0</td><td>65</td><td>36</td></tr></table>'));
  const page=await see();
  assert.ok(page.section.includes('卫浴五金'));
  assert.deepEqual(page.tables,[[['商品','昨日销量','直播销量','视频销量','商品卡销量','关联达人','关联视频','数据口径'],
   ['增压花洒','1万~2.5万','1万~2.5万','0~250','0','65','36','蝉妈妈预估']]]);
  await tab.evaluate(()=>document.querySelector('#right input').checked=true);
  assert.ok((await see()).section.includes('多类目'));
 });
 await t.test('Chanmama uses only applied category breadcrumbs and separates nested estimate figures',async()=>{
  await show('chanmama','<h2>卫浴五金</h2><ul><li class="active" aria-checked="false" role="menuitemcheckbox">卫浴五金</li></ul>'+
   '<div>展示数据为所选周期内蝉妈妈的预估数据，仅供参考</div>'+
   '<table><tr><th>商品</th><th>昨日销量</th><th>直播销量</th><th>视频销量</th><th>商品卡销量</th></tr>'+
   '<tr><td>手持花洒</td><td><div><span>1w~2.5w</span><small>5,148</small></div></td>'+
   '<td><div><span>1w~2.5w</span><small>5,125</small></div></td><td>0</td><td>0~250</td></tr></table>',
   '默认报表','/product/rank');
  assert.ok(!(await see()).section.includes('卫浴五金'));
  await tab.evaluate(()=>{
   document.querySelector('ul').remove();
   document.body.insertAdjacentHTML('afterbegin','<div aria-label="已选类目">家具建材 / 厨房卫浴 / 卫浴五金</div>');
  });
  const applied=await see();
  assert.ok(applied.section.includes('卫浴五金'));
  assert.deepEqual(applied.tables[0][1],['手持花洒','1万~2.5万','1万~2.5万','0','0~250','蝉妈妈预估']);
 });
 await t.test('unrelated inputs, form submissions and external shop cards cannot become report actions',async()=>{
  await show('chanmama','<button id="delete">删除</button><label for="delete">卫浴五金</label>'+
   '<form><input type="checkbox"><label>厨房卫浴</label></form><a href="https://example.org/"><span>家具建材</span></a>');
  assert.deepEqual(labels(await see()),[]);
  await show('sycm','<div>价格带<label for="submit">99~199</label><label><input type="text">39～49</label></div>'+
   '<button id="submit">提交</button><div><span>榜单类型</span><label><input type="radio" form="change">交易增速</label></div><form id="change"></form>');
  assert.deepEqual(labels(await see()),[]);
  await show('bi','<h2>监控中的店铺 1 家</h2><a href="https://example.org/">某某官方旗舰店（1）</a>'+
   '<div>2025年6月11日 (上新数 1)</div><a href="/delete"><img alt="花洒"></a>');
  assert.deepEqual(labels(await see()),[]);
 });
});
