import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createMarketTarget} from '../src/workforce/report-market.js';
import {reportEntries} from '../src/browser/report-sites.js';

const item='榜单主体 · 宝贝',hot='热销新品',picker='分析类目',sink='家装主材/厨房/水槽套餐';
const start=fallback=>createMarketTarget('分析一下，近期有哪些产品方向值得打样啊','卫浴五金',()=>[],()=>{},'product',true,
 {question:'先查花洒，再看卫浴五金的热销新品',fallbackCategory:fallback?'水槽':''},false);
function frame({subject,board='销量明星',strong=false,labels=[picker,item,hot]}={}){
 const table=[['宝贝名称','上架天数','成交件数'],['厨房水槽套餐','17','250~500']];
 if(strong){table[0].push('所属店铺');table[1].push('厨房旗舰店');}
 return {url:reportEntries.dmp,market:{subject,category:sink},section:[board],
  controls:labels.map((label,i)=>({label,ref:String(i),actions:['click']})),tables:[table],text:'厨房水槽套餐'};
}
function step(target,input,want){
 const page=frame(input),result=target.inspect(page);
 assert.equal(result?.action,want==='gap'?'gap':'click',JSON.stringify(result));
 if(want!=='gap')assert.equal(result.label,want);
 assert.deepEqual(page.tables,[]);
 assert.equal(page.text,'');
}

test('达摩盘类目未展开且宝贝按钮无选中标记时，可探测一次热销新品，仍须核实榜单、主体与类目',()=>{
 for(const fallback of [true,false]){
  const target=start(fallback);
  step(target,{},picker);
  step(target,{},item);
  step(target,{labels:[picker,hot]},hot);
  const evidence=frame({board:hot,strong:true});
  if(fallback){
   assert.equal(target.inspect(evidence),undefined);
   assert.equal(evidence.tables[0][1][0],'厨房水槽套餐');
   assert.ok(target.coverage().fallbackPair);
  }else{
   assert.equal(target.inspect(evidence)?.label,picker);
   assert.deepEqual(evidence.tables,[]);
  }
 }
});

test('达摩盘无标记不能用点击代替选中证据，拒绝店铺主体、歧义入口、旧榜和缺少商品对应关系的行',()=>{
 for(const bad of [{subject:'店铺',strong:true},{labels:[picker,hot,hot]}]){
  const target=start(true);
  step(target,{},picker);
  step(target,{},item);
  step(target,bad,'gap');
 }
 for(const bad of [{board:hot},{strong:true},{subject:'店铺',board:hot,strong:true}]){
  const target=start(true);
  step(target,{},picker);
  step(target,{},item);
  step(target,{},hot);
  step(target,bad,'gap');
 }
});

test('生意参谋与达摩盘向实际入口发送点击，识别文字与底色分层的榜单选中态',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT');
 const {chromium}=await import(process.env.BROWSER_TEST_PLAYWRIGHT);
 const browser=await chromium.launch({executablePath:process.env.BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox']});
 t.after(()=>browser.close());
 const tab=await browser.newPage();
 await tab.route('**/*',async route=>{
  const file=new URL(route.request().url()).pathname.match(/^\/([a-z-]+\.js)$/)?.[1];
  if(file)return route.fulfill({contentType:'text/javascript',body:await readFile(new URL('../src/browser/'+file,import.meta.url))});
  return route.fulfill({contentType:'text/html;charset=utf-8',body:'<!doctype html><body></body>'});
 });
 for(const [site,label,html] of [
  ['sycm',picker,'<span id="target" style="cursor:pointer">切换类目</span><div>水槽单品</div>'],
  ['sycm',picker,'<button id="target">切换类目</button><span style="cursor:pointer">水槽单品</span>'],
  ['dmp',picker,'<div style="cursor:pointer">分析类目<span id="target">'+sink+'</span></div>'],
  ['dmp',picker,'<div style="cursor:pointer"><span>分析类目</span><div id="target" mx-click="change()">'+sink+'</div></div>'],
  ...['auto','none'].map(events=>['dmp',item,'<div><span>榜单主体</span><button style="background:white;border-radius:15px"><span style="color:#5363fa">店铺</span></button><button id="target"><span style="pointer-events:'+events+'">宝贝</span></button></div>'])
 ]){
  const entry=reportEntries[site];
  await tab.goto(entry);
  await tab.setContent('<style>button,div,span{line-height:30px}</style><h2>'+(site==='dmp'?'市场榜单':'市场排行')+'</h2><section>'+html+'</section>');
  const got=await tab.evaluate(async({site,entry,label})=>{
   const {observeScreen,interactScreen}=await import('/report-screen.js');
   const node=document.querySelector('#target');
   let count=0;
   node.addEventListener('click',e=>{if(e.target===node)count++;});
   const page=await observeScreen(site,entry,'case','默认报表');
   const matches=page.controls.filter(c=>c.label===label);
   if(matches.length===1)await interactScreen(site,entry,'case',matches[0].ref);
   return {count,market:page.market,section:page.section,labels:page.controls.map(c=>c.label)};
  },{site,entry,label});
  assert.equal(got.count,1,html+JSON.stringify(got));
  if(label===item)assert.equal(got.market?.subject,'店铺');
  else if(site==='sycm')assert.ok(got.section.includes('分析类目 · 水槽单品'));
  else assert.equal(got.market?.category,sink);
 }
});
