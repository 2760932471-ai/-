import {acceptRequiredArtifacts} from './helpers/artifact-acceptance.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createPlatform} from '../src/platform.js';
import {publicOfferDetail} from '../src/taskflows/offer-search.js';
import {taskMemory, relatedMethods} from '../src/taskflows/memory.js';
import {cleanOffers,rankedOffers} from '../public/sourcing.js';

const goalText='在1688找卖得好的猫粮，售价69.9元，快递8元，服务费0.6%，推广12%';
const url=id=>'https://detail.1688.com/offer/'+id+'.html';
const product=(sku,price)=>({title:'猫粮 '+sku,url:url(sku),price});
test('sourcing switches to verified detail quotes and reuses the method with fresh prices after restart',async t=>{
 const dir=await mkdtemp('/tmp/goal-memory-');
 t.after(()=>rm(dir,{recursive:true,force:true}));
 let attempts=0,price=32.3;
 const options={
  offerSearch:async()=>{attempts++;throw Error('unavailable');},
  searchCall:async()=>['123','456','789'].map(id=>({title:'猫粮',url:url(id),content:'¥0.01（未证实）'})),
  offerDetail:async id=>({sku:id,quote:id==='789'?product('999',0.01):product(id,id==='123'?price:45)})
 };
 let p=await createPlatform(dir,options);
 await p.integrations.saveSearch({revision:0,provider:'tavily',enabled:true,secretEnv:'SEARCH_SECRET_PRIMARY',readOnlyConfirmed:true});
 await p.integrations.testSearch({query:'猫粮',site:'1688.com'});
 async function run(){
  const g=await p.create({text:goalText,executionMode:'flow',requestId:randomUUID()});
  let result=g;
  for(let i=0;i<10&&result.stage!=='review';i++){
   await p.pump();
   result=p.goals().find(x=>x.id===g.id);
  }
  return result;
 }
 const first=await run();
 assert.equal(first.stage,'review');
 let memory=taskMemory(first);
 assert.equal(memory.selection.count,2);
 assert.equal(memory.selection.estimatedMargin,20.79);
 assert.match(memory.steps.find(s=>s.capability==='sourcing.1688').attempts.join(' '),/未能读取.*回查 3.*取得 2/);
 await acceptRequiredArtifacts(p,first);await p.action(first.id,{kind:'complete',expectedVersion:1});
 p=await createPlatform(dir,options);
 const answer=await p.action(first.id,{kind:'message',text:'卖59.9元还能赚多少？'});
 assert.match(answer.messages.at(-1).text,/预计单件收益 ¥12.05/);
 assert.match(answer.messages.at(-1).text,/服务费 0.6%/);
 assert.equal(answer.stage,'completed');
 assert.equal(answer.flow.calls,first.flow.calls);
 price=39;
 const second=await run();
 assert.equal(attempts,1);
 assert.equal(second.flow.previousMethods[0].goalId,first.id);
 assert.equal(taskMemory(second).selection.selected.price,39);
 assert.equal(relatedMethods({...second,scope:{store:'另一家店'}},[first]).length,0);
});

test('conflicting prices and units stay alongside the SKU through persistence and suppress its margin',()=>{
 const offers=cleanOffers([{...product('123',3.23),terms:'元/斤'},{...product('123',3.20),terms:'元/公斤'},product('456',40)]);
 const persisted=cleanOffers(JSON.parse(JSON.stringify(offers)));
 assert.deepEqual(persisted,offers);
 const ranked=rankedOffers(persisted,{retail:69.9,expenses:16.81});
 assert.equal(ranked[0].sku,'456');
 assert.equal(ranked[1].margin,null);
 assert.match(ranked[1].quoteNotes.join(' '),/3.23.*斤.*3.2.*公斤/);
 const g={text:goalText,version:1,artifacts:[],flow:{nodes:[{capability:'sourcing.1688',status:'succeeded',offers}]}};
 assert.match(taskMemory(g).selection.openQuestions.join(' '),/3.23.*3.2/);
});

test('detail quotes must identify the selected product with an explicit currency',()=>{
 const page=offer=>'<script type="application/ld+json">'+JSON.stringify({'@type':'Product',name:'猫粮',url:url('123'),offers:offer})+'</script>';
 for(const offer of [{price:32.3},{priceCurrency:'USD',price:32.3},{priceCurrency:'CNY',price:0},{url:url('456'),priceCurrency:'CNY',price:32.3}]){
  assert.equal(publicOfferDetail(page(offer),'123').quote,undefined);
 }
 assert.equal(publicOfferDetail(page({priceCurrency:'CNY',price:32.3}),'123').quote.price,32.3);
});

test('per-jin and per-kilogram quotes use the explicit sale weight, and a missing unit stays unknown',()=>{
 const offers=[{...product('101',3.23),terms:'元/斤'},{...product('102',18.98),terms:'元/kg'},product('103',1)];
 const goal={text:goalText+'，每单10斤',version:1,artifacts:[],flow:{nodes:[{capability:'sourcing.1688',status:'succeeded',offers}]}};
 const memory=taskMemory(goal);
 assert.equal(memory.selection.grams,5000);
 assert.equal(memory.selection.selected.sku,'101');
 assert.equal(memory.selection.selected.cost,32.3);
 assert.equal(memory.selection.estimatedMargin,20.79);
 const rows=rankedOffers(offers,{grams:5000,retail:69.9,expenses:16.81});
 assert.equal(rows.find(r=>r.url===url('102')).cost,94.9);
 assert.equal(rows.find(r=>r.url===url('103')).margin,null);
 const detail={'@type':'Product',url:url('101'),name:'猫粮',offers:{priceSpecification:{price:12,priceCurrency:'CNY',referenceQuantity:{value:1,unitCode:'KGM'}}}};
 assert.match(publicOfferDetail('<script type="application/ld+json">'+JSON.stringify(detail)+'</script>','101').quote.terms,/元\/1公斤/);
});

test('per-SKU sales evidence distinguishes unit margin from period contribution',async()=>{
 const {withSalesEvidence}=await import('../src/taskflows/decision.js');
 const {decisionOrder,sourcingIntent,sourcingReport}=await import('../public/sourcing.js');
 const goal='在1688找猫粮，比较月利润，其他成本2元';
 const basis=sourcingIntent(goal);
 const ledger={period:'十月',source:'店铺已结算订单',csv:'sku,netSales,units\n123,100,2\n456,300,10'};
 const offers=withSalesEvidence(cleanOffers([product('123',10),product('456',15)]),ledger,basis);
 const ranked=decisionOrder(offers,basis,goal);
 assert.equal(ranked[0].sku,'456');assert.equal(ranked[0].periodMargin,130);assert.equal(ranked[1].margin,38);
 assert.match(sourcingReport({text:goal,flow:{nodes:[{capability:'sourcing.1688',status:'succeeded',offers}]},artifacts:[]}).text,/十月.*10 件/);
 assert.equal(withSalesEvidence(offers.map(({salesBasis,...r})=>r),ledger,{...basis,grams:5000})[0].salesBasis,undefined);
});

test('investigating a competing supplier quote can change the selection before final delivery',async t=>{
 const dir=await mkdtemp('/tmp/recheck-');t.after(()=>rm(dir,{recursive:true,force:true}));
 const p=await createPlatform(dir,{offerSearch:async()=>[product('123',12),product('456',15)],offerDetail:async sku=>({sku,quote:product(sku,sku==='123'?18:15)})});
 const g=await p.create({executionMode:'flow',requestId:randomUUID(),text:'在1688找高利润的猫粮，售价30元，其他成本2元'});
 let done=g,report;
 for(let i=0;i<10&&!report;i++){
  await p.pump();
  done=p.goals().find(x=>x.id===g.id);
  const summary=done.flow.nodes.find(n=>n.capability==='result.compile'&&n.status==='succeeded');
  report=done.artifacts.find(a=>a.version===done.version&&summary?.artifactIds.includes(a.id));
 }
 assert.ok(report,'应产出本版本的选品汇总');
 assert.match(report.body,/首选由「猫粮 123」调整为「猫粮 456」/);
 assert.equal(taskMemory(done).selection.selected.sku,'456');
});
