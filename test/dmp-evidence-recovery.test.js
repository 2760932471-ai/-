import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {reportEntries} from '../src/browser/report-sites.js';
import {createAgentReports} from '../src/browser/agent-reports.js';
import {runBrowserAgent} from '../src/workforce/browser-agent.js';
import {createMarketTarget} from '../src/workforce/report-market.js';

const goal='分析一下，近期有哪些产品方向值得打样啊';
const category='家装主材/卫浴五金/普通花洒套装',hot='热销新品';
const start=()=>createMarketTarget(goal,'卫浴五金',()=>[],()=>{},'product',true,{question:'热销新品'},true);
const columns=['排名','宝贝名称','所属店铺','成交件数','付费点击量','付费点击量环比','上架天数','商品ID','类目'];
const row=(name='恒温花洒套装',code='12345000',shop='甲旗舰店',path=category)=>
 ['1',name,shop,'250~500','1万~2.5万','+0%~10%','18',code,path];
function screen(rows,board='',labels=[hot],down=false){
 return {condition:'ok',url:reportEntries.dmp,controls:labels.map(label=>({ref:randomUUID(),actions:['click'],label})),
  market:{category,period:'近7天'},section:board?[board]:[],tables:rows.length?[[columns,...rows]]:[],text:rows.flat().join(' '),
  scroll:{position:0,up:false,down,report:!!rows.length}};
}

test('达摩盘单个旧类目、空标题或无 ID 行不应清空相邻的有效商品，保留原行号',()=>{
 const target=start(),mixed=screen([row('', '100000'),row('地漏','100001','乙店','卫浴五金/地漏'),
  row(),row('按摩花洒',''),row('增压花洒','100002')],hot);
 assert.equal(target.inspect(mixed),undefined);
 assert.deepEqual(mixed.tables,[[columns,row(),row('增压花洒','100002')]]);
 assert.deepEqual(mixed.marketSample.source,[{table:1,rows:[3,5]}]);
 assert.equal(target.coverage().paired,1);
 assert.equal(target.coverage().sampled,1);
});

test('缺榜名只显示三条同款去重的安全待核线索，来回滚动不重复，核实后撤销',()=>{
 const target=start();
 const probe=screen([row()]);
 assert.equal(target.inspect(probe).label,hot);
 assert.deepEqual(target.dmpPending(),[]);
 const original=[row(),row('恒温花洒套装','98765000'),row('恒温花洒','12345000'),row('冷暖花洒','450099'),
  row('手持花洒','450101'),row('淋浴花洒','450102')];
 const frame=screen(original,'',[],true);
 assert.equal(target.inspect(frame).value,'down');
 assert.deepEqual(frame.tables,[]);
 assert.equal(frame.text,'');
 assert.equal(target.coverage().sampled,0);
 const list=target.dmpPending();
 assert.deepEqual(list.map(item=>item.id),['12345000','450099','450101']);
 assert.deepEqual(list[0],{category,title:'恒温花洒套装',id:'12345000',shop:'甲旗舰店',age:'18',sales:'250~500'});
 list[0].id='modified';
 target.inspect(screen([row()],'',[],true));
 assert.equal(target.dmpPending().length,3);
 target.inspect(screen([row(),row('冷暖花洒','450199')],hot,[]));
 assert.deepEqual(target.dmpPending().map(item=>item.id),['450101']);
 assert.equal(target.coverage().paired,1);
});

test('错误榜单、店铺、类目未切换、无关或带隐私信息的行都不显示待核',()=>{
 for(const frame of [
  screen([row()],'销量明星'),{...screen([row()]),market:{category,subject:'店铺'}},
  screen([row('厨房水槽套装'),row('面盆龙头','123456','别家店','卫浴五金/面盆龙头')]),
  screen([row('花洒 <b>','223311'),row('花洒','1234567','微信 88888'),row('花洒','13333333333')]),
  screen([row()],'',['类目 · 卫浴五金/地漏']),
 ]){
  const target=start();
  assert.equal(target.inspect(screen([row()])).label,hot);
  target.inspect(frame);
  assert.deepEqual(target.dmpPending(),[]);
  assert.deepEqual(frame.tables,[]);
 }
});

test('分站实际快照先保留待核线索，下探核实后只把确认行交给模型、断点与引用',async()=>{
 const pending=row('未核花洒','99101111111');
 const frames=[screen([]),screen([pending],'',[],true),
  screen([row('旧地漏','313344','乙店','卫浴五金/地漏'),row()],hot,[])];
 const actions=[],saved=[],live=[],calls=[];
 const api=createAgentReports({enabled:id=>id==='dmp',supervised:()=>true,monitored:()=>true,
  openSession:async()=>({async open(){},async close(){},async blocked(){return false;},async handoff(){},
   async localSnapshot({ref,scroll}){
    if(ref||scroll)actions.push(scroll||frames[actions.length].controls.find(c=>c.ref===ref)?.label);
    return structuredClone(frames[actions.length]);
   }})});
 const [{id}]=api.sites();
 const mission={id,sweep:true,subject:'product',question:'优先查花洒的宝贝热销新品',
  signals:['上架天数','成交件数'],comparison:'single',enoughWhen:'核实原始商品行'};
 const muyajuProcess={category:'卫浴五金',channelGuide:'muyaju',scopeSource:'employee',qualitative:true,
  research:{qualitative:true,sweep:true,decision:'判断值得打样的方向',sources:[mission]}};
 const result=await runBrowserAgent({goal,muyajuProcess},{
  ...api,guidedReports:true,watchReportProgress:true,reportSites:api.sites(),model:{},
  reportScope:{goalId:'dmp-hints',version:1,nodeId:'gather'},saveReportCheckpoint:async c=>saved.push(c),
  record:async entry=>live.push(entry),
  modelCall:async(...args)=>{calls.push(args);return {message:{content:'{"choice":0}'}};}
 });
 assert.deepEqual(actions,[hot,'down'],result.summary);
 assert.equal(result.status,'succeeded',result.summary);
 const hint=live.find(entry=>entry.research?.dmpPending?.length);
 assert.equal(hint.research.dmpPending[0].title,'未核花洒');
 assert.equal(hint.research.progress.rows,0);
 assert.doesNotMatch(JSON.stringify([calls,saved,result]),/未核花洒|99101111111|旧地漏|dmpPending/);
 for(const artifacts of [result.artifacts,saved.at(-1).artifacts]){
  const table=artifacts.find(file=>JSON.stringify(file.browserObservation?.tables).includes('12345000'));
  assert.equal(table.browserObservation.citations[0].sourceRow,2);
 }
});

test('热销新品已选中但仍无商品行时，进度记录缺口，断点不跳过空榜',()=>{
 const target=start();
 const empty=screen([],hot,['分析类目']);
 empty.market.subject='宝贝';
 assert.equal(target.inspect(empty).label,'分析类目');
 assert.equal(target.coverage().visited,1);
 assert.equal(target.coverage().sampled,0);
 assert.equal(target.coverage().pending,1);
 assert.match(target.coverage().summary,/未读到商品行/);
 assert.equal(target.position(),undefined);
 const again=start();
 again.restore({site:'dmp',visited:['普通花洒套装'],sampled:[],paired:[]});
 const frame=screen([row()],hot,[]);
 again.inspect(frame);
 assert.equal(frame.tables.length,1);
 assert.equal(again.coverage().paired,1);
});
