import test from 'node:test';
import assert from 'node:assert/strict';
import {createTaskflowManager} from '../src/taskflows/manager.js';
import {initialReportGoal,recoverableReportStep,supervisorVersion} from '../public/deliberation.js';
import {selectionOwnerId} from '../public/employee-categories.js';
import {flowDefaults} from '../src/taskflows/catalog.js';
import {goalContractVersion} from '../src/taskflows/contract.js';

function stopped(error='本轮浏览器调用预算已用完'){
 const reportSites=['dmp','sycm','bi'].map(site=>{
  const id='agent-browser-'+site;
  return {id,executorId:id,revision:3,executorRevision:3};
 });
 const sites=reportSites.map(s=>({...s,ready:true,supervised:true,loginRequired:false}));
 const node={id:'gather',runId:'old',title:'按选品方向分渠道取证',capability:'browser.investigate',status:'needs_input',
  error,artifactIds:[],browserProgress:{runId:'old',actions:[{label:'分析对象',site:'达摩盘',status:'unchanged'}]}};
 const g={id:'test',stage:'draft',mode:'flow',version:1,messages:[],artifacts:[],audit:[],text:'调研最近有哪些值得跟进的花洒新品，结合达摩盘、生意参谋、边界 BI 进行交叉分析。',
  flow:{version:1,plan:{dispatch:{reportSites}},nodes:[node,...Array.from({length:6},(_,i)=>({id:'analysis'+i,capability:'analysis.market_trend',status:'pending'}))],
   status:'blocked',calls:18,modelCalls:Array.from({length:9},()=>({status:'returned'})),policy:flowDefaults()}};
 const manager=createTaskflowManager({getData:()=>({runs:[]}),browserSites:()=>sites,event:(g,text)=>g.messages.push({text})});
 const send=text=>manager.action({},g,{kind:'message',intent:'blockedStatus',text,routedVersion:1});
 const retry=()=>manager.action({},g,{kind:'retry',nodeId:'gather',expectedVersion:1});
 return {node,g,sites,send,retry,manager};
}

test('old 0/7 browser limit resumes the same goal once, preserving all original call receipts',async()=>{
 const {g,node,send,retry,sites}=stopped();
 assert.equal(recoverableReportStep(g,node),'limit');
 await send('卡在哪里？');
 assert.equal(g.flow.status,'blocked');
 assert.match(g.messages.at(-1).text,/旧版.*网页操作.*模型决策/);
 sites[2].supervised=false;
 await send('继续');
 assert.equal(g.version,1);
 assert.match(g.messages.at(-1).text,/授权/);
 sites[2].supervised=true;
 await send('继续');
 assert.equal(g.flow.status,'planning');
 assert.equal(g.id,'test');
 assert.equal(g.version,2);
 assert.equal(g.flow.calls,0);
 assert.equal(g.flow.history.at(-1).calls,18);
 assert.equal(g.flow.history.at(-1).modelCalls.length,9);
 assert.equal(g.flow.history.at(-1).nodes[0].browserProgress.actions[0].status,'unchanged');
 await assert.rejects(retry,/目标版本已更新/);
});
test('retry from the original first read replans on a stale report binding and on old budget errors',async()=>{
 for(const message of ['报表网站或执行浏览器已变化，请重新规划。','本轮浏览器调用预算已用完。']){
  const {g,retry}=stopped(message);
  await retry();
  assert.equal(g.flow.status,'planning');
  assert.equal(g.version,2);
 }
});
test('no implicit budget reset after a user setting, partial delivery, access challenge or a new policy',async()=>{
 for(const prepare of [
  ({g})=>g.flow.policy.revision++,
  ({g})=>g.flow.policy.maxCalls=8,
  ({g})=>g.flow.policy.guidedReports=true,
  ({g})=>g.artifacts.push({version:1,status:'draft',partial:true}),
  ({g})=>g.flow.nodes[1].status='succeeded',
  ({g})=>g.flow.plan.contract={decision:{sources:'workspace'}},
  ({g})=>g.flow.plan.dispatch.reportSites[0].executorId='other',
  ({node})=>node.browserHandoff='dmp',
  ({node})=>node.question='需要确认',
  ({node})=>node.error='需要登录'
 ]){
  const task=stopped();
  prepare(task);
  assert.equal(recoverableReportStep(task.g,task.node),undefined);
  await task.send('继续');
  assert.equal(task.g.version,1);
  assert.equal(task.g.flow.calls,18);
 }
});

function stoppedSycm(){
 const task=stopped('生意参谋 入口不在已授权的报表路径内，请核对报表地址。');
 const {node,g,sites}=task;
 g.flow.supervisorVersion='0.53.3';
 Object.assign(g.flow.policy,{guidedReports:true,maxCalls:40});
 Object.assign(node,{browserHandoff:'sycm',browserHandoffIssue:'unapproved'});
 node.browserProgress.actions=[{label:'搜索排行',site:'生意参谋',status:'blocked'}];
 for(const site of sites)site.monitored=true;
 return task;
}

test('a 0.53.3 SYCM ranking route resumes only on request and keeps its original goal and receipts',async()=>{
 for(const viaChat of [true,false]){
  const {g,node,send,retry}=stoppedSycm();
  const original={id:g.id,text:g.text};
  assert.equal(recoverableReportStep(g,node),'route');
  await send('卡在哪里？');
  assert.match(g.messages.at(-1).text,/旧版.*生意参谋.*继续/);
  assert.equal(g.flow.status,'blocked');
  assert.equal(g.version,1);
  if(viaChat)await send('继续');
  else await retry();
  assert.deepEqual({id:g.id,text:g.text},original);
  assert.equal(g.version,2);
  assert.equal(g.flow.supervisorVersion,supervisorVersion);
  assert.equal(g.flow.status,'planning');
  assert.equal(g.flow.calls,0);
  assert.equal(g.flow.plan,null);
  assert.deepEqual(g.flow.nodes,[]);
  const prior=g.flow.history.at(-1);
  assert.equal(prior.supervisorVersion,'0.53.3');
  assert.equal(prior.calls,18);
  assert.equal(prior.modelCalls.length,9);
  assert.equal(prior.nodes[0].browserProgress.actions[0].label,'搜索排行');
  assert.equal(prior.nodes[0].browserHandoffIssue,'unapproved');
  await assert.rejects(retry,/目标版本已更新/);
 }
});

test('resuming a SYCM route requires a current plugin, current authorizations and unchanged report bindings',async()=>{
 for(const [change,message] of [
  [s=>delete s[1].monitored,/更新.*Chrome 插件/],
  [s=>s[1].supervised=false,/授权/],
  [s=>s[1].loginRequired=true,/授权/],
  [s=>s[1].revision++,/入口已变化/],
  [s=>s[1].executorRevision++,/入口已变化/],
  [s=>s[2].ready=false,/授权/]
 ]){
  const {g,sites,send,retry}=stoppedSycm();
  change(sites);
  for(const resume of [()=>send('继续'),retry]){
   await resume();
   assert.match(g.messages.at(-1).text,message);
   assert.equal(g.flow.status,'blocked');
   assert.equal(g.version,1);
   assert.equal(g.flow.calls,18);
  }
 }
 const {g,retry}=stoppedSycm();
 Object.assign(g.flow.plan.dispatch,{employeeId:selectionOwnerId,workspaceId:'former',bindingRevision:1});
 await assert.rejects(retry,/工作空间绑定已变化/);
 assert.equal(g.version,1);
});

test('SYCM migration excludes new or unrelated errors, partial deliveries and login challenges',async()=>{
 for(const change of [
  ({g})=>g.flow.supervisorVersion=supervisorVersion,
  ({g})=>g.flow.plan.dispatch.reportSites.splice(1,1),
  ({node})=>node.browserHandoff='dmp',
  ({node})=>node.error='生意参谋 其他未授权入口',
  ({node})=>node.browserHandoffIssue='login',
  ({node})=>node.browserHandoffIssue='permission',
  ({node})=>node.artifactIds.push('partial'),
  ({g})=>g.artifacts.push({id:'partial',version:1,status:'draft',partial:true}),
  ({g})=>g.flow.nodes[1].status='succeeded'
 ]){
  const task=stoppedSycm();
  change(task);
  const {g,node,send}=task;
  assert.equal(recoverableReportStep(g,node),undefined);
  await send('继续');
  assert.equal(g.version,1);
  assert.equal(node.status,'needs_input');
  assert.equal(g.flow.calls,18);
 }
});

function stoppedRead(){
 const task=stopped('生意参谋搜索排行表中搜索词、搜索人气和支付转化率均为空，无法核实任何相关数据行。达摩盘及边界BI不在本次授权访问范围内。');
 const {node,g,sites}=task;
 g.text=initialReportGoal;
 g.flow.supervisorVersion='0.53.4';
 g.flow.plan.dispatch.sources='browser';
 Object.assign(g.flow.policy,{guidedReports:true,watchReportProgress:true});
 delete g.flow.policy.maxCalls;
 Object.assign(node,{failureKind:'missing_input',dependsOn:[],missing:[node.error],browserVisits:{dmp:1,sycm:1},
  reportGaps:['达摩盘 连续三次点击均未取得新内容。未读到匹配的报表数据行，需补充来源明确的导出表。']});
 node.browserProgress.site='生意参谋';
 node.browserProgress.monitor={rows:3};
 for(const site of sites)site.monitored=true;
 return task;
}

test('0.53.4 empty three-site reads can restart in the same task via chat or button, once on explicit request',async()=>{
 for(const viaChat of [true,false]){
  const {g,node,manager,send,retry}=stoppedRead();
  if(!viaChat){
   g.text='核对三站最近的厨房龙头市场数据。';
   node.error='引用与已读取的报表数据行不符，未采纳本次判断。';
   node.missing=[node.error];
   node.reportGaps=[];
  }
  const original=g.text;
  assert.equal(recoverableReportStep(g,node),'empty');
  await send('卡在哪里？');
  assert.match(g.messages.at(-1).text,/三站取数暂停.*继续/);
  assert.equal(g.version,1);
  assert.equal(node.status,'needs_input');
  if(viaChat){
   const request=await manager.routeMessage(g,{kind:'message',text:'继续',intent:'auto'});
   assert.equal(request.intent,'blockedStatus');
   await manager.action({},g,request);
  }else await retry();
  assert.equal(g.id,'test');
  assert.equal(g.text,original);
  assert.equal(g.version,2);
  assert.equal(g.flow.status,'planning');
  assert.equal(g.flow.supervisorVersion,supervisorVersion);
  assert.equal(g.flow.calls,0);
  assert.deepEqual(g.flow.nodes,[]);
  assert.deepEqual(g.artifacts,[]);
  const old=g.flow.history.at(-1);
  assert.equal(old.calls,18);
  assert.deepEqual(old.nodes[0].reportGaps,node.reportGaps);
  assert.deepEqual(old.nodes[0].browserVisits,{dmp:1,sycm:1});
  await assert.rejects(retry,/目标版本已更新/);
 }
});

test('empty dashboard recovery never overrides an access challenge, delivery, explicit limit or unrelated failure',async()=>{
 for(const change of [
  ({g})=>g.flow.supervisorVersion='0.53.5',
  ({g})=>g.flow.policy.watchReportProgress=false,
  ({g})=>g.flow.policy.maxCalls=20,
  ({g})=>g.flow.plan.dispatch.sources='files',
  ({g})=>g.flow.plan.dispatch.reportSites.pop(),
  ({g})=>g.flow.plan.dispatch.reportSites[2]=g.flow.plan.dispatch.reportSites[1],
  ({g})=>g.artifacts.push({id:'part',version:1,status:'draft',partial:true}),
  ({node})=>node.artifactIds.push('read'),
  ({node})=>node.reportCoverage={runId:node.runId,summaries:['已核实 1 天']},
  ({node})=>node.failureKind='authorization',
  ({node})=>node.browserHandoffIssue='accountChoice',
  ({node})=>node.browserHandoff='bi',
  ({node})=>node.error='需要完成网站登录或验证。',
  ({node})=>node.error='当前账号没有权限。',
  ({node})=>node.error='请在 Chrome 确认店铺或切换店铺。',
  ({node})=>{node.reportGaps=[];node.error='模型未连接';}
 ]){
  const task=stoppedRead();
  change(task);
  const {g,node,send}=task;
  assert.equal(recoverableReportStep(g,node),undefined);
  await send('继续');
  assert.equal(g.version,1);
  assert.equal(node.status,'needs_input');
  assert.equal(g.flow.calls,18);
 }
});

test('all three authorizations and endpoint revisions must still match during recovery',async()=>{
 for(const [change,hint] of [
  [s=>s[0].monitored=false,/Chrome 插件/],
  [s=>s[1].loginRequired=true,/授权/],
  [s=>s[2].supervised=false,/授权/],
  [s=>s[2].revision++,/入口已变化/]
 ]){
  const {sites,g,send,retry}=stoppedRead();
  change(sites);
  await send('继续');
  assert.match(g.messages.at(-1).text,hint);
  await retry();
  assert.match(g.messages.at(-1).text,hint);
  assert.equal(g.version,1);
  assert.equal(g.flow.status,'blocked');
 }
});

function monitorSettings(){
 const {g,sites,node}=stopped();
 for(const site of sites)site.monitored=true;
 const data={models:[],runs:[],goals:[g]};
 const manager=createTaskflowManager({getData:()=>data,transaction:fn=>fn(data),browserSites:()=>sites,
  sources:{resolve:()=>[]},event:(g,text)=>g.messages.push({text}),
  browserRun:async()=>({status:'needs_input',summary:'测试采集',missing:['测试采集'],artifacts:[]})});
 async function runAtLimit(){
  const policy=manager.view().settings;
  Object.assign(g.flow,{policy,calls:policy.maxCalls,model:{id:'test'},status:'running',nodes:[node]});
  g.flow.plan.contract={version:goalContractVersion,decision:{}};
  g.flow.plan.dispatch.skills=[];
  Object.assign(node,{status:'pending',dependsOn:[],attempts:0});
  await manager.pump();
  return g.flow;
 }
 return {manager,runAtLimit};
}

test('monitorReports persists and enables progress monitoring only on an explicit opt-in after setting a limit',async()=>{
 const {manager,runAtLimit}=monitorSettings();
 const saved=await manager.saveSettings({...flowDefaults(),maxCalls:8,monitorReports:true});
 assert.equal(saved.monitorReports,true);
 assert.equal(manager.view().settings.monitorReports,true);
 const flow=await runAtLimit();
 assert.equal(flow.policy.watchReportProgress,true);
 assert.equal(flow.policy.maxCalls,undefined);
 assert.equal(flow.calls,9);
 assert.equal(flow.nodes[0].error,'测试采集');
 assert.equal(manager.view().settings.maxCalls,8);
});

test('changing the default model preserves implicit and explicit report monitoring choices',async()=>{
 for(const choice of [undefined,true,false]){
  const {manager}=monitorSettings();
  const before=choice===undefined?manager.view().settings:
   await manager.saveSettings({...flowDefaults(),maxCalls:8,monitorReports:choice});
  const {revision,parallel,maxNodes,maxCalls}=before;
  const saved=await manager.saveSettings({revision,parallel,maxNodes,maxCalls,modelId:'@auto',framework:true});
  assert.equal(saved.monitorReports,choice??true);
  assert.equal(manager.view().settings.maxCalls,maxCalls);
 }
});

test('legacy settings without monitorReports and explicit opt-outs enforce the saved call limit',async()=>{
 for(const input of [{},{monitorReports:false}]){
  const {manager,runAtLimit}=monitorSettings();
  const before=await manager.saveSettings({...flowDefaults(),monitorReports:true});
  await manager.saveSettings({...flowDefaults(),revision:before.revision,maxCalls:8,...input});
  assert.equal(manager.view().settings.monitorReports,false);
  const flow=await runAtLimit();
  assert.equal(flow.policy.maxCalls,8);
  assert.equal(flow.calls,8);
  assert.equal(flow.nodes[0].failureKind,'budget');
 }
});

test('invalid monitorReports values never modify the saved policy',async()=>{
 const {manager}=monitorSettings();
 const initial=manager.view().settings;
 for(const monitorReports of ['true',1,null,{}]){
  await assert.rejects(manager.saveSettings({...initial,monitorReports}),/报表监控设置无效/);
  assert.deepEqual(manager.view().settings,initial);
 }
});

function brokenDecision(version='0.53.5'){
 const task=stoppedRead(),{g,node}=task;
 g.flow.supervisorVersion=version;
 node.error='动作未匹配当前页面的可用控件';
 node.missing=[node.error];
 node.reportGaps=[];
 node.browserVisits={dmp:1};
 node.browserProgress={runId:'old',site:'达摩盘',actions:['进入后台','市场'].map(label=>({site:'达摩盘',label,status:'observed'}))};
 return task;
}

test('原任务恢复空报表时只更新已调整的自动网页路由，保留站点断点及主模型',async t=>{
 const secretEnv='MODEL_SECRET_RETRY_PAGE',prior=process.env[secretEnv];
 process.env[secretEnv]='stub';
 t.after(()=>{if(prior===undefined)delete process.env[secretEnv];else process.env[secretEnv]=prior;});
 for(const source of ['auto','task','workspace']){
  const {g,node,manager}=brokenDecision('0.57.8');
  node.reportGaps=['达摩盘','生意参谋','边界 BI'].map(s=>s+' 未取得可核实的行。');
  node.error=node.reportGaps.join(' ');node.missing=[node.error];node.reportRetryable=true;
  const page=['gpt-6.3-astra','gpt-6.2-sol','gpt-6.1-terra','gpt-6.2-astra'];
  const d={flowSettings:{routing:'auto',modelOrder:{page}},models:page.map(model=>({
   model,id:model,secretEnv,provider:'api',revision:2,lastTest:{revision:2,status:'succeeded'}
  }))};
  const main={model:page[1],source};
  g.flow.modelRoutes={page:{model:page[2],source},reasoning:main};
  assert.equal(recoverableReportStep(g,node),'recheck');
  await manager.action(d,g,{kind:'message',intent:'blockedStatus',text:'继续',routedVersion:1});
  assert.equal(node.reportResumeRunId,'old');
  assert.equal(g.version,1);
  assert.equal(g.flow.modelRoutes.reasoning,main);
  assert.equal(g.flow.modelRoutes.page.model,source==='auto'?page[0]:page[2]);
 }
});

test('the original stuck 0/7 task can resume from chat or the task browser after an invalid action',async()=>{
 for(const viaChat of [true,false]){
  const {g,node,manager,send,retry}=brokenDecision(viaChat?'0.53.5':'0.53.4');
  assert.equal(recoverableReportStep(g,node),'decision');
  const original=g.text;
  await send('怎么卡住了？');
  assert.match(g.messages.at(-1).text,/匹配.*继续/);
  assert.equal(g.version,1);
  if(viaChat){
   const request=await manager.routeMessage(g,{kind:'message',text:'继续',intent:'auto'});
   assert.equal(request.intent,'blockedStatus');
   await manager.action({},g,request);
  }else await retry();
  assert.equal(g.version,2);
  assert.equal(g.id,'test');
  assert.equal(g.text,original);
  assert.equal(g.flow.supervisorVersion,supervisorVersion);
  assert.equal(g.flow.status,'planning');
  const past=g.flow.history.at(-1);
  assert.equal(past.calls,18);
  assert.deepEqual(past.nodes[0].browserProgress.actions.map(s=>s.label),['进入后台','市场']);
  await assert.rejects(retry,/目标版本已更新/);
 }
});

test('invalid decision recovery will not quietly overwrite work, change limits or switch to a different grant',async()=>{
 for(const change of [
  ({node})=>node.browserHandoff='dmp',
  ({node})=>node.browserHandoffIssue='permission',
  ({node})=>node.missing=['账号需要验证'],
  ({node})=>node.artifactIds=['a'],
  ({node})=>node.error='其他错误',
  ({node})=>node.reportCoverage={runId:node.runId,summaries:['已核实 1 天']},
  ({g})=>g.flow.policy.maxCalls=10,
  ({g})=>g.flow.plan.dispatch.sources='files',
  ({g})=>g.flow.policy.watchReportProgress=false,
  ({g})=>g.artifacts.push({version:1,status:'draft',partial:true}),
  ({g})=>g.flow.supervisorVersion=supervisorVersion
 ]){
  const task=brokenDecision();
  change(task);
  assert.equal(recoverableReportStep(task.g,task.node),undefined);
 }
 for(const change of [s=>s[0].revision++,s=>s[1].supervised=false,s=>s[2].loginRequired=true,s=>s[1].monitored=false]){
  const {g,sites,send}=brokenDecision();
  change(sites);
  await send('继续');
  assert.equal(g.version,1);
  assert.equal(g.flow.status,'blocked');
  assert.match(g.messages.at(-1).text,/授权|插件/);
 }
});

test('new, explicitly marked all-gap reads retry the existing first step without a new plan or a silent retry',async()=>{
 for(const version of new Set(['0.53.6','0.53.7','0.53.8',supervisorVersion]))for(const viaChat of [true,false]){
  const {g,node,send,retry}=brokenDecision(version);
  node.reportGaps=['达摩盘','生意参谋','边界 BI'].map(s=>s+' 未取得可核实的行。');
  node.error=node.reportGaps.join(' ');
  node.missing=[node.error];
  node.reportCoverage={runId:node.runId,summaries:['已核实 0 天']};
  assert.equal(recoverableReportStep(g,node),undefined);
  node.reportRetryable=true;
  assert.equal(recoverableReportStep(g,node),'recheck');
  await send('卡在哪里了？');
  assert.equal(g.flow.status,'blocked');
  if(viaChat)await send('继续');
  else await retry();
  assert.equal(g.version,1);
  assert.equal(g.flow.calls,18);
  assert.equal(g.flow.nodes.length,7);
  assert.equal(node.status,'pending');
  assert.equal(node.reportRetryable,undefined);
  assert.equal(node.reportResumeRunId,'old');
  assert.equal(node.reportGaps,undefined);
  assert.equal(node.error,null);
 }
});

test('zero-day coverage on the previous site does not strand the next site on an invalid action',async()=>{
 const task=brokenDecision(),{node,g,send}=task;
 node.reportCoverage={runId:node.runId,summaries:['达摩盘 · 近 5 日已核实 0 天，其中复用 0 天。尚未核实逐日数据 2026-12-14。']};
 node.reportGaps=['达摩盘 未读到匹配的报表数据行。'];
 node.browserProgress.site='生意参谋';
 assert.equal(recoverableReportStep(g,node),'decision');
 await send('继续');
 assert.equal(g.version,2);
 assert.equal(g.flow.status,'planning');
 assert.deepEqual(g.flow.history[0].nodes[0].reportCoverage,node.reportCoverage);
});

test('V0.57.8 卫浴三站为空时，未绑定的可选渠道不会拦截原任务重查，已绑定站点的登录要求仍须处理',async()=>{
 const {g,node,send}=brokenDecision('0.57.8');
 const notice='蝉妈妈 缺少可用的浏览授权，请核对常用网站入口、登录状态和插件授权。';
 const research={sweep:true,sweepGaps:[notice]};
 g.flow.plan.dispatch.muyajuProcess={channelGuide:'muyaju',research};
 node.reportGaps=[notice,'达摩盘 未能打开分析类目并确认卫浴五金。','生意参谋 尚未切换到目标类目「卫浴五金」。','边界 BI 未读到匹配的报表数据行。'];
 node.error=node.reportGaps.join(' ');node.missing=[node.error];node.reportRetryable=true;
 assert.equal(recoverableReportStep(g,node),'recheck');
 node.missing.push('生意参谋 需要登录');
 assert.equal(recoverableReportStep(g,node),undefined);
 node.missing.pop();
 research.sweepGaps=[];
 assert.equal(recoverableReportStep(g,node),undefined);
 research.sweepGaps=[notice];
 await send('继续');
 assert.equal(node.status,'pending');
 assert.equal(node.reportResumeRunId,'old');
 assert.equal(g.version,1);
 assert.equal(g.flow.plan.dispatch.reportSites.length,3);
});
