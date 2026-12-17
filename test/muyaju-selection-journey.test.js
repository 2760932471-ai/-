import assert from 'node:assert/strict';
import test from 'node:test';
import {randomUUID} from 'node:crypto';
import {reportEntries} from '../src/browser/report-sites.js';
import {createAgentReports} from '../src/browser/agent-reports.js';
import {runBrowserAgent} from '../src/workforce/browser-agent.js';
import {createSelectionGuide,selectionScopeNote} from '../src/workforce/selection-guide.js';

const product='手持花洒';
const listingDate=new Date(Date.now()+8*3600000).toISOString().slice(0,10);
const role={channelGuide:'muyaju',qualitative:true,category:product};
const table=[[['商品名称','支付买家数'],[product,'50~100']]];
const wrong=[[['商品名称','支付买家数'],['厨房水槽','100~250']]];
const screen=(labels=[],section=[],tables=[])=>({controls:labels.map(label=>({label,ref:randomUUID(),actions:['click']})),section,tables,text:'',url:''});
const read=async(site,frames,signals,question,priceBand='')=>{
 const clicked=[],visits=[],sent=[];
 const api=createAgentReports({enabled:name=>name===site,supervised:()=>true,monitored:()=>true,openSession:async()=>({
  async open(url){visits.push(url);},async blocked(){return false;},async handoff(){},async close(){},
  async localSnapshot({ref}){
   if(ref){
    const control=frames[clicked.length].controls.find(c=>c.ref===ref);
    assert.ok(control,'the click must use a current handle');
    clicked.push(control.label);
   }
   const frame=frames[clicked.length];
   assert.ok(frame,'unexpected action '+clicked.join(' / '));
   return {...frame,condition:'ok',url:reportEntries[site],scroll:{position:0,up:false,down:false,report:!!frame.tables.length}};
  }
 })});
 const mission={id:'agent-browser-'+site,subject:'product',question,signals,required:true,why:question,enoughWhen:'核对商品和相关指标'};
 const muyajuProcess={...role,priceBand,research:{qualitative:true,decision:'选择产品方向',sources:[mission]}};
 const result=await runBrowserAgent({goal:product+'选品，'+question,muyajuProcess},{
  ...api,model:{},guidedReports:true,watchReportProgress:true,reportSites:api.sites(),
  modelCall:async(_,messages)=>{
   const {page}=JSON.parse(messages[1].content);
   if(page)sent.push(page);
   const decision=page?.tables.length?{action:'finish',evidence:[{snapshotId:page.snapshotId,table:1,row:1}]}:{action:'no_data'};
   return {message:{content:JSON.stringify(decision)}};
  }});
 assert.deepEqual(visits,[reportEntries[site]]);
 return {result,clicked,sent};
};

test('生意参谋先纠正类目，再检查商品、交易增速及实际选中的价格带',async()=>{
 const category='分析类目 · '+product;
 const {result,clicked,sent}=await read('sycm',[
  screen(['市场排行NEW'],[],wrong),
  screen(['分析类目','商品','交易总量','交易增速'],['市场排行','分析类目 · 水槽套餐'],wrong),
  screen(['类目 · '+product,'类目 · 水槽套餐'],['市场排行','分析类目 · 水槽套餐'],wrong),
  screen(['商品','交易总量','交易增速'],['市场排行',category,'店铺'],wrong),
  screen(['交易总量','交易增速'],[category,'商品','交易总量'],wrong),
  screen(['价格带 · 99-199'],[category,'商品','交易增速','价格带 · 不限'],wrong),
  screen([],[category,'商品','交易增速','价格带 · 99-199'],table)
 ],['支付买家数'],'查交易增速','99–199 元');
 assert.deepEqual(clicked,['市场排行NEW','分析类目','类目 · '+product,'商品','交易增速','价格带 · 99-199']);
 assert.equal(result.status,'succeeded',result.summary);
 assert.equal(sent.length,1);
 assert.doesNotMatch(JSON.stringify(result.artifacts),/水槽/);
 assert.match(JSON.stringify(result.artifacts),/50~100/);
});

test('生意参谋在上级类目仅引用重新观察到的同类商品，过滤菜单后的旧行',()=>{
 const guide=createSelectionGuide('sycm',role,{subject:'product'});
 const current=['市场排行','商品','交易总量','分析类目 · 花洒'];
 const snapshot=(names=[])=>screen(['分析类目',...names],current,[[...table[0],...wrong[0].slice(1)]]);
 assert.equal(guide.inspect(snapshot()).label,'分析类目');
 const menu=snapshot(['类目 · 软管','类目 · 顶喷']);
 assert.equal(guide.inspect(menu).label,'分析类目');
 assert.deepEqual(menu.tables,[]);
 const page=snapshot();
 assert.equal(guide.inspect(page),undefined);
 assert.deepEqual(page.tables,table);
 assert.match(guide.note(),/上级类目/);
});

test('生意参谋按价带交集分开取样，不读取无关档，不反复点击且不冒称精确覆盖',()=>{
 const guide=createSelectionGuide('sycm',{...role,priceBand:'99 到 199 元'},{subject:'product'});
 const prices=['45-145','145-360','360-980'].map(s=>'价格带 · '+s);
 const snapshot=band=>screen(prices,['商品','交易总量',band],table);
 const initial=snapshot('价格带 · 不限');
 assert.equal(guide.inspect(initial).label,prices[0]);
 assert.deepEqual(initial.tables,[]);
 const first=snapshot(prices[0]);
 assert.equal(guide.inspect(first).label,prices[1]);
 assert.deepEqual(first.tables,table);
 assert.equal(guide.inspect(snapshot(prices[1])),undefined);
 assert.match(guide.note(),/部分匹配/);
 assert.equal(guide.inspect(snapshot(prices[1])),undefined);
 assert.equal(createSelectionGuide('sycm',role,{subject:'keyword'}),undefined);
 assert.equal(createSelectionGuide('sycm',{},{}),undefined);
});

test('边界 BI 仅操作监控列表，点最近一件商品并保留已售下限',async()=>{
 const shop='监控店铺（1）',item='近期上新商品（1）';
 const {result,clicked}=await read('bi',[
  screen(['上新监控']),
  screen([shop,'监控店铺（2）'],['上新监控']),
  screen(['近期上新商品（2）',item],[shop],[[['店铺名称','商品名称','上新日期'],['在监控的卫浴店',product,listingDate]]]),
  screen([],['商品详情'],[[['商品名称','已售'],[product,'100+']]])
 ],['已售'],'在上新监控查竞店上新商品已售');
 assert.deepEqual(clicked,['上新监控',shop,item]);
 assert.equal(result.status,'succeeded',result.summary);
 assert.deepEqual(result.artifacts[0].browserObservation.tables[0][1],[product,'100+']);
});

test('边界 BI 仅核实标价时，未显示销量只作说明，不阻断已完成的查价',async()=>{
 const {result}=await read('bi',[screen([],['上新监控'],[[['商品名称','标价'],[product,'169']]])],['标价'],'核对单品标价');
 assert.equal(result.status,'succeeded',result.summary);
 assert.match(JSON.stringify(result.artifacts),/未核实该商品的已售数/);
 assert.equal(result.artifacts[0].scope.match(/仅核对可见商品标价/g)?.length,1);
 assert.match(result.artifacts[0].scope,/未核实上新日期或实际成交价/);
 assert.doesNotMatch(JSON.stringify(result.reportGaps||[]),/上新数量不能当作销量/);
});

test('边界 BI 只有跨站卡片时保留上新记录，明确缺口且不发起天猫请求',async()=>{
 const {result,clicked}=await read('bi',[screen(['监控店铺（1）'],['监控店铺（1）','上新商品需跨站'],
  [[['店铺名称','商品名称','上新日期'],['在监控的卫浴店',product,listingDate]]])],['上新日期'],'查竞店上新商品销量');
 assert.deepEqual(clicked,[]);
 assert.match(JSON.stringify(result.artifacts),/上新数不能当作销量/);
 assert.doesNotMatch(JSON.stringify(result.artifacts),/tmall\.com/);
});

test('蝉妈妈兼容页面真实分类，未选择的商品不引用，按预估销量交付',async()=>{
 const {result,clicked,sent}=await read('chanmama',[
  screen(['商品']),screen(['家具建材'],['商品'],wrong),
  screen(['厨房卫浴'],['家具建材'],wrong),screen(['卫浴五金'],['厨房卫浴'],wrong),
  screen([],['卫浴五金'],[[['商品名称','昨日销量','数据口径'],[product,'1万~2.5万','蝉妈妈预估']]])
 ],['昨日销量'],'查蝉妈妈五金卫浴的昨日销量');
 assert.deepEqual(clicked,['商品','家具建材','厨房卫浴','卫浴五金']);
 assert.equal(result.status,'succeeded',result.summary);
 assert.equal(sent.length,1);
 assert.match(sent[0].snapshotId,/^C/);
 assert.match(JSON.stringify(result.artifacts),/站外预估/);
});

test('已选条件不重复点击，站外多类目保留范围，热销新品必须按同一引文核对',()=>{
 const guide=createSelectionGuide('chanmama',role,{});
 assert.equal(guide.inspect(screen(['五金卫浴'],['五金卫浴','多类目'],table)),undefined);
 assert.match(guide.note(),/多个类目/);
 const p={title:'达摩盘 · 热销新品',market:{period:'近7天'},tables:[[['商品名称','上架天数','成交件数'],['A','20',''],['B','','200'],['C','33','50~100']]]};
 const check=rows=>selectionScopeNote('dmp',new Map([[p,rows.map(row=>({table:1,row}))]]));
 assert.match(check([1,2]),/仅作候选/);
 assert.equal(check([3]),'');
});
