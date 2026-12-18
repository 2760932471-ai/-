import test from 'node:test';
import assert from 'node:assert/strict';
import {selectionGuide,saveSelectionGuide,ownerContext} from '../src/workforce/muyaju-process.js';
import {departmentRow} from '../src/workforce/selection-subject.js';
import {createSelectionGuide} from '../src/workforce/selection-guide.js';
import {createMarketTarget} from '../src/workforce/report-market.js';
import {scopedSelectionEvidence} from '../src/workforce/selection-analysis.js';
import {candidateSubject} from '../src/workforce/selection-decisions.js';

const goal='分析一下，近期有哪些产品方向值得打样啊';
const role=selectionGuide({});
const process={...ownerContext(goal,{category:'甲醛清除剂'},role.defaultCategory),qualitative:true,
 channelGuide:'muyaju',research:{qualitative:true}};
const table=[['类目','商品名称'],['甲醛清除剂','抽屉橱柜分解片'],['甲醛清除剂','定制柜分解片'],['甲醛清除剂','家具分解毡']];
const controls=(...labels)=>labels.map((label,i)=>({label,ref:'n'+i,actions:['click']}));

test('未指明品类时固定在可修订的岗位范围内，任务明确给出的商品和价格带优先',()=>{
 const data={};
 for(const category of [undefined,'产品方向','甲醛清除剂','打样','近期']){
  const context=ownerContext(goal,{category},role.defaultCategory);
  assert.equal(context.category,'卫浴五金');
  assert.equal(context.scopeSource,'employee');
 }
 assert.equal(ownerContext(goal,{},undefined).category,'');
 const task=ownerContext('卫浴五金里看 99–199 元手持花洒',{category:'花洒'},role.defaultCategory);
 assert.equal(task.scopeSource,'request');
 assert.equal(task.category,'手持花洒');
 assert.equal(task.priceBand,'99–199 元');
 assert.equal(ownerContext('评估甲醛清除剂是否值得打样',{category:'甲醛清除剂'},role.defaultCategory).category,'甲醛清除剂');
 const save=defaultCategory=>saveSelectionGuide(data,{revision:0,defaultCategory,rules:role.rules,reason:'调整负责品类'});
 assert.throws(()=>save('全类目'),/默认经营品类/);
 const settings=save('地漏');
 assert.equal(ownerContext(goal,{},settings.defaultCategory).category,'地漏');
 assert.equal(process.category,'卫浴五金');
 assert.throws(()=>save('花洒'),/已更新/);
 assert.equal(saveSelectionGuide(data,{revision:1,restore:0,reason:'恢复默认'}).defaultCategory,'卫浴五金');
 assert.equal(saveSelectionGuide(data,{revision:2,restore:1,reason:'继续验证'}).defaultCategory,'地漏');
});

test('生意参谋不能沿用甲醛清除剂默认榜单，达摩盘要切到宝贝和热销新品',()=>{
 const guide=createSelectionGuide('sycm',process,{subject:'product',question:'交易总量'},goal);
 const page={tables:[structuredClone(table)],section:['市场排行','商品','交易总量','分析类目·甲醛清除剂'],
  controls:controls('类目 · 厨房','类目 · 卫浴清洁剂','类目 · 厨房卫浴','类目 · 卫浴五金')};
 assert.match(guide.inspect(page).label,/卫浴五金/);
 assert.equal(page.tables.length,0);
 const market=createMarketTarget(goal,process.category,()=>[],()=>{},'product',true,true,true);
 const board=(category,subject,...labels)=>({url:'report',market:{category,subject},tables:[structuredClone(table)],controls:controls(...labels)});
 const other=board('家装主材/厨房/水槽套餐','店铺','类目 · 厨房','类目 · 五金卫浴');
 assert.match(market.inspect(other).label,/五金卫浴/);
 assert.deepEqual(other.tables,[]);
 assert.match(market.inspect(board('五金卫浴','店铺','榜单主体 · 宝贝')).label,/宝贝/);
 assert.match(market.inspect(board('五金卫浴','宝贝','热销新品','销量明星')).label,/热销新品/);
});

test('旧表保留原始行号和独立范围，错类目零候选，一条相关商品即可供定性分析',()=>{
 const rows=input=>Array.from(scopedSelectionEvidence({goal,muyajuProcess:process,observations:[
  {title:'生意参谋',evidence:'生意参谋',browserObservation:{tables:[input]}}]}).tables.values()).flatMap(t=>t.rows);
 assert.equal(rows(table).length,0);
 const mixed=[...table,['家装主材/卫浴/手持花洒','手持花洒多档'],['针织衫','毛衣']];
 const accepted=rows(mixed);
 assert.equal(accepted.length,1);
 assert.match(accepted[0].raw,/手持花洒多档/);
 assert.equal(accepted[0].from,5);
 assert.equal(mixed.length,6);
 assert.equal(departmentRow('卫浴五金/甲醛清除剂','浴室花洒旁分解片'),false);
 assert.equal(departmentRow('卫浴五金','卫浴五金店 毛衣'),false);
 assert.equal(departmentRow('卫浴五金','壁挂置物架'),true);
});

test('实际商品只从同一条原始商品记录取得，店名、建议、错类目的商品不提供主体',()=>{
 const pick=(quote,name)=>candidateSubject(process,{name},[{location:'取数表第 3 行 · 字段 类目,商品,店铺',quote}]);
 assert.equal(pick('甲醛清除剂,定制柜分解片,卫浴花洒店','手持花洒'),'');
 assert.equal(pick('卫浴五金,普通置物架,手持花洒店','手持花洒'),'');
 assert.equal(pick('卫浴五金,手持花洒多档,旗舰店','毛衣'),'');
 assert.equal(pick('卫浴五金,手持花洒多档,旗舰店','小片幅适配'),'');
 assert.equal(pick('卫浴五金,卫浴五金手持花洒多档,旗舰店','花洒单手切换'),'手持花洒');
});

test('更新旧达摩盘默认指引，保留岗位自行编辑的内容和历史',()=>{
 const current=selectionGuide({}).rules.find(r=>r.id==='dmp');
 assert.match(current.focus,/开放打样任务进入市场榜单时/);
 const old=current.focus.replace(/开放打样任务进入市场榜单时.*$/,'开放打样任务优先查花洒等卫浴五金。分析类目无法切换时可核对当前已确认的厨房水槽单品或水槽套餐，分别记录，标明未查到的花洒类目。');
 for(const focus of [old,old+' 本组另看恒温款。']){
  const entry={...current,focus};
  const guide=selectionGuide({selectionGuides:[{revision:1,rules:[entry]}]});
  assert.equal(guide.rules.find(r=>r.id==='dmp').focus,focus===old?current.focus:focus);
  assert.equal(entry.focus,focus);
 }
});
