import {goalContractVersion} from '../src/taskflows/contract.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {selectionOwnerId} from '../public/employee-categories.js';
import {selectionGapRetry} from '../public/deliberation.js';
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
async function setup({sample=false}={}){
 let granted=true;
 const opened=[];
 const reader=createAgentReports({enabled:()=>true,monitored:()=>true,supervised:()=>granted,openSession:async site=>{
  opened.push(site);
  return {async open(){},async close(){},async blocked(){return false;},async handoff(){},
   async localSnapshot(){return {condition:'ok',controls:[],url:reportEntries[site],tables:[],
    scroll:{position:0,up:false,down:false,more:false,report:true,truncated:false}};}};
 }});
 const reportSites=['dmp','sycm','bi'].map(key=>reader.sites().find(s=>s.id==='agent-browser-'+key));
 const sources=reportSites.map(({id})=>({id,required:true,sweep:true,subject:'product',question:'核实花洒成交量',
  why:'核对实际需求',signals:['成交量'],enoughWhen:'有实际成交数据'}));
 const muyajuProcess={category:'卫浴五金',channelGuide:'muyaju',gaps:[],research:{sweep:true,sources}};
 const dispatch={reportSites:reportSites.map(({id,name,revision,executorId,executorRevision})=>
  ({id,name,revision,executorId,executorRevision})),employeeId:selectionOwnerId,employeeName:'慕雅居选品负责人',
  workspaceId:scope.id,bindingRevision:1,skills:[],sources:'browser',muyajuProcess};
 const rows=Array.from({length:44},(_,i)=>['花洒'+i,String(i+1)]);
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
 bindPlan(goal,scope);
 const run={id:gather.runId,status:'succeeded',goalId:goal.id,goalVersion:goal.version,purpose:'taskflow',
  flowNodeId:gather.id,input:{capability:gather.capability},reportCheckpoints:{}};
 let data={goals:[goal],runs:[run],models:[]};
 const opts={...reportOptions(data,goal,gather),reportCheckpoints:run.reportCheckpoints,saveReportCheckpoint:entry=>{run.reportCheckpoints[entry.siteId]=entry;}};
 for(const [i,site] of reportSites.entries()){
  const checkpoint=reportCheckpoint(site,i,sources[i],'study',{goal:goal.text,muyajuProcess},opts);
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
  reload(){data=JSON.parse(JSON.stringify(data));},revoke(){granted=false;},pump:()=>manager.pump()};
}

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
