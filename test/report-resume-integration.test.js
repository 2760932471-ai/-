import test from 'node:test';
import assert from 'node:assert/strict';
import {selectionOwnerId} from '../public/employee-categories.js';
import {supervisorVersion} from '../public/deliberation.js';
import {createAgentReports} from '../src/browser/agent-reports.js';
import {reportEntries} from '../src/browser/report-sites.js';
import {flowDefaults} from '../src/taskflows/catalog.js';
import {goalContractVersion} from '../src/taskflows/contract.js';
import {createTaskflowManager} from '../src/taskflows/manager.js';
import {runSelectionAnalysis} from '../src/workforce/selection-analysis.js';
import {runOpportunity} from '../src/workforce/selection-opportunity.js';
import {runBrowserAgent} from '../src/workforce/browser-agent.js';

const sycm='agent-browser-sycm',dmp='agent-browser-dmp';
const workspace={id:'demo',name:'慕雅居',bindingRevision:1,employeeBindings:[selectionOwnerId]};
const text='99–199 元手持花洒，近期哪些产品方向值得打样。';
const direction={name:'静音手持花洒',priority:'优先验证',scenario:'夜间淋浴',
  observation:'报表中出现静音手持花洒。',hypothesis:'夜间使用的人可能在意水声。',
  alternative:'静音也可能只是商品命名。',test:'在相同水压下盲测普通款与静音款。',
  goWhen:'使用者能辨别且偏好静音款时再验证样品。',stopWhen:'盲测无差别时放弃静音改动。',citationIds:['q1']};
function qualitativeResponse(){
 return {decision:'verify',path:'new',directions:[direction],
   ownFit:'本店现有款待核对。',competitors:[],supplyChecks:['核对样件可得性。'],
   limits:['仅为一个商品样本，未证明需求规模。']};
}
function setup({beforeDecision,searchRanking=false,noMatch=false,irrelevant=false,modelCall}={}){
 let blocked=true,granted=true,manager,data;
 const opened=[],calls=[],beforeDmp=[];
 const reader=createAgentReports({enabled:()=>true,supervised:site=>granted||site!=='sycm',monitored:()=>true,openSession:async site=>{
  opened.push(site);
  if(site==='dmp')beforeDmp.push(!!data.runs[0].reportCheckpoints?.[sycm]);
  return {async open(){},async close(){},async blocked(){return false;},async handoff(){},
   async localSnapshot(){return {condition:blocked&&site==='dmp'?'login':'ok',controls:[],url:reportEntries[site],
    tables:irrelevant?[[['商品名称','商品价格','成交量'],['厨房水槽','139','987']]]:site==='sycm'&&searchRanking?[[['搜索词','搜索人数','支付转化率'],['静音手持花洒','113','2.1%']]]:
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
 if(modelCall)data.models.push({id:'test',model:'test',revision:1,secretEnv:'MODEL_SECRET_REASSESS_TEST',lastTest:{status:'succeeded',revision:1}});
 // Keep writes isolated just like platform.transaction. Restart also
 // removes all in-memory object references and non-JSON properties.
 const transaction=async fn=>{
  const draft=structuredClone(data);
  const result=await fn(draft);
  data=draft;
  return structuredClone(result);
 };
 const boot=()=>{
  manager=createTaskflowManager({workspace:()=>workspace,getData:()=>data,transaction,browserSites:reader.sites,modelCall,
   inputs:()=>({}),sources:{resolve:()=>[]},event:(g,text)=>g.messages.push({text}),
   skillCall:async(id,input,options)=>{
    const answer=value=>async()=>({message:{content:JSON.stringify(value)}});
    if(['analysis.market_trend','analysis.market_competition','analysis.product_styles','analysis.keyword_demand'].includes(id))return runSelectionAnalysis(id,input,{model:{},modelCall:answer({
     findings:[],nextQuestions:['核实成交的统计期间']})});
    if(id==='analysis.opportunity'&&input.muyajuProcess?.qualitative)
     return runOpportunity(input,modelCall?options:{model:{},modelCall:answer(qualitativeResponse())});
    if(id==='analysis.opportunity')return runOpportunity(input,{model:{},modelCall:answer({
     decision:'hold',path:'unknown',direction:'暂缓打样',reasons:[{text:'单次报表不能证明增长趋势。',citationIds:['q1']}],
     competitors:[],requirements:[],supplyChecks:[],limits:[]})});
    assert.equal(id,'browser.investigate');
    return runBrowserAgent(input,{...reader,...options,modelCall:async(_,messages)=>{
     const c=JSON.parse(messages[1].content);
     calls.push(c.phase);
     if(c.page)await beforeDecision?.(c.page);
     const decision=c.page&&noMatch?{action:'no_data'}:c.page?{action:'finish',evidence:[{snapshotId:c.page.snapshotId,table:1,row:1}]}:{};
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

test('a clean no-match in a selection study yields cited clues and can resume an exhausted 0.56.2 station',async()=>{
 const task=setup({searchRanking:true,noMatch:true});
 task.authorize();
 await task.pump();
 assert.equal(task.n.status,'succeeded',task.n.error);
 const run=task.runs[0];
 assert.equal(run.result.artifacts.length,2);
 const line=run.result.artifacts.find(f=>f.browserObservation.siteId===sycm);
 assert.ok(line.browserObservation.sync.clueOnly);
 assert.equal(line.browserObservation.sync.complete,false);
 assert.deepEqual(line.browserObservation.quotes,['静音手持花洒\t113\t2.1%']);
 assert.match(run.result.reportGaps.join(' '),/仅用于局部分析/);
 assert.match(task.g.artifacts.findLast(a=>a.reportStage).body,/搜索人数 113/);
 // The previous release saved the raw projection and returned no artifacts.
 const raw=JSON.parse(JSON.stringify(run.reportReadings[sycm]));
 assert.equal(raw.inProgress,true);
 const snapshot=JSON.parse(task.snapshot()),prior=snapshot.runs[0],g=snapshot.goals[0],n=g.flow.nodes[0];
 const reportGaps=['生意参谋 未读到匹配的报表数据行。','达摩盘 未读到匹配的报表数据行。'];
 const error=reportGaps.join(' ');
 Object.assign(prior,{status:'needs_input',error,reportCheckpoints:{[sycm]:raw},
  result:{status:'needs_input',summary:error,reportGaps,reportRetryable:true,artifacts:[]}});
 delete prior.reportReadings;
 Object.assign(n,{status:'needs_input',error,missing:[error],reportGaps,reportRetryable:true,artifactIds:[],reportSaved:['生意参谋'],reportSavedRows:{生意参谋:1}});
 delete n.stageArtifactId;
 g.flow.status='blocked';
 g.flow.supervisorVersion='0.56.2';
 g.artifacts=[];
 task.restart(JSON.stringify(snapshot));
 task.opened.length=0;
 await task.action('retry');
 await task.pump();
 assert.equal(task.n.status,'succeeded',task.n.error);
 assert.deepEqual(task.opened,['dmp']);
 const next=task.runs[0];
 assert.deepEqual(next.reportReadings[sycm],raw);
 const reused=next.result.artifacts.find(a=>a.browserObservation.siteId===sycm).browserObservation;
 assert.ok(reused.sync.resumed&&reused.sync.clueOnly&&!reused.sync.complete);
 assert.equal(reused.snapshotId,line.browserObservation.snapshotId);
});

test('已排除全部样本的站点也可交接，下一站两次接管和重启都不应重查上一站',async()=>{
 const task=setup({irrelevant:true,noMatch:true});
 await task.pump();
 assert.deepEqual(task.opened,['sycm','dmp']);
 assert.equal(task.n.status,'needs_input');
 for(let i=0;i<2;i++){
  const checkpoint=task.runs[0].reportCheckpoints?.[sycm];
  assert.equal(checkpoint?.finishedEmpty,true,JSON.stringify(checkpoint?.progress));
  assert.equal(checkpoint.artifacts.length,0);
  task.restart();
  if(i)task.authorize();
  await task.action('retry');
  await task.pump();
  assert.equal(task.opened.filter(id=>id==='sycm').length,1);
  assert.equal(task.n.reportResearch.sites[0].resumed,true);
  assert.equal(task.n.reportResearch.sites[0].status,'gap');
 }
 assert.deepEqual(task.opened,['sycm','dmp','dmp','dmp']);
 const stage=task.g.artifacts.findLast(a=>a.reportStage&&a.status!=='superseded');
 assert.match(stage?.body,/排除原因/);
 assert.doesNotMatch(stage.body,/厨房水槽|987/);
 assert.equal(task.runs[0].result.artifacts.length,0);
});

test('irrelevant rows are explained on exhaustion without manufacturing an accepted report',async()=>{
 const task=setup({irrelevant:true,noMatch:true});
 task.authorize();
 await task.pump();
 assert.equal(task.n.status,'needs_input');
 assert.equal(task.n.reportRetryable,true);
 const gap=task.g.artifacts.find(a=>a.reportStage);
 assert.ok(gap?.partial,task.n.error);
 assert.match(gap.body,/排除原因/);
 assert.match(gap.body,/未匹配目标品类/);
 assert.doesNotMatch(gap.body,/厨房水槽|987/);
 assert.equal(task.runs[0].result.artifacts.length,0);
 assert.deepEqual(task.opened,['sycm','dmp']);
});

function legacySelection(task,additional=[]){
 const {flow:f}=task.g,{dispatch,contract}=f.plan;
 const consumer='analysis.customer_feedback',trend='analysis.market_trend';
 f.supervisorVersion='0.56.3';
 dispatch.requiresTmall=dispatch.consumer=true;
 dispatch.reviewQuery='手持花洒';
 dispatch.skills=[{id:trend},{id:consumer},...additional.map(id=>({id:'analysis.'+id}))];
 const tmall={id:'tmall',name:'天猫商品评价'};
 dispatch.muyajuProcess.research.sources.push(tmall);
 dispatch.muyajuProcess.sources=[tmall];
 task.n.browserHandoff='tmall';
 task.n.tmallResumeRunId=task.n.runId;
 const step=(id,capability,dependsOn)=>({id,capability,dependsOn,status:'pending',artifactIds:[],attempts:0,title:id});
 f.nodes.push(step('trend',trend,['gather']),step('feedback',consumer,['gather']),
  ...additional.map(id=>step(id,'analysis.'+id,['gather'])),
  step('decision','analysis.opportunity',['trend','feedback',...additional]),step('summary','result.compile',['decision']));
 f.plan.nodes=structuredClone(f.nodes);
 contract.decision.deliverables=dispatch.skills.map(s=>s.id);
 contract.requirements=f.nodes.map(s=>({...s,dependsOn:s.dependsOn.map(id=>f.nodes.find(x=>x.id===id).capability)}));
 f.plan.checks=f.nodes.slice(0,-1).map(({capability,title})=>({kind:'artifact',minimum:1,label:title,capability}));
 f.supervision={sources:[],methods:structuredClone(dispatch.skills),work:[],records:{},changes:[]};
}

test('0.56.3 选品旧任务用已有报表交给后续分析，不重开任何页面，也不把天猫标为已完成',async()=>{
 const task=setup();
 await task.pump();
 legacySelection(task);
 task.restart();
 const runId=task.n.runId,opened=[...task.opened],calls=[...task.calls];
 await assert.rejects(task.action('finishResearch',{runId:'stale'}),/已变化/);
 await task.action('finishResearch');
 const f=task.g.flow;
 assert.equal(task.n.reportResumeRunId,runId);
 assert.equal(task.n.browserHandoff,undefined);
 assert.equal(task.n.tmallResumeRunId,undefined);
 for(const nodes of [f.nodes,f.plan.nodes]){
  assert.deepEqual(nodes.map(s=>s.id),['gather','trend','decision','summary']);
  assert.deepEqual(nodes.at(-2).dependsOn,['trend']);
 }
 assert.deepEqual(f.plan.contract.requirements.at(-2).dependsOn,['analysis.market_trend']);
 assert.deepEqual(f.plan.contract.decision.deliverables,['analysis.market_trend']);
 assert.equal(f.plan.dispatch.requiresTmall,false);
 assert.doesNotMatch(JSON.stringify([f.plan.checks,f.plan.dispatch.skills,f.supervision.methods]),/customer_feedback/);
 assert.ok(f.plan.dispatch.muyajuProcess.research.sources.every(s=>s.id!=='tmall'));
 await assert.rejects(task.action('finishResearch'),/已变化/);
 task.restart();
 await task.pump();
 assert.equal(task.n.status,'succeeded',task.n.error);
 assert.equal(task.g.flow.nodes[1].status,'pending');
 assert.equal(task.runs[0].reportParentRunId,runId);
 assert.equal(task.runs[0].result.artifacts[0].browserObservation.sync.resumed,true);
 assert.match(task.n.reportGaps.join(' '),/达摩盘/);
 for(const id of ['trend','decision','summary']){
  await task.pump();
  const node=task.g.flow.nodes.find(s=>s.id===id);
  assert.equal(node.status,'succeeded',id+' '+node.error);
 }
 assert.equal(task.g.stage,'review');
 assert.equal(task.g.flow.supervision.verdict.state,'partial');
 assert.match(task.g.artifacts.find(a=>a.taskId==='summary').body,/单次报表不能证明增长趋势/);
 assert.deepEqual(task.opened,opened);
 assert.deepEqual(task.calls,calls);
});

test('仅用已有报表要求可核对的同任务断点，不接受已撤权、全量或被改写的记录',async()=>{
 const task=setup();
 await task.pump();
 const before=task.snapshot();
 task.n.reportResearch.mode='daily';
 await assert.rejects(task.action('finishResearch'),/逐日/);
 task.restart(before);
 task.runs[0].reportCheckpoints[sycm].digest='invalid';
 await assert.rejects(task.action('finishResearch'),/相关报表行/);
 task.restart(before);
 task.revokeSycm();
 await assert.rejects(task.action('finishResearch'),/相关报表行/);
 assert.equal(task.n.status,'needs_input');
 assert.deepEqual(task.opened,['sycm','dmp']);
});

test('取证进行中转入分析，迟到的页面决定不覆盖断点，不发起新的访问',async()=>{
 const waiting=Promise.withResolvers(),release=Promise.withResolvers();
 const task=setup({searchRanking:true,beforeDecision:page=>{waiting.resolve(page);return release.promise;}});
 const running=task.pump();
 try{
  await Promise.race([waiting.promise,running]);
  assert.equal(task.n.status,'running');
  await task.action('finishResearch');
 }finally{release.resolve();await running;}
 assert.equal(task.runs[0].status,'interrupted');
 assert.equal(task.n.status,'pending');
 await task.pump();
 assert.equal(task.n.status,'succeeded',task.n.error);
 const o=task.runs[0].result.artifacts[0].browserObservation;
 assert.equal(o.sync.complete,false);
 assert.equal(o.sync.clueOnly,true);
 assert.deepEqual(task.opened,['sycm']);
 assert.equal(task.calls.length,1);
});

test('旧计划只有线上评价专项，转为核对已有报表时仍能交付有引用的阶段结论',async()=>{
 const task=setup();
 await task.pump();
 legacySelection(task);
 const f=task.g.flow;
 for(const nodes of [f.nodes,f.plan.nodes,f.plan.contract.requirements]){
  nodes.splice(1,1);
  nodes.find(s=>s.id==='decision').dependsOn.shift();
 }
 f.plan.contract.decision.deliverables.shift();
 f.plan.checks.splice(1,1);
 f.plan.dispatch.skills.shift();
 await task.action('finishResearch');
 for(let i=0;i<4;i++)await task.pump();
 assert.equal(task.g.stage,'review',task.g.flow.nodes.map(s=>s.error).join(' '));
 assert.equal(task.g.flow.supervision.verdict.state,'partial');
 assert.deepEqual(task.opened,['sycm','dmp']);
 assert.ok(task.g.artifacts.some(a=>a.opportunity&&a.evidenceItems.length));
 assert.ok(task.g.artifacts.some(a=>a.skillId==='analysis.market_trend'&&a.citations.length));
});

test('旧任务直接重试时也不回到天猫，已完成的分站保持复用',async()=>{
 const task=setup();
 await task.pump();
 legacySelection(task);
 task.restart();
 task.authorize();
 await task.action('retry');
 await task.pump();
 assert.equal(task.n.status,'succeeded',task.n.error);
 assert.equal(task.g.flow.plan.dispatch.requiresTmall,false);
 assert.deepEqual(task.opened,['sycm','dmp','dmp']);
 assert.equal(task.g.flow.nodes.some(n=>n.id==='feedback'),false);
});

test('0.56.3 七步均已完成的待补证选品任务只复用原引文，经主办和独立复核生成定性报告',async t=>{
 const priorSecret=process.env.MODEL_SECRET_REASSESS_TEST;
 process.env.MODEL_SECRET_REASSESS_TEST='local-fixture';
 t.after(()=>{
  if(priorSecret===undefined)delete process.env.MODEL_SECRET_REASSESS_TEST;
  else process.env.MODEL_SECRET_REASSESS_TEST=priorSecret;
 });
 const calls=[];
 const task=setup({modelCall:async(_,messages)=>{
  const request=JSON.parse(messages[1].content);
  calls.push(request);
  const reply=value=>({message:{content:JSON.stringify(value)}});
  if(request.phase==='employee_recommendation')return reply({direction:direction.name,refs:['e1'],
   reason:direction.observation+direction.hypothesis+direction.alternative,check:direction.test+direction.stopWhen,objection:''});
  if(request.phase==='goal_review')return reply({state:'enough',refs:['e1'],objections:[],
   reason:'原表商品名可支持静音方向的对照验证，不能证明普遍需求。',
   adviceReview:{decision:'support',reason:'只建议验证，盲测无差别就停止。',refs:['e1']}});
  assert.equal(request.phase,'analysis.opportunity');
  assert.equal(request.muyajuProcess.qualitative,true);
  return reply(qualitativeResponse());
 }});
 const {dispatch}=task.g.flow.plan;
 for(const source of dispatch.muyajuProcess.research.sources)source.required=false;
 legacySelection(task,['market_competition','product_styles','keyword_demand']);
 dispatch.commission={mode:'lead',employeeId:selectionOwnerId,employeeName:dispatch.employeeName,
  revision:workspace.bindingRevision,goal:text,completionCriteria:'给出可验证的打样方向'};
 task.restart();
 for(let i=0;i<7;i++)await task.pump();
 const {flow}=task.g;
 assert.equal(task.g.stage,'review',JSON.stringify(flow.nodes.map(n=>[n.id,n.status,n.error])));
 assert.deepEqual(flow.nodes.map(n=>n.status),Array(7).fill('succeeded'));
 assert.equal(flow.supervision.verdict.state,'partial');
 const prior=flow.nodes.at(-2),patch={nodeId:prior.id,runId:prior.runId};
 const retained=flow.nodes.slice(0,-2).map(n=>[n.runId,n.artifactIds]);
 const before=task.runs.length,opened=[...task.opened],browserCalls=[...task.calls];
 calls.length=0;
 task.restart();
 const revoked=setup();
 revoked.restart(task.snapshot());
 revoked.g.flow.plan.dispatch.reportSites[0].revision++;
 await assert.rejects(revoked.action('qualitativeReport',patch),/报表网站|授权/);
 revoked.restart(task.snapshot());
 revoked.revokeSycm();
 await assert.rejects(revoked.action('qualitativeReport',patch),/报表网站|授权/);
 await assert.rejects(task.action('qualitativeReport',{...patch,runId:'stale'}),/已变化/);
 await task.action('qualitativeReport',patch);
 await assert.rejects(task.action('qualitativeReport',patch),/已变化/);
 task.restart();
 await task.pump();
 await task.pump();
 const current=task.g.flow;
 assert.equal(task.g.stage,'review',JSON.stringify(current.nodes.map(n=>[n.id,n.status,n.error])));
 assert.deepEqual(current.nodes.map(n=>n.status),Array(7).fill('succeeded'));
 assert.equal(task.runs.length,before+2);
 assert.deepEqual(current.nodes.slice(0,-2).map(n=>[n.runId,n.artifactIds]),retained);
 assert.notEqual(current.nodes.at(-2).runId,prior.runId);
 assert.deepEqual(task.opened,opened);
 assert.deepEqual(task.calls,browserCalls);
 assert.deepEqual(calls.map(c=>c.phase),['employee_recommendation','goal_review','analysis.opportunity']);
 assert.equal(calls[0].evidence.length,1);
 assert.match(JSON.stringify(calls[0].evidence[0]),/静音手持花洒/);
 assert.equal(calls[1].advice.direction,direction.name);
 assert.equal(current.supervision.verdict.adviceReview?.decision,'support');
 assert.equal(current.supervision.verdict.state,'enough',current.supervision.verdict.issues.join(' '));
 assert.equal(current.supervision.verdict.qualitative,true);
 const artifact=node=>task.g.artifacts.find(a=>node.artifactIds.includes(a.id));
 const report=artifact(current.nodes.at(-2));
 assert.equal(artifact(prior).status,'superseded');
 assert.equal(artifact(flow.nodes.at(-1)).status,'superseded');
 assert.equal(report.opportunity.qualitative,true);
 assert.equal(report.opportunity.decision,'verify');
 assert.equal(report.opportunity.directions[0].priority,'优先验证');
 assert.match(report.body,/静音手持花洒/);
 assert.match(report.body,/盲测无差别/);
 assert.match(artifact(current.nodes.at(-1)).body,/静音手持花洒/);
 await assert.rejects(task.action('qualitativeReport',{...patch,runId:current.nodes.at(-2).runId}),/已变化/);
});
