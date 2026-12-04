import assert from 'node:assert/strict';
import {proposeFlow} from '../../src/taskflows/planner.js';
import {prepareCdpControls} from '../../public/cdp-preview-rules.js';
import {previewInDocument} from '../../browser-connector/cdp-preview.js';

// The test CDP owns its order ledger, labels, and date boundaries. Its membership
// calculation uses only values read from its form, independently of the planner.
const pageBody=`<!doctype html><meta charset="utf-8"><h1>订单筛选</h1>
 <label>购买品类<input id="purchaseCategory"></label>
 <label>购买时间（天）<input id="purchaseWindowDays" type="number"></label>
 <label>金额口径<select id="spendMetric"><option value="gross">原价</option><option value="net">净实付</option></select></label>
 <label>统计品类<select id="spendCategory"><option value="女装">女装</option><option value="*">全店</option></select></label>
 <label>统计期间<select id="spendWindowDays"><option value="90">近90天</option><option value="*">历史</option></select></label>
 <label>累计金额大于<input id="spendAmount" type="number"></label>
 <label>未购品类<select id="inactiveCategory"><option value="女装">女装</option><option value="*">全部</option></select></label>
 <label>未购天数<input id="inactiveDays" type="number"></label>
 <button type="button" id="preview">预览人数</button><p id="logic">全部满足</p>
 <ul id="applied"></ul><span id="version">0</span><span id="count">0</span>
 <span id="updated">2026-12-01 00:00</span><ul id="test-members"></ul>
 <script>
 const day=86400000,snapshot=Date.parse('2026-12-01T00:00:00+08:00');
 // [member, days before snapshot, category, paid, refunded]
 const orders=[
  ['A',40,'女装',2100,0],['A',200,'家居',1200,0],
  ['B',45,'女装',3000,0],
  ['C',45,'女装',3400,0],['C',12,'家居',20,0],
  ['D',45,'女装',3700,900],
  ['E',91,'女装',5200,0],
  ['F',90,'女装',1200,0],['F',31,'家居',1901,0],
  ['G',45,'女装',4000,0],['G',30,'童装',100,0]
 ].map(([id,age,category,paid,refunded])=>({id,at:snapshot-age*day,category,paid,refunded}));
 document.querySelector('#preview').onclick=()=>{
  const get=id=>document.querySelector('#'+id).value;
  const range=(order,days)=>order.at>=snapshot-Number(days)*day&&order.at<=snapshot;
  const category=(order,selected)=>selected==='*'||order.category===selected;
  const ids=[...new Set(orders.map(o=>o.id))].filter(id=>{
   const history=orders.filter(o=>o.id===id);
   const qualifyingPurchase=history.some(o=>range(o,get('purchaseWindowDays'))&&category(o,get('purchaseCategory')));
   const spend=history.filter(o=>(get('spendWindowDays')==='*'||range(o,get('spendWindowDays')))&&category(o,get('spendCategory')))
    .reduce((sum,o)=>sum+o.paid-(get('spendMetric')==='net'?o.refunded:0),0);
   return qualifyingPurchase&&spend>Number(get('spendAmount'))&&
    !history.some(o=>range(o,get('inactiveDays'))&&category(o,get('inactiveCategory')));
  });
  const label=id=>document.querySelector('#'+id).selectedOptions[0].textContent;
  const show=(selector,values)=>document.querySelector(selector).replaceChildren(...values.map(value=>{
   const li=document.createElement('li');li.textContent=value;return li;
  }));
  show('#applied',['购买品类 '+get('purchaseCategory'),'购买时间 '+get('purchaseWindowDays')+' 天','金额口径 '+label('spendMetric'),
   '统计品类 '+label('spendCategory'),'统计期间 '+label('spendWindowDays'),'累计金额大于 '+get('spendAmount')+' 元',
   '未购品类 '+label('inactiveCategory'),'未购时间 '+get('inactiveDays')+' 天']);
  show('#test-members',ids);document.querySelector('#count').textContent=ids.length;document.querySelector('#version').textContent='1';
 };
 </script>`;

export async function checkOrderPreview(target){
 const entry='https://audience.example.invalid/order-preview';
 const goal={text:'在公司 CDP 找出近90天购买过女装、累计消费超过3000元，且近30天未复购的会员。'};
 const question=await proposeFlow(goal,{maxNodes:16});
 assert.equal(question.questionKind,'cdp');
 goal.scenario={kind:'cdp',question:question.question,answer:'累计消费按历史全店净实付，复购按所有品类'};
 const plan=await proposeFlow(goal,{maxNodes:16});
 assert(plan.nodes.some(node=>node.capability==='cdp.preview'));
 const conditions=plan.contract.decision.cdpPreview.conditions;
 const field=(field,appliedText,values)=>({field,operator:field==='spendAmount'?'gt':'eq',input:'#'+field,appliedText,values});
 const all=label=>({all:{control:'*',label}});
 const mapping={fields:[
  field('purchaseCategory','购买品类 {value}'),field('purchaseWindowDays','购买时间 {value} 天'),
  field('spendMetric','金额口径 {value}',{netPaid:{control:'net',label:'净实付'}}),
  field('spendCategory','统计品类 {value}',all('全店')),field('spendWindowDays','统计期间 {value}',all('历史')),
  field('spendAmount','累计金额大于 {value} 元'),field('inactiveCategory','未购品类 {value}',all('全部')),field('inactiveDays','未购时间 {value} 天')
 ],previewButton:'#preview',resultVersion:'#version',count:'#count',logic:'#logic',appliedRows:'#applied li',dataUpdatedAt:'#updated'};
 await target.route(entry,r=>r.fulfill({contentType:'text/html; charset=utf-8',body:pageBody}));
 await target.goto(entry);
 const controls=prepareCdpControls(mapping,conditions);
 const receipt=await target.evaluate('('+previewInDocument.toString()+')(...'+JSON.stringify([entry,mapping,controls])+')');
 assert(!receipt.error,receipt.error);
 assert.deepEqual(receipt.appliedRows,[
  '购买品类 女装','购买时间 90 天','金额口径 净实付','统计品类 全店','统计期间 历史','累计金额大于 3000 元','未购品类 全部','未购时间 30 天'
 ]);
 assert.equal(receipt.count,2);assert.equal(receipt.dataUpdatedAt,'2026-12-01 00:00');
 assert.deepEqual(await target.locator('#test-members li').allTextContents(),['A','F']);
 console.log('PASS compound CDP preview: 8 verified page conditions; expected members A and F. Excluded exact 3000, recent non-apparel orders, refunded net amount, and out-of-window purchase.');
}
