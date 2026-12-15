import test from 'node:test';
import assert from 'node:assert/strict';
import {createTaskflowManager} from '../src/taskflows/manager.js';
import {recoverableReportStep,supervisorVersion} from '../public/deliberation.js';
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
 const manager=createTaskflowManager({browserSites:()=>sites,event:(g,text)=>g.messages.push({text})});
 const send=text=>manager.action({},g,{kind:'message',intent:'blockedStatus',text,routedVersion:1});
 const retry=()=>manager.action({},g,{kind:'retry',nodeId:'gather',expectedVersion:1});
 return {node,g,sites,send,retry};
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
