import test from 'node:test';
import assert from 'node:assert/strict';
import {createBiSweep} from '../src/workforce/report-bi-sweep.js';
import {joinBiCard} from '../browser-connector/report-explore.js';

const h=['店铺名称','商品名称','上新日期','已售','天猫商品ID','上新序号'];
const frame=(labels=[],section=[],rows=[])=>({
 observedAt:'2026-12-16T16:01:00Z',section,tables:rows.length?[[h,...rows]]:[],text:'',
 controls:labels.map((label,i)=>({label,actions:['click'],ref:'r'+i}))
});
const guide=()=>createBiSweep({category:'卫浴五金'},{subject:'product',question:'近三天的上新有没有在起量'},'选品');
const shop=i=>'监控店铺（'+i+'）';
const count='监控店铺共6家';
const read=i=>'上新商品已售（'+i+'）';
const row=(i,date='2026年12月17日',sold='',name='手持花洒')=>['甲店',name,date,sold,'9856100'+i,String(i)];

test('BI visits every monitored shop including empty panels and continues across the shop scrollbar',()=>{
 const g=guide();
 assert.equal(g.inspect(frame(['上新监控'])).label,'上新监控');
 const names=[1,2,3,4].map(shop);
 assert.equal(g.inspect(frame([...names,'监控店铺下一屏'],[count])).label,shop(1));
 for(let i=1;i<=4;i++){
  const page=frame([...names.filter(n=>n!==shop(i)),'监控店铺下一屏'],[count,shop(i)]);
  assert.equal(g.inspect(page).label,i===4?'监控店铺下一屏':shop(i+1));
 }
 assert.equal(g.inspect(frame([shop(4),shop(5),shop(6)],[count])).label,shop(5));
 assert.equal(g.inspect(frame([shop(4),shop(6)],[count,shop(5)])).label,shop(6));
 const last=frame([shop(5)],[count,shop(6)],[row(6,'2026-12-15','已售 100+')]);
 assert.equal(g.inspect(last),undefined);
 assert.match(g.finish(),/其中 1 款已售非零/);
 assert.equal(last.tables[0][1][3],'已售 100+');
 assert.match(g.finish(),/6 \/ 6 家店/);
 assert.match(g.finish(),/不能作为近 3 天销量或增长证据/);
});

test('BI only selects the three Beijing days, checks multiple products and does not recycle unchecked copies',()=>{
 const g=guide();
 const items=[row(1,'2026-12-14'),row(2,'2026-12-15'),row(3,'2026-12-16'),row(4,'2026-12-17'),
  row(5,'2026-12-18'),row(6,''),row(7,'2026-12-17','','毛衣'),row(8,'2026-11-31')];
 const first=frame(items.map((_,i)=>read(i+1)),[shop(1)],items);
 assert.equal(g.inspect(first).label,read(4));
 assert.deepEqual(first.tables,[]);
 for(let i=4;i>=2;i--){
  const page=frame(first.controls.map(c=>c.label),[shop(1),'上新商品已核对已售'],
   items.map((item,j)=>i===j+1?[...item.slice(0,3),'100+',...item.slice(4)]:item));
  assert.equal(g.inspect(page)?.label,i===2?undefined:read(i-1));
  assert.equal(page.tables[0].length,2);
  assert.equal(page.tables[0][1][3],'100+');
  assert.equal(page.tables[0][1][5],String(i));
 }
 assert.match(g.finish(),/3 款同类上新，已读到 3 款已售/);
 assert.match(g.finish(),/无明确上新日期/);
});

test('optional detail challenge retains BI data, avoids retries and continues other shops',()=>{
 const g=guide();
 assert.equal(g.inspect(frame([read(1),shop(2)],[shop(1)],[row(1)])).label,read(1));
 const held=frame([read(1),shop(2)],[shop(1),'商品详情受限'],[row(1)]);
 assert.equal(g.inspect(held).label,shop(2));
 assert.equal(held.tables[0][1][3],'');
 assert.match(g.note(),/需要登录或验证/);
 assert.equal(g.inspect(frame([read(1),shop(1)],[shop(2)],[row(2)])),undefined);
 assert.match(g.finish(),/停止跨站/);
});

test('手动交接跨过北京时间午夜后，边界 BI 沿用任务指定的近五天窗口',()=>{
 const study=()=>createBiSweep({category:'卫浴五金'},{subject:'product'},'分析过去五天所有店铺的上新');
 const g=study();
 const page=frame([read(1)],[shop(1)],[row(1,'2026年12月13日')]);
 page.biShops=[{index:1,key:'a'.repeat(24)}];
 assert.equal(g.inspect(page).label,read(1));
 const resumed=study();
 resumed.restore(g.position());
 const later=frame([read(1),read(2)],[shop(1)],[row(1,'2026年12月13日'),row(2,'2026年12月18日')]);
 later.biShops=page.biShops;
 later.observedAt='2026-12-17T16:01:00Z';
 assert.equal(resumed.inspect(later).label,read(1));
 assert.match(resumed.progress(),/近 5 个北京时间自然日/);
});

test('BI independent product pane and within-viewport batching precede a shop change',()=>{
 const g=guide();
 for(const label of ['监控店铺列表顶部','上新商品列表顶部','上新商品下一批','上新商品下一屏']){
  const page=frame([shop(2),label],[shop(1)],[row(1,'2026-12-16','10+')]);
  assert.equal(g.inspect(page).label,label);
 }
 assert.equal(g.inspect(frame([shop(2)],[shop(1)])).label,shop(2));
});

test('交还 BI 后按店铺标识跳过已读店，商品断点不依赖旧序号或已消费的点击引用',()=>{
 const first=guide();
 const panel=(index,keys,products,controls=[])=>({...frame(controls,[shop(index)],products),
  biShops:keys.map((k,i)=>({index:i+1,key:k.repeat(24)}))});
 assert.equal(first.inspect(panel(1,['a','b'],[],[shop(2)])).label,shop(2));
 assert.equal(first.inspect(panel(2,['a','b'],[row(1),row(2)],[read(1),read(2)])).label,read(1));
 assert.equal(first.inspect(panel(2,['a','b'],[row(1,undefined,'0'),row(2)],[read(2)])).label,read(2));
 const saved=JSON.stringify(first.position());
 assert.doesNotMatch(saved,/甲店|花洒|9856100|https:|ref"/);
 const resumed=guide();
 resumed.restore(JSON.parse(saved));
 const next=panel(1,['b','a','c'],[row(1),row(2)],[read(1),read(2),shop(2),shop(3),'上新商品列表顶部']);
 assert.equal(resumed.inspect(next).label,read(2));
 assert.equal(resumed.inspect(panel(1,['b','a','c'],[row(1),row(2,undefined,'200+')],[read(1),shop(2),shop(3)])).label,shop(3));
 assert.match(resumed.progress(),/2 款同类上新，已读到 2 款已售。.*1 款已售非零/);
});

test('BI same-site detail cannot be joined across shops, dates, titles, duplicates, stale or Tmall rows',()=>{
 const card={title:'手持花洒',number:'1',shop:'甲店',day:'2026-12-17'};
 const raw=['甲店','手持花洒',card.day,'','','1'];
 const page=()=>frame([],[],[[...raw]]);
 for(const change of [{title:'其他'},{number:'2'},{shop:'乙店'},{day:'2026-12-15'}])
  assert.equal(joinBiCard(page(),{...card,...change},'100+'),false);
 assert.equal(joinBiCard({...page(),stale:true},card,'100+'),false);
 assert.equal(joinBiCard(frame([],[],[raw,raw]),card,'100+'),false);
 assert.equal(joinBiCard(frame([],[],[row(1,card.day)]),card,'100+'),false);
 const good=page();
 assert.equal(joinBiCard(good,card,'100+'),true);
 assert.equal(good.tables[0][1][3],'100+');
});

test('边界 BI 单独核对标价可用无日期的价格表，不用于证明上新或已售',()=>{
 const mission={subject:'product',question:'核实可调花洒的价格',signals:['价格']};
 const priceTable=()=>({...frame([],['竞店上新']),tables:[[['商品名称','统计周期','价格'],['可调花洒','近7天','169']]]});
 const price=priceTable();
 const lookup=createBiSweep({category:'花洒'},mission,'交叉分析花洒新品和竞店上新情况');
 lookup.inspect(price);
 assert.equal(price.tables[0][1][2],'169');
 assert.match(lookup.note(),/仅核对.*标价.*未核实上新日期/);
 assert.doesNotMatch(lookup.progress(),/已核对 0 家店/);
 for(const extra of [{sweep:true},{signals:['上新日期','价格']},{question:'上新商品的价格'}]){
  const p=priceTable();
  const sweep=createBiSweep({category:'花洒'},{...mission,...extra},'查看竞店上新');
  sweep.inspect(p);assert.equal(p.tables.length,0);
 }
 const recent=priceTable();
 createBiSweep({category:'花洒'},mission,'只查近三天上新的商品').inspect(recent);
 assert.equal(recent.tables.length,0);
});
