import {test} from 'node:test';
import assert from 'node:assert/strict';
import {selectionStage} from '../src/workforce/selection-stage.js';
import {saveStation} from '../src/taskflows/report-handoff.js';

const sites=['达摩盘','生意参谋','边界 BI'].map((name,i)=>({
 id:'agent-browser-'+['dmp','sycm','bi'][i],name,revision:1
}));
const scope={category:'卫浴五金',channelGuide:'muyaju',qualitative:true,scopeSource:'employee',kitchenSinks:true,
 research:{sweep:true,sources:sites.map(site=>({...site,subject:'product',category:site===sites[1]?'水槽单品':'卫浴五金',sweep:true}))}};
const goal='分析一下，近期有哪些产品方向值得打样啊';
const period='2026-12-11~2026-12-17';
const sycm=['商品','支付买家数','价格带','统计周期','类目','访客数'];
const sink=(name,value,band='0~165',date=period)=>[name,value,band,date,'水槽单品','2500~5000'];
const lead=sink('不锈钢水槽大小号单槽洗菜盆带支架','50 ~ 100');
const file=(site,table)=>({title:'市场排行',browserObservation:{
 supervised:true,siteName:site.name,siteId:site.id,siteRevision:1,tables:[table],
 citations:table.slice(1).map((r,i)=>({table:1,row:i+1,sourcePage:2,sourceTable:4,sourceRow:i+1})),
 quotes:table.slice(1).map(row=>row.join('\t')),sync:{complete:false,inProgress:true}}});
const stage=files=>{
 const screens={};
 const report=selectionStage({goal,sites,process:scope,files,onScreen:(id,screen)=>screens[id]=screen});
 return {report,screens,sy:screens[sites[1].id]};
};

test('已核原行超过模型预览窗口仍逐款初筛，保留指标区间、规格风险与原行坐标',()=>{
 const table=[sycm,...Array.from({length:13},(_,i)=>sink('家用单槽水槽款'+i,'10~50')),lead];
 const input=file(sites[1],table),copy=structuredClone(input);
 const {report,sy}=stage([input]);
 assert.equal(sy.count,14);
 assert.equal(sy.items.length,3);
 const card=sy.items[0];
 assert.equal(card.title,lead[0]);
 assert.match(card.detail,/支付买家数 50 ~ 100.*访客数 2500~5000.*价格带 0~165/);
 assert.match(card.reason,/下限靠前.*拆分尺寸.*支架/);
 assert.match(card.location,/第 2 页 · 原表 4 · 数据行 14/);
 assert.match(report.body,/逐款初筛[\s\S]*带支架」〔1〕[\s\S]*原表 4 · 数据行 14/);
 assert.match(report.body,/暂缓打样/);
 assert.doesNotMatch(report.body,/日销 \d|确认销量|转化率 \d/);
 assert.deepEqual(input,copy);
});

test('错类、失配引文、旧授权和未引用商品不显示，零值与含零区间不算正向证据',()=>{
 const input=file(sites[1],[sycm,sink('小号水槽','0'),sink('单槽水槽','0~15'),sink('不相关运动鞋','800'),
  sink('错引水槽','900'),sink('未核水槽','5000')]);
 input.browserObservation.quotes[3]='旧榜';
 input.browserObservation.quotes.pop();
 input.browserObservation.citations.pop();
 const {sy,report}=stage([input]);
 assert.equal(sy.count,2);
 assert(sy.items.every(c=>c.label==='暂缓'));
 assert.doesNotMatch(report.body,/错引|未核水槽|运动鞋|优先核对/);
 input.browserObservation.siteRevision=2;
 assert.deepEqual(stage([input]).screens,{});
});

test('不同价带、日期或未知日期不比高低，边界 BI 已售不归入上新窗口',()=>{
 for(const [band,date] of [['165~350',period],['0~165','2026-12-01'],['0~165','']]){
  const {sy}=stage([file(sites[1],[sycm,sink('厨房单槽水槽','12'),sink('宽型水槽','900',band,date)])]);
  assert.equal(sy.items[0].title,'厨房单槽水槽');
  assert.doesNotMatch(JSON.stringify(sy),/下限靠前/);
 }
 const bi=file(sites[2],[['店铺名称','商品名称','上新日期','已售'],['测试店','增压花洒','2026-12-17','10+']]);
 const {screens}=stage([bi]);
 const card=screens[sites[2].id].items[0];
 assert.match(card.detail,/已售 10\+/);
 assert.match(card.reason,/不能归到上新窗口/);
});

test('新保存的达摩盘与生意参谋原行直接进入在途分站卡片，阶段报告原位更新，未写入证据',()=>{
 const n={id:'step',runId:'run',capability:'browser.investigate',status:'running',
  reportResearch:{mode:'study',runId:'run',sites:sites.map(({name})=>({name,status:'reading'}))}};
 const g={id:'goal',version:1,text:goal,messages:[],artifacts:[],flow:{nodes:[n],policy:{watchReportProgress:true},
  plan:{dispatch:{reportSites:sites,muyajuProcess:scope}}}};
 const d={runs:[{goalId:g.id,flowNodeId:n.id,id:n.runId,status:'running',goalVersion:1}]};
 const dmp=file(sites[0],[['宝贝名称','所属店铺','成交件数','上架天数','商品ID','类目','统计日期'],
  ['增压花洒套装','甲旗舰店','250~500','18','12345000','卫浴五金/花洒',period]]);
 for(const item of [dmp,file(sites[1],[sycm,lead])]){
  const entry={siteId:item.browserObservation.siteId,inProgress:true,artifacts:[item]};
  saveStation(d,g,n,entry);
  assert.doesNotMatch(JSON.stringify(entry),/逐款初筛|productScreen/);
 }
 const [a,b,c]=n.reportResearch.sites;
 assert.match(a.productScreen.items[0].detail,/成交件数 250~500 · 上架 18 天/);
 assert.match(a.productScreen.items[0].reason,/低水压/);
 assert.equal(b.productScreen.items[0].title,lead[0]);
 assert.equal(c.productScreen,undefined);
 assert.equal(g.messages.length,1);
 const stage=g.artifacts.find(a=>a.id===n.stageArtifactId);
 assert.equal(stage.partial,true);
 assert.match(stage.body,/花洒套装」〔1〕[\s\S]*洗菜盆带支架」〔2〕/);
});
