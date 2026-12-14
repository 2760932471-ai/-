import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {createPlatform} from '../src/platform.js';
import {createAgent1688} from '../src/browser/agent-1688.js';
import {sourcingURL} from '../public/sourcing.js';

const merchandise='https://detail.1688.com/offer/22334455.html',query='冬季 保温杯';
const photo='https://cbu01.alicdn.com/img/ibank/O1CN01Example.jpg';
function harness({open=async()=>{},evaluate,blocked,handoff}={}){
 const calls=[];
 let entry;
 const agent=createAgent1688({
  delay:async()=>{},
  openSession:async site=>{
   calls.push(site);
   return {blocked,handoff,open:async url=>{calls.push(url);entry=url;await open(url);},evaluate:async expression=>{
    calls.push('read');return evaluate(expression,entry);
   },scroll:async direction=>{calls.push(direction);},close:async()=>{calls.push('close');}};
  }
 });
 return {calls,...agent};
}

test('1688 automation validates before opening a browser and only accepts an exact canonical page',async()=>{
 const {search,detail,calls}=harness({evaluate:()=>({entry:merchandise})});
 for(const invalid of ['','订单号:123','https://evil.test','保温杯&extra=1','18012345678','a'.repeat(61),null])await assert.rejects(search(invalid),/商品词/);
 for(const invalid of ['1.html','../abc','2?other=3','0'.repeat(25),null,{}])await assert.rejects(detail(invalid),/编号无效/);
 assert.deepEqual(calls,[]);
 await assert.rejects(search(query),/不一致/);
 assert.deepEqual(calls,['1688',sourcingURL(query),'read','close']);
});

test('1688 automation bounds scrolling and never returns personal data or tracking parameters',async()=>{
 let counter=0;
 const {search,calls}=harness({evaluate:(_,entry)=>({entry,rows:++counter===3?[
  {title:'冬季保温杯',price:35,url:merchandise+'?key=tracking',photo:photo+'?auth=tracking',supplierName:'甲工厂',nickname:'tracking'},
  {title:'微信 18012345678',price:17,url:'https://detail.1688.com/offer/2.html'},
  {title:'不可信链接',price:15,url:'https://other.test/offer/3.html'}
 ]:[]})});
 const results=await search(query);
 assert.equal(results.length,1);
 assert.equal(results[0].sku,'22334455');
 assert.equal(results[0].photo,photo);
 assert.equal(results[0].supplierName,'甲工厂');
 assert.doesNotMatch(JSON.stringify(results),/tracking|18012345678/);
 assert.equal(counter,7);
 assert.equal(calls.filter(c=>c==='down').length,4);
 assert.equal(calls.at(-1),'close');
});

test('1688 challenge and transport errors stop collection and close the session',async()=>{
 for(const [blocked,message] of [['login',/登录/],['verification',/验证/],['changed',/不一致/]]){
  const {detail,calls}=harness({evaluate:()=>({blocked})});
  await assert.rejects(detail('22334455'),message);
  assert.deepEqual(calls,['1688',merchandise,'read','close']);
 }
 const {search,calls}=harness({open:async()=>{throw Error('超时');}});
 await assert.rejects(search(query),/超时/);
 assert.equal(calls.at(-1),'close');
});

test('1688 retains authentication pages before release, including iframe and navigation challenges',async()=>{
 for(const fixture of [
  {evaluate:()=>({blocked:'login',text:'token=secret'})},
  {evaluate:()=>({blocked:'verification'})},
  {evaluate:()=>({blocked:'changed'}),blocked:async()=>true},
  {evaluate:(_,entry)=>({entry,rows:[]}),blocked:async()=>true},
  {evaluate:(_,entry)=>({entry,rows:[{title:'遮罩下的保温杯',url:merchandise,price:99}]}),blocked:async()=>true},
  {open:async()=>{throw Error('redirect with token=secret');},blocked:async()=>true}
 ]){
  const {search,calls}=harness({...fixture,handoff:async reason=>calls.push(reason)});
  await assert.rejects(search(query),/请点击「接管浏览器」/);
  assert.match(calls.at(-2),/接管浏览器/);
  assert.doesNotMatch(calls.at(-2),/secret|Chrome/);
  assert.equal(calls.at(-1),'close');
  assert.equal(calls.filter(c=>c.includes('接管浏览器')).length,1);
 }
});

test('1688 empty results, network failures, untrusted redirects and hard access denials do not invoke handoff',async()=>{
 for(const fixture of [
  {evaluate:()=>({blocked:'changed'})},
  {open:async()=>{throw Error('network with token=secret');}},
  {evaluate:()=>({blocked:'restricted'})},
  {evaluate:(_,entry)=>({entry,rows:[{title:'保温杯',url:merchandise,price:99}]})},
  {evaluate:(_,entry)=>({entry,rows:[]}),empty:true}
 ]){
  const {search,calls}=harness({...fixture,blocked:async()=>{if(fixture.empty)return false;throw Error('token=secret');},handoff:async()=>calls.push('handoff')});
  if(fixture.empty)assert.deepEqual(await search(query),[]);
  else await assert.rejects(search(query),e=>!/secret|接管浏览器|登录|验证/.test(e.message));
  assert.equal(calls.includes('handoff'),false);
  assert.equal(calls.at(-1),'close');
 }
 const busy=Object.assign(Error('secret'),{code:'BROWSER_BUSY'});
 const api=createAgent1688({openSession:async()=>{throw busy;}});
 await assert.rejects(api.detail('22334455'),/^Error: 1688 浏览器正在使用中，[^a-z]+。$/);
});

test('1688 in-page readers see real search cards, gallery and CNY quote and reject redirects',async t=>{
 if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT to run Chromium');
 const {chromium}=await import(process.env.BROWSER_TEST_PLAYWRIGHT);
 const browser=await chromium.launch({executablePath:process.env.BROWSER_TEST_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox']});
 t.after(()=>browser.close());
 const page=await browser.newPage();
 let html='';
 await page.route('**/*',route=>route.request().isNavigationRequest()?route.fulfill({contentType:'text/html; charset=utf-8',body:html}):route.abort());
 const agent=harness({open:url=>page.goto(url),evaluate:expr=>page.evaluate(expr)});
 html='<div data-company-name="甲工厂"><a href="'+merchandise+'?source=tracking"><h2>冬季保温杯</h2><img src="'+photo+'"><span>￥12.90/件 2件起批</span></a></div>';
 const [row]=await agent.search(query);
 assert.equal(row.price,12.9);assert.equal(row.title,'冬季保温杯');assert.equal(row.url,merchandise);
 assert.equal(row.photo,photo);assert.match(row.terms,/2件起批/);
 const product={'@type':'Product',url:merchandise,name:'保温杯',offers:[
  {price:45,priceCurrency:'USD'},
  {price:7,priceCurrency:'CNY',url:'https://detail.1688.com/offer/321.html'},
  {price:12.9,priceCurrency:'CNY',seller:{name:'甲工厂',telephone:'18012345678'},eligibleQuantity:{minValue:2,unitCode:'H87'}}
 ]};
 html='<h1>保温杯</h1><main><div class="gallery"><img src="'+photo+'?key=tracking"></div><div class="attributes"><span>容量</span><span>500ml</span></div></main><script type="application/ld+json">'+JSON.stringify(product)+'</script>';
 const detail=await agent.detail('22334455');
 assert.equal(detail.photo,photo);assert.deepEqual(detail.facts,['容量：500ml']);
 assert.equal(detail.quote.price,12.9);assert.match(detail.quote.terms,/2件起订/);
 assert.equal(detail.quote.supplierName,'甲工厂');assert.doesNotMatch(JSON.stringify(detail),/tracking|18012345678/);
 html='<script>history.replaceState(null,"","/offer/99.html")</script>';
 await assert.rejects(agent.detail('22334455'),/不一致/);
 html='<script>history.replaceState(null,"","?keywords=other")</script>';
 await assert.rejects(agent.search(query),/不一致/);
 html='<h1>请完成滑动验证</h1>';
 await assert.rejects(agent.search(query),/验证/);
 html='<h1>403 Forbidden</h1>';
 await assert.rejects(agent.search(query),/限制访问/);
});

async function supplyTask(t,text){
 const dir=await mkdtemp('/tmp/supply-agent-');
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const supply=harness({evaluate:(_,entry)=>entry===merchandise?{entry,photos:[photo],facts:['容量：500ml']}:{entry,rows:[
  {title:'保温杯 A',price:19,url:merchandise},{title:'保温杯 B',price:31,url:'https://detail.1688.com/offer/3515.html'}
 ]}});
 const fallback=[];
 const p=await createPlatform(dir,{agentBrowser:{supply,tmall:()=>null},
  offerSearch:async query=>{fallback.push(query);return [];},offerDetail:async sku=>{fallback.push(sku);return null;}});
 const {id}=await p.create({requestId:'browser-supply',executionMode:'flow',text});
 for(let i=0;i<7;i++)await p.pump();
 const goal=p.goals().find(g=>g.id===id),pick=goal.flow.nodes.find(n=>n.capability==='sourcing.1688');
 assert.ok(pick);
 return {calls:supply.calls,fallback,goal,pick};
}

test('1688 sourcing uses the agent-browser session for the requested product and records its source',async t=>{
 const {calls,goal,pick}=await supplyTask(t,'在1688找保温杯，只查报价');
 assert.equal(goal.stage,'review',pick.error);
 assert.match(pick.offerSource,/agent-browser/i);
 assert.equal(pick.offers.length,2);
 assert.ok(calls.includes(sourcingURL('保温杯')));
 assert.equal(calls.filter(x=>x==='1688').length,calls.filter(x=>x==='close').length);
});

test('workspace-only sourcing cannot open agent-browser or make a public lookup',async t=>{
 const {calls,fallback,goal}=await supplyTask(t,'只用工作空间里的资料，在1688找保温杯');
 assert.equal(goal.flow.plan.contract.decision.sources,'workspace');
 assert.deepEqual(calls,[]);
 assert.deepEqual(fallback,[]);
});

test('1688 selected product details are read by agent-browser before copywriting',async t=>{
 const {calls,pick,fallback}=await supplyTask(t,'在1688找保温杯，选一个给我写卖点文案');
 assert.equal(pick.status,'succeeded',pick.error);
 assert.ok(calls.includes(merchandise),'The selected SKU should open its official offer page');
 const item=pick.offers.find(r=>r.url===merchandise);
 assert.equal(item.photo,photo);
 assert.deepEqual(item.facts,['容量：500ml']);
 assert.deepEqual(fallback,[]);
});
