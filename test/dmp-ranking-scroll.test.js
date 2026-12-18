import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {reportEntries} from '../src/browser/report-sites.js';
import {createAgentReports} from '../src/browser/agent-reports.js';
import {runBrowserAgent} from '../src/workforce/browser-agent.js';
import {createMarketTarget} from '../src/workforce/report-market.js';

const picker='分析类目',item='榜单主体 · 宝贝',hot='热销新品',sink='家装主材/厨房/水槽套餐';
const parent='类目 · 卫浴五金',root='类目 · 家装主材',shower=parent+'/普通花洒套装',drain=parent+'/地漏';
const branch='家装主材/卫浴五金/',path=branch+'普通花洒套装';
const start=()=>createMarketTarget('近期有哪些方向值得打样','卫浴五金',()=>[],()=>{},'product',true,
 {question:'先查卫浴五金热销新品，优先花洒',fallbackCategory:'水槽'});
function screen({category=sink,labels=[picker,item,hot],subject,board,position=0,down=false,name,id='123456',filter}={}){
 const tables=name?[[['商品名称','商品ID','所属店铺','上架天数','成交件数','类目'],
  [name,id,'甲店','8','100~250',category]]]:[];
 return {condition:'ok',url:reportEntries.dmp,controls:labels.map(label=>({ref:randomUUID(),actions:['click'],label})),
  market:{category,period:'近7天',...(subject?{subject}:{})},section:board?[board]:[],tables,text:name||'',
  scroll:{position,up:position>0,down,report:!!name,filter}};
}
function expectStep(target,frame,expected){
 assert.equal(target.inspect(frame)?.label,expected);
 assert.deepEqual(frame.tables,[]);
}

test('卫浴五金未展开，回到家装主材后仅在子菜单更新时再次选卫浴五金，然后选择花洒',()=>{
 const menu=[picker,root,parent,'类目 · 厨房','类目 · 厨房龙头'];
 for(const changed of [true,false]){
  const target=start();
  expectStep(target,screen(),picker);
  const options=screen({labels:menu});
  assert.equal(target.inspect(options,options.controls[1]).label,parent);
  expectStep(target,screen({labels:menu}),root);
  if(!changed){
   expectStep(target,screen({labels:menu}),picker);
   continue;
  }
  expectStep(target,screen({labels:[picker,root,parent]}),parent);
  expectStep(target,screen({labels:[picker,root,parent,drain,shower]}),shower);
  assert.equal(target.coverage().fallback,undefined);
 }
});

test('在子类滚到最后一批商品再开下一个类目，同一滚动位置的不同批次也能继续核对',()=>{
 const target=start(),current={category:path,board:hot,down:true};
 expectStep(target,screen({labels:[picker,parent,drain,shower]}),shower);
 expectStep(target,screen({category:path,down:true}),item);
 expectStep(target,screen({category:path,labels:[picker,hot],down:true}),hot);
 expectStep(target,screen({...current,board:undefined,labels:[picker]}),'向下滚动');
 for(const id of ['100001','100002']){
  const batch=screen({...current,name:'增压花洒套装',position:460,id});
  assert.equal(target.inspect(batch).value,'down');
  assert.equal(batch.tables[0][1][1],id);
  assert.equal(target.position(),undefined);
 }
 const last=screen({...current,down:false,position:880,name:'恒温花洒套装'});
 assert.equal(target.inspect(last).label,picker);
 assert.deepEqual(target.position().visited,['普通花洒套装']);
 assert.equal(last.tables[0][1][0],'恒温花洒套装');
 expectStep(target,screen({category:path,labels:[picker,parent,shower,drain]}),drain);
 assert.equal(target.inspect(screen({category:branch+'地漏',board:hot,name:'防臭地漏'})),undefined);
 assert.equal(target.coverage().paired,2);
});

test('下探后的旧榜、店铺榜、未确认榜和切换后的其它类目都不可引用，未移动时不循环滚动',()=>{
 for(const change of [{board:'销量明星'},{board:hot,subject:'店铺'},{board:undefined},{board:hot,category:path},null]){
  const target=start();
  expectStep(target,screen(),picker);
  expectStep(target,screen(),item);
  expectStep(target,screen(),hot);
  expectStep(target,screen({down:true}),'向下滚动');
  const frame=screen(change?{position:350,name:'厨房水槽套餐',...change}:{down:true});
  assert.equal(target.inspect(frame)?.action,'gap');
  assert.deepEqual(frame.tables,[]);
  assert.equal(target.coverage().fallbackSample,false);
 }
});

test('滚动区域停滞时已读行留存，当前子类不能写成已查完的断点',()=>{
 const target=start();
 expectStep(target,screen({labels:[picker,parent,shower]}),shower);
 const page=()=>screen({category:path,board:hot,down:true,name:'普通花洒套装'});
 const verified=page();
 assert.equal(target.inspect(verified).value,'down');
 assert.equal(verified.tables.length,1);
 const stalled=page();
 assert.equal(target.inspect(stalled).action,'gap');
 assert.equal(target.position(),undefined);
 assert.equal(target.coverage().complete,false);
 assert.match(target.coverage().summary,/未核实表尾/);
});

test('达摩盘分站取数在热销新品首屏无行时继续滚动，跨屏保存经核实的水槽套餐',async()=>{
 const labels=[picker,parent,'类目 · 厨房龙头'];
 const frames=[screen(),screen({labels:[picker,hot]}),
  screen({labels:[picker,hot],down:true}),screen({position:330,down:true,board:hot,name:'厨房水槽套餐',id:'123450'}),
  screen({position:660,down:true,board:hot,name:'不锈钢水槽套餐',id:'123451'}),
  screen({position:920,board:hot,name:'水槽清洁剂',id:'123452'}),
  screen({labels}),screen({labels:[picker,parent,shower]}),
  screen({category:path,board:hot,name:'增压花洒套装',id:'123453'})];
 const actions=[],saved=[];
 const api=createAgentReports({enabled:id=>id==='dmp',supervised:()=>true,monitored:()=>true,
  openSession:async()=>({async open(){},async close(){},async blocked(){return false;},async handoff(){},
   async localSnapshot({ref,scroll}){
    if(ref||scroll)actions.push(scroll||frames[actions.length].controls.find(c=>c.ref===ref)?.label);
    return structuredClone(frames[actions.length]);
   }})});
 const [{id}]=api.sites();
 const mission={id,sweep:true,subject:'product',fallbackCategory:'水槽',question:'优先查花洒的宝贝热销新品',
  signals:['上架天数','成交件数'],comparison:'single',enoughWhen:'核实原始商品行'};
 const muyajuProcess={category:'卫浴五金',channelGuide:'muyaju',scopeSource:'employee',kitchenSinks:true,
  research:{sweep:true,decision:'判断值得打样的方向',sources:[mission]}};
 const result=await runBrowserAgent({goal:'分析一下，近期有哪些产品方向值得打样啊',muyajuProcess},{
  ...api,guidedReports:true,watchReportProgress:true,reportSites:api.sites(),model:{},
  reportScope:{goalId:'seek-board',version:1,nodeId:'gather'},saveReportCheckpoint:async c=>saved.push(c),
  modelCall:async()=>({message:{content:'{"choice":0}'}})
 });
 assert.deepEqual(actions,[item,hot,'down','down','down',picker,parent,shower],result.summary);
 assert.equal(result.status,'succeeded',result.summary);
 for(const collection of [result.artifacts,saved.at(-1).artifacts]){
  const rows=JSON.stringify(collection.map(c=>c.browserObservation.tables));
  assert.match(rows,/123450/);
  assert.match(rows,/123451/);
  assert.doesNotMatch(rows,/123452/);
  assert.match(rows,/123453/);
  assert.match(rows,/水槽套餐.*增压花洒套装/);
  assert.match(collection[0].browserObservation.sync.marketScope,/起始类目/);
 }
});

const sweep=(goal='分析一下近期有哪些产品值得打样')=>
 createMarketTarget(goal,'卫浴五金',()=>[],()=>{},'product',true,
  {sweep:true,question:'读取当前水槽榜，再核查热销新品',fallbackCategory:'水槽'},true);

test('开放式任务先单列已选中的水槽商品榜，再读热销新品，断点只跳过已核实的起始类目',()=>{
 const target=sweep();
 const landing=screen({board:'销量明星',name:'厨房水槽套餐',id:'100001'});
 assert.equal(target.inspect(landing).label,hot);
 assert.equal(landing.marketSample.board,'销量明星');
 assert.equal(landing.tables[0][1][1],'100001');
 assert.equal(target.position(),undefined);
 const list=screen({board:hot,name:'拉丝水槽套餐',id:'100002',down:true});
 assert.equal(target.inspect(list).value,'down');
 assert.equal(list.marketSample.board,hot);
 assert.equal(target.position(),undefined);
 const last=screen({board:hot,name:'大单槽水槽套餐',id:'100003',labels:[],position:350});
 assert.equal(target.inspect(last).value,'up');
 assert.equal(last.tables[0][1][1],'100003');
 const position=target.position();
 assert.deepEqual(position.initialSink,{category:sink,paired:true});
 assert.deepEqual(position.visited,[]);
 for(const resume of [target,sweep()]){
  if(resume!==target)resume.restore(structuredClone(position));
  expectStep(resume,screen({board:hot,name:'拉丝水槽套餐',id:'100002'}),picker);
  expectStep(resume,screen({labels:[picker,parent,shower]}),shower);
  const leaf=screen({category:path,board:hot,name:'普通花洒套装',id:'100004'});
  assert.equal(resume.inspect(leaf),undefined);
  assert.equal(leaf.tables[0][1][1],'100004');
  assert.equal(resume.coverage().paired,1);
  assert.match(resume.coverage().summary,/先查.*厨房.*卫浴五金已查看 1 个子类/);
 }
});

test('起始类目选项滞留、冲突榜名、未选商品均不采用旧行，继续寻找卫浴五金',()=>{
 for(const initial of [
  screen({subject:'店铺',board:hot,name:'厨房水槽套餐',labels:[picker]}),
  screen({board:hot,name:'厨房水槽套餐',labels:[picker],category:'其他业务/厨房/水槽套餐'}),
  screen({board:hot,name:'厨房水槽清洁剂',labels:[picker]}),
  screen({board:hot,name:'厨房水槽套餐',labels:[picker,parent]}),
  screen({board:hot,name:'厨房水槽套餐',labels:[picker]})
 ]){
  initial.tables[0][0].push('榜单');
  initial.tables[0][1].push('销量明星');
  const target=sweep();
  assert([parent,picker].includes(target.inspect(initial)?.label));
  assert.deepEqual(initial.tables,[]);
  assert.equal(target.position(),undefined);
 }
});

test('唯一热销新品点击后商品全换且上架和成交均有原值时，仅存未核榜名的普通商品行',()=>{
 const before=()=>screen({category:path,board:'销量明星',name:'旧花洒套装',id:'111111'});
 const after=()=>screen({category:path,name:'新花洒套装',id:'222222',labels:[picker]});
 for(const change of [null,'same','noAge','noId','old','shop','period','explicit','multiple']){
  const target=change==='explicit'?sweep('只查达摩盘热销新品'):sweep();
  const old=before(),fresh=after();
  if(change==='multiple')old.controls.push({...old.controls.at(-1),ref:randomUUID()});
  if(change==='same')fresh.tables[0][1][1]='111111';
  if(change==='noAge')fresh.tables[0][1][3]='-';
  if(change==='noId')fresh.tables[0][1][1]='';
  if(change==='old')fresh.section=['销量明星'];
  if(change==='shop')fresh.market.subject='店铺';
  if(change==='period')fresh.market.period='近30天';
  const action=target.inspect(old);
  assert.deepEqual(old.tables,[]);
  if(change==='multiple'){assert.notEqual(action?.label,hot);continue;}
  assert.equal(action.label,hot);
  target.inspect(fresh);
  if(change)assert.deepEqual(fresh.tables,[],change);
  else{
   assert.equal(fresh.tables[0][1][1],'222222');
   assert.equal(fresh.marketSample.channel,'dmp-observation');
   assert.match(target.coverage().summary,/榜名未标明/);
   assert.equal(target.coverage().sampled,0);
  }
  assert.equal(target.position(),undefined);
 }
});
