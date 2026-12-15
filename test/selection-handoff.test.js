import test from 'node:test';
import assert from 'node:assert/strict';
import {runOpportunity} from '../src/workforce/selection-opportunity.js';
import {runSelectionAnalysis} from '../src/workforce/selection-analysis.js';
import {recordFindings} from '../src/taskflows/evidence-chain.js';

const plan={path:'opportunity',category:'花洒',priceBand:'60–90 元',sources:[{name:'达摩盘',purpose:'查新品'}],gaps:[]};
const dmp={observedAt:'2026-11-30T05:00:00Z',variant:'A1',id:'r1',title:'达摩盘 · 热销新品',source:'https://dmp.taobao.com/index_new.html#!/compete/market-rank',quote:'花洒A,79,300',location:'取数表第 2 行 · 字段 商品,价格,近7天销量'};
const sycm={observedAt:'2026-11-30T06:00:00Z',variant:'A1',id:'r2',title:'生意参谋 · 市场洞察',source:'https://sycm.taobao.com/',quote:'花洒A,300',location:'取数表第 5 行 · 字段 商品,近7天销量'};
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

test('matching results on two sites cannot override a missing requested dashboard',async()=>{
 const gap='边界 BI 本站模型判断次数已用完，未取得可核对的数据行。';
 const route={...plan,reportGaps:[gap]};
 const {opportunity,body,evidenceItems,system}=await run({route});
 assert.match(system,/只能给出 verify 或 hold/);
 assert.equal(opportunity.crossChecks[0].verdict,'support');
 assert.equal(opportunity.decision,'verify');
 assert.equal(opportunity.proposedDirection,answer.direction);
 assert.ok(opportunity.limits.includes(gap));
 for(const text of [opportunity.briefing,body]){
  assert.match(text,/跨站核对不完整/);
  assert.ok(text.includes(gap));
  assert.doesNotMatch(text,/建议交采购核实/);
 }
 assert.ok(evidenceItems.every(item=>item.status==='unverified'&&item.limitations.includes(gap)));
 for(const decision of ['hold','verify']){
  const result=await run({route,choice:{decision}});
  assert.equal(result.opportunity.decision,decision);
  assert.equal(result.opportunity.direction,answer.direction);
 }
 const complete=await run({route:{...plan,reportGaps:[]}});
 assert.equal(complete.opportunity.decision,'advance');
 assert.doesNotMatch(complete.opportunity.briefing,/跨站核对不完整/);
});

test('one available report names both gaps without manufacturing a cross-check',async()=>{
 const reportGaps=['生意参谋 未读到匹配的报表数据行。','边界 BI 已达到本站网页动作上限。'];
 const {opportunity,body}=await run({refs:[dmp],route:{...plan,reportGaps,gaps:reportGaps},choice:{crossChecks:[]}});
 assert.equal(opportunity.decision,'verify');
 assert.deepEqual(opportunity.crossChecks,[]);
 assert.match(body,/单一来源，未交叉验证/);
 for(const gap of reportGaps){
  assert.ok(opportunity.briefing.includes(gap));
  assert.equal(opportunity.limits.filter(text=>text===gap).length,1);
 }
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

test('same numbers with different units, stores, channels or refund rules cannot clear procurement',async()=>{
 const column=(r,k,v)=>({...r,quote:r.quote+','+v,location:r.location+','+k});
 for(const [k,a,b] of [['计量单位','件','单'],['统计范围','全网','本店'],['销售渠道','天猫','淘宝'],['币种','人民币','美元'],
  ['退款口径','含退款','剔除退款'],['是否含退款','不含','未知'],['店铺','甲店','乙店'],['计量单位','未知','未知']]){
  const {opportunity:o}=await run({refs:[column(dmp,k,a),column(sycm,k,b)]});
  assert.equal(o.decision,'verify',k);
  assert.equal(o.crossChecks[0].verdict,'insufficient',k);
 }
 const refs=[dmp,sycm].map(ref=>column(ref,'计量单位','件'));
 assert.equal((await run({refs})).opportunity.decision,'advance');
 refs[0].quote=refs[0].quote.replace('300','300单');
 assert.equal((await run({refs})).opportunity.decision,'verify');
});

test('the supervisor cannot establish agreement with a generic SKU, different listings or unanchored windows',async()=>{
 const productUrl='https://detail.tmall.com/item.htm?id=715';
 for(const refs of [
  [{...dmp,variant:'白色',productUrl},{...sycm,variant:'白色'}],
  [{...dmp,productUrl},{...sycm,productUrl:'https://detail.tmall.com/item.htm?id=716'}],
  [{...dmp,observedAt:undefined},{...sycm,observedAt:undefined}],
  [dmp,{...sycm,quote:'台盆A,300'}],
  [dmp,{...sycm,observedAt:undefined}]
 ]){
  const {opportunity:o}=await run({refs});
  assert.equal(o.decision,'verify');
  assert.equal(o.crossChecks[0].verdict,'insufficient');
 }
});

test('if the proposed comparison omitted conflicting rows, surface the actual contradiction with both citations',async()=>{
 const other={...sycm,id:'r3',quote:'花洒A,211'};
 const {opportunity:o,evidenceItems}=await run({refs:[dmp,sycm,other]});
 assert.equal(o.decision,'verify');
 const failed=o.crossChecks.find(c=>c.verdict==='conflict');
 assert.deepEqual(failed.citations.map(r=>r.id),['r1','r3']);
 assert.match(o.briefing,/300.*211/);
 assert(evidenceItems.every(i=>i.status==='unverified'));
 const different=await run({refs:[dmp,sycm,{...other,variant:'C00'}]});
 assert.equal(different.opportunity.decision,'advance');
});

test('a later employee citation can disprove a short comparison without expanding the model payload',async()=>{
 const other={...sycm,id:'late',quote:'花洒A,211'};
 const unrelated=Array.from({length:14},(_,n)=>({...sycm,id:'u'+n,variant:'B'+n}));
 const observations=[report(dmp),{...report(sycm),citations:[sycm,...unrelated,other]}];
 const {request,opportunity:o}=await run({observations});
 assert.equal(request.analyses[1].citations.length,15);
 assert.equal(o.decision,'verify');
 assert.deepEqual(o.crossChecks.find(c=>c.verdict==='conflict')?.citations.map(r=>r.id),['r1','late']);
});

test('agreement on a search count, forecast, ranking, list price or zero sales is not positive transaction evidence',async()=>{
 for(const metric of ['近7天搜索人数','近7天销量排名','近7天销量预测','近7天价格','近7天销量']){
  const refs=[dmp,sycm].map(r=>({...r,location:'取数表第 2 行 · 字段 商品,'+metric,quote:'花洒A,'+(metric==='近7天销量'?0:90)}));
  const {opportunity:o}=await run({refs,choice:{crossChecks:[{...verified,metricName:metric}]}});
  assert.equal(o.crossChecks[0].verdict,'support',metric);
  assert.equal(o.decision,'verify',metric);
  assert.match(o.limits.join(' '),/成交记录/);
 }
});

test('an accurate citation cannot be used to report a fabricated exact figure or switch the unit',async()=>{
 const observations=[{title:dmp.title,evidence:dmp.source,browserObservation:{
  snapshotOnly:true,observedAt:'2026-12-01T12:00:00Z',tables:[[
   ['商品名称','SKU','统计周期','销量','计量单位','价格'],
   ['手持花洒','A1','2026年11月','300','件','79']
  ]]
 }}];
 for(const [conclusion,pass] of [['A1 销量 300 件',true],['手持花洒销量为 301 件',false],['销量是300单',false],['目标销量 600 件，需试销',true]]){
  const employee=await runSelectionAnalysis('analysis.market_trend',{observations,goal:'分析花洒',muyajuProcess:plan},{
   model:{},modelCall:async(_,messages)=>{
    const {evidence:[{id}]}=JSON.parse(messages[1].content);
    const findings=[{conclusion,evidence:[{id,quote:'手持花洒'}]}];
    return {message:{content:JSON.stringify({findings})}};
   }
  });
  assert.equal(employee.status,pass?'succeeded':'needs_input',conclusion+' '+employee.summary);
  if(!pass){
   assert.equal(employee.artifacts.length,0);
   assert.match(employee.summary,/销量.*第 2 行.*300件/);
  }
 }
 const result=await runOpportunity({observations:[report(dmp),report(sycm)],goal:'分析花洒',muyajuProcess:plan},{
  model:{},modelCall:async()=>({message:{content:JSON.stringify({...answer,reasons:[{text:'A1 近7天销量达到 500 万件',citationIds:['q1']}]})}})
 });
 assert.equal(result.status,'needs_input');
 assert.match(result.summary,/总控判断.*原表不符.*300/);
 assert.equal(result.artifacts.length,0);
});
