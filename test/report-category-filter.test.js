import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createMarketTarget} from '../src/workforce/report-market.js';
import {createReportMonitor} from '../src/workforce/report-monitor.js';
import {reportEntries} from '../src/browser/report-sites.js';

const board=reportEntries.dmp;
const category='家装主材/厨房/水槽套餐';
const makeTarget=(name='卫浴')=>createMarketTarget('调研卫浴新品',name,()=>[],()=>undefined);
function page(path,choices=[],position=0){
 return {url:board,market:{category:path,subject:'宝贝'},scroll:{report:true,position},
  tables:[[['商品名称','销量'],['单款样品','65']]],text:'单款样品',
  controls:choices.map((label,i)=>({label:'类目 · '+label,ref:'node'+i,actions:['click']}))};
}

test('DMP does not treat a subcategory or a similar label as the entire requested category',()=>{
 const target=makeTarget();
 for(const path of ['家装主材/卫浴/花洒','家装主材/卫浴五金','家装主材/卫浴用品/浴巾架','家装主材/厨房/全部']){
  const wrong=page(path,['卫浴五金','卫浴用品','厨房/全部','全部']);
  const step=target.inspect(wrong);
  assert.equal(step.action,'gap');
  assert.match(step.reason,/子类/);
  assert.equal(wrong.text,'');
  assert.equal(wrong.scroll.report,false);
  assert.deepEqual(wrong.tables,[]);
 }
 for(const path of ['家装主材/卫浴','家装主材/卫浴/全部']){
  const right=page(path);
  assert.equal(target.inspect(right),undefined);
  assert.equal(right.tables.length,1);
  assert.equal(target.gap(),'');
 }
});

test('DMP stops retrying an expanded parent even as the child menu changes or scrolls',()=>{
 const target=makeTarget('花洒');
 assert.equal(target.inspect(page(category,['卫浴'])).label,'类目 · 卫浴');
 const child=page(category,['卫浴','地漏','水龙头']);
 child.scroll={down:true,up:false,filter:'category',position:0};
 assert.equal(target.inspect(child).value,'down');
 const newPage=page(category,['卫浴','水龙头','花洒']);
 assert.equal(target.inspect(newPage).label,'类目 · 花洒');
 assert.equal(target.inspect(newPage).action,'gap');
});

test('DMP can reopen the root of a collapsed category selector and use a full path',()=>{
 const target=makeTarget();
 assert.equal(target.inspect(page(category,['食品','家装主材'])).label,'类目 · 家装主材');
 assert.equal(target.inspect(page(category,['家装主材/卫浴/花洒','家装主材/卫浴'])).label,'类目 · 家装主材/卫浴');
 assert.equal(target.inspect(page(category,['家装主材','花洒'])).action,'gap');
});

test('DMP rewinds an open cascader and chooses only the matching category-wide option',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT');
 const {chromium}=await import(process.env.BROWSER_TEST_PLAYWRIGHT);
 const browser=await chromium.launch({executablePath:process.env.BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox']});
 t.after(()=>browser.close());
 const tab=await browser.newPage({viewport:{width:1200,height:900}});
 const fixture=readFileSync(new URL('./fixtures/dmp-market.html',import.meta.url),'utf8');
 await tab.route('**/*',route=>route.fulfill({contentType:'text/html;charset=utf-8',body:fixture}));
 await tab.goto(board);
 await tab.addScriptTag({content:readFileSync(new URL('../browser-connector/report-reader.js',import.meta.url),'utf8')});
 await tab.evaluate(()=>{
  categories.innerHTML='<div class="next-cascader-menu"></div><div class="next-cascader-menu"></div>';
  category.setAttribute('aria-controls','categories');
  const [parents,items]=categories.children;
  const populate=(pane,options)=>{
   pane.style.cssText='vertical-align:top;display:inline-block;height:80px;width:180px;overflow:auto';
   pane.replaceChildren();
   for(const name of options){
    const node=pane.appendChild(document.createElement('button'));
    node.innerText=name;
    node.setAttribute('role','menuitem');
    node.style.display='block';
    node.onclick=()=>writes++;
   }
  };
  populate(parents,['卫浴','五金','照明','家具','厨具','厨房']);
  parents.lastElementChild.className='active';
  populate(items,['厨用配件','水槽','水槽套餐','全部']);
  category.onclick=()=>{
   categories.hidden=false;
   parents.scrollTop=items.scrollTop=500;
  };
  parents.firstElementChild.onclick=()=>{
   parents.lastElementChild.className='';
   parents.firstElementChild.className='active';
   populate(items,['花洒','毛巾架','淋浴器','地漏','全部']);
   items.lastElementChild.onclick=()=>{
    categories.hidden=true;
    category.innerText='家装主材 ＞ 卫浴 ＞ 全部';
   };
  };
 });
 const target=makeTarget(),monitor=createReportMonitor(),actions=[];
 let move;
 for(let i=0;i<24;i++){
  const current=await tab.evaluate(url=>muyajuObserve('dmp',url,'category','默认报表'),board);
  assert.equal(current.condition,'ok');
  const action=target.inspect(current);
  const state=monitor.observe(current,move);
  assert(!state.stop,JSON.stringify({actions,state}));
  if(current.market?.category==='家装主材/卫浴/全部')break;
  assert(['scroll','click'].includes(action?.action),JSON.stringify({actions,action,current}));
  actions.push(action.label);
  move={label:action.label,direction:action.value};
  assert.equal(await tab.evaluate(([url,{ref,value}])=>muyajuInteract('dmp',url,'category',ref,value),[board,action]),'acted');
 }
 assert.deepEqual(actions.filter(c=>!c.endsWith('滚动')),['分析类目','类目 · 卫浴','类目 · 卫浴/全部']);
 assert(actions.indexOf('向上滚动')>0&&actions.indexOf('向下滚动')>actions.indexOf('向上滚动'));
 assert.deepEqual(await tab.evaluate(()=>[category.innerText,writes]),['家装主材 ＞ 卫浴 ＞ 全部',0]);
 await tab.evaluate(()=>{
  category.innerText='家装主材/厨房/水槽套餐';
  categories.innerHTML='<div role="treeitem" aria-expanded="true"><span>卫浴</span><div role="group">'+
   '<button role="treeitem">全部</button><button role="treeitem">水龙头</button></div></div>';
  categories.hidden=false;
 });
 const tree=await tab.evaluate(url=>muyajuObserve('dmp',url,'nested','默认报表'),board);
 assert(!tree.controls.some(c=>c.label==='类目 · 卫浴'));
 assert.equal(makeTarget().inspect(tree).label,'类目 · 卫浴/全部');
});
