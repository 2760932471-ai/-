import assert from 'node:assert/strict';
import test from 'node:test';
import {randomUUID} from 'node:crypto';
import {reportEntries} from '../src/browser/report-sites.js';
import {reportTables} from '../src/browser/report-page.js';
import {createAgentReports} from '../src/browser/agent-reports.js';
import {runBrowserAgent} from '../src/workforce/browser-agent.js';
import {createSelectionGuide} from '../src/workforce/selection-guide.js';
import {createReportMonitor} from '../src/workforce/report-monitor.js';

const role={category:'卫浴五金',channelGuide:'muyaju',qualitative:true};
const mission={id:'agent-browser-sycm',subject:'product',question:'比较市场排行同类商品的交易总量',
 signals:['支付买家数'],why:'查找候选',enoughWhen:'对照同类商品'};
const heading=['排名','商品','店铺','支付买家数'];
test('翻页后的排名主值不会带入升降名次或新上榜标签',()=>{
 const table=[heading,...['31 升6名','32 降9名','33升35名','35 新上榜'].map(rank=>[rank,'花洒','店','1'])];
 assert.deepEqual(reportTables([table])[0].slice(1).map(row=>row[0]),['31','32','33','35']);
});
const board=(number,item,options={})=>{
 const {path=role.category,labels=number<4?['下一页']:[],band='不限',total=4}=options;
 return {condition:'ok',url:reportEntries.sycm,scopeHash:'f'.repeat(64),text:'',
  section:['市场排行','分析类目 · '+path,'商品','交易总量','价格带 · '+band,'第'+number+'页','共'+total+'页'],
  controls:labels.map(label=>({label,actions:['click'],ref:randomUUID()})),
  tables:[[heading,[String((number-1)*10+1),item,'五金店','10~50']]],
  scroll:{position:0,report:true,up:false,down:false,more:number<total,...options.scroll}};
};
const next=(guide,page)=>guide.inspect(page)?.label;
const guide=(process=role,goal='近期有哪些产品方向值得打样')=>createSelectionGuide('sycm',process,mission,goal);

test('生意参谋逐页继续到第 4 页，不把店名当作商品，翻页后核对新页码和行',()=>{
 const reader=guide();
 for(const [i,name] of ['除醛分解片','家具分解毡','封边机清洁剂','手持花洒'].entries()){
  const page=board(i+1,name,{path:'家装主材'});
  // This parent report has no option for a narrower category.
  assert.equal(next(reader,page),i<3?'下一页':undefined);
  assert.equal(page.tables.length,i<3?0:1);
 }
 assert.match(reader.finish(),/末页/);
 const wrong=board(4,'封边机清洁剂',{path:'甲醛清除剂',labels:['下一页','分析类目']});
 assert.equal(next(guide(),wrong),'分析类目');
 assert.equal(wrong.tables.length,0);
});

test('单页未读完先滚动，再翻唯一的下一页。无进展、重复商品和歧义入口都不循环',()=>{
 const reader=guide();
 assert.equal(next(reader,board(1,'花洒',{labels:[],scroll:{down:true}})),'向下滚动');
 assert.equal(next(reader,board(1,'毛巾架',{scroll:{up:true,position:600}})),'下一页');
 assert.equal(next(reader,board(2,'地漏')),undefined);
 assert.match(reader.finish(),/跨页/);
 for(const unchanged of [board(1,'花洒'),board(2,'花洒'),board(3,'花洒')]){
  const scan=guide();
  assert.equal(next(scan,board(1,'花洒')),'下一页');
  assert.equal(next(scan,unchanged),undefined);
  assert.equal(unchanged.tables.length,0);
  assert.match(scan.finish(),/停止/);
 }
 assert.equal(next(guide(),board(1,'花洒',{labels:['下一页','下一页']})),undefined);
 assert.equal(next(guide(role,'只看当前页'),board(1,'花洒')),undefined);
});

test('跨价格带分别翻页，保留当前档的行再进入下一档',()=>{
 const reader=guide({...role,priceBand:'99–199 元'});
 const frame=(n,band)=>board(n,n===1?'花洒':'地漏',{band,labels:['价格带 · 45-145','价格带 · 145-360','下一页']});
 assert.equal(next(reader,frame(1,'不限')),'价格带 · 45-145');
 assert.equal(next(reader,frame(1,'45-145')),'下一页');
 const second=frame(2,'45-145');
 assert.equal(next(reader,second),'价格带 · 145-360');
 assert.equal(second.tables.length,1);
 assert.equal(next(reader,frame(1,'145-360')),'下一页');
 assert.equal(next(reader,frame(2,'145-360')),undefined);
});

test('从中间页启动可回到第一页，已在续读或没有唯一首页控件时不倒退',()=>{
 const middle=()=>board(3,'手持花洒',{labels:['第一页','下一页']});
 const reader=guide(),third=middle();
 assert.equal(next(reader,third),'第一页');
 assert.equal(third.tables.length,0);
 assert.equal(next(reader,board(1,'花洒')),'下一页');
 assert.equal(guide().inspect(middle(),true)?.label,'下一页');
 const fromThird=guide(),last=board(4,'毛巾架');
 assert.equal(next(fromThird,board(3,'花洒')),'下一页');
 assert.equal(next(fromThird,last),undefined);
 assert.equal(createReportMonitor().observe(last).atEnd,false);
 const missing=board(1,'花洒',{labels:[],scroll:{more:false}});
 const read=guide();
 assert.equal(next(read,missing),undefined);
 assert.match(read.finish(),/未确认下一页/);
 assert.equal(createReportMonitor().observe(missing).atEnd,false);
});

test('上级榜单连续多页没有可引用的商品时，换页换商品不算重复点击',()=>{
 const reader=guide(),monitor=createReportMonitor();
 let move;
 for(let i=1;i<=6;i++){
  const page=board(i,i===6?'手持花洒':'无关清洁剂'+i,{path:'家装主材',total:6,labels:i<6?['下一页']:[]});
  const action=reader.inspect(page);
  const progress=monitor.observe(page,move);
  assert.equal(progress.stop,undefined);
  assert.equal(progress.rows,i===6?1:0);
  assert.equal(action?.label,i<6?'下一页':undefined);
  move=action;
 }
});

test('生意参谋取数先翻页再交给模型，逐批保存，跨页引用保留原始位置',async()=>{
 const frames=[board(1,'手持花洒'),board(2,'毛巾架')];
 const actions=[],checkpoints=[],decisions=[];
 const api=createAgentReports({enabled:id=>id==='sycm',supervised:()=>true,monitored:()=>true,openSession:async()=>({
  async open(){},async close(){},async handoff(){},async blocked(){return false;},
  async localSnapshot({ref,scroll}){
   if(ref||scroll){
    assert.equal(ref,frames[0].controls[0].ref);
    assert.equal(checkpoints.length,1);
    actions.push(ref);
   }
   return structuredClone(frames[actions.length]);
  }
 })});
 const muyajuProcess={...role,research:{qualitative:true,decision:'判断哪些值得打样',sources:[mission]}};
 const result=await runBrowserAgent({goal:'生意参谋近期有哪些产品方向值得打样',muyajuProcess},{
  ...api,guidedReports:true,watchReportProgress:true,model:{},reportSites:api.sites(),
  reportScope:{goalId:'test',version:1,nodeId:'read'},saveReportCheckpoint:async entry=>checkpoints.push(entry),
  modelCall:async(_,messages)=>{
   const input=JSON.parse(messages[1].content);
   decisions.push(input);
   const evidence=[...input.history,input.page].map(({snapshotId})=>({snapshotId,table:1,row:1}));
   return {message:{content:JSON.stringify({action:'finish',evidence})}};
  }});
 assert.equal(result.status,'succeeded',result.summary);
 assert.equal(actions.length,1);
 assert.equal(decisions.length,1);
 assert.equal(decisions[0].page.monitor.pageNo,2);
 assert.equal(decisions[0].page.monitor.totalPages,4);
 assert.equal(checkpoints.filter(c=>c.inProgress).length,2);
 assert.equal(result.artifacts.length,1);
 const o=result.artifacts[0].browserObservation;
 assert.deepEqual(o.citations.map(c=>c.sourcePage),[1,2]);
 assert.deepEqual(o.tables[0].slice(1).map(row=>row[1]),['手持花洒','毛巾架']);
 assert.equal(o.sync.complete,false);
});
