import test from 'node:test';
import assert from 'node:assert/strict';
import {selectionOwnerId} from '../public/employee-categories.js';
import {recoverableReportStep} from '../public/deliberation.js';
import {flowDefaults} from '../src/taskflows/catalog.js';
import {createTaskflowManager} from '../src/taskflows/manager.js';
import {proposeSelection,bindOpenProductReports} from '../src/taskflows/selection-dispatch.js';
import {reportRoles} from '../src/workforce/report-routing.js';
import {sinkScopeFor} from '../src/workforce/selection-subject.js';
import {createSelectionGuide} from '../src/workforce/selection-guide.js';

const text='分析一下，近期有哪些产品方向值得打样啊';
const scope={id:'test',bindingRevision:1,employeeBindings:[selectionOwnerId]};
const sites=reportRoles.map(({site,name,domain})=>({id:'agent-browser-'+site,name,endpoint:'https://'+domain+'/',
 revision:1,scope:'website.read',executorId:'agent-browser-'+site,executorRevision:1,supervised:true,monitored:true,ready:true}));
const skills=[{id:'analysis.market_trend',question:'哪些新品值得打样'}];
const questions=['按菜单逐个查看卫浴五金子类的宝贝热销新品，优先花洒。','独立核实厨房水槽单品所在实际类目，在商品市场排行按页面实际价格分档逐页查看交易总量或交易增速。排除套餐、配件及无法确认是单品的低价引流配置后，哪些商品有交易依据？','在上新监控逐家核实已监控店铺近三天上新商品。'];
const research={outcome:'recommend',evidenceStandard:'strict',decision:'哪些方向值得打样',hypothesis:'新品有早期成交',
 counterexample:'未成交也可能有曝光',finishWhen:'核对上架天数与成交口径',sources:questions.map((question,i)=>({
  id:sites[i].id,question,why:'核对原始表现',signals:['商品名称','交易总量'],subject:'product',
  enoughWhen:i?'确认商品标识和统计口径。':'类目切换失败时仅回退至已确认的水槽单品或套餐。'}))};
async function setup(inputResearch=research){
 const goal={text,messages:[],flow:{model:{id:'model',revision:1},policy:{...flowDefaults(),autoPublish:false}}};
 const plan=await proposeSelection(goal,{scope,sites,data:{},modelCall:async(_,messages)=>{
  const {phase}=JSON.parse(messages[1].content);
  const answer=phase==='selection_dispatch'?{domain:'selection',fit:'high',reason:'核对新品',skills,
   assignment:{mode:'lead',employeeId:selectionOwnerId,goal:'评估近期新品',completionCriteria:'核实依据和反例'}}:
   {skills,reason:'用三站原始记录核实新品表现',research:inputResearch};
  return {message:{content:JSON.stringify(answer)}};
 }});
 return {goal,plan};
}
function oldPlan(plan){
 const process=plan.dispatch.muyajuProcess;
 delete process.kitchenSinks;
 delete process.research.sweep;
 for(const s of process.research.sources){delete s.sweep;delete s.category;delete s.fallbackCategory;}
 return process;
}

test('开放选品的严格方案保留逐站核对和原始证据标准，水槽单品按实际榜单继续翻页',async()=>{
 const {plan}=await setup(),p=plan.dispatch.muyajuProcess;
 assert.equal(plan.dispatch.employeeId,selectionOwnerId);
 assert.equal(p.research.evidenceStandard,'strict');
 assert.equal(p.qualitative,undefined);
 assert.deepEqual(p.research.sources.map(s=>s.question),questions);
 assert.equal(p.research.sweep,true);
 assert.equal(p.research.sources.length,3);
 assert.ok(p.research.sources.every(s=>s.sweep));
 assert.equal(sinkScopeFor(p,sites[0].id),'水槽');
 assert.equal(sinkScopeFor(p,sites[1].id),'水槽单品');
 assert.equal(sinkScopeFor(p,sites[2].id),'');
 const guide=createSelectionGuide('sycm',p,p.research.sources[1],text);
 const page={section:['市场排行','分析类目 · 水槽单品','商品','交易总量','价格带 · 不限','第1页','共2页'],
  controls:[{ref:'next',label:'下一页',actions:['click']},{ref:'growth',label:'交易增速',actions:['click']}],scroll:{report:true,more:true,position:0},
  tables:[[['排名','商品','店铺','支付买家数'],['1','不锈钢厨房大单槽','厨卫店','10~50']]]};
 assert.equal(guide.inspect(page)?.label,'下一页',guide.gap());
 assert.equal(page.tables.length,1);
 const growth=createSelectionGuide('sycm',p,p.research.sources[1],text+'，只看交易增速');
 assert.equal(growth.inspect(page)?.label,'交易增速');
});

test('严格计划恢复仅限原岗位、对应站点和开放品类，不允许模型问题突破用户范围',async()=>{
 const {goal,plan}=await setup();
 oldPlan(plan);
 for(const patch of [{text:text+'，只看卫浴五金'},{text:text+'，不要水槽'},{text:text+'，只用附件'},
  {attachments:[{}]},{references:[{}]},{text:'核实花洒销量，值得打样吗'}])
  assert.equal(bindOpenProductReports({...goal,...patch},plan.dispatch,sites),false);
 for(const patch of [{revision:2},{monitored:false},{loginRequired:true},{custom:true}])
  assert.equal(bindOpenProductReports(goal,plan.dispatch,[{...sites[0],...patch},...sites.slice(1)]),false);
 assert.equal(bindOpenProductReports(goal,{...plan.dispatch,employeeId:null},sites),false);
 assert.equal(plan.dispatch.muyajuProcess.kitchenSinks,undefined);
 const sycm=plan.dispatch.muyajuProcess.research.sources[1];
 sycm.subject='keyword';
 assert.equal(bindOpenProductReports(goal,plan.dispatch,sites),true);
 assert.equal(sinkScopeFor(plan.dispatch.muyajuProcess,sycm.id),'');
});

test('0.57.9 原任务零行重试恢复三站操作，不改来源和任务版本，不重新分配已有取证的任务',async()=>{
 for(const saved of ['', 'saved','resumed','rows','missing']){
  const {plan}=await setup(),p=oldPlan(plan);
  const reportGaps=sites.slice(0,3).map(s=>s.name+' 未读到匹配的报表数据行。');
  const node={id:'gather',capability:'browser.investigate',status:'needs_input',runId:'old',failureKind:'missing_input',dependsOn:[],
   error:reportGaps.join(' '),reportGaps,reportRetryable:true,reportResearch:{runId:'old',sites:reportGaps.map(()=>({status:'gap',rows:0}))},
   ...(saved==='saved'?{reportSaved:['达摩盘']}:{})};
  if(saved==='resumed')node.reportResearch.sites[1].resumed=true;
  if(saved==='rows')node.reportResearch.sites[1].rows=1;
  if(saved==='missing')node.reportResearch.sites.pop();
  const g={id:'test',mode:'flow',version:1,stage:'draft',messages:[],artifacts:[],audit:[],text,assignedEmployeeId:selectionOwnerId,
   flow:{version:1,supervisorVersion:'0.57.9',plan,status:'blocked',nodes:[node],policy:{guidedReports:true,watchReportProgress:true}}};
  const manager=createTaskflowManager({workspace:()=>scope,getData:()=>({runs:[]}),browserSites:()=>sites,event:()=>{}});
  assert.equal(recoverableReportStep(g,node),'recheck');
  await manager.action({},g,{kind:'retry',nodeId:'gather',expectedVersion:1});
  assert.equal(g.version,1);
  assert.equal(node.reportResumeRunId,'old');
  assert.equal(p.research.sweep,saved?undefined:true);
  assert.equal(p.research.sources.length,3);
 }
});

test('开放选品不依赖规划模型写出兜底词，但达摩盘指定排除的类目仍跳过',async()=>{
 for(const [constraint,expected] of [['核实商品标识与成交件数。','水槽'],['仅查卫浴五金。',''],['排除厨房水槽套餐。','']]){
  const {goal,plan}=await setup(),process=oldPlan(plan);
  const mission=process.research.sources[0];
  mission.enoughWhen=constraint;
  assert.equal(bindOpenProductReports(goal,plan.dispatch,sites),true);
  assert.equal(sinkScopeFor(process,mission.id),expected);
  assert.equal(mission.enoughWhen,constraint);
 }
});

test('严格计划区分生意参谋的水槽单品榜和不采用的商品、指标，保留原行并翻页',async()=>{
 for(const question of [
  '在市场排行按卫浴五金子类及厨房水槽单品分别核对交易总量或交易增速。水槽单品排除套餐。',
  '查水槽单品交易总量，不看套餐和配件。',
  '在市场排名核对水槽单品的支付买家数，不看厨房水槽套餐。',
  '查水槽单品的商品榜，不用访客数代替支付买家数。',
  '查看水槽单品商品排行，不查搜索词排行。'
 ]){
  const input=structuredClone(research);
  input.sources[0].question='先核对水槽套餐或单品的宝贝热销新品，再查卫浴五金各子类，优先花洒。';
  input.sources[1].question=question;
  const {plan}=await setup(input),p=plan.dispatch.muyajuProcess;
  assert.equal(sinkScopeFor(p,sites[0].id),'水槽');
  assert.equal(sinkScopeFor(p,sites[1].id),'水槽单品',question);
  assert.deepEqual(p.research.sources.map(s=>s.question),input.sources.map(s=>s.question));
  const guide=createSelectionGuide('sycm',p,p.research.sources[1],text);
  const page={section:['市场排行','分析类目 · 水槽单品','商品','交易总量','价格带 · 不限','第1页','共2页'],
   controls:[{ref:'next',label:'下一页',actions:['click']}],scroll:{report:true,more:true,position:0},
   tables:[[['排名','商品','店铺','支付买家数'],['1','不锈钢厨房大单槽','厨卫店','10~50']]]};
  assert.equal(guide.inspect(page)?.label,'下一页',question+' '+guide.gap());
  assert.equal(page.tables[0][1][page.tables[0][0].indexOf('支付买家数')],'10~50');
 }
});

test('严格计划不把否定句或只查搜索词当成商品任务，保留各站单独的范围限制',async()=>{
 for(const [index,question,enoughWhen] of [
  [1,'水槽单品交易总量，不看市场排行。'],
  [1,'核对市场排名，但不查「水槽单品」。'],
  [1,'核对市场排名，排除厨房水槽单品。'],
  [1,'核对水槽单品市场排行。','不读取水槽单品。'],
  [1,'只查水槽单品搜索词排行，核对交易总量。'],
  [1,'按市场排行核对花洒。举例「水槽单品」仅是参考。'],
  [0,'核对卫浴五金，不查热销新品。'],
  [0,'核实热销新品，仅读取卫浴五金。'],
  [0,'在卫浴五金查热销新品。','不要打开厨房类目。']
 ]){
  const {goal,plan}=await setup(),p=oldPlan(plan);
  const mission=p.research.sources[index];
  mission.question=question;
  if(enoughWhen)mission.enoughWhen=enoughWhen;
  assert.equal(bindOpenProductReports(goal,plan.dispatch,sites),true);
  assert.equal(sinkScopeFor(p,mission.id),'',question);
  assert.ok(sinkScopeFor(p,sites[1-index].id));
 }
});
