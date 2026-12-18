import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {reportEntries} from '../src/browser/report-sites.js';
import {createAgentReports} from '../src/browser/agent-reports.js';
import {runBrowserAgent} from '../src/workforce/browser-agent.js';
import {createMarketTarget} from '../src/workforce/report-market.js';

const goal='近期有哪些方向值得打样？';
const picker='分析类目',item='榜单主体 · 宝贝',hot='热销新品',parent='类目 · 卫浴五金';
const leaf=parent+'/普通花洒套装',shower='家装主材/卫浴五金/普通花洒套装',sink='家装主材/厨房/水槽套餐';
const mission={sweep:true,subject:'product',fallbackCategory:'水槽',question:'核对宝贝热销新品，起始厨房水槽与卫浴五金分开记录',
 signals:['上架天数','成交件数'],comparison:'single',enoughWhen:'同一商品的上架天数与成交件数'};
const start=(request=goal)=>createMarketTarget(request,'卫浴五金',()=>[],()=>{},'product',true,mission);
const product=(name='厨房水槽套餐',id='122200')=>[name,id,'示例店','12','100~250'];
function snapshot({category=sink,labels=[picker],subject='宝贝',board='',position=0,down=false,row}={}){
 return {condition:'ok',url:reportEntries.dmp,controls:labels.map(label=>({ref:randomUUID(),label,actions:['click']})),
  section:board?[board]:[],market:{subject,category,period:'近7天'},
  tables:row?[[['宝贝名称','商品ID','所属店铺','上架天数','成交件数'],row]]:[],
  scroll:{up:position>0,down,position,report:!!row}};
}

async function run(landing){
 const saved=[],actions=[];
 const route=[snapshot({subject:'店铺',labels:[picker,item,hot]}),
  snapshot({board:'销量明星',labels:[picker,hot]}),...landing,
  snapshot({labels:[picker,parent]}),snapshot({labels:[picker,parent,leaf]}),
  snapshot({category:shower,row:product('明装增压花洒套装','334455'),board:hot})];
 const api=createAgentReports({enabled:id=>id==='dmp',supervised:()=>true,monitored:()=>true,
  openSession:async()=>({async open(){},async close(){},async blocked(){return false;},
   async localSnapshot({ref,scroll}){
    if(ref||scroll)actions.push(scroll||route[actions.length].controls.find(c=>c.ref===ref)?.label);
    return structuredClone(route[actions.length]);
   }})});
 const [{id}]=api.sites();
 const muyajuProcess={category:'卫浴五金',channelGuide:'muyaju',scopeSource:'employee',kitchenSinks:true,
  research:{sweep:true,decision:'判断值得打样的方向',sources:[{...mission,id}]}};
 const result=await runBrowserAgent({goal,muyajuProcess},{...api,guidedReports:true,watchReportProgress:true,
  reportSites:api.sites(),model:{},reportScope:{goalId:'scope',version:1,nodeId:'gather'},
  saveReportCheckpoint:async c=>saved.push(c),modelCall:async()=>({message:{content:'{"choice":0}'}})});
 assert.equal(result.status,'succeeded',result.summary+' '+JSON.stringify(actions));
 for(const files of [saved.at(-1).artifacts,result.artifacts]){
  assert.match(JSON.stringify(files.map(f=>f.browserObservation.tables)),/334455/);
 }
 return {result,actions,saved};
}

test('起始榜持续无行时，在全站停机前回到筛选栏，继续核实卫浴子类并保存',async()=>{
 for(const hidden of [false,true]){
  const empty=Array.from({length:4},(_,i)=>snapshot({position:i*560,down:true,labels:i&&hidden?[]:[picker],board:hot}));
  if(hidden)empty.push(snapshot({board:hot}));
  const {result,actions}=await run(empty);
  assert.deepEqual(actions,[item,hot,'down','down','down',...hidden?['up']:[],picker,parent,leaf]);
  assert.doesNotMatch(result.summary,/已滚动 6 次/);
  assert.equal(result.artifacts.length,1);
 }
});

test('筛选区下方才露出的商品在无榜名时单列普通观察，继续卫浴，不推断它是热销新品',async()=>{
 const {result,actions,saved}=await run([snapshot({down:true}),snapshot({row:product(),position:550})]);
 assert.deepEqual(actions,[item,hot,'down',picker,parent,leaf]);
 for(const files of [saved.at(-1).artifacts,result.artifacts]){
  const entry=files[0].browserObservation;
  assert.equal(entry.tables[0][1][1],'122200');
  assert.equal(entry.tables[0][1].at(-1),sink);
  assert.equal(entry.citations[0].sourceRow,1);
  assert.match(entry.sync.marketScope,/未核实榜单名称/);
  assert.ok(!entry.tables[0][0].includes('榜单'));
 }
});

test('选品指定榜名时仍先查对应的水槽入口，不能收其它榜或未标明榜名的商品',()=>{
 const target=start('近期哪些方向值得打样？只读达摩盘热销新品');
 const wrong=snapshot({row:product(),labels:[picker,hot],board:'销量明星'});
 assert.equal(target.inspect(wrong).label,hot);
 assert.deepEqual(wrong.tables,[]);
 const selected=snapshot({row:product('拉丝厨房水槽套餐','223311'),board:hot});
 assert.equal(target.inspect(selected).label,picker);
 assert.equal(selected.marketSample.board,hot);
 assert.equal(selected.tables[0][1][1],'223311');
 const unknown=snapshot({row:product()});
 start('只看热销新品').inspect(unknown);
 assert.deepEqual(unknown.tables,[]);
});

test('未标明榜单的原行须同款、同类目、单表且信息齐全，不能借用缺失的商品或店铺信息',()=>{
 for(const change of ['', 'subject','store','id','name','volume','age','scope','multiple','header','old','uncertain']){
  const raw=product(),page=snapshot({row:raw});
  if(change==='id')raw[1]='';
  if(change==='name')raw[0]='水槽配件';
  if(change==='store')raw[2]='';
  if(change==='age')raw[3]='—';
  if(change==='volume')raw[4]='';
  if(change==='scope')page.market.category='家装主材/厨房/厨房龙头';
  if(change==='subject')page.market.subject='店铺';
  if(change==='uncertain')delete page.market.subject;
  if(change==='multiple')page.tables.push(structuredClone(page.tables[0]));
  if(change==='header'){page.tables[0][0].push('榜单');raw.push('');}
  if(change==='old')page.section=['热销新品','销量明星'];
  start().inspect(page);
  assert.equal(page.tables.length,change?0:1,change);
 }
});

test('滚动位置不变但有新增商品时继续读取，循环重复旧行时转站前先找下一类目',()=>{
 const target=start();
 for(let i=0;i<9;i++){
  const page=snapshot({board:hot,row:product('厨房水槽套餐',String(100000+i)),down:true,position:120});
  assert.equal(target.inspect(page).value,'down');
  assert.equal(page.tables.length,1);
 }
 for(let i=0;i<3;i++){
  const page=snapshot({board:hot,row:product('厨房水槽套餐','100004'),down:true,position:180+i*40});
  assert.equal(target.inspect(page).label,i===2?picker:'向下滚动');
 }
 assert.match(target.coverage().summary,/未核实表尾/);
});

test('切榜后 ID 全换也要验证标题、类目与店铺，兼容旧报表没有店铺列',()=>{
 for(const change of ['wrongCategory','emptyStore','placeholderStore','duplicate','legacy','valid']){
  const target=start();
  const before=snapshot({category:shower,board:'销量明星',labels:[picker,hot],row:product('增压花洒套装','993328')});
  const row=change==='wrongCategory'?product('厨房水槽套餐'):product('明装花洒套装');
  const after=snapshot({category:shower,row});
  if(change==='emptyStore')row[2]='';
  if(change==='placeholderStore')row[2]='—';
  if(change==='duplicate')after.tables[0].push(product('手持花洒套装'));
  if(change==='legacy')for(const page of [before,after])for(const cells of page.tables[0])cells.splice(2,1);
  assert.equal(target.inspect(before).label,hot);
  target.inspect(after);
  if(change==='legacy'||change==='valid'){
   assert.equal(after.marketSample?.channel,'dmp-observation',change);
   assert.equal(after.tables[0][1][0],'明装花洒套装');
  }else{
   assert.deepEqual(after.tables,[],change);
   assert.equal(after.marketSample,undefined,change);
  }
 }
});
