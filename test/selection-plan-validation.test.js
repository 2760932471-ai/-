import test from 'node:test';
import assert from 'node:assert/strict';
import {selectionOwnerId} from '../public/employee-categories.js';
import {flowDefaults} from '../src/taskflows/catalog.js';
import {proposeFlow,validateFlow} from '../src/taskflows/planner.js';
import {proposeSelection,requestsOnlineFeedback} from '../src/taskflows/selection-dispatch.js';
import {describeResearch} from '../src/workforce/research-plan.js';
import {reportRoles} from '../src/workforce/report-routing.js';

const model={id:'model',revision:1};
const reply=value=>({message:{content:JSON.stringify(value)}});
const sites=reportRoles.map(({site,name,question})=>({id:'agent-browser-'+site,name,description:question,
 endpoint:'https://'+site+'.example.invalid/',revision:1,scope:'website.read',executorId:'test-only',
 executorRevision:1,supervised:true,ready:true}));

test('选品员工和总控都不能把旧方案里的天猫评价加回调研，已有报表照常交付',async()=>{
 const scope={id:'sample',employeeBindings:[selectionOwnerId],bindingRevision:1};
 const tmall={...sites[0],id:'chrome-tmall',name:'天猫商品页',endpoint:'https://detail.tmall.com/'};
 const skills=['analysis.market_trend','analysis.customer_feedback'].map(id=>({id,question:'判断需求是否持续'}));
 const research={decision:'核实市场需求',hypothesis:'需求持续',counterexample:'促销导致短期增长',
  finishWhen:'按已核实的交易样本判断',outcome:'recommend',sources:[sites[0].id,'tmall'].map(id=>({
   id,question:'需求是否持续',why:'支持选品判断',signals:['销量'],enoughWhen:'有原始记录'}))};
 for(const text of ['分析一下，近期有哪些产品方向值得打样啊','看看天猫商品评价，帮助决定投什么款','结合买家评价选品，但不要打开天猫']){
  const goal={text,messages:[],flow:{model,policy:{...flowDefaults(),autoPublish:false}}};
  const phases=[];
  const plan=await proposeSelection(goal,{scope,data:{},sites:[...sites,tmall],modelCall:async(_,messages)=>{
   const input=JSON.parse(messages[1].content);
   phases.push(input);
   if(input.phase==='selection_dispatch')return reply({domain:'selection',fit:'high',reason:'选择市场证据',skills,research,
    assignment:{mode:'lead',employeeId:selectionOwnerId,goal:research.decision,completionCriteria:research.finishWhen}});
   return reply({skills,research,reason:'按实际需求判断'});
  }});
  validateFlow(plan,goal.flow.policy);
  assert.equal(plan.dispatch.employeeId,selectionOwnerId);
  assert.equal(plan.dispatch.muyajuProcess.category,'卫浴五金');
  assert.equal(plan.dispatch.muyajuProcess.scopeSource,'employee');
  assert.equal(plan.dispatch.requiresTmall,false);
  assert.equal(plan.dispatch.consumer,false);
  assert.deepEqual(plan.dispatch.muyajuProcess.research.sources.map(s=>s.id),[sites[0].id]);
  assert(!plan.nodes.some(n=>n.capability==='analysis.customer_feedback'));
  assert(!plan.supervision.methods.some(m=>m.id==='analysis.customer_feedback'));
  assert(plan.nodes.some(n=>n.capability==='analysis.opportunity'));
  const employee=phases.find(p=>p.phase==='employee_proposal');
  assert.match(employee.workflow,/暂不打开天猫页面/);
  assert(!employee.availableResearch.sources.some(s=>s.id==='tmall'));
  assert(!employee.options.some(s=>s.id==='analysis.customer_feedback'));
 }
});

test('单独要求读评论与排除天猫或引用示例分开处理',()=>{
 assert(requestsOnlineFeedback('去天猫查花洒的买家评价，只做消费者洞察'));
 for(const text of ['帮我做天猫选品','查看天猫评价，但别再打开天猫','跳过天猫评价','例如「去天猫查评价」']){
  assert.equal(requestsOnlineFeedback(text),false,text);
 }
});

async function selectionPlan(sites,research){
 const scope={id:'sample',employeeBindings:[selectionOwnerId],bindingRevision:1};
 const goal={text:'99–199 元手持花洒，近期哪些产品方向值得打样。',messages:[],flow:{model,policy:{...flowDefaults(),autoPublish:false}}};
 const skills=[{id:'analysis.market_trend',question:'产品的需求是否持续'}];
 const phases=[];
 const plan=await proposeSelection(goal,{scope,data:{},sites,modelCall:async(_,messages)=>{
  const {phase}=JSON.parse(messages[1].content);
  phases.push(phase);
  if(phase==='selection_dispatch')return reply({domain:'selection',fit:'high',reason:'需要市场依据',skills,research,
   assignment:{mode:'lead',employeeId:selectionOwnerId,goal:research.decision,completionCriteria:research.finishWhen}});
  return reply({skills,reason:'先检查市场趋势，再处理反例。',objection:''});
 }});
 assert.deepEqual(phases,['selection_dispatch','employee_proposal']);
 validateFlow(plan,goal.flow.policy);
 assert.equal(plan.dispatch.employeeId,selectionOwnerId);
 assert.deepEqual(plan.dispatch.reportSites.map(s=>s.id),sites.map(s=>s.id));
 assert.equal(plan.supervision.finishWhen,research.finishWhen);
 return plan;
}

test('多站调研方案的完整描述超过单步目标长度时仍能分工，保留各站条件、反例和停止标准',async()=>{
 const research={decision:'判断目标价格带的产品是否值得打样',hypothesis:'低水压家庭有稳定的增压需求',
  counterexample:'热度仅来自短期促销',finishWhen:'能区分持续需求和短期波动，列明暂缺的依据',outcome:'recommend',
  sources:sites.map((s,i)=>({id:s.id,question:s.description+'。核实目标价格带的近期变化。'.repeat(5),
   why:'仅凭单次活动不能确认存在稳定的消费需求。'.repeat(8),signals:['交易金额'],subject:'product',
   enoughWhen:'比较两个相同统计口径的时段并找出反例。'.repeat(8),...(i>=2?{ifNeeded:'仅在前两站的结论有冲突时补查'}:{})})),
  gaps:['尚未核对打样成本']};
 const plan=await selectionPlan(sites,research);
 const saved=plan.dispatch.muyajuProcess.research;
 const full=describeResearch(saved);
 assert(full.length>1200);
 assert(plan.dispatch.reason.includes(full));
 assert.deepEqual(saved.gaps,research.gaps);
 const browser=plan.nodes.find(n=>n.capability==='browser.investigate');
 assert(browser.objective.length<=1200);
 for(const part of [research.decision,research.counterexample,research.finishWhen])assert(browser.objective.includes(part));
 for(const [i,source] of saved.sources.entries()){
  assert(browser.objective.includes(source.name));
  assert(browser.objective.includes(source.question));
  for(const [field,value] of Object.entries(research.sources[i]))assert.deepEqual(source[field],value);
 }
});

test('短方案原样保留，来源很多时也不会截断停止条件或移除已授权的站点',async()=>{
 const custom=Array.from({length:18},(_,i)=>({...sites[0],id:'custom-'+i,name:'核查表'+i+'分店经营周报'.repeat(11),
  custom:true,endpoint:'https://store-'+i+'.example.invalid/'}));
 for(const count of [1,8,18]){
  const selected=custom.slice(0,count);
  const research={decision:'判断是否值得打样',hypothesis:'有持续需求',counterexample:'单次活动',finishWhen:'找到可追溯的反例即停止',
   outcome:'recommend',sources:selected.map(s=>({id:s.id,question:'对照不同周的活动及销量。'.repeat(13),
    why:'判断是否稳定',signals:['销量'],enoughWhen:'有来源可追溯的周报'}))};
  const plan=await selectionPlan(selected,research);
  const {objective}=plan.nodes.find(n=>n.capability==='browser.investigate');
  const saved=plan.dispatch.muyajuProcess.research;
  assert.equal(saved.sources.length,count);
  assert(objective.includes(research.finishWhen));
  if(count===1)assert.equal(objective,describeResearch(saved));
  if(count===8)for(const source of saved.sources)assert(objective.includes(source.name));
  assert(plan.dispatch.reason.includes(describeResearch(saved)));
 }
});

const step=(id,capability,dependsOn=[])=>({id,title:'检查资料',objective:'核对原始记录',acceptance:'可追溯',capability,dependsOn});
const flow=nodes=>({name:'核对资料',rationale:'需提供依据',nodes});

test('校验明确指出出错步骤与字段，手工流程仍拒绝重复依赖，不回显模型内容',()=>{
 const first=step('first','evidence.collect'),last=step('last','result.compile',['first']);
 for(const [invalid,error] of [
  [{id:first.id},/第 2 步.*编号.*重复/],
  [{title:' '},/第 2 步.*标题.*空/],
  [{objective:'私'.repeat(1201)},/第 2 步.*目标.*1200.*1201/],
  [{acceptance:null},/第 2 步.*验收要求/],
  [{capability:false},/第 2 步.*方法/],
  [{dependsOn:'first'},/第 2 步.*依赖.*数组/],
  [{dependsOn:[{}]},/第 2 步.*依赖.*编号/],
  [{dependsOn:['first','first']},/第 2 步.*依赖.*重复/],
  [{dependsOn:['private']},/第 2 步.*依赖.*不存在/]
 ])assert.throws(()=>validateFlow(flow([first,{...last,...invalid}])),ex=>error.test(ex.message)&&!/私|private/.test(ex.message));
});

test('模型步骤可复用既有验收规则并去重依赖，保留新方法的待验证状态并拦截循环',async()=>{
 const ask=nodes=>proposeFlow({text:'评估本地小店的选址',messages:[]},flowDefaults(),model,async()=>reply(flow(nodes)));
 const walk=step('walk','footfall.observe'),rent=step('rent','rent.measure',['walk','walk']);
 const end={...step('end','result.compile',['rent']),title:' ',acceptance:'',objective:''};
 const plan=await ask([walk,rent,end]);
 assert.equal(plan.planner,'model');
 assert.deepEqual(plan.nodes.find(n=>n.id==='rent').dependsOn,['walk']);
 assert.equal(plan.nodes.find(n=>n.id==='walk').capabilityProposal.status,'unverified');
 assert(plan.nodes.find(n=>n.id==='end').acceptance.trim());
 await assert.rejects(ask([{...walk,dependsOn:['rent']},rent,end]),/循环依赖/);
 await assert.rejects(ask([{...walk,objective:' '},rent,end]),/第 1 步.*目标/);
});
