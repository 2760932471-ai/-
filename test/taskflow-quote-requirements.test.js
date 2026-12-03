import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {createPlatform} from '../src/platform.js';
import {evaluatePlanChecks} from '../src/taskflows/acceptance.js';
import {publicProducts} from '../src/taskflows/offer-search.js';
import {comparisonMinimums,cleanOffers,supplierCount,sourcingIntent} from '../public/sourcing.js';

const goalText='在1688找露营灯，比较至少两家不同供应商的报价';
const quote=(sku,supplierName)=>({title:'露营灯 '+sku,url:'https://detail.1688.com/offer/'+sku+'.html',
 price:12,terms:'元/件',supplierName});
const start=async(t,options)=>{
 const dir=await mkdtemp('/tmp/flow-suppliers-');
 t.after(()=>rm(dir,{recursive:true,force:true}));
 return createPlatform(dir,options);
};

test('two product URLs from one seller yield a partial file; a second supplier resumes and supersedes the draft',async t=>{
 const p=await start(t,{offerSearch:async()=>[quote(101,'甲工厂'),quote(102,'甲工厂')],offerDetail:async()=>null});
 const {id}=await p.create({executionMode:'flow',text:goalText,requestId:'two-factories'});
 const current=()=>p.goals().find(g=>g.id===id);
 const pick=()=>current().flow.nodes.find(n=>n.capability==='sourcing.1688');
 for(let i=0;i<4;i++)await p.pump();
 assert.equal(pick().status,'needs_input');assert.match(pick().error,/1\/2 家不同供应商/);
 const partial=current().artifacts.find(file=>file.partial);
 assert.ok(partial?.body.includes(quote(101).url));assert.equal(partial.requiredForAcceptance,false);
 await assert.rejects(()=>p.action(id,{kind:'complete',expectedVersion:1}));
 await p.action(id,{kind:'browserOffers',expectedVersion:1,query:'露营灯',rows:[quote(103,'乙工厂')]});
 for(let i=0;i<4;i++)await p.pump();
 assert.equal(current().stage,'review');
 assert.equal(current().artifacts.find(file=>file.id===partial.id).status,'superseded');
 assert.equal(supplierCount(pick().offers),2);
 assert.deepEqual(evaluatePlanChecks(current(),current().flow.plan,current().flow.nodes).failures,[]);
});

test('short primary coverage follows a configured lead to the alternate quote and checks its supplier',async t=>{
 const visits=[];
 const p=await start(t,{offerSearch:async()=>[quote(101,'甲工厂'),quote(102,'甲工厂')],
  searchCall:async()=>[{title:'露营灯乙',url:quote(103).url,content:'不可据摘要计数'}],
  offerDetail:async sku=>{visits.push(sku);return {sku,quote:quote(sku,'乙工厂')};}});
 await p.integrations.saveSearch({revision:0,provider:'tavily',enabled:true,secretEnv:'SEARCH_SECRET_PRIMARY',readOnlyConfirmed:true});
 await p.integrations.testSearch({query:'露营灯',site:'1688.com'});
 const {id}=await p.create({executionMode:'flow',text:goalText,requestId:'alternate-supplier'});
 for(let i=0;i<4;i++)await p.pump();
 const g=p.goals().find(g=>g.id===id);
 assert.equal(g.stage,'review');assert.deepEqual(visits,['103']);
 assert.equal(supplierCount(g.flow.nodes.find(n=>n.capability==='sourcing.1688').offers),2);
});

test('explicit quantities preserve the comparison unit and ignore examples, caps and ordinal references',()=>{
 assert.deepEqual(comparisonMinimums('在1688找三款露营灯，从至少两家不同的供应商取报价'),{products:3,suppliers:2});
 assert.deepEqual(comparisonMinimums('比较报价，最多两家供应商，暂不用找三款商品'),{});
 assert.equal(sourcingIntent('在1688比较两家不同供应商的露营灯报价').query,'露营灯');
 assert.deepEqual(comparisonMinimums('已有报价，用第二款重算利润'),{});
 const g={text:'比较至少两种方案',artifacts:[]};
 assert.match(evaluatePlanChecks(g,{},[{dependsOn:[],candidates:[{sku:'A',name:'A'}]}]).failures[0],/已核实 1 个/);
 const html='<script type="application/ld+json">'+JSON.stringify({'@type':'Product',name:'露营灯',
  url:quote(101).url,offers:{priceCurrency:'CNY',price:12,seller:{'@type':'Organization',identifier:'shop123',name:'甲工厂'}}})+'</script>';
 const [seller]=publicProducts(html);
 assert.equal(seller.supplierId,'shop123');assert.equal(seller.supplierName,'甲工厂');
 assert.equal(supplierCount([seller,{supplierId:'shop123'},{supplierName:'甲工厂'}]),1);
 const conflicting=cleanOffers([{...quote(101,'甲工厂'),supplierId:'shop123'},{...quote(101,'乙工厂'),supplierId:'shop456'}]);
 assert.equal(supplierCount(conflicting),0);
});

test('two specified pages only satisfy two suppliers with attributable and independently priced source bodies',async t=>{
 const first='https://first.example.org/quote',second='https://second.example.org/quote';
 let secondName='甲工厂';
 const p=await start(t,{webPageRead:async url=>({url,type:'text/plain',
  text:'本月采购报价单，仅适用于本次露营灯试单。\n供应商名称：'+(url===first?'甲工厂':secondName)+'\n单价：12 元/件'})});
 async function read(requestId){
  const {id}=await p.create({executionMode:'flow',requestId,text:'请完整读取两家供应商的报价网页 '+first+' 和 '+second});
  for(let i=0;i<4;i++)await p.pump();
  return p.goals().find(g=>g.id===id);
 }
 const partial=await read('same-shop');
 assert.equal(partial.flow.status,'blocked');
 assert.match(partial.flow.nodes.find(n=>n.capability==='result.compile').error,/已核实 1 家/);
 secondName='乙工厂';const ready=await read('different-shops');assert.equal(ready.stage,'review');
});

test('workspace-only sourcing never fetches public quotes or accepts external browser fallback',async t=>{
 let external=0;
 const p=await start(t,{offerSearch:async()=>{external++;return [];},offerDetail:async()=>{external++;}});
 const {id}=await p.create({executionMode:'flow',text:goalText+'，仅使用工作空间资料，不要联网',requestId:'workspace-only'});
 for(let i=0;i<4;i++)await p.pump();
 assert.equal(external,0);
 await assert.rejects(()=>p.action(id,{kind:'browserOffers',expectedVersion:1,query:'露营灯',rows:[quote(104,'乙工厂')]}),/仅使用工作空间资料/);
});
