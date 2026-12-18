import {goalContractVersion} from '../src/taskflows/contract.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {selectionOwnerId} from '../public/employee-categories.js';
import {selectionGapRetry,emptyStationRetry,supervisorVersion} from '../public/deliberation.js';
import {createFlowsUI} from '../public/flows.js';
import {bindPlan} from '../src/runtime/mission.js';
import {createAgentReports} from '../src/browser/agent-reports.js';
import {reportEntries} from '../src/browser/report-sites.js';
import {createTaskflowManager} from '../src/taskflows/manager.js';
import {reportOptions} from '../src/taskflows/report-handoff.js';
import {reportCheckpoint} from '../src/workforce/report-checkpoints.js';
import {runBrowserAgent} from '../src/workforce/browser-agent.js';

const scope={id:'test',name:'慕雅居',bindingRevision:1,employeeBindings:[selectionOwnerId]};
const sycm='agent-browser-sycm';
const retry={nodeId:'styles',runId:'failed',reportRunId:'original'};
async function setup({sample=false,popup=false,version='0.57.11',keepBI=false}={}){
 let granted=true,blockedDmp=false;
 const opened=[];
 const reader=createAgentReports({enabled:()=>true,monitored:()=>true,supervised:()=>granted,openSession:async site=>{
  opened.push(site);
  return {async open(){},async close(){},async blocked(){return false;},async handoff(){},
   async localSnapshot(){return {condition:blockedDmp&&site==='dmp'?'login':'ok',controls:[],url:reportEntries[site],tables:[],
    scroll:{position:0,up:false,down:false,more:false,report:true,truncated:false}};}};
 }});
 const reportSites=['dmp','sycm','bi'].map(key=>reader.sites().find(s=>s.id==='agent-browser-'+key));
 const sources=reportSites.map(({id})=>({id,required:true,sweep:true,subject:'product',question:'核实花洒成交量',
  why:'核对实际需求',signals:['成交量'],enoughWhen:'有实际成交数据'}));
 const muyajuProcess={category:'卫浴五金',channelGuide:'muyaju',gaps:[],research:{sweep:true,sources}};
 const dispatch={reportSites:reportSites.map(({id,name,revision,executorId,executorRevision})=>
  ({id,name,revision,executorId,executorRevision})),employeeId:selectionOwnerId,employeeName:'慕雅居选品负责人',
  workspaceId:scope.id,bindingRevision:1,skills:[],sources:'browser',muyajuProcess};
 const rows=Array.from({length:popup?8:44},(_,i)=>['花洒'+i,String(i+1)]);
 const dataRows=[['商品名称','成交量'],...rows];
 const artifact={title:'市场排行',body:'花洒样本',evidence:reportEntries.sycm,
  browserObservation:{supervised:true,siteName:reportSites[1].name,siteId:sycm,siteRevision:1,snapshotId:'snapshot',
   observedAt:new Date().toISOString(),sync:{complete:false},tables:[dataRows],
   citations:rows.map((_,i)=>({table:1,row:i+1})),quotes:rows.map(row=>row.join('\t'))}};
 const stations=reportSites.map(({id,name})=>({name,status:id===sycm?'sample':'gap',rows:id===sycm?44:0,subjects:0}));
 const step=(id,capability,status,runId,dependsOn=[])=>({id,title:id,capability,status,runId,dependsOn,attempts:1,artifactIds:[]});
 const gather={...step('gather','browser.investigate','succeeded','original'),artifactIds:['old-sample'],
  reportSaved:[stations[1].name],reportSavedRows:{[stations[1].name]:44},reportResearch:{runId:'original',mode:'study',sites:stations}};
 const failed={...step('styles','analysis.product_styles','failed','failed',['gather']),error:'输出额度耗尽，回复被截断'};
 const nodes=[gather,step('trend','analysis.market_trend','succeeded','trend1',['gather']),
  step('peers','analysis.market_competition','succeeded','peers1',['gather']),failed,
  step('decision','analysis.opportunity','pending',undefined,['trend','peers','styles']),
  step('summary','result.compile','pending',undefined,['decision'])];
 const goal={id:'g',mode:'flow',text:'分析近期有哪些产品方向值得打样',stage:'draft',version:1,messages:[],audit:[],skillData:{},attachments:[],
  artifacts:[{...artifact,id:'old-sample',taskId:gather.id,version:1,runId:gather.runId}],
  flow:{status:'blocked',version:1,supervisorVersion:'0.57.10',calls:9,nodes,
   plan:{dispatch,contract:{version:goalContractVersion,decision:{}}},model:{id:'local'},modelCalls:[],policy:{watchReportProgress:true,guidedReports:true,parallel:3}}};
 if(popup){
  goal.flow.supervisorVersion=version;
  Object.assign(gather,{status:'needs_input',artifactIds:[],browserHandoff:'sycm',browserHandoffIssue:'popup',
   failureKind:'missing_input',error:'生意参谋 网页弹窗挡住了报表。',reportSavedRows:{[stations[1].name]:rows.length}});
  Object.assign(stations[1],{status:'blocked',rows:rows.length});
  stations[2].status='pending';
  if(keepBI){
   Object.assign(stations[2],{status:'sample',rows:rows.length});
   gather.reportSaved.push(stations[2].name);
   gather.reportSavedRows[stations[2].name]=rows.length;
  }
  goal.artifacts=[];
  for(const n of nodes.slice(1))Object.assign(n,{status:'pending',runId:undefined,error:null,attempts:0});
 }
 bindPlan(goal,scope);
 const run={id:gather.runId,status:gather.status,goalId:goal.id,goalVersion:goal.version,purpose:'taskflow',
  flowNodeId:gather.id,input:{capability:gather.capability},reportCheckpoints:{}};
 let data={goals:[goal],runs:[run],models:[]};
 const opts={...reportOptions(data,goal,gather),reportCheckpoints:run.reportCheckpoints,saveReportCheckpoint:entry=>{run.reportCheckpoints[entry.siteId]=entry;}};
 for(const [i,site] of reportSites.entries()){
  const checkpoint=reportCheckpoint(site,i,sources[i],'study',{goal:goal.text,muyajuProcess},opts);
  if(popup&&i===1){
   await checkpoint.observe({url:reportEntries.sycm,title:'市场排行',snapshotId:'previous-sycm',
    observedAt:new Date().toISOString(),tables:[dataRows],market:{category:'卫浴五金'}},stations[i],{finished:['价格带·45-145']});
   assert.equal(run.reportCheckpoints[sycm].artifacts[0].browserObservation.citations.length,8);
   continue;
  }
  if(popup&&i===2){
   if(keepBI)await checkpoint.save({status:'succeeded',artifacts:[{...artifact,evidence:reportEntries.bi,
    browserObservation:{...artifact.browserObservation,siteId:site.id,siteName:site.name}}]},stations[i]);
   continue;
  }
  if(sample&&site.id===sycm){
   await checkpoint.save({status:'succeeded',artifacts:[artifact]},stations[i],true);
   run.reportReadings={[sycm]:run.reportCheckpoints[sycm]};
   artifact.browserObservation.citations.length=3;
   artifact.browserObservation.quotes.length=3;
   artifact.browserObservation.tables[0].length=4;
  }
  await checkpoint.save({status:'succeeded',summary:'已核对',artifacts:site.id===sycm?[artifact]:[],
   ...(site.id!==sycm?{finishedEmpty:true,reportGap:'缺少商品记录'}:{})},stations[i]);
  assert.ok(checkpoint.read());
 }
 const transaction=async fn=>{
  const draft=structuredClone(data),result=await fn(draft);
  data=draft;
  return structuredClone(result);
 };
 const manager=createTaskflowManager({getData:()=>data,transaction,workspace:()=>scope,browserSites:reader.sites,
  inputs:()=>({}),sources:{resolve:()=>[]},event:(g,text)=>g.messages.push({text}),
  skillCall:(id,input,options)=>runBrowserAgent(input,{...reader,...options,modelCall:async()=>({message:{content:'{"action":"no_data"}'}})})});
 return {opened,get goal(){return data.goals[0];},get runs(){return data.runs;},
  action:(kind,extra={})=>transaction(d=>manager.action(d,d.goals[0],{expectedVersion:1,kind,...retry,...extra})),
  async repeatEmpty(){
   const g=data.goals[0],n=g.flow.nodes[0],site=reportSites[0];
   const previous=data.runs[0],run={...previous,id:'again',reportParentRunId:previous.id,
    reportCheckpoints:{[sycm]:structuredClone(previous.reportCheckpoints[sycm])}};
   const options=reportOptions(data,g,n,previous.id);
   const checkpoint=reportCheckpoint(site,0,sources[0],'study',{goal:g.text,muyajuProcess},
    {...options,saveReportCheckpoint:entry=>{run.reportCheckpoints[site.id]=entry;}});
   const saved=checkpoint.read();
   assert.equal(saved.finishedEmpty,true);
   await checkpoint.save(saved,saved.progress);
   n.runId=n.reportResearch.runId=run.id;
   Object.assign(n.reportResearch.sites[0],{resumed:true,summary:'本站已查完，保留原缺口。'});
   data.runs.unshift(run);
  },
  blockDmp(value){blockedDmp=value;},
  reload(){data=JSON.parse(JSON.stringify(data));},revoke(){granted=false;},pump:()=>manager.pump()};
}

const resume={nodeId:'gather',runId:'original'};
test('旧版与新版弹窗暂停后，显式先重查空站，保留原生意参谋 8 行与已读价格带，再继续未查站点',async()=>{
 for(const version of ['0.57.11','0.57.12','0.57.13','0.57.14',supervisorVersion]){
  const task=await setup({popup:true,version});
  task.reload();
  await task.repeatEmpty();
  const saved=structuredClone(task.runs[0].reportCheckpoints[sycm]);
  assert.deepEqual(emptyStationRetry(task.goal).gaps.map(s=>s.name),['达摩盘']);
  const current={...resume,runId:'again'};
  await task.action('retryEmptyStation',current);
  await assert.rejects(task.action('retryEmptyStation',current),/变化/);
  task.reload();
  await task.pump();
  const n=task.goal.flow.nodes[0];
  assert.deepEqual(task.opened,['dmp','sycm','bi'],n.error);
  assert.deepEqual(task.runs.at(-1).reportCheckpoints[sycm],saved);
  const run=task.runs.find(r=>r.id===n.runId);
  const actual=run.reportReadings?.[sycm]||run.reportCheckpoints[sycm];
  assert.deepEqual(actual.cursor,saved.cursor);
  assert.deepEqual(actual.artifacts,saved.artifacts);
  assert.equal(n.reportSavedRows['生意参谋'],8);
  assert.equal(n.reportGapRetry,undefined);
 }
});

test('空站重查中遇到真实登录，交还后不能回退到上轮空站收据，也不能丢掉生意参谋的断点',async()=>{
 const task=await setup({popup:true});
 task.blockDmp(true);
 await task.action('retryEmptyStation',resume);
 await task.pump();
 assert.deepEqual(task.opened,['dmp']);
 assert.equal(task.goal.flow.nodes[0].reportSavedRows['生意参谋'],8);
 task.blockDmp(false);
 task.reload();
 await task.action('retry',resume);
 await task.pump();
 assert.deepEqual(task.opened,['dmp','dmp','sycm','bi']);
 assert.equal(task.goal.flow.nodes[0].reportSavedRows['生意参谋'],8);
});

test('重查空站不重复打开已完成的第三站，普通交还不自动重查空站',async()=>{
 for(const explicit of [true,false]){
  const task=await setup({popup:true,keepBI:true});
  await task.action(explicit?'retryEmptyStation':'retry',resume);
  await task.pump();
  assert.deepEqual(task.opened,explicit?['dmp','sycm']:['sycm'],task.goal.flow.nodes[0].error);
 }
});

test('拒绝过期、跨授权、无原始凭据和真实登录挑战，排队后断点变化也不访问网站',async()=>{
 const task=await setup({popup:true});
 await assert.rejects(task.action('retryEmptyStation',{...resume,runId:'old'}),/变化/);
 task.goal.flow.nodes[0].browserHandoffIssue='login';
 await assert.rejects(task.action('retryEmptyStation',resume),/变化/);
 task.goal.flow.nodes[0].browserHandoffIssue='popup';
 const entry=task.runs[0].reportCheckpoints['agent-browser-dmp'],digest=entry.digest;
 entry.digest='invalid';
 await assert.rejects(task.action('retryEmptyStation',resume),/无法核实/);
 entry.digest=digest;
 await task.action('retryEmptyStation',resume);
 task.runs[0].reportCheckpoints[sycm].artifacts[0].browserObservation.quotes[0]='改写';
 await task.pump();
 assert.deepEqual(task.opened,[]);
 assert.match(task.goal.flow.nodes[0].error,/无法核实/);
 task.revoke();
 await assert.rejects(task.action('retryEmptyStation',resume),/授权/);
});

test('第 4 步从此步继续和回复继续均保留 44 行与已完成分析',async()=>{
 for(const action of ['retry','message']){
  const task=await setup();
  await task.action(action,action==='message'?{intent:'blockedStatus',text:'继续'}:{});
  assert.deepEqual(task.goal.flow.nodes.map(n=>n.status),['succeeded','succeeded','succeeded','pending','pending','pending']);
  assert.equal(task.goal.flow.nodes[0].reportSavedRows['生意参谋'],44);
  assert.deepEqual(task.opened,[]);
 }
});

test('已核实的原始行多于采用行时保留原始数量，不扩大分析证据',async()=>{
 const task=await setup({sample:true});
 task.reload();
 await task.action('retryReportGaps');
 await task.pump();
 assert.deepEqual(task.opened,['dmp','bi']);
 assert.equal(task.goal.flow.nodes[0].reportSavedRows['生意参谋'],44);
 assert.equal(task.runs[0].reportReadings[sycm].artifacts[0].browserObservation.citations.length,44);
 assert.equal(task.runs[0].reportCheckpoints[sycm].artifacts[0].browserObservation.citations.length,3);
});

test('明确补查时只访问达摩盘、边界 BI，复用原样本并更新相关分析',async()=>{
 const task=await setup();
 task.reload();
 assert.deepEqual(selectionGapRetry(task.goal).gaps.map(s=>s.id),['agent-browser-dmp','agent-browser-bi']);
 await task.action('retryReportGaps');
 assert.deepEqual(task.goal.flow.nodes.map(n=>n.status),Array(6).fill('pending'));
 await assert.rejects(task.action('retryReportGaps'),/变化/);
 task.reload();
 await task.pump();
 const n=task.goal.flow.nodes[0];
 assert.deepEqual(task.opened,['dmp','bi'],n.error);
 assert.equal(n.status,'succeeded',n.error);
 assert.equal(n.reportSavedRows['生意参谋'],44);
 assert.equal(n.reportResearch.sites[1].resumed,true);
 assert.equal(task.runs[0].reportCheckpoints[sycm].artifacts[0].browserObservation.citations.length,44);
 assert.equal(task.runs.at(-1).reportCheckpoints[sycm].artifacts[0].browserObservation.citations.length,44);
 assert.equal(n.reportGapRetry,undefined);
});

test('分站补查排队后原凭据失效也不能改成重新访问已有样本的站点',async()=>{
 const task=await setup();
 await task.action('retryReportGaps');
 task.runs[0].reportCheckpoints[sycm].digest='invalid';
 await task.pump();
 assert.deepEqual(task.opened,[]);
 assert.equal(task.goal.flow.nodes[0].status,'needs_input');
 assert.match(task.goal.flow.nodes[0].error,/无法复用/);
});

test('执行步骤区分直接重试和补查，并校验前一次失败的运行编号',async t=>{
 const {goal}=await setup(),calls=[],clicks=[];
 const state={goal:goal.id,goals:[goal],flows:{capabilities:[],modelReady:true}};
 for(const [key,value] of Object.entries({document:{addEventListener(name,fn){if(name==='click')clicks.push(fn);}},
  window:{addEventListener(){}},setInterval:()=>0})){
  const old=Object.getOwnPropertyDescriptor(globalThis,key);
  Object.defineProperty(globalThis,key,{configurable:true,value});
  t.after(()=>old?Object.defineProperty(globalThis,key,old):delete globalThis[key]);
 }
 const ui=createFlowsUI({state,esc:String,badge:String,expandedPanels:new Set(),drafts:{},act:async(...args)=>calls.push(args),toast(){}});
 const html=ui.panel(goal);
 assert.match(html,/从此步继续.*仅补查缺站并更新分析.*生意参谋 44 行.*达摩盘、边界 BI/s);
 const dataset={goal:'g',version:'1',flowRetryGaps:'styles',run:'failed',reportRun:'original'};
 const click=()=>Promise.all(clicks.map(fn=>fn({target:{closest:key=>key.includes('[data-flow-retry-gaps]')?{dataset}:null}})));
 await click();
 goal.flow.nodes[3].runId='newer';
 await click();
 assert.deepEqual(calls,[['retryReportGaps',{expectedVersion:1,...retry},'g']]);
 goal.flow.nodes[0].reportResearch.sites[0].rows=1;
 assert.doesNotMatch(ui.panel(goal),/仅补查缺站并更新分析/);
 const blocked=(await setup({popup:true})).goal;
 state.goals=[blocked];
 assert.match(ui.panel(blocked),/重查空站并继续.*生意参谋 8 行.*重查达摩盘/s);
 const retryEmpty=()=>Promise.all(clicks.map(fn=>fn({target:{closest:key=>key.includes('[data-flow-retry-empty]')?
  {dataset:{goal:'g',version:'1',flowRetryEmpty:'gather',run:'original'}}:null}})));
 await retryEmpty();
 blocked.flow.nodes[0].runId='newer';
 await retryEmpty();
 assert.deepEqual(calls.slice(1),[['retryEmptyStation',{expectedVersion:1,...resume},'g']]);
 assert.doesNotMatch(ui.panel(blocked),/重查空站并继续/);
});

test('拒绝过期按钮、变化的权限和被篡改的原始证据，已有记录保持有效',async()=>{
 const task=await setup();
 await assert.rejects(task.action('retryReportGaps',{reportRunId:'stale'}),/变化/);
 const saved=task.runs[0].reportCheckpoints[sycm];
 saved.artifacts[0].browserObservation.quotes[0]='改写';
 await assert.rejects(task.action('retryReportGaps'),/无法核实/);
 task.revoke();
 await assert.rejects(task.action('retryReportGaps'),/授权/);
 assert.equal(task.goal.flow.nodes[0].status,'succeeded');
 assert.notEqual(task.goal.artifacts[0].status,'superseded');
 assert.deepEqual(task.opened,[]);
});
