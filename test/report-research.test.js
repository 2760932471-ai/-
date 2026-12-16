import test from 'node:test';
import assert from 'node:assert/strict';
import {createResearchCheck,researchMode} from '../src/workforce/report-research.js';
import {referenceCheck,researchRows,reviewWorkspace} from '../src/workforce/research-review.js';
import {measure,transactionMetric} from '../src/workforce/selection-measures.js';

const days=['2026-12-14','2026-12-13','2026-12-12','2026-12-11','2026-12-10'];
const page=(header,...rows)=>({tables:[[header,...rows]],monitor:{rows:rows.length}});
const control=(goal,site='dmp')=>createResearchCheck({goal,category:'花洒',mode:researchMode(goal),site,days});
const id=['商品名称','统计日期','销量'];

test('a qualitative lead needs a matching subject, traceable detail and an in-scope row',()=>{
 const question={mission:{subject:'product',signals:['商品名称','商品ID','材质','销量','统计日期'],comparison:'peers'},
  goal:'初筛手持花洒方向',category:'手持花洒',priceBand:'99-199',qualitative:true};
 const supports=(fields,extra={})=>referenceCheck([{ref:'a',fields}],{...question,...extra})(['a']);
 const name=['商品名称','可调手持花洒'],feature=['材质','铜'];
 assert(supports([name,feature]));
 assert(!supports([name,feature],{qualitative:false}));
 assert(!supports([name,feature],{goal:'逐日读取手持花洒'}));
 assert(!supports([name,feature],{days}));
 assert(!supports([name,feature,['售价','298']]));
 const listing={site:'bi',days,mission:{...question.mission,signals:['上新日期']}};
 assert(supports([name,['上新日期',days[0]]],listing));
 assert(!supports([name,['上新日期','2024-01-01']],listing));
 assert(!supports([name,['商品ID','1234'],['统计日期',days[0]],['材质','暂无'],['销量','待核实']]));
 assert(!supports([['类目','手持花洒'],['商品ID','1234'],feature]));
 assert(!supports([['商品名称','手持花洒软管'],feature]));
 assert(!supports([['商品名称','厨房水槽'],feature]));
 assert(!referenceCheck([{ref:'a',fields:[name,feature]}],question)(['unknown']));
 const file={browserObservation:{siteId:'s',supervised:true,tables:[[['商品名称','材质'],['手持花洒','铜']]],
  citations:[{table:1,row:1}],quotes:['手持花洒\t不锈钢']}};
 assert.deepEqual(researchRows([file],'s',true),[]);
});

test('workspace samples can answer an exploratory question before Chrome opens, while named obligations remain',async()=>{
 const mission={id:'workspace',subject:'product',signals:['商品名称','功能','统计日期'],comparison:'peers'};
 const plan={qualitative:true,sources:[mission,{id:'named',required:true},{id:'extra'}]};
 const materials=[{kind:'table',text:'商品名称,功能\n手持花洒,单手切换'}];
 const options={qualitative:true,model:{},modelCall:async(_,messages)=>{
  const {evidence}=JSON.parse(messages[1].content);
  return {message:{content:JSON.stringify({state:'enough',refs:[evidence[0].ref],next:null,reason:'可先验证单手操作便利性。'})}};
 }};
 const check=o=>reviewWorkspace(plan,'初筛手持花洒方向','手持花洒',materials,o);
 assert.deepEqual((await check(options)).workspaceReview.skipped,['extra']);
 assert.equal(await check({...options,qualitative:false}),plan);
});

test('sales volume accepts a dated piece count while review preserves the literal metric and comparison basis',()=>{
 const row=(metric,i=0)=>({ref:'r'+i,fields:[['宝贝名称','可调花洒'],['统计日期',days[i]],[metric,'54']]});
 const supports=(rows,signal='销量',comparison='single')=>referenceCheck(rows,{
  mission:{question:'核对销售表现',subject:'product',signals:[signal],comparison,enoughWhen:'同款原始记录'},
  goal:'判断花洒是否值得跟进',category:'花洒',days
 })(rows.map(r=>r.ref));
 assert(supports([row('成交件数')]));
 assert(supports([row('销售件数（件）')]));
 for(const field of ['成交金额','浏览量','订单数','支付买家数','销量排名','成交件数环比'])
  assert(!supports([row(field)]),field);
 assert(!supports([row('销量')],'成交件数'));
 assert(!supports([row('成交件数'),row('销量',1)],'销量','periods'));
 assert(supports([row('成交件数'),row('成交件数',1)],'销量','periods'));
 assert.equal(measure({fields:['成交件数'],cells:['54']}).name,'成交件数');
 assert(transactionMetric('成交件数'));
 assert(!transactionMetric('成交件数环比'));
});

test('comparison requires the requested count plus a distinct comparator within one reporting period',()=>{
 const check=control('按慕雅居流程调研花洒，推荐3款');
 const row=name=>[name+'花洒',days[0],'20'];
 const first=page(id,row('甲'),row('乙'),row('丙'),row('甲'),['丁花洒',days[1],'50'],['水槽',days[0],'80']);
 assert.equal(check.inspect(first).ready,false);
 const second=page(id,row('丁'));
 assert(check.inspect(second).ready);
 const refs=rows=>rows.map(row=>({row,table:1}));
 assert(!check.supports(new Map([[first,refs([1,2,3,4,5,6])]])));
 assert(check.supports(new Map([[first,refs([1,2,3])],[second,refs([1])]])));
 assert.match(check.progress().criterion,/4 个同期可比对象/);
});
test('a trend requires distinct periods for the same item and measure with the same reporting window',()=>{
 const check=control('分析花洒销量趋势');
 const fields=[...id,'统计周期'];
 const first=page(fields,['浴室花洒',days[0],'80','近7天'],['浴室花洒',days[0],'60','近7天'],['淋浴花洒',days[1],'90','近7天']);
 assert.equal(check.inspect(first).ready,false);
 assert.equal(check.inspect(page(fields,['浴室花洒',days[1],'50','近30天'])).ready,false);
 assert(check.inspect(page(fields,['浴室花洒',days[1],'50','近7天'])).ready);
});
test('unsupported freshness, missing metrics, unmatched subjects and outdated competitor launches cannot finish the brief',()=>{
 const dmp=control('调研花洒新品');
 assert(!dmp.inspect(page(id,['恒温花洒',days[1],'100'],['增压花洒',days[1],'200'])).ready);
 assert.equal(dmp.progress().subjects,0);
 const sycm=control('按慕雅居流程选品，核实搜索需求','sycm');
 assert(!sycm.inspect(page(id,['恒温花洒',days[0],'100'],['增压花洒',days[0],'200'])).ready);
 assert(!sycm.inspect(page(['搜索词','统计日期','搜索人数'],['恒温花洒',days[0],'--'],['水槽',days[0],'80'])).ready);
 assert.equal(sycm.progress().subjects,0);
 const bi=control('调研竞店上新的花洒','bi');
 const fields=['商品名称','上架日期','店铺名称'];
 assert(!bi.inspect(page(fields,['恒温花洒',days[0],'甲店'],['增压花洒','2025-12-14','乙店'],['手持花洒',days[1],'本店'])).ready);
 assert.equal(bi.progress().subjects,1);
 assert(bi.inspect(page(fields,['增压花洒',days[1],'乙店'])).ready);
});
test('a changed report scope gets a fresh sufficiency check and a full read never stops on a sample',()=>{
 for(const mode of ['study','daily','full']){
  const check=createResearchCheck({mode,site:'dmp',goal:'花洒选品',days});
  const first=page(id,['恒温花洒',days[0],'100'],['增压花洒',days[0],'200']);
  assert.equal(check.inspect(first).ready,mode==='study');
  assert(!check.inspect({...page(id,['手持花洒',days[0],'14']),scopeHash:'other'}).ready);
 }
 assert.equal(researchMode('选品，核对前20名'),'full');
 assert.equal(researchMode('初始化近5天逐日数据并推荐'),'daily');
 assert.equal(researchMode('看看有哪些热销新品'),'study');
});

test('a rolling seven-day view cannot satisfy an explicit recent five-day comparison',()=>{
 const check=control('调研近5天花洒销量');
 const period=value=>page(['商品名称','统计周期','销量'],['恒温花洒',value,'100'],['增压花洒',value,'200']);
 assert.equal(check.inspect(period('近7天')).ready,false);
 const ready=check.inspect(period('近5天'));
 assert(ready.ready);
 assert.equal(ready.limitation,undefined);
});

const mission=(comparison,signals,subject='product')=>({
 question:'待核验本次委托的事实',enoughWhen:'目标口径和范围可核实',comparison,signals,subject
});
const planned=(site,task,goal='花洒选品调研')=>createResearchCheck({mode:researchMode(goal,true),
 site,category:'花洒',goal,mission:task});
const cited=(p,...rows)=>new Map([[p,rows.map(row=>({table:1,row}))]]);
test('the same task-specific proof works on any allowed host and a changed question changes the verdict',()=>{
 const p=page(['商品名称','退货率','支付转化率'],['双头花洒','3%','8%']);
 for(const site of ['dmp','sycm','bi']){
  const afterSale=planned(site,mission('single',['退货率|退款率']));
  const cash=planned(site,mission('single',['支付人数']));
  assert.deepEqual(afterSale.inspect(p).matched,['退货率|退款率']);
  assert(afterSale.supports(cited(p,1)));
  assert(!cash.supports(cited(p,1)));
  assert(!planned(site,mission('single',['销量'])).supports(cited(page(['商品名称','销量增速'],['花洒','60%']),1)));
 }
});
test('comparing candidates and time series requires cited counterparts on the same basis',()=>{
 const p=page(['商品名称','统计日期','退款率'],
  ['恒温花洒',days[0],'3%'],['双头花洒',days[0],'5%'],['恒温花洒',days[1],'5%']);
 const comparison=planned('sycm',mission('peers',['退款率']));
 const trend=planned('bi',mission('periods',['退款率']));
 assert(!comparison.supports(cited(p,1)));
 assert(comparison.supports(cited(p,1,2)));
 assert(!comparison.supports(cited(p,1,3)));
 assert(!trend.supports(cited(p,1,2)));
 assert(trend.supports(cited(p,1,3)));
 assert(!planned('bi',mission('single',['退款率','支付人数'])).supports(cited(p,1,3)));
 assert.equal(researchMode('帮我判断退款率',true),'study');
 assert.equal(researchMode('请逐日分析花洒',true),'daily');
 assert.equal(researchMode('完整读取花洒退款率',true),'full');
});
test('the analysis monitor tracks evidence types, not fresh text, and honors a requested candidate count',()=>{
 const check=planned('bi',mission('peers',['价格']),'挑出7款花洒');
 const batch=i=>({...page(['商品名称','价格'],['新品花洒'+i,'129']),url:'https://bi.example/'+i,scroll:{report:true}});
 const pages=Array.from({length:12},(_,i)=>batch(i));
 const used=new Map();
 for(const p of pages.slice(0,7)){
  assert(!check.inspect(p,{direction:'down'}).exhausted);
  used.set(p,[{table:1,row:1}]);
 }
 assert(check.supports(used));
 assert(check.inspect(pages[7],{direction:'down'}).testing);
 assert(check.inspect(pages[8],{direction:'down'}).exhausted);
});
test('a planned lookup still checks the requested date window and category',()=>{
 const check=createResearchCheck({site:'dmp',mode:'study',mission:mission('single',['退款率']),days,category:'花洒',goal:'看近5天花洒的退款率'});
 const p=page(['商品名称','统计周期','退款率'],['厨房水槽','近5天','1%'],['花洒','近7天','2%'],['花洒','近5天','3%']);
 assert(!check.supports(cited(p,1,2)));
 assert(check.supports(cited(p,3)));
});

test('a product decision requires an actual product and associated metrics on the cited row',()=>{
 const c=planned('dmp',mission('single',['销量','退货率']));
 assert(!c.supports(cited(page(['店铺名称','类目','销量','退货率'],['甲','卫浴/花洒','100','7%']),1)));
 assert(!c.supports(cited(page(['搜索词','销量','退货率'],['花洒','100','5%']),1)));
 const p=page(['商品名称','销量','退货率'],['甲款花洒','200',''],['乙款花洒','','5%'],['丙款花洒','80','7%']);
 assert(!c.supports(cited(p,1,2)));
 assert(c.supports(cited(p,3)));
});

test('dates, placeholders, IDs and different ranking types do not establish a numeric time series',()=>{
 const check=planned('dmp',mission('periods',['商品ID','统计日期','销量']));
 const t=page(['商品名称','商品ID','榜单名称','统计日期','销量'],
  ['花洒','123','销量榜',days[0],'数据不足'],['花洒','123','销量榜',days[1],'***'],
  ['花洒','123','搜索榜',days[0],'100'],['花洒','123','销量榜',days[1],'110'],['花洒','123','销量榜',days[0],'98']);
 assert(!check.supports(cited(t,1,2)));
 assert(!check.supports(cited(t,3,4)));
 assert(check.supports(cited(t,4,5)));
});
