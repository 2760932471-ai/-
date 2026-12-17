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
 assert.equal(next(reader,board(2,'地漏')),'下一页');
 assert.equal(next(reader,board(3,'角阀')),'下一页');
 assert.equal(next(reader,board(4,'浴巾架')),undefined);
 assert.match(reader.finish(),/末页/);
 assert.match(reader.progress(),/已读 4 页.*4\/4 页/);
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
 const frame=(n,band)=>board(n,'手持花洒'+n,{band,labels:['价格带 · 45-145','价格带 · 145-360',...(n<4?['下一页']:[])]});
 assert.equal(next(reader,frame(1,'不限')),'价格带 · 45-145');
 for(const band of ['45-145','145-360']){
  for(let n=1;n<=4;n++){
   const page=frame(n,band);
   assert.equal(next(reader,page),n<4?'下一页':band==='45-145'?'价格带 · 145-360':undefined);
   assert.equal(page.tables.length,1);
   assert.ok(reader.progress().includes('价格带'+band));
  }
 }
});

test('接管中途不重查已完成价格档，页面退回时用新按钮定位到进度页',()=>{
 const make=()=>guide({...role,priceBand:'99–199 元'});
 const reader=make();
 const frame=(n,band)=>board(n,'手持花洒'+n,{band,labels:['价格带 · 45-145','价格带 · 145-360','第一页',...(n<4?['下一页']:[])]});
 for(let n=1;n<=4;n++)next(reader,frame(n,'45-145'));
 for(let n=1;n<=3;n++)next(reader,frame(n,'145-360'));
 const p=JSON.parse(JSON.stringify(reader.position()));
 assert.doesNotMatch(JSON.stringify(p),/ref"|手持花洒|五金店/);
 const continued=make();
 continued.restore(p);
 assert.equal(continued.inspect(frame(1,'45-145'),true).label,'价格带 · 145-360');
 for(let n=1;n<=4;n++){
  const page=frame(n,'145-360');
  assert.equal(continued.inspect(page,true)?.label,n<4?'下一页':undefined);
  assert.equal(page.tables.length,n<3?0:1);
 }
 assert.match(continued.progress(),/已读 4 页/);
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
 const products=['手持花洒','毛巾架','防臭地漏','角阀'];
 const frames=products.map((name,i)=>board(i+1,name));
 const actions=[],checkpoints=[],decisions=[];
 const api=createAgentReports({enabled:id=>id==='sycm',supervised:()=>true,monitored:()=>true,openSession:async()=>({
  async open(){},async close(){},async handoff(){},async blocked(){return false;},
  async localSnapshot({ref,scroll}){
   if(ref||scroll){
    assert.equal(ref,frames[actions.length].controls[0].ref);
    assert.equal(checkpoints.length,actions.length+1);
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
 assert.deepEqual(actions,frames.slice(0,-1).map(frame=>frame.controls[0].ref));
 assert.equal(decisions.length,1);
 assert.equal(decisions[0].page.monitor.pageNo,4);
 assert.equal(decisions[0].page.monitor.totalPages,4);
 assert.equal(checkpoints.filter(c=>c.inProgress).length,4);
 assert.equal(result.artifacts.length,1);
 const o=result.artifacts[0].browserObservation;
 assert.deepEqual(o.citations.map(c=>c.sourcePage),[1,2,3,4]);
 assert.deepEqual(o.tables[0].slice(1).map(row=>row[1]),products);
});

test('选两款也逐页检查 18 页，切到五金后排除五金店的清洁剂和非商品记录',()=>{
 const reader=guide(role,'翻页比较，选出2款');
 const wrong=board(1,'除醛片',{path:'甲醛清除剂',labels:['分析类目','下一页']});
 assert.equal(next(reader,wrong),'分析类目');
 assert.deepEqual(wrong.tables,[]);
 const menu=board(1,'除醛片',{path:'甲醛清除剂',labels:['类目 · 家装主材','类目 · 卫浴五金','下一页']});
 assert.equal(next(reader,menu),'类目 · 卫浴五金');
 assert.deepEqual(menu.tables,[]);
 const actions=[];
 for(let i=1;i<=18;i++){
  const page=board(i,i===4?'封边机清洁剂':'手持花洒'+i,{total:18,labels:i<18?['下一页']:[]});
  const action=reader.inspect(page);
  if(i<18){
   assert.equal(action.ref,page.controls[0].ref);
   actions.push(action.label);
  }else assert.equal(action,undefined);
  if(i===4)assert.equal(page.tables.length,0);
 }
 assert.deepEqual(actions,Array(17).fill('下一页'));
 assert.match(reader.progress(),/交易总量.*已读 18 页.*18\/18 页.*17 款.*末页/);
});

test('指定只看前两页、切价带时的旧过滤和翻页时范围突变都不能扩大取证口径',()=>{
 const narrow=guide(role,'只看前2页');
 assert.equal(next(narrow,board(1,'手持花洒')),'下一页');
 assert.equal(next(narrow,board(2,'防臭地漏')),undefined);
 assert.match(narrow.finish(),/指定页数/);
 const reader=guide();
 assert.equal(next(reader,board(1,'角阀',{band:'45-145',labels:['下一页','价格带 · 不限']})),'价格带 · 不限');
 assert.equal(next(reader,board(1,'角阀')),'下一页');
 const changed=board(2,'手持花洒');
 changed.scopeHash='0'.repeat(64);
 assert.equal(next(reader,changed),undefined);
 assert.deepEqual(changed.tables,[]);
 assert.match(reader.finish(),/口径/);
});

test('全渠道五金任务未指定目标价格时逐档查看可见预设，保留各档末页',()=>{
 const reader=createSelectionGuide('sycm',role,{...mission,sweep:true},'近期哪些产品值得打样');
 const labels=['价格带 · 0-45.0','价格带 · 45.0-145.0','价格带 · 145.0以上','价格带 · 自定义'];
 const page=(band,number=1)=>board(number,'防臭地漏'+number,{band,total:2,labels:number===1?[...labels,'下一页']:labels});
 assert.equal(next(reader,page('不限')),labels[0]);
 for(let i=0;i<3;i++){
  const band=labels[i].split(' · ')[1];
  assert.equal(next(reader,page(band)),'下一页');
  const last=page(band,2);
  assert.equal(next(reader,last),i<2?labels[i+1]:undefined);
  assert.equal(last.tables.length,1);
 }
});
