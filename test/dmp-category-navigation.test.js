import test from 'node:test';
import assert from 'node:assert/strict';
import {reportEntries} from '../src/browser/report-sites.js';
import {createMarketTarget} from '../src/workforce/report-market.js';

const sink='家装主材/厨房/水槽套餐',hardware='家装主材/卫浴五金';
const picker='分析类目',item='榜单主体 · 宝贝',hot='热销新品';
const option=value=>'类目 · '+value;
const select=(category='卫浴五金')=>createMarketTarget('近期哪些方向值得打样',category,()=>[],()=>{},
 'product',true,{question:'热销新品'},true);
function board(category,options=[],subject='店铺',active='销量明星'){
 const table=subject==='店铺'?[['店铺名称','成交件数'],['示例店','10~50']]:
  [['宝贝名称','上架天数','成交件数'],['手持花洒','12','10~50']];
 return {url:reportEntries.dmp,section:active?[active]:[],market:{category,subject,period:'近7天'},
  controls:options.map((label,i)=>({ref:String(i),label,actions:['click']})),tables:[table],text:table.flat().join(' ')};
}
function click(market,page,label){
 const match=page.controls.find(c=>c.label===label);
 assert.deepEqual(market.inspect(page),{action:'click',label,ref:match.ref});
 assert.deepEqual(page.tables,[]);
 assert.equal(page.text,'');
}

test('达摩盘沿家装主材进入卫浴五金，核实已应用的类目、宝贝和热销新品后才保留行',()=>{
 const market=select();
 click(market,board(sink,[picker,item,hot]),picker);
 click(market,board(sink,['五金/工具','家装主材'].map(option)),option('家装主材'));
 const columns=['五金/工具','厨房','卫浴五金','卫浴用品/配件','水槽套餐','厨房龙头'];
 click(market,board(sink,columns.map(option)),option('卫浴五金'));
 // The hover changed the right column. The actual filter still says 厨房.
 const expanded=board(sink,['厨房/全部','卫浴五金/全部','花洒','地漏'].map(option));
 expanded.section.push(option('卫浴五金'));
 click(market,expanded,option('卫浴五金/全部'));
 click(market,board(hardware+'/全部',[item,hot]),item);
 click(market,board(hardware+'/全部',[hot],'宝贝'),hot);
 const current=board(hardware+'/全部',['销量明星'],'宝贝',hot);
 assert.equal(market.inspect(current),undefined);
 assert.equal(current.tables.length,1);
 assert.equal(market.gap(),'');
});

test('达摩盘只能选叶子时，专项任务找到目标商品，开放任务只使用可核实的相关分支',()=>{
 for(const [category,leaf] of [['地漏','地漏'],['卫浴五金','花洒']]){
  const market=select(category);
  click(market,board(sink,['家装主材','五金/工具'].map(option)),option('家装主材'));
  click(market,board(sink,['厨房龙头','家装主材/卫浴五金'].map(option)),option(hardware));
  click(market,board(sink,['厨房龙头','全部','花洒','地漏','家装主材'].map(option)),option(leaf));
  const current=board(hardware+'/'+leaf,[],'宝贝',hot);
  current.tables[0][1][0]=leaf;
  assert.equal(market.inspect(current),undefined);
  assert.equal(current.market.category,hardware+'/'+leaf);
  assert.equal(current.tables.length,1);
 }
});

test('悬停后保留旧列时，不点厨房龙头、五金工具或重复点上级，不将旧表误当作新榜单',()=>{
 const market=select(),path='家装主材/厨房/厨房龙头';
 click(market,board(path,[picker,item,hot]),picker);
 const options=['家装主材','五金/工具','卫浴五金','厨房/全部','厨房龙头'].map(option);
 click(market,board(path,options),option('卫浴五金'));
 const stale=board(path,options);
 assert.equal(market.inspect(stale)?.action,'gap');
 assert.deepEqual(stale.tables,[]);
});

test('上级类目有数据仍优先切换到具体范围，榜单切换结果不明时不采用旧行',()=>{
 const market=select();
 click(market,board('家装主材',[picker],'宝贝',hot),picker);
 click(market,board('家装主材',[option('家装主材'),option('五金/工具')],'宝贝',hot),option('家装主材'));
 click(market,board('家装主材',[option('卫浴五金')],'宝贝',hot),option('卫浴五金'));
 click(market,board(hardware,[picker,option('地漏'),hot],'宝贝'),picker);
 click(market,board(hardware,[hot],'宝贝'),hot);
 const stale=board(hardware,[],'宝贝','');
 assert.equal(market.inspect(stale)?.action,'gap');
 assert.deepEqual(stale.tables,[]);
});

test('分析类目先于筛选摘要挂载时先选类目，点击宝贝后需要确认主体再看热销新品',()=>{
 const market=select(),opening=board(sink,[picker]);
 delete opening.market;
 click(market,opening,picker);
 click(market,board(sink,[option('卫浴五金')]),option('卫浴五金'));
 click(market,board(hardware,[item,hot]),item);
 const stale=board(hardware,[hot],'宝贝');
 delete stale.market.subject;
 assert.equal(market.inspect(stale)?.action,'gap');
 assert.deepEqual(stale.tables,[]);
});
