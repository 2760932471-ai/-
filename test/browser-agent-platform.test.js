import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {createPlatform} from '../src/platform.js';
import {browserTools} from '../src/browser/protocol.js';
import {referencePng} from './helpers/image-reference.js';
import {decisionMarkdown,supervisorVersion,liveStudy} from '../public/deliberation.js';
import {sourcingSearch,goalSelection,sourcingReport} from '../public/sourcing.js';
import {basicFlow} from '../src/taskflows/planner.js';

async function setup(t,{afterSnapshot,autoRoute=false,maxCalls=24,snapshotOverride={},market,options={}}={}){
 const dir=await mkdtemp('/tmp/browser-platform-');t.after(()=>rm(dir,{recursive:true,force:true}));
 const key='MODEL_SECRET_BROWSER_TEST',old=process.env[key];process.env[key]='test-only';
 t.after(()=>{if(old===undefined)delete process.env[key];else process.env[key]=old;});
 const calls=[],requests=[],urls=new Map(),dispatched=[];
 const p=await createPlatform(dir,{modelCall:async(_model,messages)=>{
  const reply=value=>({message:{content:JSON.stringify(value)}});
  if(messages.length===1)return reply('connected');
  const ctx=JSON.parse(messages[1].content);
  dispatched.push([ctx.phase||'plan',_model.model]);
  if(market){
   if(ctx.templates)return reply(basicFlow({text:ctx.goal}));
   if(ctx.phase==='browser_decision')return reply(ctx.page.text==='待查询'?{action:'click',ref:'r0',reason:'按类目查询'}:
    {action:'finish',evidence:[{snapshotId:ctx.page.snapshotId,quote:ctx.page.text}]});
   if(ctx.phase==='sourcing_study_design')return reply(market.design?.(ctx)||{});
   if(ctx.phase==='sourcing_offer_review')return reply(market.offers?.(ctx)||{});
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
 const model=await p.workforce.saveModel(null,{name:'总控',provider:'api',model:market?.design||autoRoute?'gpt-6.3-astra':'test',endpoint:'https://model.example.com/chat',secretEnv:key,timeoutMs:1000});
 await p.workforce.testModel(model.id);await p.pump();
 if(autoRoute){
  const terra=await p.workforce.saveModel(null,{name:'页面',provider:'api',model:'gpt-6.1-terra',endpoint:'https://model.example.com/chat',secretEnv:key});
  await p.workforce.testModel(terra.id);await p.pump();
 }
 await p.flows.saveSettings({...p.flows.view().settings,modelId:autoRoute?'@auto':model.id,maxCalls});
 return {p,calls,requests,dir,dispatched,connector:p.connectors.get(connector.id)};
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
 await assert.rejects(p.connectors.save(connector.id,{...connector,enabled:false}),{code:'RUNTIME_CONFLICT'});
 await restored.connectors.save(connector.id,{...connector,enabled:false});
 assert.equal(restored.connectors.get(site.id).ready,false);
 assert(!restored.connectors.definitions().some(row=>row.description.includes('已登记网站：达摩盘')));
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

async function marketWorkspace(t,{observe,review,design,offers,snapshot,options}){
 const setupData=await setup(t,{market:{observe,review,design,offers,snapshot},options:{
  webPageRead:async()=>null,skillIndexRead:async()=>null,offerDetail:async()=>null,...options}});
 const {p,connector}=setupData;
 for(const [name,endpoint] of [['达摩盘','https://dmp.taobao.com/index_new.html#!/compete/market-rank'],
   ['竞店分析','https://store.ecbis.cn/workTable/workTableHome']]){
  const site=await p.connectors.save(null,{provider:'browser',scope:'website.read',name,endpoint,enabled:true,executorId:connector.id});
  assert.equal((await p.connectors.test(site.id,{revision:site.revision})).ready,true);
 }
 return setupData;
}
const faucetGoal='参考达摩盘和边界BI竞店，在1688搜寻合适的水龙头产品，并生成商品主图和商品详情页图片';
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
 assert(goal.flow.modelCalls.some(c=>c.phase==='研判选品依据'&&c.status==='returned'));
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
 assert.equal(step.marketBrief.review.status,'required_missing');
 assert.equal(step.marketBrief.attempts.length,2);
 const md=decisionMarkdown(goal,{serverVersion:supervisorVersion});
 assert.match(md,/指定来源缺失/);assert.doesNotMatch(md,/假数据/);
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

test('a market counterexample changes the query and verified browser offers change both image inputs and the report',async t=>{
 const requests=[],images=[];
 const {p,dir}=await marketWorkspace(t,{
  design:input=>{
   requests.push('design');
   assert.equal(input.category,'水龙头');
   return {options:[{query:'抽拉水龙头',risk:'柜体下方回收空间可能不足'},{query:'恒温水龙头',risk:'需要检查冷热水接口'}],
    test:'对比本月真实成交量，如果价格没有可比性则先核实规格。'};
  },
  observe:url=>{
   requests.push(url.includes('dmp.')?'market':'rival');
   return {text:url.includes('dmp.')?'近30天 抽拉水龙头 销量 960 件\n近30天 恒温水龙头 销量 320 件':'近30天 竞店 抽拉水龙头 售价 89 元'};
  },
  review:input=>{
   requests.push('review');
   assert.equal(input.options[0].query,'抽拉水龙头');
   return {query:'恒温水龙头',ids:['m2']};
  },
  offers:input=>{
   requests.push('offers');
   assert.equal(input.baseline,'302');
   assert.equal(input.marketQuery,'抽拉水龙头');
   assert(input.observations.some(r=>r.text.includes('960')));
   assert(input.observations.some(r=>r.text.includes('89')));
   assert.deepEqual(input.candidates.map(c=>c.sku),['302','303']);
   return {sku:'303',against:'302',metric:'repurchase',values:[65,12],focus:'detail',
    irrelevant:'do-not-export-this',reasoning_content:'not-a-public-decision'};
  },
  options:{
   offerSearch:async query=>{requests.push(query);return [];},
   offerDetail:async sku=>({sku,photo:'https://cbu01.alicdn.com/img/ibank/'+sku+'.jpg',facts:['材质：不锈钢']}),
   selectImageSkill:async()=>({name:'结构细节',guidance:'使用自然光'}),
   photoDownload:async()=>referencePng,
   imageCall:async(config,input)=>{
    images.push([config.model,input]);
    return {base64:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/S1sAAAAASUVORK5CYII=',width:1,height:1};
   }
  }
 });
 const key='IMAGE_SECRET_REVIEW',old=process.env[key];process.env[key]='image-test-only';
 t.after(()=>{if(old===undefined)delete process.env[key];else process.env[key]=old;});
 for(const model of ['gpt-image-2.6-flare','gpt-image-2.6-sunburst']){
  await p.images.saveModel(null,{provider:'openai',model,enabled:true,endpoint:'https://api.openai.com/v1',secretEnv:key});
 }
 const {id}=await p.create({executionMode:'flow',requestId:'demo-check',text:faucetGoal});
 const current=()=>p.goals().find(g=>g.id===id);
 const pick=()=>current().flow.nodes.find(n=>n.capability==='sourcing.1688');
 for(let i=0;i<12&&pick()?.status!=='needs_input';i++)await p.pump();
 assert.deepEqual(requests,['design','market','rival','review','抽拉水龙头','水龙头']);
 assert.equal(sourcingSearch(current()).query,'抽拉水龙头');
 assert.equal(images.length,0);
 const m=current().flow.nodes.find(n=>n.marketBrief).marketBrief;
 assert.equal(m.review.status,'overruled');
 assert.equal(m.design.status,'adopted');
 assert.equal(m.query,'抽拉水龙头');
 assert(current().messages.some(row=>row.text.includes('柜体下方回收空间')&&row.card!=='flow-activity'));
 await p.action(id,{kind:'browserOffers',expectedVersion:1,...sourcingSearch(current()),
  rows:faucetOffers.map((o,i)=>({...o,repurchase:[99,12,65][i]}))});
 for(let i=0;i<25&&current().stage!=='review';i++){await p.pump();await p.images.pump();}
 const g=current(),f=g.flow;
 const debug=JSON.stringify([requests,f.status,f.nodes.map(n=>[n.capability,n.status,n.error]),pick().offerReview]);
 assert.equal(pick().offerReview?.status,'adopted',debug);
 assert.equal(pick().selection.sku,'303',debug);
 assert.equal(goalSelection(g).rows[0].sku,'303');
 assert.equal(sourcingReport(g).selection.sku,'303');
 assert.deepEqual(images.map(([name])=>name),['gpt-image-2.6-sunburst','gpt-image-2.6-sunburst'],debug);
 for(const n of f.nodes.filter(n=>n.capability.startsWith('image.'))){
  assert.equal(n.preparation.candidate.sku,'303');
  assert.match(n.preparation.visualDirection,/结构细节/);
 }
 assert.match(JSON.stringify(images),/结构细节/);
 assert(f.modelCalls.every(c=>c.model==='gpt-6.3-astra'));
 assert(f.modelCalls.some(c=>c.phase==='复核 1688 实际报价'&&c.status==='returned'));
 assert(g.messages.some(row=>row.card!=='flow-activity'&&row.text.includes('53 个百分点')&&row.text.includes('多 ¥10.00')));
 assert.equal(g.stage,'review',debug);
 const md=decisionMarkdown(g,{serverVersion:supervisorVersion});
 assert.match(md,/模型建议方向 · 恒温水龙头 · m2/);
 assert.match(md,/模型建议「恒温水龙头」，经同来源同期比较后改查「抽拉水龙头」/);
 assert(g.messages.some(row=>row.card!=='flow-activity'&&row.text.includes('改查「抽拉水龙头」')));
 assert.match(md,/初筛 SKU · 302 · 复核 SKU · 303/);
 assert.match(md,/复核 1688 实际报价/);
 assert.doesNotMatch(JSON.stringify(g)+md,/do-not-export-this|not-a-public-decision/);
 const restored=await createPlatform(dir);
 const saved=restored.goals().find(g=>g.id===id);
 assert.equal(goalSelection(saved).winner.sku,'303');
 assert.equal(saved.flow.nodes.find(n=>n.offerReview).offerReview.status,'adopted');
});

test('in-progress exports show the question and attempted sources, without prematurely authorizing supplier search',async t=>{
 const audit=[];
 const {p}=await marketWorkspace(t,{
  design:()=>({options:[{query:'抽拉水龙头',risk:'柜体高度受限'},{query:'恒温水龙头',risk:'接口可能不兼容'}],test:'按相同渠道同期销量复核'}),
  observe:url=>{
   const live=p.goals().find(g=>g.id===id);
   audit.push({progress:liveStudy(live),md:decisionMarkdown(live,{serverVersion:supervisorVersion}),search:sourcingSearch(live)});
   return {text:url.includes('dmp.')?'近30天 抽拉水龙头 销量 120 件':'竞店 抽拉水龙头 售价 89 元'};
  },
  review:()=>({}),options:{offerSearch:async()=>faucetOffers}
 });
 const {id}=await p.create({executionMode:'flow',requestId:'study-progress',text:faucetGoal});
 for(let i=0;i<5&&!audit.length;i++)await p.pump();
 assert.equal(audit.length,2);
 assert(audit.every(entry=>entry.search===null&&entry.md.includes('柜体高度受限')&&entry.md.includes('尚未完成调查')));
 assert.equal(audit[0].progress.attempts.length,0);
 assert.equal(audit[1].progress.attempts.length,1);
 assert.match(audit[1].md,/达摩盘 · 取得相关记录/);
 const done=p.goals().find(g=>g.id===id);
 assert.equal(liveStudy(done),undefined);
 assert.doesNotMatch(decisionMarkdown(done,{serverVersion:supervisorVersion}),/尚未完成调查/);
});

test('open seasonal requests choose an evidenced category before the supplier search instead of using the season as a keyword',async t=>{
 const queries=[];
 let mugVolume=40;
 const {p}=await marketWorkspace(t,{
  snapshot:url=>url.includes('dmp.')?'近30天 保温杯 销量 '+mugVolume+' 件\n近30天 羊毛袜 销量 100 件\n近7天 其他 销量 12345 件':
   '竞店 保温杯 售价 79 元\n竞店 羊毛袜 售价 29 元',
  options:{offerSearch:async term=>{
   queries.push(term);
   return [411,412].map((sku,i)=>({title:term+' '+i,sku:String(sku),price:14+i,url:'https://detail.1688.com/offer/'+sku+'.html'}));
  }}
 });
 for(const [i,expected] of ['羊毛袜','保温杯'].entries()){
  mugVolume=i?200:40;
  const text='在1688帮我选一些这个季节适合卖的产品，卖什么我也没想好';
  const {id}=await p.create({executionMode:'flow',requestId:'season-'+i,text});
  const goal=()=>p.goals().find(g=>g.id===id);
  assert.equal(sourcingSearch(goal()),null);
  for(let j=0;j<18&&goal().stage!=='review';j++)await p.pump();
  const g=goal();
  assert.equal(g.flow.plan?.contract?.criteria?.openCategory,true,g.flow.question);
  assert.equal(g.flow.nodes.find(n=>n.marketBrief)?.marketBrief.query,expected);
  assert.equal(sourcingSearch(g)?.query,expected);
  assert.equal(queries[i],expected);
  assert.equal(g.stage,'review',JSON.stringify(g.flow.nodes.map(n=>n.error)));
  assert(sourcingReport(g).selection.title.startsWith(expected));
  assert(g.messages.some(m=>m.text.includes('优先查「'+expected+'」')));
 }
 assert.deepEqual(queries,['羊毛袜','保温杯']);
});

const delegatedRequest='帮我看看最近有什么适合卖的，卖什么我还没想好，在1688上选品，选完帮我出主图和商品详情页的图片';
test('a failed design with no direction stays at analysis, records the cause and never opens a generic sourcing search',async t=>{
 const seen=[];
 const {p}=await setup(t,{market:{design:()=>({})},options:{
  skillIndexRead:async()=>null,webPageRead:async()=>null,modelCall:async(model,messages,tools,options)=>{
   if(messages.length===1)return {message:{content:'connected'}};
   seen.push(options.purpose);
   throw Object.assign(new Error('not-for-the-workbench'),{name:'TimeoutError',transport:{
    protocol:'chat_completions',stage:'headers',timeoutMs:30000,elapsedMs:30062,failureCode:'timeout',unsafe:'not-for-the-workbench'
   }});
  },offerSearch:async term=>{seen.push(term);return [];},imageCall:async()=>seen.push('image')
 }});
 const {id}=await p.create({executionMode:'flow',requestId:'supervisor-timeout-30',text:delegatedRequest});
 for(let i=0;i<12;i++)await p.pump();
 const goal=p.goals().find(g=>g.id===id);
 assert.deepEqual(seen,['supervisor','supervisor']);
 assert.equal(goal.flow.status,'blocked');
 const node=goal.flow.nodes.find(n=>n.marketBrief);
 assert.equal(node.status,'needs_input');
 assert.match(node.missing.join(' '),/请求超时.*总控联调/);
 assert.equal(sourcingSearch(goal),null);
 const md=decisionMarkdown(goal,{serverVersion:supervisorVersion});
 assert.match(md,/等待响应头.*时限 30 秒/);
 assert.doesNotMatch(md+JSON.stringify(goal),/not-for-the-workbench/);
});
test('41f1c1c4 replay: a permanent analysis rejection stops repeated calls and forbids a made-up product, search and images',async t=>{
 const seen=[];
 let recovered=false;
 const {p}=await setup(t,{market:{design:()=>({})},options:{
  skillIndexRead:async()=>null,webPageRead:async()=>null,modelCall:async(model,messages)=>{
   if(messages.length===1)return {message:{content:'connected'}};
   seen.push(model.model);
   if(recovered){
    const plan={strategy:'sample',reason:'先低成本测试一个易展示的清洁用品。',test:'拿样测试去毛效果。',
     preferred:'静电除毛刷',options:[{query:'静电除毛刷',reason:'沙发清洁效果便于展示。',risk:'在细软面料上可能留下刮痕。'}]};
    return {message:{content:JSON.stringify(JSON.parse(messages[1].content).phase==='sourcing_study_design'?plan:{})}};
   }
   throw Object.assign(new Error('模型服务 HTTP 400 provider echo not-for-the-workbench'),{
    modelFailure:{httpStatus:400,code:'invalid_request_error',param:'model',message:'not-for-the-workbench'}});
  },offerSearch:async term=>{seen.push(term);return [];},imageCall:async()=>seen.push('image')
 }});
 const {id}=await p.create({executionMode:'flow',requestId:'fail-41f1c1c4',text:delegatedRequest});
 for(let i=0;i<12;i++)await p.pump();
 const goal=p.goals().find(g=>g.id===id);
 const md=decisionMarkdown(goal,{serverVersion:supervisorVersion});
 assert.deepEqual(seen,['gpt-6.3-astra']);
 assert.equal(goal.flow.modelCalls.length,1);
 assert.equal(goal.flow.modelIssue?.failure,'HTTP 400 · invalid_request_error · model');
 assert.equal(goal.flow.nodes.find(n=>n.marketBrief)?.status,'needs_input',md);
 assert.equal(sourcingSearch(goal),null);
 assert.equal(goal.flow.status,'blocked');
 assert.match(md,/HTTP 400/);
 assert.match(md,/重新测试/);
 assert.doesNotMatch(md+JSON.stringify(goal),/not-for-the-workbench|完出主图|亚马逊电商产品主图视频拍摄/);
 recovered=true;
 await p.action(id,{kind:'retry',nodeId:goal.flow.nodes.find(n=>n.marketBrief).id,expectedVersion:goal.version});
 for(let i=0;i<8&&!seen.includes('静电除毛刷');i++)await p.pump();
 const current=p.goals().find(g=>g.id===id);
 assert.equal(current.flow.modelIssue,undefined);
 assert.equal(current.flow.modelCalls.filter(c=>c.status==='failed').length,1);
 assert.equal(current.flow.nodes.find(n=>n.marketBrief)?.marketBrief.query,'静电除毛刷');
 assert.equal(sourcingSearch(current)?.query,'静电除毛刷');
 assert(!seen.includes('image'));
});

test('41f1c1c4 replay: a model trial drives the actual SKU and both images without consulting unrelated registered websites',async t=>{
 const queries=[],pictures=[],reviews=[];
 const query='便携去毛球刷';
 const rows=[...Array.from({length:40},(_,i)=>({sku:String(800+i),title:'亚马逊电商产品主图视频拍摄 宣传片独立站video短视频制作',price:1})),
  {sku:'901',title:query+' 短柄',price:10,repurchase:5},{sku:'902',title:query+' 长柄',price:12,repurchase:45}]
  .map(row=>({...row,terms:'元/件',url:'https://detail.1688.com/offer/'+row.sku+'.html'}));
 const {p,calls}=await marketWorkspace(t,{
  design:()=>({strategy:'sample',preferred:query,feature:'长柄',reason:'先试不需要安装、又能直接展示效果的小物件，优先长柄以便握持。',
   test:'拿样在毛衣袖口试刷，勾丝就改款。',
   options:[{query,reason:'通勤时可随手打理毛衣袖口。',risk:'某些面料可能勾丝。'},
    {query:'桌面理线槽',reason:'桌面安装前后对比直观。',risk:'可能不适配桌面厚度。'}],checks:[]}),
  offers:input=>{reviews.push(input);return {sku:'902',against:'901',metric:'feature',values:['长柄','短柄'],focus:'context'};},
  options:{offerSearch:async term=>{queries.push(term);return rows;},
   webPageRead:async url=>{queries.push(url);return null;},
   offerDetail:async sku=>({sku,photo:'https://cbu01.alicdn.com/img/ibank/'+sku+'.jpg',facts:['材质：塑料']}),
   selectImageSkill:async()=>({name:'使用场景',guidance:'真实光照'}),photoDownload:async()=>referencePng,
   imageCall:async(config,input)=>{
    pictures.push(config.model);
    return {base64:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/S1sAAAAASUVORK5CYII=',width:1,height:1};
   }
  }});
 calls.length=0;
 const key='IMAGE_SECRET_TRIAL',old=process.env[key];process.env[key]='test-only';
 t.after(()=>{if(old===undefined)delete process.env[key];else process.env[key]=old;});
 for(const model of ['gpt-image-2.6-flare','gpt-image-2.6-sunburst']){
  await p.images.saveModel(null,{provider:'openai',model,enabled:true,endpoint:'https://api.openai.com/v1',secretEnv:key});
 }
 const {id}=await p.create({executionMode:'flow',requestId:'pass-41f1c1c4',text:delegatedRequest});
 const current=()=>p.goals().find(g=>g.id===id);
 for(let i=0;i<24&&current().stage!=='review';i++){await p.pump();await p.images.pump();}
 const g=current();
 const debug=JSON.stringify([queries,g.flow.status,g.flow.nodes.map(n=>[n.capability,n.status,n.error])]);
 assert.deepEqual(calls,[]);
 assert.deepEqual(queries,[query],debug);
 assert.deepEqual(reviews[0]?.candidates.map(r=>r.sku),['901','902'],debug);
 assert.equal(reviews[0].marketQuery,query);
 assert.match(reviews[0].test,/袖口/);
 assert.equal(reviews[0].trialFeature,'长柄');
 assert.match(reviews[0].trial.risk,/勾丝/);
 assert.match(sourcingReport(g).text,/试样取舍.*长柄.*短柄/);
 assert.equal(goalSelection(g).winner.sku,'902',debug);
 assert.deepEqual(pictures,['gpt-image-2.6-sunburst','gpt-image-2.6-sunburst'],debug);
 for(const node of g.flow.nodes.filter(n=>n.imageModel))assert.equal(node.preparation.candidate.sku,'902');
 assert.equal(g.stage,'review',debug);
 const visible=g.messages.filter(m=>m.card!=='flow-activity').map(m=>m.text).join('\n');
 assert.match(visible,/通勤时/);
 assert.match(visible,/勾丝/);
 assert.match(visible,/未证实/);
 assert.doesNotMatch(visible,/完出主图|亚马逊电商产品主图视频拍摄|未登记网站/);
 const md=decisionMarkdown(g,{serverVersion:supervisorVersion});
 assert.match(md,/桌面理线槽/);
 assert.match(md,/试查假设/);
 assert.match(md,/原品类 · 由总控提出方向/);
 assert.match(md,/复核 SKU · 902/);
});

test('undecided product uses a corrected proposal and exposes the field in discussion and export without the rejected text',async t=>{
 const requests=[],queries=[];
 const {p}=await setup(t,{market:{design:ctx=>{
  requests.push(ctx);
  return {strategy:'sample',reason:'适合小批量试卖。',test:ctx.correction?'先拿2件试样，若退货率超过5%就停。':'下载 private-design-data',
   options:[{query:'静电除毛刷',reason:'演示清理效果。',risk:'面料可能损伤。'}]};
 }},options:{
  webPageRead:async()=>null,skillIndexRead:async()=>null,offerSearch:async term=>{queries.push(term);return [];}
 }});
 const {id}=await p.create({executionMode:'flow',requestId:'study-corrected',text:delegatedRequest});
 for(let i=0;i<10&&!queries.length;i++)await p.pump();
 const goal=p.goals().find(g=>g.id===id);
 const md=decisionMarkdown(goal,{serverVersion:supervisorVersion});
 assert.equal(requests.length,2);
 assert.match(requests[1].correction,/test .*操作指令/);
 assert.deepEqual(queries,['静电除毛刷']);
 assert.equal(sourcingSearch(goal)?.query,'静电除毛刷');
 assert.deepEqual(goal.flow.modelCalls.filter(c=>c.phase.includes('调查与备选方案')).map(c=>c.phase),
  ['设计调查与备选方案','修正调查与备选方案']);
 assert.match(goal.messages.map(m=>m.text).join('\n'),/已修正首轮方案.*test/);
 assert.match(md,/首轮未采纳原因.*test/);
 assert.match(md,/先拿2件/);
 assert.doesNotMatch(md+JSON.stringify(goal)+JSON.stringify(requests),/private-design-data/);
});

test('an automatic browser task sends only the page judgments to Terra',async t=>{
 const {p,dispatched}=await setup(t,{autoRoute:true});
 const goal=await p.create({executionMode:'flow',text:'浏览器采集后做市场趋势分析',requestId:'browser-route-auto'});
 for(let i=0;i<8;i++)await p.pump();
 const g=p.goals().find(item=>item.id===goal.id);
 assert.equal(g.stage,'review',JSON.stringify(dispatched));
 assert.equal(dispatched.filter(([phase])=>phase==='browser_decision').length,2);
 for(const [phase,model] of dispatched)assert.equal(model,phase==='browser_decision'?'gpt-6.1-terra':'gpt-6.3-astra',phase);
 assert.equal(g.flow.modelCalls.filter(c=>c.need==='page'&&c.model==='gpt-6.1-terra').length,2);
});

test('网页模型优先级实际生效，取证途中调整只影响下一轮，保留调用记录和手动设置',async t=>{
 const page=['gpt-6.3-astra','gpt-6.1-terra','gpt-6.2-sol','gpt-6.2-astra'];
 let changed=false;
 const {p,dir}=await setup(t,{autoRoute:true,afterSnapshot:async()=>{
  if(changed)return;
  changed=true;
  await p.flows.saveSettings({revision:p.flows.view().settings.revision,modelOrder:{page}});
 }});
 const run=async requestId=>{
  const goal=await p.create({executionMode:'flow',text:'浏览器采集后做市场趋势分析',requestId});
  for(let i=0;i<8;i++)await p.pump();
  const g=p.goals().find(item=>item.id===goal.id);
  assert.equal(g.stage,'review');
  const calls=g.flow.modelCalls.filter(c=>c.need==='page');
  assert.equal(calls.length,2);
  assert.ok(calls.every(c=>c.model===c.plannedModel&&!c.fallbackReason));
  return calls.map(c=>c.model);
 };
 assert.deepEqual(await run('auto-in-progress'),Array(2).fill('gpt-6.1-terra'));
 assert.deepEqual(await run('auto-after-change'),Array(2).fill('gpt-6.3-astra'));
 const view=p.flows.view();
 assert.equal(view.modelRoutes.vision.model,'gpt-6.1-terra');
 assert.equal(view.modelRoutes.page.model,page[0]);
 await p.close();
 const next=await createPlatform(dir);
 t.after(()=>next.close());
 assert.deepEqual(next.flows.view().settings.modelOrder,{page});
 assert.equal(next.flows.view().modelRoutes.page.model,page[0]);
 const {modelOrder,...other}=next.flows.view().settings;
 await next.flows.saveSettings({...other,modelId:view.modelRoutes.vision.id});
 assert.equal(next.flows.view().modelRoutes.page.source,'workspace');
 assert.equal(next.flows.view().modelRoutes.page.model,'gpt-6.1-terra');
 assert.deepEqual(next.flows.view().settings.modelOrder,{page});
});
