import test from 'node:test';
import assert from 'node:assert/strict';
import {runOpportunity} from '../src/workforce/selection-opportunity.js';
import {runSelectionAnalysis} from '../src/workforce/selection-analysis.js';
import {recordFindings} from '../src/taskflows/evidence-chain.js';

const plan={path:'opportunity',category:'花洒',priceBand:'60–90 元',sources:[{name:'达摩盘',purpose:'查新品'}],gaps:[]};
const dmp={variant:'A1',id:'r1',title:'达摩盘 · 热销新品',source:'https://dmp.taobao.com/index_new.html#!/compete/market-rank',quote:'花洒A,79,300',location:'取数表第 2 行 · 字段 商品,价格,近7天销量'};
const sycm={variant:'A1',id:'r2',title:'生意参谋 · 市场洞察',source:'https://sycm.taobao.com/',quote:'花洒A,300',location:'取数表第 5 行 · 字段 商品,近7天销量'};
const verified={citationIds:['q1','q2'],sku:'same',period:'same',metric:'same',verdict:'support',
 reason:'两份报表中 A 款同一周销量均为 300 件。',followUp:'补查上周同一款销量。'};
const answer={decision:'advance',path:'new',direction:'先核对小尺寸花洒',scenario:'小户型低水压',ownFit:'我方 A 款有可扩展接口',
 competitors:['甲店 A 款'],reasons:[{text:'榜单中出现 A 款',citationIds:['q1']}],crossChecks:[verified],
 requirements:['确认适配接口'],supplyChecks:['补样核实水压要求'],limits:['仅对本次样本有效']};
const report=ref=>({skillId:'analysis.market_trend',title:'市场趋势',body:'数据记录',citations:[ref]});
async function run({refs=[dmp,sycm],observations=refs.map(report),route=plan,choice={}}={}){
 let request,system;
 const result=await runOpportunity({observations,goal:'帮我找一款花洒',muyajuProcess:route},{
  model:{},modelCall:async(_,messages)=>{
   request=JSON.parse(messages[1].content);
   system=messages[0].content;
   return {message:{content:JSON.stringify({...answer,...choice})}};
  }
 });
 assert.equal(result.status,'succeeded',result.summary);
 recordFindings({}, {status:'succeeded',capability:'analysis.opportunity'}, result);
 return {...result.artifacts[0],request,system};
}

test('the supervisor checks cited channels, not the planned list, and binds each comparison to its sources',async()=>{
 const {body,opportunity,evidenceItems,request,system}=await run();
 assert.match(system,/目标总控.*交叉分析/);
 assert.match(system,/同统计期间.*同指标口径/);
 assert.equal(request.muyajuProcess.path,'opportunity');
 assert.equal(request.analyses[1].citations[0].location,sycm.location);
 assert.match(body,/总控判断.*建议交采购核实/);
 assert.match(body,/达摩盘 × 生意参谋 · 相互支持/);
 assert.match(body,/60–90 元/);
 assert.match(body,/到货成本.*交期/);
 assert.equal(opportunity.crossChecks.length,1);
 assert.deepEqual(evidenceItems[0].sources.map(r=>r.id),['r1','r2']);
 assert.deepEqual(evidenceItems[1].sources.map(r=>r.id),['r1']);
 assert.match(evidenceItems[0].limitations[0],/补查上周/);
});

test('a repeated channel or an unbound reference cannot turn an upgrade request into a verified in-house SKU',async()=>{
 for(const refs of [[dmp],[dmp,{...dmp,source:'达摩盘导出.csv',id:'r-other'}]]){
  const {body,opportunity,evidenceItems}=await run({refs,route:{...plan,path:'upgrade'},choice:{path:'upgrade'}});
  assert.equal(opportunity.path,'unknown');
  assert.equal(opportunity.decision,'verify');
  assert.deepEqual(opportunity.crossChecks,[]);
  assert.match(body,/单一来源，未交叉验证/);
  assert.match(body,/缺少可核对的自有 SKU/);
  assert.doesNotMatch(body,/我方 A 款有可扩展接口|相互支持/);
  assert.equal(evidenceItems[0].status,'unverified');
 }
});

test('unresolved contradictions and mismatched periods or metrics remain provisional',async()=>{
 for(const delta of [{sku:'different'},{period:'unknown'},{metric:'different'},{verdict:'conflict',reason:'报表销量不一致'}]){
  const {opportunity,evidenceItems,body}=await run({choice:{crossChecks:[{...verified,...delta}]}});
  assert.equal(opportunity.decision,'verify');
  assert.equal(evidenceItems[0].status,'unverified');
  assert.match(body,/补查上周/);
  assert.doesNotMatch(body,/相互支持/);
 }
});

test('the handoff only preserves cited variant and canonical Tmall links, never model-proposed URLs',async()=>{
 const product='https://detail.tmall.com/item.htm?id=123';
 const refs=[dmp,{...sycm,ownSku:'A1',productUrl:product+'&spm=track'},{...sycm,id:'r3',ownSku:'uncited'}];
 const result=await run({refs,route:{...plan,path:'extension'},choice:{path:'extend',competitors:['甲店 https://example.org/bad']}});
 assert.deepEqual(result.opportunity.ownSkus,['A1']);
 assert.deepEqual(result.opportunity.productLinks,[product]);
 assert.equal(result.opportunity.path,'extend');
 assert.match(result.body,/基础款衍生/);
 assert.doesNotMatch(result.body,/spm|example\.org|uncited/);
});

test('off-platform discovery and supplier recommendations must still be checked in-market',async()=>{
 const refs=[{...dmp,source:'小红书热度.csv'},{...sycm,source:'抖音榜单.csv'}];
 for(const path of ['internal','external']){
  const {opportunity,body}=await run({refs,route:{...plan,path}});
  assert.equal(opportunity.decision,'verify');
  assert.match(body,/不足以确认天猫需求/);
 }
});

test('same legacy response outside the assigned workflow retains the ordinary handoff',async()=>{
 const {body,request,system,opportunity}=await run({route:null,refs:[dmp],choice:{path:'extend'}});
 assert.equal(opportunity.decision,'advance');
 assert.equal(opportunity.path,'extend');
 assert(!opportunity.crossChecks);
 assert(!request.muyajuProcess);
 assert.doesNotMatch(body+system,/总控交叉分析|慕雅居选品流程/);
});

test('the supervisor cannot override contradictory source SKU, reporting windows or search versus sales fields',async()=>{
 for(const delta of [{period:'近30天'},{variant:'A2'},{location:'取数表第 5 行 · 字段 商品,近7天搜索人数'}]){
  const {opportunity,body}=await run({refs:[dmp,{...sycm,...delta}]});
  assert.equal(opportunity.decision,'verify');
  assert.equal(opportunity.crossChecks[0].verdict,'insufficient');
  assert.doesNotMatch(body,/相互支持|销量均为/);
 }
});

test('cited observations with the same metric and SKU but conflicting numbers cannot be presented as agreement',async()=>{
 const {opportunity,evidenceItems,body}=await run({refs:[dmp,{...sycm,quote:'花洒A,111'}]});
 assert.equal(opportunity.decision,'verify');
 assert.equal(opportunity.crossChecks[0].verdict,'conflict');
 assert.equal(evidenceItems[0].status,'unverified');
 assert.match(body,/数值不一致/);
 assert.doesNotMatch(body,/销量均为/);
});

test('a product URL by itself, relative windows on different days or missing figures do not establish agreement',async()=>{
 const productUrl='https://detail.tmall.com/item.htm?id=701';
 for(const refs of [
  [dmp,sycm].map(ref=>({...ref,productUrl,variant:undefined})),
  [{...dmp,observedAt:'2026-11-15T06:00:00Z'},{...sycm,observedAt:'2026-12-08T06:00:00Z'}],
  [dmp,{...sycm,quote:'花洒A,暂无'}]
 ]){
  const {opportunity}=await run({refs});
  assert.equal(opportunity.decision,'verify');
  assert.equal(opportunity.crossChecks[0].verdict,'insufficient');
 }
});

test('a supervisor must pick a cited column when comparing tables with multiple metrics',async()=>{
 const refs=[dmp,sycm].map(ref=>({...ref,location:ref.location+',近7天搜索人数',quote:ref.quote+',950'}));
 for(const [metricName,expected] of [['近7天销量','support'],['近7天成交金额','insufficient'],['','insufficient']]){
  const {opportunity}=await run({refs,choice:{crossChecks:[{...verified,metricName}]}});
  assert.equal(opportunity.crossChecks[0].verdict,expected);
 }
});

test('two real employee table citations reach the supervisor with source fields, original rows and scope',async()=>{
 const observations=[dmp,sycm].map(ref=>({title:ref.title,evidence:ref.source,browserObservation:{
  snapshotOnly:true,observedAt:'2026-12-01T12:00:00Z',tables:[[
   ['商品名称','SKU','统计周期','销量','价格','天猫商品ID'],
   ['浴缸','B1','2026年11月','20','799','735'],
   ['手持花洒','A1','2026年11月','300','79','736']
  ]]
 }}));
 const employee=await runSelectionAnalysis('analysis.market_trend',{observations,goal:'分析花洒',muyajuProcess:plan},{
  model:{},modelCall:async(_,messages)=>{
   const {evidence}=JSON.parse(messages[1].content);
   const findings=evidence.map(({id})=>({conclusion:'A1 本月销量 300',evidence:[{id,quote:'手持花洒'}]}));
   return {message:{content:JSON.stringify({findings})}};
  }
 });
 assert.equal(employee.status,'succeeded',employee.summary);
 const {opportunity,evidenceItems,request}=await run({observations:employee.artifacts,choice:{
  crossChecks:[{...verified,reason:'两个来源的 A1 款在 2026 年 11 月销量均为 300。'}]
 }});
 assert.equal(request.analyses[0].sourceReports.length,2);
 assert.equal(request.analyses[0].citations[0].period,'2026年11月');
 assert.equal(request.analyses[0].citations[1].variant,'A1');
 assert.deepEqual(opportunity.productLinks,['https://detail.tmall.com/item.htm?id=736']);
 assert.equal(opportunity.crossChecks[0].verdict,'support');
 assert.equal(evidenceItems[0].sources.length,2);
 for(const ref of evidenceItems[0].sources){
  assert.match(ref.location,/第 3 行/);
  assert.match(ref.quote,/手持花洒.*300/);
 }
});
