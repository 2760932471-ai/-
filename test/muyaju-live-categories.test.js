import test from 'node:test';
import assert from 'node:assert/strict';
import {createSelectionGuide} from '../src/workforce/selection-guide.js';
import {createMarketTarget} from '../src/workforce/report-market.js';
import {createCategoryChoice} from '../src/workforce/category-choice.js';
import {ownerContext} from '../src/workforce/muyaju-process.js';
import {sinkRow} from '../src/workforce/selection-subject.js';

const controls=(...names)=>names.map((label,i)=>({label,ref:'option-'+i,actions:['click']}));
const process={category:'卫浴五金',channelGuide:'muyaju',kitchenSinks:true,qualitative:true};
const sycm=()=>createSelectionGuide('sycm',process,{category:'水槽单品',subject:'product',question:'市场排行核对商品交易总量'},'有哪些产品值得打样');
const board=(i=1,title='不锈钢厨房大单槽'+i,path='水槽单品')=>({
 url:'https://sycm.taobao.com/mc/free/market_rank',scopeHash:'a'.repeat(64),text:'',
 section:['市场排行','分析类目 · '+path,'商品','交易总量','价格带 · 不限','第'+i+'页','共18页'],
 controls:controls(...(i<18?['下一页']:[])),
 tables:[[['排名','商品','店铺','支付买家数'],[String(10*i-9),title,'五金店','10~50']]],
 scroll:{position:0,report:true,up:false,down:false,more:i<18}
});
const chooser=(choose,budget={left:10})=>createCategoryChoice({site:'sycm',category:'水槽单品',goal:'看看水槽',
 model:{},modelCall:async(_,messages)=>({message:{content:JSON.stringify({choice:choose(JSON.parse(messages[1].content))})}}),
 reserveCall:async()=>true,check:()=>{},budget});

test('总控依当前菜单选择未预置的上级，换页后只使用新快照的引用',async()=>{
 const reader=sycm(),budget={left:4};
 const choices=chooser(({options,trail})=>options.find(o=>o.label===(trail.length?'厨盆/水槽/水槽单品':'洗涤空间')).choice,budget);
 const p=board(1,'分解片','甲醛清除剂');
 p.controls=controls('分析类目','类目 · 瓷砖','类目 · 洗涤空间');
 const wanted=await choices(p);
 assert.equal(reader.inspect(p,false,wanted).ref,'option-2');
 assert.equal(p.tables.length,0);
 assert.equal(await choices(p),undefined);
 const q=board(1,'分解片','甲醛清除剂');
 q.controls=controls('类目 · 厨盆/水槽/水槽套餐','类目 · 厨盆/水槽/水槽单品','类目 · 水槽配件/皂液器');
 const pick=await choices(q);
 assert.equal(reader.inspect(q,false,pick).ref,'option-1');
 assert.equal(budget.left,2);
 assert.equal(q.tables.length,0);
 assert.equal(reader.inspect(board()).label,'下一页');
});
test('总控不接受网页选择器、重复选项、过期引用或被误选的配件',async()=>{
 const p=board(1,'除醛片','甲醛清除剂');
 p.controls=controls('类目 · 水槽配件/下水器','类目 · 厨房');
 assert.equal(await chooser(()=>'.menu a')(p),undefined);
 assert.equal(sycm().inspect(p,false,p.controls[0]).label,'类目 · 厨房');
 assert.equal(sycm().inspect(p,false,{...p.controls[0],label:'类目 · 其他'}).label,'类目 · 厨房');
 p.controls=controls('类目 · 厨房','类目 · 厨房');
 assert.equal(await chooser(()=>1)(p),undefined);
});
test('生意参谋水槽单品完成18页，配件和套餐页也会继续翻，不计入证据',()=>{
 const reader=sycm();
 for(let i=1;i<=18;i++){
  const p=board(i,i===2?'水槽配件下水器':i===3?'水槽套餐含龙头':undefined);
  assert.equal(reader.inspect(p)?.label,i<18?'下一页':undefined);
  assert.equal(p.tables.length,i===2||i===3?0:1);
 }
 assert.match(reader.finish(),/末页/);
 const stuck=sycm();stuck.inspect(board());
 const old=board(2,'不锈钢厨房大单槽1');stuck.inspect(old);
 assert.equal(old.tables.length,0);
});
test('整页商品换序时停止，跨页局部重叠按原表位置剔除，同名不同店分别保留',()=>{
 const frame=(number,rows)=>{
  const p=board(number);
  p.tables[0]=[p.tables[0][0],...rows.map(([name,shop='甲店'],i)=>[String(number*10+i),name,shop,'10~50'])];
  return p;
 };
 const one=['厨房大单槽'],two=['不锈钢厨房水槽单品'];
 const reader=sycm();
 assert.equal(reader.inspect(frame(1,[one,two])).label,'下一页');
 const reordered=frame(2,[two,one]);
 assert.equal(reader.inspect(reordered),undefined);
 assert.deepEqual(reordered.tables,[]);
 assert.equal(reordered.scanInterrupted,true);
 const more=sycm();
 assert.equal(more.inspect(frame(1,[one,two])).label,'下一页');
 const next=frame(2,[two,['水槽下水器'],[one[0],'乙店']]);
 assert.equal(more.inspect(next).label,'下一页');
 assert.equal(next.tables[0].length,2);
 assert.deepEqual(next.marketSample.source[0].rows,[3]);
 assert.equal(next.tables[0][1][2],'乙店');
 assert.match(more.progress(),/同类商品 3 款/);
 const last=frame(3,[two,['陶瓷水槽单品']]);
 assert.equal(more.inspect(last).label,'下一页');
 assert.deepEqual(last.rankingRows,[2]);
 assert.equal(last.tables[0][1][1],'陶瓷水槽单品');
 const variants=sycm();
 for(const [i,size] of ['60cm','70cm'].entries()){
  const p=frame(i+1,[one]);
  p.tables[0][0].push('商品ID','SKU规格');
  p.tables[0][1].push('123456',size);
  assert.equal(variants.inspect(p).label,'下一页');
  assert.equal(p.tables[0][1][p.tables[0][0].indexOf('SKU规格')],size);
 }
});
const kitchen='家装主材/厨房/水槽套餐';
const market=()=>createMarketTarget('近期有哪些值得打样','卫浴五金',()=>[],()=>{},'product',true,
 {question:'核对热销新品',fallbackCategory:'水槽'},true);
const dmp=(labels,subject='宝贝',tab='热销新品',category=kitchen)=>({
 url:'https://dmp.taobao.com/',section:[tab],market:{category,subject,period:'近7天'},controls:controls(...labels),
 tables:[[['商品名称','商品ID','上架天数','成交件数','类目'],['不锈钢水槽套餐','123','8','100~250',category],
 ['水槽清洁剂','543','7','100~250',category]]],text:''
});
test('达摩盘菜单打不开时，确认当前水槽榜，依次核实宝贝和热销新品',()=>{
 const target=market(),first=()=>dmp(['分析类目','榜单主体 · 宝贝'],'店铺','销量明星');
 assert.equal(target.inspect(first()).label,'分析类目');
 assert.equal(target.inspect(first()).label,'榜单主体 · 宝贝');
 assert.equal(target.inspect(dmp(['热销新品'],'宝贝','销量明星')).label,'热销新品');
 const result=dmp([]);
 assert.equal(target.inspect(result),undefined);
 assert.equal(result.tables[0].length,2);
 assert.equal(target.coverage().fallbackPair,true);
 assert.equal(target.coverage().complete,false);
 const other=dmp([],'宝贝','热销新品','家装主材/厨房/厨房龙头');
 target.inspect(other);assert.equal(other.tables.length,0);
});
test('达摩盘可切类目时，按总控选择进入花洒，不接收仍停留在厨房的旧行',()=>{
 const target=market(),p=dmp(['类目 · 卫浴五金/地漏','类目 · 卫浴五金/恒温花洒套装','类目 · 卫浴五金/普通花洒套装']);
 assert.equal(target.inspect(p,p.controls[2]).ref,'option-2');
 assert.equal(p.tables.length,0);
 const stale=dmp(['分析类目']);target.inspect(stale);
 assert.equal(stale.tables.length,0);
});
test('仅开放式岗位选品可用默认水槽，点名花洒不降级，水槽单品排除套餐',()=>{
 const context=request=>ownerContext(request,{},'卫浴五金');
 assert.equal(context('分析一下，近期有哪些产品方向值得打样啊').kitchenSinks,true);
 assert.equal(context('看看手持花洒').kitchenSinks,undefined);
 assert.equal(context('选水槽单品').category,'水槽单品');
 assert.equal(context('看看厨盆单品').category,'水槽单品');
 assert.equal(sinkRow('厨房/洗菜盆单品','厨房大单槽','水槽单品'),true);
 assert.equal(sinkRow(kitchen,'厨房水槽套餐','水槽单品'),false);
 assert.equal(sinkRow('厨盆/水槽/水槽单品','大单槽洗菜盆','水槽单品'),true);
 assert.equal(sinkRow('水槽单品','大单槽洗菜盆不含水龙头','水槽单品'),true);
 assert.equal(sinkRow('水槽单品','大单槽洗菜盆含水龙头','水槽单品'),false);
 assert.equal(sinkRow('水槽套餐','大单槽洗菜盆含抽拉龙头','水槽套餐'),true);
 assert.equal(sinkRow('水槽套餐','厨房水槽龙头替换件','水槽套餐'),false);
});

test('类目总控按预算调用，拒绝同时返回操作指令或越界选项，撤权后不再下发选择',async()=>{
 const p=board(1,'清洁用品','甲醛清除剂');
 p.controls=controls('类目 · 厨房','类目 · 五金/工具','类目 · 水槽配件/皂液器','类目 · 水槽套餐');
 let authorizations=0,calls=0,valid=true;
 const config={site:'sycm',category:'水槽单品',goal:'看看有无值得打样的方向 https://invalid.test/?private=1',
  model:{},modelCall:async()=>{calls++;return {message:{content:'{"choice":1}'}};},
  reserveCall:async()=>{authorizations++;return true;},check:()=>{if(!valid)throw Error('授权已变化');},budget:{left:12}};
 assert.equal(await createCategoryChoice({...config,budget:{left:1}})(p),undefined);
 assert.deepEqual([authorizations,calls],[0,0]);
 assert.equal(await createCategoryChoice({...config,reserveCall:async()=>false})(p),undefined);
 assert.equal(calls,0);
 for(const message of [
  {content:'{"choice":1,"selector":".click"}'},{content:'{"choice":1}',tool_calls:[{}]},
  {content:'{"choice":"1"}'},{content:'{"choice":2}'},{content:'{"choice":3}'},{content:'{"choice":4}'}
 ]){
  const choose=createCategoryChoice({...config,modelCall:async()=>({message})});
  assert.equal(await choose(p),undefined);
 }
 await assert.rejects(createCategoryChoice({...config,reserveCall:async()=>{valid=false;return true;}})(p),/授权已变化/);
 assert.equal(calls,0);
 valid=true;
 await assert.rejects(createCategoryChoice({...config,modelCall:async(_,messages)=>{
  assert.doesNotMatch(messages[1].content,/private|https:/);
  valid=false;return {message:{content:'{"choice":1}'}};
 }})(p),/授权已变化/);
});

test('达摩盘优先花洒，屏幕和表中榜单不同步时不采信水槽新品',()=>{
 const p=dmp(['类目 · 卫浴五金/地漏','类目 · 卫浴五金/恒温花洒套装','类目 · 五金/工具']);
 assert.equal(market().inspect(p,p.controls[0]).ref,'option-1');
 const m=market(),stale=dmp([],'宝贝','销量明星');
 stale.tables[0].forEach((row,i)=>row.push(i?'热销新品':'榜单类型'));
 assert.equal(m.inspect(stale).action,'gap');
 assert.deepEqual(stale.tables,[]);
 assert.equal(m.coverage().fallbackSample,false);
 for(const path of ['水槽套餐','五金/工具/水槽套餐','厨房/水槽配件','家装主材/厨房/水槽龙头']){
  const unsafe=dmp([],'宝贝','热销新品',path);
  assert.equal(market().inspect(unsafe).action,'gap');
  assert.deepEqual(unsafe.tables,[]);
 }
});

test('点名水槽起量时优先交易增速，指定交易总量时不擅自更换口径',()=>{
 const request={category:'水槽',scopeSource:'request',channelGuide:'muyaju'};
 const page=board();page.controls=controls('交易增速','下一页');
 const growth=createSelectionGuide('sycm',request,{subject:'product',question:'核对成交表现'},'看看最近起量的水槽');
 assert.equal(growth.inspect(page).label,'交易增速');
 assert.deepEqual(page.tables,[]);
 const selected=board();selected.controls=controls('交易增速','下一页');
 const total=createSelectionGuide('sycm',request,{subject:'product',question:'是否起量'},'只看水槽交易总量');
 assert.equal(total.inspect(selected).label,'下一页');
 const wrong=board();
 const absent=createSelectionGuide('sycm',request,{subject:'product'},'看看最近起量的水槽');
 assert.equal(absent.inspect(wrong),undefined);
 assert.match(absent.gap(),/未确认.*交易增速/);
 assert.deepEqual(wrong.tables,[]);
 const ambiguous=board();
 ambiguous.section.push('交易增速');
 assert.equal(total.inspect(ambiguous),undefined);
 assert.match(total.gap(),/多个选中项/);
 assert.deepEqual(ambiguous.tables,[]);
});
