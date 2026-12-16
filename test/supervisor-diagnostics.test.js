import {test} from 'node:test';
import assert from 'node:assert/strict';
import {decisionMarkdown,analysisStatus,supervisorVersion} from '../public/deliberation.js';
import {analysisRoute} from '../src/workforce/model.js';
import {reviewOffers,visualDirection,summarizeOffers} from '../src/taskflows/offer-review.js';
import {decisionOrder,sourcingIntent,verifiedOfferChoice} from '../public/sourcing.js';
import {proposeFlow,validateFlow} from '../src/taskflows/planner.js';
import {flowDefaults} from '../src/taskflows/catalog.js';

const model='gpt-6.3-astra';
const serverVersion=supervisorVersion;
const brief='在1688搜寻合适的水龙头产品，并生成商品主图和商品详情页图片';
const fresh=()=>({id:'current',version:1,stage:'draft',text:brief,artifacts:[],flow:{
 supervisorVersion,modelCalls:[],analysisRoute:{source:'auto',model},status:'running',plan:{planner:'rules'},nodes:[],calls:3
}});

test('a selected model, a transport response and a usable plan are distinct in both current and legacy diagnostics',async()=>{
 const g=fresh(),f=g.flow;
 assert.match(analysisStatus(g,serverVersion).count,/暂无分析模型调用/);
 assert.match(analysisStatus(g,serverVersion).outcome,/未调用规划模型/);
 assert.match(analysisStatus(g,'old-build').versionNote,/重启/);
 f.modelCalls.push({model,status:'returned',phase:'目标分析与规划',startedAt:'2026-12-13T10:00:00Z',finishedAt:'2026-12-13T10:00:01.560Z'});
 for(const [content,expected] of [['wont-parse','可解析的计划'],['{}','缺少可执行步骤']]){
  const plan=await proposeFlow({text:brief},flowDefaults(),{id:'analyst',model},async()=>({message:{content}}));
  assert.equal(plan.planner,'rules');f.plan=plan;
  const status=analysisStatus(g,serverVersion);
  assert.match(status.outcome,/回退/);
  assert(status.reason.includes(expected),JSON.stringify(status));
  const md=decisionMarkdown(g,{serverVersion});
  assert.match(md,/1 次请求，1 次返回/);
  assert.match(md,/1560 ms/);assert(md.includes(expected));assert(!md.includes(content));
 }
 f.modelCalls[0].status='failed';f.modelCalls[0].failure='HTTP 503';
 assert.match(analysisStatus(g,serverVersion).reason,/HTTP 503/);
 f.modelCalls=[];delete f.supervisorVersion;delete f.analysisRoute;
 assert.equal(analysisStatus(g,serverVersion).legacy,true);
 const legacy=decisionMarkdown(g,{serverVersion});
 assert.match(legacy,/旧版规划/);assert.match(legacy,/调用情况未知/);
 assert.doesNotMatch(legacy,/已采用模型计划|0 次请求/);
});

test('failed planning shows returned requests separately from the frozen execution budget',()=>{
 const g=fresh(),f=g.flow;
 Object.assign(f,{status:'planning_failed',plan:null,supervisorVersion:'0.55.2',calls:0,policy:flowDefaults(),
  error:'步骤需包含目标、方法、验收要求及不重复的依赖',
  modelCalls:[1,2].map(()=>({model,phase:'目标分析与规划',status:'returned',httpStatus:200}))});
 const md=decisionMarkdown(g,{serverVersion});
 assert.match(md,/执行预算 · 0 · 上限 · 24/);
 assert.match(md,/并行上限 3 · 步骤上限 14/);
 assert.match(md,/报表监控，本轮尚未启用/);
 assert.match(md,/2 次请求，2 次返回/);
 assert.match(md,/尚未进入步骤执行.*执行预算尚未扣减/);
 assert.match(md,/步骤需包含目标.*未指明具体步骤和字段/);
 assert.doesNotMatch(md,/沿用原任务的步骤/);
});

test('diagnostics distinguish active progress monitoring from a preference or a fixed budget',()=>{
 const g=fresh();
 g.flow.policy={...flowDefaults(),monitorReports:true,watchReportProgress:true};
 delete g.flow.policy.maxCalls;
 let md=decisionMarkdown(g,{serverVersion});
 assert.match(md,/执行预算 · 3 · 按数据进展监控，无固定次数/);
 assert.match(md,/报表进展监控已生效/);
 g.flow.policy={...flowDefaults(),monitorReports:false,maxCalls:40};
 md=decisionMarkdown(g,{serverVersion});
 assert.match(md,/执行预算 · 3 · 上限 · 40/);
 assert.match(md,/未勾选报表监控/);
 assert.doesNotMatch(md,/报表进展监控已生效/);
});

test('planning diagnostics show validated field errors and never copy arbitrary error text',()=>{
 const g=fresh(),f=g.flow;
 Object.assign(f,{status:'planning_failed',plan:null,calls:0,policy:flowDefaults()});
 const node={id:'final',title:'核验',objective:'验证',acceptance:'逐条确认',capability:'result.compile',dependsOn:[]};
 for(const [change,expected] of [
  [{objective:'密'.repeat(1201)},'第 1 步的目标超过 1200 字（当前 1201 字）'],
  [{dependsOn:['fixture-leak']},'第 1 步的依赖指向不存在的步骤'],
  [{dependsOn:['final']},'第 1 步的依赖形成闭环（循环依赖）']
 ]){
  assert.throws(()=>validateFlow({name:'检查',rationale:'检验来源',nodes:[{...node,...change}]}),error=>{
   f.error=error.message;return true;
  });
  assert.equal(analysisStatus(g,serverVersion).reason,expected);
  const md=decisionMarkdown(g,{serverVersion});
  assert.ok(md.includes(expected));assert.doesNotMatch(md,/密密密|fixture-leak/);
 }
 f.error='第 1 步的目标不能为空\nfixture-leak';
 assert.doesNotMatch(decisionMarkdown(g,{serverVersion}),/fixture-leak|已发出模型请求/);
});

test('diagnostics distinguish unavailable, disabled, missing key, failed test and explicitly disabled planning',()=>{
 const config={id:'demo',provider:'api',model,revision:1,secretEnv:'MODEL_SECRET_SUPERVISOR_TEST'};
 const name=config.secretEnv,old=process.env[name];
 try{
  delete process.env[name];
  assert.match(analysisRoute({models:[]}).reason,/未配置/);
  assert.match(analysisRoute({models:[{...config,enabled:false}]}).reason,/停用/);
  assert.match(analysisRoute({models:[config]}).reason,/密钥未加载/);
  process.env[name]='nofield';
  assert.match(analysisRoute({models:[config]}).reason,/尚未通过/);
  config.lastTest={status:'failed',revision:1};
  assert.match(analysisRoute({models:[config]}).reason,/测试失败/);
  config.lastTest.status='succeeded';
  assert.equal(analysisRoute({models:[config]}).id,'demo');
  assert.equal(analysisRoute({models:[config],flowSettings:{routing:'rules'}}).source,'rules');
 }finally{if(old===undefined)delete process.env[name];else process.env[name]=old;}
});

test('local Markdown is an allowlist of verifiable current decisions, not a raw conversation, credentials or traces',()=>{
 const g=fresh(),f=g.flow;
 const unsafe='fixture-leak';
 const secret='MODEL_SECRET_PRIMARY='+unsafe;
 g.text=brief+'，'+secret+'，cookie: sid='+unsafe+'; other=xyz，密码是'+unsafe+'，Authorization: Bearer '+unsafe+'，客户 13800138000，姓名 user@example.com，accessToken='+unsafe+'，clientSecret='+unsafe+'，X-API-Key='+unsafe+'，Session_ID='+unsafe+'，apiKey='+unsafe;
 g.messages=[{text:unsafe}];g.attachments=[{name:unsafe,body:unsafe}];f.history=[{nodes:[{title:unsafe}]}];
 f.plan.instructions=unsafe;
 f.modelCalls.push({model,status:'returned',phase:'复核 1688 实际报价',runId:'r123',message:{content:unsafe},raw:unsafe});
 f.nodes=[
  {title:'调查',capability:'evidence.collect',runId:'r12',error:unsafe,trace:[{input:unsafe}],marketBrief:{
   rows:[
    {id:'m1',source:'达摩盘',text:'近30天 抽拉水龙头 销量 960 件',url:'https://account:'+unsafe+'@example.org/private/'+unsafe+'?token='+unsafe+'#'+unsafe},
    {id:'m2',source:'竞店',text:'<think>'+unsafe+'</think>'},
    {id:'m3',source:'比较',text:'[![](https://tracker.example/'+unsafe+')] <script>test</script> \n# INJECT'}
   ],ids:['m1'],query:'抽拉水龙头',design:{status:'adopted',test:'核对同期间需求与竞品售价'},review:{status:'invalid'}
  }},
  {title:'采购比较',capability:'sourcing.1688',offers:[{sku:'010',price:12,title:'抽拉水龙头',url:'https://example.com/?token='+unsafe}],
   selection:{sku:'010'},offerReview:{status:'no_model',sku:'010',baseline:'010',raw:unsafe}},
  {title:'主图',capability:'image.main',preparation:{prompt:unsafe},imageJobId:'mine',imageModel:'sunburst'}
 ];
 const images={jobs:[{id:'mine',goalId:'another',model:unsafe},{goalId:g.id,id:'mine',model:'gpt-image-2.6-sunburst',status:'succeeded',prompt:unsafe}]};
 const browser={query:'抽拉水龙头',activity:[{phase:'login'},{phase:'received',count:2},{phase:unsafe}],key:unsafe};
 const md=decisionMarkdown(g,{serverVersion,images,browser});
 for(const word of ['达摩盘','960 件','m1','¥12','010','gpt-6.3-astra','gpt-image-2.6-sunburst','r123','等待登录','报价已回传','未通过核对','已采纳并核对'])
  assert(md.includes(word),word);
 assert.doesNotMatch(md,/fixture-leak|https?:|!\[|<script>|<think>|user@example|13800138000|MODEL_SECRET|^# INJECT|sid=|other=xyz/m);
});

const rows=[
 {sku:'10',title:'抽拉水龙头 A',price:13,terms:'元/件',repurchase:12},
 {sku:'20',title:'抽拉水龙头 B',price:15,terms:'元/件',repurchase:65},
 {sku:'30',title:'普通水龙头 C',price:12,terms:'元/件',repurchase:93}
];
const choice={sku:'20',against:'10',metric:'repurchase',values:[65,12]};
const criteria={...sourcingIntent(brief),marketQuery:'抽拉水龙头'};
test('a reviewed offer must beat the actual baseline on comparable facts without overriding hard conditions',()=>{
 const ranked=decisionOrder(rows,criteria,brief);
 assert.equal(ranked[0].sku,'10');
 const choose=(decision,extra={})=>decisionOrder(rows,{...criteria,...extra,offerDecision:decision},brief)[0].sku;
 assert.equal(choose(choice),'20');
 assert.equal(choose(choice,{maxUnitPrice:14}),'10');
 assert.equal(choose(choice,{priceFirst:true}),'30');
 assert.equal(choose(choice,{literalQuery:true}),'10');
 assert.equal(choose(choice,{smallTrial:true}),choose(null,{smallTrial:true}));
 for(const invalid of [{against:'20'},{against:'30'},{sku:'not-present'},{sku:'30',values:[93,12]},
  {metric:['repurchase']},{metric:'price',values:[15,13]},{metric:'__proto__'},{values:[66,12]},{values:[65,'12']},{values:[65,12,42]}])
  assert.equal(choose({...choice,...invalid}),'10',JSON.stringify(invalid));
 const changed=structuredClone(ranked);changed.find(row=>row.sku==='20').repurchase=44;
 assert.equal(verifiedOfferChoice(changed,criteria,'quote',choice),undefined);
 const other=structuredClone(rows.slice(0,2));other[1].title='厨房围裙';
 assert.equal(decisionOrder(other,{query:'水龙头',offerDecision:choice},brief)[0].sku,'10');
 const literal=sourcingIntent('在1688搜最便宜的水龙头');
 assert.equal(literal.priceFirst,true);assert.equal(literal.query,'水龙头');
});

test('the quote reviewer can fall back without spending extra budget, leaking a tool call, or changing the SKU',async()=>{
 const ranked=decisionOrder(rows,criteria,brief);
 const input={ranked,criteria};
 const ctx={model,request:brief,check(){},reserveCall:async()=>true,call:async()=>{throw Error('provider error not for user');}};
 for(const [opts,status] of [
  [{},'failed'],[{model:null},'no_model'],[{reserveCall:async()=>false},'budget'],
  [{call:async()=>({message:{tool_calls:[{}],content:JSON.stringify(choice)}})},'invalid'],
  [{call:async()=>({message:{content:'{bad json'}})},'invalid']
 ]){
  const result=await reviewOffers({...ctx,...opts},input);
  assert.equal(result.status,status);
  const summary=summarizeOffers(result,ranked,criteria,brief);
  assert.equal(summary.sku,'10');assert.doesNotMatch(summary.summary,/provider error/);
 }
 const reviewed=await reviewOffers({...ctx,call:async()=>({message:{content:JSON.stringify({...choice,focus:{toString:null}})}})},input);
 assert.equal(reviewed.status,'adopted');
 assert.equal(reviewed.focus,null);
 assert.equal(visualDirection({...reviewed,sku:'20',focus:'unknown'},'20','main'),'');
 assert.equal(visualDirection({...reviewed,sku:'20',focus:'detail'},'10','main'),'');
});

test('a purchasing preference declared before search can outweigh price only on exact contrasting listing features',async()=>{
 const products=[{sku:'10',title:'抽拉水龙头 标准款',price:19,terms:'元/件'},
  {sku:'20',title:'抽拉水龙头 可拆卸',price:21,terms:'元/件'}];
 const policy={...criteria,trialFeature:'可拆卸'};
 const feature={sku:'20',against:'10',metric:'feature',values:['可拆卸','标准款']};
 const order=(rows,extra={})=>decisionOrder(rows,{...policy,offerDecision:feature,...extra},brief);
 const chosen=order(products);
 assert.equal(chosen[0].sku,'20');
 const summary=summarizeOffers({decision:feature,baseline:'10',status:'adopted'},chosen,policy,brief);
 assert.match(summary.reason,/可拆卸.*标准款.*2.00/);
 assert.equal(order(products,{priceFirst:true})[0].sku,'10');
 assert.equal(order(products,{maxUnitPrice:20})[0].sku,'10');
 assert.equal(order(products,{trialFeature:'便携'})[0].sku,'10');
 assert.equal(order(products,{offerDecision:{...feature,values:['可拆卸','不可拆']}})[0].sku,'10');
 for(const title of ['抽拉水龙头 固定','抽拉水龙头 不支持可拆卸','抽拉水龙头 可拆卸或标准款','花洒 可拆卸']){
  assert.equal(order([products[0],{...products[1],title}])[0].sku,'10',title);
 }
});
