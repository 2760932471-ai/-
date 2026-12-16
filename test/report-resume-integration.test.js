import test from 'node:test';
import assert from 'node:assert/strict';
import {selectionOwnerId} from '../public/employee-categories.js';
import {supervisorVersion} from '../public/deliberation.js';
import {createAgentReports} from '../src/browser/agent-reports.js';
import {reportEntries} from '../src/browser/report-sites.js';
import {flowDefaults} from '../src/taskflows/catalog.js';
import {goalContractVersion} from '../src/taskflows/contract.js';
import {createTaskflowManager} from '../src/taskflows/manager.js';
import {runBrowserAgent} from '../src/workforce/browser-agent.js';

const sycm='agent-browser-sycm',dmp='agent-browser-dmp';
const workspace={id:'demo',name:'慕雅居',bindingRevision:1,employeeBindings:[selectionOwnerId]};
const text='99–199 元手持花洒，近期哪些产品方向值得打样。';
function setup({beforeDecision,searchRanking=false}={}){
 let blocked=true,granted=true,manager,data;
 const opened=[],calls=[],beforeDmp=[];
 const reader=createAgentReports({enabled:()=>true,supervised:site=>granted||site!=='sycm',monitored:()=>true,openSession:async site=>{
  opened.push(site);
  if(site==='dmp')beforeDmp.push(!!data.runs[0].reportCheckpoints?.[sycm]);
  return {async open(){},async close(){},async blocked(){return false;},async handoff(){},
   async localSnapshot(){return {condition:blocked&&site==='dmp'?'login':'ok',controls:[],url:reportEntries[site],
    tables:site==='sycm'&&searchRanking?[[['搜索词','搜索人数','支付转化率'],['静音手持花洒','113','2.1%']]]:
     [[['商品名称','商品价格','成交量'],['静音手持花洒','129','113']]],
    scroll:{position:0,up:false,down:false,more:false,report:true,truncated:false}};}};
 }});
 const reportSites=[sycm,dmp].map(id=>reader.sites().find(s=>s.id===id));
 const sources=reportSites.map(({id})=>({id,required:true,subject:'product',question:'核实成交量',why:'核对实际需求',signals:['成交量'],enoughWhen:'有实际成交数据'}));
 if(searchRanking)Object.assign(sources[0],{subject:'keyword',question:'核实搜索需求',signals:['搜索人数'],enoughWhen:'能核对需求量'});
 const dispatch={reportSites,skills:[],employeeId:selectionOwnerId,employeeName:'慕雅居选品负责人',workspaceId:workspace.id,
  bindingRevision:workspace.bindingRevision,muyajuProcess:{category:'花洒',gaps:[],
   research:{decision:'是否打样',hypothesis:'近期有需求',counterexample:'只有一家成交',finishWhen:'核对两站',sources}}};
 const node={id:'gather',title:'按选品方向分渠道取证',capability:'browser.investigate',status:'pending',dependsOn:[],artifactIds:[],attempts:0};
 const goal={id:'test',stage:'draft',mode:'flow',version:1,messages:[],artifacts:[],audit:[],skillData:{},attachments:[],text,
  flow:{version:1,supervisorVersion,plan:{dispatch,contract:{version:goalContractVersion,decision:{}}},calls:0,nodes:[node],
   status:'running',modelCalls:[],model:{id:'test'},policy:{...flowDefaults(),monitorReports:true}}};
 data={models:[],runs:[],goals:[goal]};
 // Keep writes isolated just like platform.transaction. Restart also
 // removes all in-memory object references and non-JSON properties.
 const transaction=async fn=>{
  const draft=structuredClone(data);
  const result=await fn(draft);
  data=draft;
  return structuredClone(result);
 };
 const boot=()=>{
  manager=createTaskflowManager({workspace:()=>workspace,getData:()=>data,transaction,browserSites:reader.sites,
   inputs:()=>({}),sources:{resolve:()=>[]},event:(g,text)=>g.messages.push({text}),
   skillCall:async(id,input,options)=>{
    assert.equal(id,'browser.investigate');
    return runBrowserAgent(input,{...reader,...options,modelCall:async(_,messages)=>{
     const c=JSON.parse(messages[1].content);
     calls.push(c.phase);
     if(c.page)await beforeDecision?.(c.page);
     const decision=c.page?{action:'finish',evidence:[{snapshotId:c.page.snapshotId,table:1,row:1}]}:{};
     return {message:{content:JSON.stringify(decision)}};
    }});
   }});
 };
 boot();
 return {opened,calls,beforeDmp,get g(){return data.goals[0];},get n(){return this.g.flow.nodes[0];},get runs(){return data.runs;},
  snapshot:()=>JSON.stringify(data),restart(snapshot=JSON.stringify(data)){data=JSON.parse(snapshot);boot();},
  authorize(){blocked=false;},revokeSycm(){granted=false;},
  async pump(){await manager.pump();},
  async action(kind,patch){await transaction(d=>manager.action(d,d.goals[0],{kind,expectedVersion:this.g.version,nodeId:this.n.id,runId:this.n.runId,...patch}));}};
}

test('a persisted report receipt survives a blocked site and a workbench restart without repeating the successful site',async()=>{
 const task=setup();
 await task.pump();
 assert.equal(task.n.status,'needs_input',task.n.error);
 assert.deepEqual(task.opened,['sycm','dmp'],task.n.error);
 const firstRun=task.n.runId;
 const saved=task.runs[0].reportCheckpoints?.[sycm];
 assert.ok(saved,'missing SYCM receipt in the original run');
 assert.equal(Object.hasOwn(saved,'inProgress'),false);
 assert.deepEqual(task.beforeDmp,[true],'persist the first site before opening the second');
 const stage=task.g.artifacts.find(a=>a.reportStage);
 assert.ok(stage,'expected a stage report while the second site is blocked');
 assert.match(stage.body,/静音手持花洒/);
 assert.match(stage.body,/达摩盘/);
 task.restart();
 task.authorize();
 await task.action('retry');
 await task.pump();
 assert.equal(task.n.status,'succeeded',task.n.error);
 assert.notEqual(task.n.runId,firstRun);
 assert.equal(task.g.version,1);
 assert.deepEqual(task.opened,['sycm','dmp','dmp']);
 const latest=task.runs.find(r=>r.id===task.n.runId);
 const observation=latest.result.artifacts.find(a=>a.browserObservation?.siteId===sycm)?.browserObservation;
 assert.equal(observation?.snapshotId,saved.artifacts[0].browserObservation.snapshotId);
 assert.equal(observation.sync.resumed,true);
 assert.ok(latest.result.artifacts.some(a=>a.browserObservation?.siteId===dmp));
});

test('a 0.56.1 task persists a cited sample before the first decision and retries an unfinished source after a crash',async()=>{
 const waiting=Promise.withResolvers(),release=Promise.withResolvers();
 const task=setup({searchRanking:true,beforeDecision:page=>{waiting.resolve(page);return release.promise;}});
 task.g.flow.supervisorVersion='0.56.1';
 const running=task.pump();
 let snapshot,firstRun,firstObservation;
 try{
  const page=await Promise.race([waiting.promise,running]);
  assert.ok(page,task.n.error||'expected a pending browser decision');
  assert.deepEqual(task.opened,['sycm']);
  assert.equal(task.calls.length,1);
  assert.equal(task.n.status,'running');
  firstRun=task.n.runId;
  const receipt=task.runs[0].reportCheckpoints?.[sycm];
  assert.equal(receipt?.inProgress,true,'the pending model call must not hold up checkpoint persistence');
  firstObservation=JSON.parse(JSON.stringify(receipt.artifacts[0].browserObservation));
  assert.equal(firstObservation.snapshotId,task.runs[0].trace.find(e=>e.phase==='browser_observation').snapshotId);
  assert.equal(firstObservation.citations[0].sourceRow,1);
  assert.equal(firstObservation.sync.complete,false);
  assert.match(firstObservation.quotes[0],/静音手持花洒.*113/);
  const report=task.g.artifacts.find(a=>a.reportStage&&a.status!=='superseded');
  assert.match(report?.body,/静音手持花洒/);
  assert.match(report.body,/搜索人数 113/);
  assert.equal(report.partial,true);
  await task.action('stageReport');
  assert.equal(task.n.status,'running');
  assert.deepEqual(task.opened,['sycm']);
  assert.equal(task.calls.length,1);
  snapshot=task.snapshot();
 }finally{
  release.resolve();
  await running;
 }
 const verified=JSON.parse(task.snapshot()).runs[0];
 assert.equal(verified.reportReadings[sycm].inProgress,true);
 assert.deepEqual(verified.reportReadings[sycm].artifacts[0].browserObservation,firstObservation);
 assert.equal(Object.hasOwn(verified.reportCheckpoints[sycm],'inProgress'),false);
 // Discard everything that happened after the in-flight snapshot.
 task.restart(snapshot);
 task.opened.length=0;
 task.runs[0].status='interrupted';
 task.n.status='failed';
 task.g.flow.status='blocked';
 await task.action('stageReport');
 assert.deepEqual(task.opened,[]);
 task.authorize();
 await task.action('retry');
 await task.pump();
 assert.deepEqual(task.opened,['sycm','dmp']);
 assert.equal(task.n.status,'succeeded',task.n.error);
 const interrupted=task.runs.find(r=>r.id===firstRun);
 assert.deepEqual(interrupted.reportCheckpoints[sycm].artifacts[0].browserObservation,firstObservation);
 assert.equal(Object.hasOwn(task.runs[0].reportCheckpoints[sycm],'inProgress'),false);
});

test('stage report uses the current blocked run only and never reopens either site',async()=>{
 const task=setup();
 await task.pump();
 assert.equal(task.n.status,'needs_input',task.n.error);
 task.restart();
 const priorCalls=[...task.calls];
 await assert.rejects(task.action('stageReport',{runId:'another-run'}));
 await task.action('stageReport');
 await task.pump();
 assert.deepEqual(task.opened,['sycm','dmp']);
 assert.deepEqual(task.calls,priorCalls);
 const report=task.g.artifacts.find(a=>a.reportStage&&a.status!=='superseded');
 assert.ok(report);
 assert.match(report.body,/静音手持花洒/);
 assert.match(report.body,/尚无可引用记录的来源有 达摩盘/);
 assert.doesNotMatch(report.body,/来源　达摩盘/);
 assert.equal(task.g.version,1);
 task.revokeSycm();
 await assert.rejects(task.action('stageReport'),/尚无.*原始记录/);
 assert.deepEqual(task.opened,['sycm','dmp']);
});

test('0.56.1 interruption recovers only a verifiable prior receipt and promotes it to a durable checkpoint',async()=>{
 const task=setup();
 await task.pump();
 const prior=task.runs[0];
 delete prior.reportCheckpoints;
 task.g.flow.supervisorVersion='0.56.1';
 task.g.artifacts=task.g.artifacts.filter(a=>!a.reportStage);
 task.g.messages=task.g.messages.filter(m=>!m.reportStageFor);
 delete task.n.stageArtifactId;
 // Simulate restarting the service after clicking continue in the old app.
 task.n.runId='interrupted';
 task.n.status='failed';
 task.runs.unshift({id:task.n.runId,status:'interrupted',goalId:task.g.id,goalVersion:1,
  flowNodeId:task.n.id,purpose:'taskflow',input:{capability:task.n.capability}});
 task.restart();
 await task.action('retry');
 await task.pump();
 assert.deepEqual(task.opened,['sycm','dmp','dmp']);
 assert.ok(task.runs[0].reportCheckpoints[sycm]);
 assert.ok(task.g.artifacts.some(a=>a.reportStage));
 assert.equal(task.n.status,'needs_input');
 task.restart();
 task.authorize();
 await task.action('retry');
 await task.pump();
 assert.equal(task.n.status,'succeeded',task.n.error);
 assert.deepEqual(task.opened,['sycm','dmp','dmp','dmp']);
});
