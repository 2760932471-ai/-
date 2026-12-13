import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {createPlatform} from '../src/platform.js';
import {browserTools} from '../src/browser/protocol.js';
import {sourcingSearch} from '../public/sourcing.js';
import {basicFlow} from '../src/taskflows/planner.js';

async function setup(t,{afterSnapshot,maxCalls=24,snapshotOverride={},market,options={}}={}){
 const dir=await mkdtemp('/tmp/browser-platform-');t.after(()=>rm(dir,{recursive:true,force:true}));
 const key='MODEL_SECRET_BROWSER_TEST',old=process.env[key];process.env[key]='test-only';
 t.after(()=>{if(old===undefined)delete process.env[key];else process.env[key]=old;});
 const calls=[],requests=[],urls=new Map();
 const p=await createPlatform(dir,{modelCall:async(_model,messages)=>{
  const reply=value=>({message:{content:JSON.stringify(value)}});
  if(messages.length===1)return reply('connected');
  const ctx=JSON.parse(messages[1].content);
  if(market){
   if(ctx.templates)return reply(basicFlow({text:ctx.goal}));
   if(ctx.phase==='browser_decision')return reply(ctx.page.text==='待查询'?{action:'click',ref:'r0',reason:'按类目查询'}:
    {action:'finish',evidence:[{snapshotId:ctx.page.snapshotId,quote:ctx.page.text}]});
   if(ctx.phase==='sourcing_market_review')return reply(market.review(ctx));
   return reply({});
  }
  if(ctx.templates)return reply(basicFlow({text:'浏览器采集后做市场趋势分析'}));
  if(ctx.phase==='browser_decision')return reply(ctx.page.text.includes('120')?
   {action:'finish',evidence:[{snapshotId:ctx.page.snapshotId,quote:'成交量 120'}]}:{action:'click',ref:'r0',reason:'运行查询'});
  if(ctx.phase==='analysis.market_trend'){
   assert(ctx.evidence.some(row=>row.text.includes('成交量 120')));
   const row=ctx.evidence.find(row=>row.text.includes('成交量 120'));
   return reply({findings:[{conclusion:'本次查询记录成交量120，基期未知。',evidence:[{id:row.id,quote:'成交量 120'}]}]});
  }
  assert.fail('unexpected model phase '+ctx.phase);
 },connectorRequest:async(_endpoint,payload)=>{
  const reply=result=>({value:{jsonrpc:'2.0',id:payload.id,result}});
  if(payload.method==='initialize')return reply({protocolVersion:'2025-03-26',capabilities:{tools:{}}});
  if(payload.method==='notifications/initialized')return {value:null};
  if(payload.method==='tools/list')return reply({tools:browserTools});
 const {name,arguments:args}=payload.params;calls.push(name);requests.push({endpoint:_endpoint,name,args});
  if(name==='workbench_browser_release')return reply({content:[],structuredContent:{released:true}});
  const acted=name==='workbench_browser_action';
  if(args.entryUrl)urls.set(args.sessionId,args.entryUrl);
  const page={sessionId:args.sessionId,snapshotId:acted?'second':'first',url:urls.get(args.sessionId)||'https://bi.example.com/report',title:'成交报表',
   text:acted?'成交量 120':'待查询',observedAt:new Date().toISOString(),blocked:'',tables:[],controls:[{ref:'r0',label:'查询',actions:['click']}],...snapshotOverride};
  if(!acted&&market?.snapshot)page.text=market.snapshot(page.url);
  if(acted&&market)Object.assign(page,market.observe(page.url));
  if(!acted)await afterSnapshot?.();
  return reply({content:[],structuredContent:page});
 },...options});
 let connector=await p.connectors.save(null,{provider:'mcp',name:'大陆浏览器',endpoint:'https://browser.example.com/mcp',enabled:true,secretEnv:'',timeoutMs:20000});
 connector=await p.connectors.test(connector.id,{revision:connector.revision});
 connector=await p.connectors.updateTools(connector.id,{revision:connector.revision,tools:browserTools.map(tool=>({name:tool.name,enabled:true}))});
 await p.connectors.test(connector.id,{revision:connector.revision});
 if(market?.snapshot)return {p,calls,requests,dir,connector:p.connectors.get(connector.id)};
 const model=await p.workforce.saveModel(null,{name:'总控',provider:'api',model:'test',endpoint:'https://model.example.com/chat',secretEnv:key,timeoutMs:1000});
 await p.workforce.testModel(model.id);await p.pump();
 await p.flows.saveSettings({...p.flows.view().settings,modelId:model.id,maxCalls});
 return {p,calls,requests,dir,connector:p.connectors.get(connector.id)};
}

test('normal task dispatches MCP observation/action, supplies actual evidence to its analyst and persists trace',async t=>{
 const {p,calls,dir}=await setup(t);
 const goal=await p.create({executionMode:'flow',text:'浏览器采集后做市场趋势分析',requestId:'browser-test'});
 for(let i=0;i<7;i++)await p.pump();
 const done=p.goals().find(g=>g.id===goal.id);
 assert.equal(done.stage,'review',JSON.stringify(done.flow.nodes));
 assert.deepEqual(calls,['workbench_browser_snapshot','workbench_browser_action','workbench_browser_release']);
 assert(done.artifacts.some(file=>file.skillId==='analysis.market_trend'));
 const run=p.run(done.flow.nodes.find(n=>n.capability==='browser.investigate').runId);
 assert(run.trace.some(row=>row.phase==='browser_action'));
 assert(done.flow.calls>=6,'nested model and browser invocations are charged');
 const restored=await createPlatform(dir);
 assert(restored.run(run.id).trace.some(row=>row.phase==='browser_observation'));
});

test('pausing during a page read stops subsequent decisions and releases the browser',async t=>{
 let release,opened;
 const reached=new Promise(resolve=>opened=resolve);
 const {p,calls}=await setup(t,{afterSnapshot:async()=>{opened();await new Promise(resolve=>release=resolve);}});
 const goal=await p.create({executionMode:'flow',text:'浏览器采集报表',requestId:'pause-browser'});
 const running=p.pump();await reached;
 await p.action(goal.id,{kind:'pause',expectedVersion:goal.version});release();await running;
 assert.deepEqual(calls,['workbench_browser_snapshot','workbench_browser_release']);
 assert.notEqual(p.goals().find(g=>g.id===goal.id).stage,'review');
});

test('browser actions stop within the task budget with no complete delivery',async t=>{
 const {p,calls}=await setup(t,{maxCalls:4});
 const goal=await p.create({executionMode:'flow',text:'浏览器采集报表',requestId:'budget-browser'});
 for(let i=0;i<5;i++)await p.pump();
 const g=p.goals().find(g=>g.id===goal.id);
 assert(g.flow.calls<=4);assert.notEqual(g.stage,'review');
 assert(!calls.includes('workbench_browser_action'));
});

test('registered website names route normal tasks to their bound browser and preserve the real page address',async t=>{
 const {p,calls,requests,connector,dir}=await setup(t);
 const endpoint='https://dmp.taobao.com/index_new.html#!/compete/market-rank';
 let site=await p.connectors.save(null,{provider:'browser',scope:'website.read',name:'达摩盘',description:'市场排行和商品表现',
  endpoint,enabled:true,executorId:connector.id});
 assert.equal(site.ready,false);
 site=await p.connectors.test(site.id,{revision:site.revision});
 assert.equal(site.ready,true);assert.equal(requests[0].args.entryUrl,endpoint);
 assert.deepEqual(calls,['workbench_browser_snapshot','workbench_browser_release']);
 assert(p.connectors.definitions().some(row=>row.description.includes('已登记网站：达摩盘')));
 calls.length=0;requests.length=0;
 const goal=await p.create({executionMode:'flow',text:'用浏览器采集达摩盘的商品表现',requestId:'registered-site'});
 for(let i=0;i<7;i++)await p.pump();
 const done=p.goals().find(g=>g.id===goal.id);
 assert.equal(done.stage,'review',JSON.stringify(done.flow.nodes));
 assert.equal(requests[0].args.entryUrl,endpoint);
 const run=p.run(done.flow.nodes.find(n=>n.capability==='browser.investigate').runId);
 assert(run.trace.some(row=>row.phase==='browser_site_selected'&&row.siteId===site.id));
 const restored=await createPlatform(dir);
 assert.equal(restored.connectors.get(site.id).ready,true);
 await p.connectors.save(connector.id,{...connector,enabled:false});
 assert.equal(p.connectors.get(site.id).ready,false);
 assert(!p.connectors.definitions().some(row=>row.description.includes('已登记网站：达摩盘')));
});

test('a website edit during observation invalidates its result and releases the browser',async t=>{
 let site,platform,armed=false;
 const {p,calls,connector}=await setup(t,{afterSnapshot:async()=>{
  if(armed){armed=false;await platform.connectors.save(site.id,{...site,enabled:false});}
 }});platform=p;
 site=await p.connectors.save(null,{provider:'browser',scope:'website.read',name:'边界 BI',endpoint:'https://bi.example.com/report',enabled:true,executorId:connector.id});
 site=await p.connectors.test(site.id,{revision:site.revision});
 calls.length=0;armed=true;
 const goal=await p.create({executionMode:'flow',text:'用浏览器采集边界 BI 的报表',requestId:'changed-site'});
 for(let i=0;i<5;i++)await p.pump();
 assert.deepEqual(calls,['workbench_browser_snapshot','workbench_browser_release']);
 const done=p.goals().find(g=>g.id===goal.id);
 assert.notEqual(done.stage,'review');
 const run=p.run(done.flow.nodes.find(n=>n.capability==='browser.investigate').runId);
 assert.match(run.result.summary,/配置已变化/);
});

test('login walls and external redirects fail website detection without enabling the site',async t=>{
 for(const snapshotOverride of [{blocked:'需要登录'}, {url:'https://login.example.com/'}]){
  const {p,calls,connector}=await setup(t,{snapshotOverride});
  const site=await p.connectors.save(null,{provider:'browser',name:'边界 BI',scope:'website.read',endpoint:'https://bi.example.com/report',enabled:true,executorId:connector.id});
  await assert.rejects(p.connectors.test(site.id,{revision:site.revision}),/登录/);
  const current=p.connectors.get(site.id);
  assert.equal(current.ready,false);assert.equal(current.lastTest.status,'failed');
  assert.deepEqual(calls,['workbench_browser_snapshot','workbench_browser_release']);
 }
});

async function marketWorkspace(t,{observe,review,snapshot,options}){
 const setupData=await setup(t,{market:{observe,review,snapshot},options:{
  webPageRead:async()=>null,skillIndexRead:async()=>null,offerDetail:async()=>null,...options}});
 const {p,connector}=setupData;
 for(const [name,endpoint] of [['达摩盘','https://dmp.taobao.com/index_new.html#!/compete/market-rank'],
   ['竞店分析','https://store.ecbis.cn/workTable/workTableHome']]){
  const site=await p.connectors.save(null,{provider:'browser',scope:'website.read',name,endpoint,enabled:true,executorId:connector.id});
  assert.equal((await p.connectors.test(site.id,{revision:site.revision})).ready,true);
 }
 return setupData;
}
const faucetGoal='在1688搜寻合适的水龙头产品，并生成商品主图和商品详情页图片';
const faucetOffers=['普通水龙头','厨房抽拉水龙头','冷热抽拉水龙头'].map((title,i)=>({title,sku:String(301+i),
 price:10+i*10,terms:'元/件',url:'https://detail.1688.com/offer/'+(301+i)+'.html'}));

test('open sourcing reads both registered reports before any 1688 search and applies the verified subtype',async t=>{
 const order=[];
 const {p,calls}=await marketWorkspace(t,{
  observe:url=>{
   const demand=url.includes('dmp.');
   order.push(demand?'demand':'competition');
   return {text:demand?'近30日 抽拉水龙头 成交量 960 件':'近30日 竞店 抽拉水龙头 售价 89 元'};
  },
  review:ctx=>{order.push('analysis');return {query:'抽拉水龙头',ids:ctx.observations.map(r=>r.id)};},
  options:{offerSearch:async query=>{order.push(query);return faucetOffers;}}
 });
 calls.length=0;
 const {id}=await p.create({executionMode:'flow',requestId:'market-before-pick',text:faucetGoal});
 const current=()=>p.goals().find(g=>g.id===id);
 assert.equal(sourcingSearch(current()),null);
 for(let i=0;i<15&&!order.includes('抽拉水龙头');i++)await p.pump();
 const goal=current(),evidence=goal.flow.nodes.find(n=>n.capability==='evidence.collect');
 const pick=goal.flow.nodes.find(n=>n.capability==='sourcing.1688');
 assert.deepEqual(order,['demand','competition','analysis','抽拉水龙头'],JSON.stringify([order,goal.flow.error,evidence?.error,pick?.error]));
 assert.equal(evidence.marketBrief.corroborated,true);
 assert.equal(evidence.marketBrief.method,'模型建议经原文核对');
 assert.equal(pick.selection.sku,'302');
 assert.equal(calls.filter(c=>c==='workbench_browser_release').length,2);
 assert.equal(sourcingSearch(goal).query,'抽拉水龙头');
 assert.equal(p.run(evidence.runId).trace.filter(r=>r.phase==='browser_site_selected').length,2);
 assert(goal.messages.some(m=>m.text.includes('960')&&m.text.includes('89 元')&&m.card!=='flow-activity'));
 assert(goal.flow.modelCalls.some(c=>c.phase==='研判市场与竞店'&&c.status==='returned'));
});

test('a required login blocks supplier probes and images, then retry rechecks both sites',async t=>{
 let blocked=true;
 const queries=[];
 const {p}=await marketWorkspace(t,{
  observe:url=>url.includes('dmp.')?{text:'近30天 抽拉水龙头 销量 240 件'}:
   blocked?{blocked:'需要登录',text:'假数据 竞品抽拉水龙头售价19元'}:{text:'竞店 抽拉水龙头 售价79元'},
  review:()=>({query:'不相关水壶',ids:['fake']}),
  options:{offerSearch:async term=>{queries.push(term);return faucetOffers;}}
 });
 const {id}=await p.create({executionMode:'flow',requestId:'required-rivals',text:'必须查达摩盘和边界BI竞店，'+faucetGoal});
 const current=()=>p.goals().find(g=>g.id===id);
 for(let i=0;i<4;i++)await p.pump();
 const goal=current(),step=goal.flow.nodes.find(n=>n.capability==='evidence.collect');
 assert.equal(step.status,'needs_input',JSON.stringify([step.error,queries,step.marketBrief?.attempts]));
 assert.match(step.error,/边界 BI/);
 assert.doesNotMatch(step.error,/假数据/);
 assert.equal(sourcingSearch(goal),null);
 assert.deepEqual(queries,[]);
 assert(!goal.flow.nodes.some(n=>n.imageJobId));
 blocked=false;
 await p.action(id,{kind:'retry',nodeId:step.id,expectedVersion:goal.version});
 for(let i=0;i<10&&!queries.length;i++)await p.pump();
 assert.deepEqual(queries,['抽拉水龙头']);
});

test('after broadening for quote coverage the reviewed subtype still outranks cheaper unrelated styles',async t=>{
 const searches=[];
 const {p}=await marketWorkspace(t,{
  observe:url=>url.includes('dmp.')?{text:'近30天 抽拉水龙头 销量 240 件'}:{text:'近30天 竞店 抽拉水龙头 售价79元'},
  review:()=>({}),options:{offerSearch:async query=>{
   searches.push(query);
   return query==='抽拉水龙头'?[faucetOffers[1]]:[faucetOffers[0]];
  }}
 });
 const {id}=await p.create({executionMode:'flow',requestId:'alt-style',text:'在1688挑选合适的水龙头'});
 const current=()=>p.goals().find(g=>g.id===id);
 for(let i=0;i<15&&current().stage!=='review';i++)await p.pump();
 const g=current();
 assert.deepEqual(searches,['抽拉水龙头','水龙头']);
 assert.equal(g.flow.nodes.find(n=>n.capability==='sourcing.1688').selection.sku,'302');
 assert.equal(g.stage,'review');
 assert(g.artifacts.find(f=>f.title==='选品交付报告').body.includes('240'));
});

test('without a model an authorized visible report supplies evidence without clicks or full-page retention',async t=>{
 const queries=[];
 const {p,calls}=await marketWorkspace(t,{
  snapshot:url=>url.includes('dmp.')?'近30天 抽拉水龙头 月销 30 件\n近30天 恒温水龙头 月销 520 件\n个人资料 不应保留':'竞店 恒温水龙头 售价 119 元',
  options:{offerSearch:async term=>{queries.push(term);return [];}}
 });
 calls.length=0;
 const {id}=await p.create({executionMode:'flow',requestId:'no-model-landing',text:faucetGoal});
 for(let i=0;i<6&&!queries.length;i++)await p.pump();
 const goal=p.goals().find(g=>g.id===id);
 assert.equal(goal.flow.model,null);
 assert.equal(queries[0],'恒温水龙头');
 assert.deepEqual(calls,['workbench_browser_snapshot','workbench_browser_release','workbench_browser_snapshot','workbench_browser_release']);
 const evidence=goal.flow.nodes.find(n=>n.capability==='evidence.collect');
 assert.equal(evidence.marketBrief.corroborated,true);
 assert.doesNotMatch(JSON.stringify([goal,p.run(evidence.runId)]),/不应保留/);
});
