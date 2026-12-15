import test from 'node:test';
import assert from 'node:assert/strict';
import {reportSelector,reportSelectors,reportView,supervisedReportSelectors} from '../src/browser/report-sites.js';
import {reportTables} from '../src/browser/report-page.js';
import {requestParts} from '../public/goal-language.js';

const names=['热销新品','搜索热门','销量明星','营销明星'];
const aliases=['热销新品榜','搜索新品','销量榜','营销榜'];
const header=['商品名称','榜单','排名'];
const rows=names.map((name,i)=>['花洒',name+'榜',String(i+1)]);

test('每个达摩盘多榜任务在插件与工作台仅保留点名的榜单',()=>{
 const combinations=new Set();
 for(let mask=1;mask<16;mask++){
  const selected=(_,i)=>!!(mask&(1<<i));
  const labels=aliases.filter(selected);
  const goal='从达摩盘首页展开市场，核对花洒'+labels.reverse().join('、')+'及'+labels[0]+'，内部批次 A1439';
  const selector=reportSelector('dmp',goal,true);
  assert.equal(selector,names.filter(selected).join('+'));
  assert.ok(supervisedReportSelectors.includes(selector));
  assert.ok(selector.length<20);
  assert.equal(reportSelectors.includes(selector),labels.length===1);
  combinations.add(selector);
  const inPage=reportView('dmp',selector,true);
  const atServer=reportView('dmp',goal,true);
  assert.deepEqual(inPage,atServer);
  const filtered=reportTables([[header,...rows,['花洒','其他榜','9']]],inPage,false,false);
  assert.deepEqual(filtered,[[header,...rows.filter(selected)]]);
  assert.deepEqual(reportTables(filtered,atServer,false,false),filtered);
  assert.deepEqual(reportTables([[['商品名称','排名'],['花洒','1']]],inPage,false,false),[]);
 }
 assert.equal(combinations.size,15);
 assert.deepEqual(supervisedReportSelectors.filter(key=>!reportSelectors.includes(key)).sort(),
  [...combinations].filter(key=>!names.includes(key)).sort());
 assert.ok(!supervisedReportSelectors.includes('销量明星+搜索热门+自定义'));
});

test('固定读取保留单榜约束，授权导航排除用户明确拒绝的榜单',()=>{
 const {requested}=requestParts('对比销量榜和搜索热门，不要看热销新品和营销明星');
 assert.equal(reportSelector('dmp',requested,true),'搜索热门+销量明星');
 assert.equal(reportSelector('dmp',requested),'搜索热门');
 assert.deepEqual(reportView('dmp',requested),reportView('dmp','搜索热门'));
 assert.deepEqual(reportView('dmp',requested,'true'),reportView('dmp','搜索热门'));
 assert.equal(reportSelector('dmp','只读首页',true),'首页');
 assert.equal(reportSelector('dmp','首页的销量榜'),'首页');
 assert.equal(reportSelector('dmp','花洒市场排行',true),'默认报表');
 for(const site of ['bi','sycm']){
  const goal='竞店上新、搜索分析及销量榜和搜索热门';
  assert.equal(reportSelector(site,goal,true),reportSelector(site,goal));
  assert.deepEqual(reportView(site,goal,true),reportView(site,goal));
 }
});

test('多榜并列时只带回目标排名和同一行的通用指标',()=>{
 const wide=[
  ['商品名称','热销新品榜排名','近7日搜索排名','销量排名','营销榜排名','市场排名','成交金额','单价'],
  ['恒温花洒','3','7','4','5','8','2400','100'],
  ['其他花洒','','','8','11','14','1200','50']
 ];
 const view=reportView('dmp','热销新品、搜索榜',true);
 const filtered=reportTables([wide],view,false,false);
 assert.deepEqual(filtered,[[['商品名称','热销新品榜排名','近7日搜索排名','市场排名','成交金额','单价'],
  ['恒温花洒','3','7','8','2400','100']]]);
 assert.deepEqual(reportTables(filtered,view,false,false),filtered);
 assert.deepEqual(reportTables([wide],reportView('dmp','热销新品、搜索榜'),false,false),
  [[['商品名称','热销新品榜排名','市场排名','成交金额','单价'],['恒温花洒','3','8','2400','100']]]);
 assert.deepEqual(reportTables([wide],reportView('dmp','市场排行',true),false,false),[wide]);
 const mixed=[['榜单','商品名称','销量榜排名','搜索排名','成交额'],
  ['搜索热门','花洒','8','1','1200'],['销量明星','喷头','7','2','500']];
 assert.deepEqual(reportTables([mixed],view,false,false),
  [[['榜单','商品名称','搜索排名','成交额'],['搜索热门','花洒','1','1200']]]);
});
