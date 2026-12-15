import test from 'node:test';
import assert from 'node:assert/strict';
import {createTaskflowManager} from '../src/taskflows/manager.js';
import {recoverableReportStep} from '../public/deliberation.js';
import {flowDefaults} from '../src/taskflows/catalog.js';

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
