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
 const frames=[screen(),screen({labels}),screen({labels}),screen(),screen({labels:[picker,hot]}),
  screen({labels:[picker,hot],down:true}),screen({position:330,down:true,board:hot,name:'厨房水槽套餐',id:'123450'}),
  screen({position:660,down:true,board:hot,name:'不锈钢水槽套餐',id:'123451'}),
  screen({position:920,board:hot,name:'水槽清洁剂',id:'123452'})];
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
 assert.deepEqual(actions,[picker,parent,picker,item,hot,'down','down','down'],result.summary);
 assert.equal(result.status,'succeeded',result.summary);
 for(const collection of [result.artifacts,saved.at(-1).artifacts]){
  const rows=JSON.stringify(collection.map(c=>c.browserObservation.tables));
  assert.match(rows,/123450/);
  assert.match(rows,/123451/);
  assert.doesNotMatch(rows,/123452/);
 }
});
