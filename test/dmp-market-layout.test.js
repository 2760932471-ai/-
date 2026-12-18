import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {reportEntries} from '../src/browser/report-sites.js';

const current='家装主材/厨房/水槽套餐';
const setup=`<style>
 body{margin:0;line-height:1.8}
 [mx-click]>span{cursor:pointer;padding:0 12px}
 .scroll{height:228px;overflow:auto}
 tr{height:88px}
 .row{display:flex;gap:15px}
 </style>
 <h1>市场榜单</h1><div><span>分析类目</span><button>${current}</button></div>
 <div><span>榜单主体</span><div mx-click="switchSubject"><span>店铺</span><span><mx-radio class="active">宝贝</mx-radio></span></div></div>
 <div><span>榜单类型</span><div mx-click="switchBoard"><span>销量明星</span><span>搜索热门</span><span>营销明星</span><span><mx-tab class="active">热销新品</mx-tab></span></div></div>`;
const header=['排名','宝贝名称','所属店铺','成交件数','付费点击量','付费点击量环比','操作'];
const data=(id,meta='ID: '+id+' · 上架158天')=>['1','厨房大单槽水槽套餐<span>'+meta+'</span>','厨卫店','250~500','1万~2.5万','+0%~10%','<button>添加关注</button>'];
const cells=(fields,tag='div')=>fields.map(text=>'<'+tag+'>'+text+'</'+tag+'>').join('');
const headings='<thead><tr>'+cells(header,'th')+'</tr></thead>';
const cols='<colgroup>'+'<col>'.repeat(header.length)+'</colgroup>';
const split='<section><div class="next-table-header"><table>'+cols+headings+'</table></div>'+
 '<div class="next-table-body scroll"><table>'+cols+headings.replace('<thead>','<thead hidden>')+
 '<tbody>'+Array.from({length:19},(_,i)=>'<tr>'+cells(data(810000+i),'td')+'</tr>').join('')+'</tbody></table></div></section>';
const fields=page=>{
 assert.equal(page.condition,'ok');
 assert.equal(page.market?.category,current);
 assert.equal(page.market?.subject,'宝贝');
 assert.ok(page.section.includes('热销新品'));
 assert.equal(page.tables.length,1);
 const [h,...rows]=page.tables[0];
 return rows.map(r=>{
  const get=name=>r[h.indexOf(name)];
  assert.equal(get('宝贝名称'),'厨房大单槽水槽套餐');
  assert.equal(get('上架天数'),'158');
  assert.equal(get('成交件数'),'250~500');
  assert.equal(get('所属店铺'),'厨卫店');
  assert.equal(get('榜单'),'热销新品');
  assert.doesNotMatch(JSON.stringify(r),/添加关注|复制/);
  return get('商品ID');
 });
};

test('达摩盘真实点选后逐屏读取分离榜单，商品 ID、上架和成交绑定在同一行',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT');
 const {chromium}=await import(process.env.BROWSER_TEST_PLAYWRIGHT);
 const browser=await chromium.launch({executablePath:process.env.BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox']});
 t.after(()=>browser.close());
 const tab=await browser.newPage({viewport:{width:1350,height:832}});
 await tab.route('**/*',async route=>{
  const file=new URL(route.request().url()).pathname.match(/^\/([a-z-]+\.js)$/)?.[1];
  if(file)return route.fulfill({contentType:'text/javascript',body:await readFile(new URL('../src/browser/'+file,import.meta.url))});
  return route.fulfill({contentType:'text/html;charset=utf-8',body:'<!doctype html><body></body>'});
 });
 const entry=reportEntries.dmp;
 await tab.goto(entry);
 const show=async (body,layout=setup,selector='热销新品')=>{
  await tab.setContent(layout+body);
  await tab.evaluate(async({entry,selector})=>{
   const {observeScreen,interactScreen}=await import('/report-screen.js');
   const session=crypto.randomUUID();
   window.read=()=>observeScreen('dmp',entry,session,selector,false,true);
   window.act=(ref,direction)=>interactScreen('dmp',entry,session,ref,direction);
  },{entry,selector});
 };
 const read=()=>tab.evaluate(()=>window.read());
 await t.test('通过榜单容器委托的选项点击，核对 6 次下滑均获得新商品 ID',async()=>{
  await show('<main></main>',setup,'默认报表');
  await tab.evaluate(split=>{
   window.clicks=[];
   for(const el of document.querySelectorAll('[mx-click]')){
    el.querySelector('.active').className='';
    el.firstElementChild.className='active';
    el.addEventListener('click',e=>{
     el.querySelector('.active').className='';
     const option=e.target.closest('span');
     (option.firstElementChild||option).className='active';
     window.clicks.push(option.textContent);
     if(option.textContent==='热销新品')document.querySelector('main').innerHTML=split;
    });
   }
  },split);
  for(const label of ['榜单主体 · 宝贝','热销新品']){
   const option=(await read()).controls.find(c=>c.label===label);
   assert.ok(option,label);
   assert.equal(await tab.evaluate(ref=>window.act(ref),option.ref),'acted');
  }
  assert.deepEqual(await tab.evaluate(()=>window.clicks),['宝贝','热销新品']);
  const seen=new Set(fields(await read()));
  assert.ok(seen.size>0&&seen.size<19);
  for(let i=0;i<6;i++){
   assert.equal(await tab.evaluate(()=>window.act(undefined,'down')),'acted');
   const ids=fields(await read());
   assert.ok(ids.some(id=>!seen.has(id)));
   ids.forEach(id=>seen.add(id));
  }
  assert.ok(seen.size>10);
 });
 await t.test('自绘商品表逐行包裹、ID 与天数间有图标、文字或分隔符时保留标题',async()=>{
  const labels=['ID: 811111 <i>&#xe123;</i>上架158天','ID: 811112 复制 上架158天','上架158天 | ID: 811113','ID<b>811114</b> 上架158天'];
  const body=labels.map(meta=>'<div><div class="row">'+cells(data(null,meta))+'</div></div>').join('');
  const layout=setup.replace('mx-tab','ins').replace('/mx-tab','/ins');
  await show('<section><div class="row">'+cells(header).replace('成交件数','<span>成交</span> 件数')+'</div><div>'+body+'</div></section>',layout);
  assert.deepEqual(fields(await read()),['811111','811112','811113','811114']);
 });
 await t.test('委托只接受完整筛选事件，观察后替换事件也不能触发旧入口',async()=>{
  const layout=setup.replace('mx-tab class="active"','mx-tab');
  await show('',layout.replace('switchBoard','switchBoard()'));
  const ref=(await read()).controls.find(c=>c.label==='热销新品')?.ref;
  assert.ok(ref);
  await tab.evaluate(()=>{
   window.calls=0;
   window.track=document.querySelector('[mx-click="switchBoard()"]');
   window.track.addEventListener('click',()=>window.calls++);
  });
  for(const event of ['subscribeBoard()','buyTab()','changePassword()','purchaseBoard','authorizeTab',
    '订阅Board','购买Tab','授权Board','switchBoard(buyTab())','switchTab();buyTab()','selectSubject']){
   await tab.evaluate(name=>window.track.setAttribute('mx-click',name),event);
   assert.equal(await tab.evaluate(id=>window.act(id),ref),'changed',event);
   assert.ok(!(await read()).controls.some(c=>c.label==='热销新品'),event);
  }
  assert.equal(await tab.evaluate(()=>window.calls),0);
 });
 await t.test('不把冲突标记、混合动作、残缺商品和错位列读成热销新品',async()=>{
  for(const layout of [setup.replace('<mx-tab','<mx-tab aria-selected="false"'),setup.replace('<span>搜索热门','<span>添加关注')]){
   await show(split,layout);
   assert.ok(!(await read()).section.includes('热销新品'));
  }
  for(const layout of [setup.replace('switchBoard','deleteBoard'),setup.replace('switchBoard"','switchBoard" aria-label="添加关注"')]){
   await show(split,layout.replace('mx-tab class="active"','mx-tab'));
   assert.ok(!(await read()).controls.some(c=>c.label==='热销新品'));
  }
  for(const row of [cells(data(810000)).replace('上架158天',''),cells(data(810000)).replace('ID: 810000',''),
    '<div hidden>额外一列</div>'+cells(data(810000))]){
   await show('<section><div class="row">'+cells(header)+'</div><div class="row">'+row+'</div></section>');
   assert.deepEqual((await read()).tables,[]);
  }
 });
});
