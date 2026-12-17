import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {selectionOwnerId} from '../public/employee-categories.js';
import {flowDefaults} from '../src/taskflows/catalog.js';
import {proposeSelection} from '../src/taskflows/selection-dispatch.js';
import {validateFlow} from '../src/taskflows/planner.js';
import {additionalSource,bindAdditionalSource} from '../src/taskflows/goal-supervision.js';
import {createAgentReports} from '../src/browser/agent-reports.js';
import {runBrowserAgent} from '../src/workforce/browser-agent.js';
import {reportRoles} from '../src/workforce/report-routing.js';
import {withMuyajuGuidance} from '../src/workforce/muyaju-process.js';

const reply=data=>({message:{content:JSON.stringify(data)}});
const sites=reportRoles.map(({site,name,domain})=>({id:'agent-browser-'+site,name,endpoint:'https://'+domain+'/',
 revision:1,scope:'website.read',executorId:'test-only',executorRevision:1,supervised:true,ready:true}));
const skills=[{id:'analysis.market_trend',question:'能否判断值得试样'}];
function study(site,field){
 return {decision:'是否试样',hypothesis:'有早期市场反应',counterexample:'只有上新记录',finishWhen:'有能改变决定的线索',
  outcome:'recommend',evidenceStandard:'qualitative',sources:[{id:'agent-browser-'+site,question:'新品有市场反应吗',
   why:'区分供给与市场反应',signals:[field],enoughWhen:'有具体样本或明确缺口'}]};
}

async function planSelection({bound=true,directory=sites,text='帮我选品，近期哪些产品方向值得打样'}={}){
 const scope={id:'sample',employeeBindings:bound?[selectionOwnerId]:[],bindingRevision:1};
 const goal={text,messages:[],flow:{model:{id:'model',revision:1},policy:{...flowDefaults(),autoPublish:false}}};
 const calls={};
 const tmall={...sites[0],id:'chrome-tmall',name:'天猫商品页',endpoint:'https://detail.tmall.com/'};
 const plan=await proposeSelection(goal,{scope,data:{},sites:[...directory,tmall],modelCall:async(_,messages)=>{
  const input=JSON.parse(messages[1].content);
  calls[input.phase]={...input,system:messages[0].content};
  if(input.phase==='selection_dispatch')return reply({domain:'selection',fit:'high',reason:'查证新品',skills,research:{},
   ...(bound?{assignment:{mode:'lead',employeeId:selectionOwnerId,goal:'评估新品',completionCriteria:'说清机会和反例'}}:{})});
  if(input.phase==='selection_research_repair')return reply(study('bi','上架日期'));
  if(input.phase==='employee_proposal')return reply({skills,reason:'用热销新品核实早期市场反应',
   objection:'只有上架日期不能判断市场反应',research:study('dmp','成交件数')});
  return reply({choice:'employee',reason:'更能区分实际反应与单纯上新'});
 }});
 validateFlow(plan,goal.flow.policy);
 return {plan,calls};
}

const monitored=sites.map(s=>({...s,executorId:s.id,monitored:true}));

test('卫浴五金宽泛选品在主办只选一站后仍逐站核对，单站有数据即可支持有限判断',async()=>{
 const {plan}=await planSelection({directory:monitored,text:'分析一下，近期有哪些产品方向值得打样啊'});
 const {research,category}=JSON.parse(JSON.stringify(plan.dispatch.muyajuProcess));
 assert.equal(category,'卫浴五金');
 assert.equal(research.sweep,true);
 assert.equal(research.qualitative,true);
 assert.deepEqual(research.sweepGaps,[]);
 assert.deepEqual(plan.dispatch.reportSites.map(s=>s.id),monitored.map(s=>s.id));
 assert(research.sources.every(s=>s.sweep&&!s.required&&!s.ifNeeded&&s.subject==='product'));
 const questions=Object.fromEntries(research.sources.map(s=>[s.id,s.question]));
 assert.match(questions['agent-browser-dmp'],/分析类目.*家装主材.*卫浴五金.*逐个子类.*宝贝.*热销新品/);
 assert.match(questions['agent-browser-sycm'],/市场排行.*商品.*交易总量.*价格带.*逐页/);
 assert.match(questions['agent-browser-bi'],/逐家.*近3天.*商品详情/);
 assert.match(questions['agent-browser-chanmama'],/商品榜.*家居建材.*五金卫浴/);
 assert.deepEqual(plan.supervision.sources,[]);
});

test('排除来源不访问，蝉妈妈未授权时可见原因并继续剩余站点',async()=>{
 const directory=monitored.map(s=>s.id==='agent-browser-chanmama'?{...s,loginRequired:true}:s);
 const {plan}=await planSelection({directory,text:'帮我选品，近期哪些方向值得试样，跳过生意参谋'});
 const {research,gaps}=plan.dispatch.muyajuProcess;
 assert.deepEqual(plan.dispatch.reportSites.map(s=>s.id),['agent-browser-dmp','agent-browser-bi']);
 assert.equal(research.sweepGaps.length,1);
 assert.match(research.sweepGaps[0],/蝉妈妈.*授权/);
 assert(gaps.includes(research.sweepGaps[0]));
 assert(plan.dispatch.reason.includes(research.sweepGaps[0]));
});

test('点名多站时有一个缺失，保留其余指定核对和未完成原因',async()=>{
 const directory=monitored.filter(s=>s.id!=='agent-browser-chanmama');
 const {plan}=await planSelection({directory,text:'只看达摩盘和蝉妈妈，帮我选品，近期哪些方向值得打样'});
 assert.equal(plan.dispatch.reportIssue,undefined);
 assert.deepEqual(plan.dispatch.reportSites.map(s=>s.id),['agent-browser-dmp']);
 const {research}=plan.dispatch.muyajuProcess;
 assert.equal(research.sources[0].required,true);
 assert.match(research.sweepGaps[0],/蝉妈妈.*未完成指定核对/);
});

test('明确限定单站或具体商品时不扩展到四站，其他岗位不自动切换流程',async()=>{
 const directory=monitored;
 const single=await planSelection({directory,text:'只看达摩盘，帮我选品，看五金类目下的所有子分类，哪些产品方向值得打样'});
 assert.deepEqual(single.plan.dispatch.reportSites.map(s=>s.id),['agent-browser-dmp']);
 assert.equal(single.plan.dispatch.muyajuProcess.research.sources[0].required,true);
 assert.equal(single.plan.dispatch.muyajuProcess.research.sweep,true);
 const narrow=await planSelection({directory,text:'帮我选品，99–199 元手持花洒哪些值得打样'});
 assert.equal(narrow.plan.dispatch.muyajuProcess.research.sweep,undefined);
 assert.deepEqual(narrow.plan.dispatch.reportSites.map(s=>s.id),['agent-browser-dmp']);
 // 未绑定岗位时没有主办提案，保留总控在调研修补阶段选择的边界 BI。
 const unbound=await planSelection({directory,bound:false});
 assert.equal(unbound.plan.dispatch.muyajuProcess.research.sweep,undefined);
 assert.deepEqual(unbound.plan.dispatch.reportSites.map(s=>s.id),['agent-browser-bi']);
});

test('慕雅居的可用渠道建议经过总控、修补、主办和裁决，最终仅采用所选问题和字段',async()=>{
 const {plan,calls}=await planSelection();
 for(const request of [calls.selection_dispatch,calls.selection_research_repair,calls.employee_proposal]){
  assert.match(request.system,/selectionHint/);
  const {sources}=request.sourcePlan||request.availableResearch;
  const hints=Object.fromEntries(sources.map(s=>[s.site,s.selectionHint]));
  assert.deepEqual(Object.keys(hints).sort(),['bi','chanmama','dmp','sycm']);
  assert.match(hints.chanmama,/家居建材.*五金卫浴.*厨房卫浴.*卫浴五金.*预估/);
  assert.match(hints.sycm,/市场洞察.*价格带.*交易总量或增速.*搜索排行/);
  assert.match(hints.dmp,/热销新品.*上架天数.*统计周期.*搜索热门.*销量明星.*单榜增长/);
  assert.match(hints.bi,/上新监控.*店铺.*配件组合.*不添加关注/);
 }
 assert.deepEqual(calls.selection_consensus.sourceHints.map(s=>s.id).sort(),['agent-browser-bi','agent-browser-dmp']);
 assert.deepEqual(plan.dispatch.reportSites.map(s=>s.id),['agent-browser-dmp']);
 assert.equal(plan.dispatch.requiresTmall,false);
 const process=plan.dispatch.muyajuProcess;
 assert.equal(process.channelGuide,'muyaju');
 assert.deepEqual(process.research.sources[0].signals,['成交件数']);
 assert(!JSON.stringify(process.research).includes('selectionHint'));

 // Empty portal, no network or product rows. Inspect the actual executor prompt.
 const api=createAgentReports({enabled:s=>s==='dmp',supervised:()=>true,openSession:async()=>({
  async open(){},async blocked(){return false;},async close(){},
  async localSnapshot(){return {condition:'ok',portal:true,section:[],url:'https://dmp.taobao.com/index_new.html',
   controls:[{ref:randomUUID(),label:'市场',actions:['click']}],tables:[]};}
 })});
 let prompt;
 await runBrowserAgent({goal:'查达摩盘新品',muyajuProcess:process},{...api,model:{},modelCall:async(_,messages)=>{
  prompt=messages;
  return reply({action:'blocked',reason:'暂无权限'});
 }});
 assert.match(prompt[0].content,/热销新品.*单榜增长/);
 assert(!prompt[0].content.includes(calls.selection_dispatch.sourcePlan.sources.find(s=>s.site==='bi').selectionHint));
 assert.equal(JSON.parse(prompt[1].content).siteQuestion,process.research.sources[0].question);
});

test('排除的报表没有选品建议，其他空间的总控使用原有目录',async()=>{
 const restricted=await planSelection({text:'帮我选品，哪些方向值得试样，不看生意参谋'});
 assert(!restricted.calls.employee_proposal.availableResearch.sources.some(s=>s.site==='sycm'||s.id==='tmall'));
 const {calls,plan}=await planSelection({bound:false});
 assert(!calls.selection_dispatch.availableResearch.sources.some(s=>s.selectionHint));
 assert(!calls.selection_dispatch.system.includes('selectionHint'));
 assert.equal(plan.dispatch.muyajuProcess.channelGuide,undefined);
});

test('没有原始行时只给仍授权且未查过的备用渠道提示，复核后绑定问题并保留提示策略',async()=>{
 const {plan}=await planSelection();
 const g={flow:{plan,supervision:plan.supervision,model:{id:'model'}}};
 const active=sites.map(s=>s.id==='agent-browser-sycm'?{...s,loginRequired:true}:s);
 let request;
 const change=await additionalSource(g,{goal:'评估新品',sites:active,issues:['尚缺可对照的竞店新款'],
  reserveCall:async()=>true,check:()=>{},modelCall:async(_,messages)=>{
   request=JSON.parse(messages[1].content);
   return reply({skillId:skills[0].id,question:'还有哪些竞店新款',reason:'找同类商品对照',
    source:study('bi','上架日期').sources[0]});
  }});
 assert.equal(request.phase,'goal_replan');
 assert.deepEqual(request.remaining.map(s=>s.id),['agent-browser-bi','agent-browser-chanmama']);
 assert.match(request.remaining[1].selectionHint,/站外机会.*预估/);
 assert.match(request.remaining[0].selectionHint,/上新监控/);
 assert(!JSON.stringify(request.remaining).includes('https://'));
 const process=bindAdditionalSource(g,change,active);
 assert.equal(process.channelGuide,'muyaju');
 assert.deepEqual(process.research.sources.map(s=>s.id),['agent-browser-dmp','agent-browser-bi']);
 assert(!JSON.stringify(process.research).includes('selectionHint'));
});

test('已有资料和授权的站外表只提供选品线索，不通过网站名称推断平台或传出网址',()=>{
 const reports=['www.douyin.com','yangkeduo.com','www.xiaohongshu.com','xiaohongshu.com.example.org'].map((host,i)=>({
  id:'custom-'+i,custom:true,name:'小红书',endpoint:'https://'+host+'/report?private=1'}));
 const inventory={sources:[{id:'workspace'},...reports.map(({id,name})=>({id,name}))],reports};
 const {sources}=withMuyajuGuidance(inventory);
 assert.deepEqual(sources.map(s=>s.id),inventory.sources.map(s=>s.id));
 assert.match(sources[0].selectionHint,/评价与问大家.*自有款和竞品.*产品部、数据部/);
 assert.match(sources[1].selectionHint,/抖音.*推荐视频/);
 assert.match(sources[2].selectionHint,/拼多多.*近期成交/);
 assert.match(sources[3].selectionHint,/小红书热搜/);
 assert.equal(sources[4].selectionHint,undefined);
 assert(!JSON.stringify(sources).includes('private'));
 assert(!inventory.sources.some(s=>s.selectionHint));
});

test('开放任务把厨房水槽限制在分站计划，明确品类或排除后不扩大',async()=>{
 const planFor=async text=>(await planSelection({directory:monitored,text})).plan.dispatch.muyajuProcess;
 const sweep=await planFor('分析一下，近期有哪些产品方向值得打样啊');
 const mission=(p,site)=>p.research.sources.find(s=>s.id==='agent-browser-'+site);
 assert.equal(sweep.kitchenSinks,true);
 assert.equal(mission(sweep,'sycm').category,'水槽单品');
 assert.equal(mission(sweep,'dmp').fallbackCategory,'水槽');
 assert.equal(mission(sweep,'bi').category,undefined);
 assert.equal(mission(sweep,'chanmama').fallbackCategory,undefined);
 for(const suffix of ['，不要水槽','，排除水槽','，不查厨房','，跳过厨盆','，只研究卫浴五金','，只分析手持花洒']){
  const scoped=await planFor('近期有哪些产品方向值得打样'+suffix);
  assert.equal(scoped.kitchenSinks,undefined,suffix);
  assert.ok(!scoped.research.sources.some(s=>s.fallbackCategory||s.category==='水槽单品'),suffix);
 }
});
