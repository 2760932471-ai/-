import {randomUUID} from 'node:crypto';
import {registerArtifact} from '../artifact-reviews.js';
import {runBrowserAgent} from '../workforce/browser-agent.js';
import {reportCheckpoint} from '../workforce/report-checkpoints.js';
import {selectionStage} from '../workforce/selection-stage.js';
import {businessBrief} from '../../public/sourcing.js';

export function monitoredNode(g,n){
 return n?.capability==='browser.investigate'&&g.flow.policy?.watchReportProgress&&
  g.flow.plan?.dispatch?.reportSites?.length>0&&g.flow.plan.contract?.decision?.sources!=='workspace';
}

// Follow explicit retries only. A refresh or a different commission must start
// a new chain, even if a previous run happened to visit the same sites.
export function reportOptions(d,g,n,runId,preview=false){
 const retrying=!!runId;
 const grants=g.execution?.grants;
 const reportScope={goalId:g.id,version:g.version,nodeId:n.id,...(grants?{binding:[
  grants.workspace,grants.bindingRevision,grants.localOnly,grants.tmallBlocked]}:{})};
 const previousProjection=(siteId,projection)=>{
  if(!grants||retrying||n.reportResumeRunId||g.flow.plan?.dispatch?.savedStudyOnly)return;
  for(const run of d.runs){
   if(run.goalId!==g.id||run.purpose!=='taskflow'||run.input?.capability!==n.capability||
      run.goalVersion>g.version||run.id===n.runId||!['succeeded','interrupted','failed','needs_input'].includes(run.status))continue;
   const entry=run.reportReadings?.[siteId]||run.reportCheckpoints?.[siteId];
   if(entry?.projection===projection)return entry;
  }
 };
 const reportCheckpoints=Object.create(null), seen=new Set(),reopened=new Set(),retry=n.reportGapRetry;
 const eligible=r=>r.goalId===g.id&&r.goalVersion===g.version&&r.flowNodeId===n.id&&
  r.purpose==='taskflow'&&r.input?.capability===n.capability&&
  (['needs_input','interrupted','failed'].includes(r.status)||r.id===n.runId&&r.status==='running'||
   retry?.runId===r.id&&r.status==='succeeded');
 let previous,receipt;
 while(runId&&!seen.has(runId)){
  const run=d.runs.find(r=>r.id===runId);
  if(!run||!eligible(run))break;
  seen.add(runId);
  previous??=run;
  // A successful study can only contribute its explicitly retained stations.
  // Do not carry its empty receipts or older parents across this boundary.
  if(run.status==='succeeded'){
   for(const id of retry.keep)reportCheckpoints[id]??=run.reportCheckpoints?.[id];
   break;
  }
  for(const [site,entry] of Object.entries(run.reportCheckpoints||{})){
   const raw=preview&&entry.finishedEmpty&&run.reportReadings?.[site];
   reportCheckpoints[site]??=raw||entry;
  }
  // A sign-in may interrupt the recheck before its first new receipt.
  // Keep the old empty station's order, but never mark it finished again.
  for(const id of run.reportReopened||[])if(!reportCheckpoints[id])reopened.add(id);
  if(!receipt&&run.result?.artifacts?.some(a=>a.browserObservation))receipt=run;
  runId=run.reportParentRunId;
 }
 // Old interrupted runs have no parent pointer. Only inspect the immediately
 // preceding matching attempt. Its site receipt still has to pass validation.
 if(!receipt&&previous?.status==='interrupted'&&g.flow.supervisorVersion==='0.56.1'){
  const prior=d.runs.slice(d.runs.indexOf(previous)+1).find(r=>r.goalId===g.id&&r.flowNodeId===n.id);
  if(prior&&eligible(prior)&&prior.status==='needs_input')receipt=prior;
 }
 // A cleanly exhausted study is distinct from a crash during scrolling.
 // Only the former may reuse partial lines without reopening that site.
 const recoverStudyGaps=previous?.status==='needs_input'&&previous.result?.reportRetryable===true;
 if(retry?.runId===previous?.id)for(const id of retry?.empty||[])reopened.add(id);
 const reportRetryEmpty=!preview&&reopened.size?[...reopened]:undefined;
 return {reportScope,reportCheckpoints,previousProjection,recoverStudyGaps,reportRetryEmpty,...(retry?{reportKeepSites:retry.keep}:{}),resumeTrace:(receipt||previous)?.trace,
  resumeArtifacts:receipt?.result?.artifacts,resumeGaps:receipt?.result?.reportGaps};
}

// Validate the retained sample before superseding any live deliverables.
// readReports repeats this validation after the new run acquires its grants.
export function verifyGapRetry(d,g,{report,keep,gaps,paused},sites){
 const retry={runId:report.runId,keep:keep.map(s=>s.id)};
 const options=reportOptions(d,g,{...report,reportGapRetry:retry},report.runId);
 const original=d.runs.find(r=>r.id===report.runId);
 const {muyajuProcess,reportSites}=g.flow.plan.dispatch;
 const input={goal:businessBrief(g).split('；使用场景：')[0],muyajuProcess};
 if(paused){
  if(original?.status!=='needs_input'||original.result?.reportRetryable||
     /强制刷新|重新采集|全量刷新|不(?:用|使用)缓存/.test(input.goal))
   throw Error('当前任务不适用空站补查，请查看原取数步骤。');
  // Validate the interrupted batch as a preview, never as a completed
  // answer. An empty receipt is eligible only if it has no raw rows.
  for(const [index,{id,name}] of reportSites.entries()){
   if(retry.keep.includes(id))continue;
   const entry=options.reportCheckpoints[id];
   const empty=gaps.some(s=>s.id===id);
   if(!entry&&!empty&&paused.id!==id)continue;
   const ref=sites.find(s=>s.id===id),mission=muyajuProcess.research.sources.find(s=>s.id===id);
   const receipt=ref&&mission&&reportCheckpoint(ref,index,mission,'study',input,{...options,stageOnly:true})?.read();
   if(empty&&receipt?.finishedEmpty&&!original.reportReadings?.[id]?.artifacts?.length)continue;
   if(id===paused.id&&entry?.inProgress&&receipt?.artifacts?.length&&
      receipt.artifacts.reduce((sum,file)=>sum+file.browserObservation.citations.length,0)===report.reportSavedRows[name])continue;
   throw Error(name+' 的分站断点已过期、范围变化或无法核实。原记录未更改。');
  }
  retry.empty=gaps.map(s=>s.id);
  retry.paused=paused.id;
 }
 for(const {id,name} of keep){
  const ref=sites.find(s=>s.id===id),mission=muyajuProcess.research.sources.find(s=>s.id===id);
  const read=opts=>reportCheckpoint(ref,reportSites.findIndex(s=>s.id===id),mission,'study',input,opts)?.read();
  const receipt=read(options),raw=original?.reportReadings?.[id];
  const snapshot=raw?read({...options,stageOnly:true,reportCheckpoints:{[id]:raw}}):receipt;
  const count=snapshot?.artifacts?.reduce((total,file)=>total+file.browserObservation.citations.length,0);
  if(!receipt?.artifacts?.length||count!==report.reportSavedRows[name])
   throw Error(name+' 的原始记录已过期、范围变化或无法核实。已保留原任务，可点「从此步继续」仅重试分析。');
 }
 return retry;
}

function publish(g,n,files,gaps,explainEmpty=false){
 const dispatch=g.flow.plan.dispatch;
 const screens=new Map();
 const stage=selectionStage({goal:g.text,process:dispatch.muyajuProcess,sites:dispatch.reportSites,
  onScreen:(id,screen)=>screens.set(id,screen),
  files,gaps,explainEmpty,employee:n.assignment?.employeeName||dispatch.employeeName});
 if(n.reportResearch?.runId===n.runId&&n.reportResearch?.mode==='study'){
  for(const site of n.reportResearch.sites){
   const id=dispatch.reportSites.find(s=>s.name===site.name)?.id;
   if(screens.has(id))site.productScreen=screens.get(id);
   else delete site.productScreen;
  }
 }
 if(!stage)return;
 const prior=g.artifacts.find(a=>a.id===n.stageArtifactId&&a.status!=='superseded'&&a.version===g.version);
 if(prior?.body===stage.body)return prior;
 // This is an interim reference. Keep it out of the dependency graph,
 // evidence checks, final review and acceptance requirements.
 const producerId='stage-report-'+n.id;
 const file=registerArtifact(g,{...stage,id:randomUUID(),version:g.version,goalId:g.id,agent:'taskflow',
  agentName:'目标总控',taskId:producerId,runId:n.runId,reportStage:true},{producerId});
 n.stageArtifactId=file.id;
 const note=g.messages.find(m=>m.reportStageFor===n.id&&m.goalVersion===g.version&&m.artifactIds?.includes(prior?.id));
 if(note)note.artifactIds=[file.id];
 else g.messages.push({id:randomUUID(),role:'coordinator',author:'目标总控',at:new Date().toISOString(),
  goalVersion:g.version,reportStageFor:n.id,artifactIds:[file.id],
  text:stage.title.includes('证据缺口')?'已核对保存的原始行，未找到能支持本题的记录。阶段报告列出排除原因和需要补查的依据。':
   '已生成阶段选品报告，可先查看已核实的样本和缺口。补到新证据时会更新，最终建议仍需独立复核。'});
 return file;
}

export async function stageReport(d,g,n,sites){
 if(!monitoredNode(g,n)||!g.flow.plan.dispatch.muyajuProcess||n.supplementalSite)return;
 const {reportSites,muyajuProcess}=g.flow.plan.dispatch;
 const result=await runBrowserAgent({goal:businessBrief(g).split('；使用场景：')[0],muyajuProcess},
  {...reportOptions(d,g,n,n.runId,true),stageOnly:true,guidedReports:true,watchReportProgress:true,
   reviewMode:'report',reportSites,sites});
 if(result.stageOnly){
  const exhausted=n.reportRetryable&&n.reportResearch?.mode==='study';
  return publish(g,n,result.artifacts,exhausted?n.reportGaps||[]:result.reportGaps,!!exhausted);
 }
}

export function saveStation(d,g,n,entry){
 const run=d.runs.find(r=>r.id===n.runId&&r.goalId===g.id&&r.flowNodeId===n.id&&r.goalVersion===g.version);
 const dispatch=g.flow.plan.dispatch;
 if(run?.status!=='running'||!monitoredNode(g,n)||!dispatch.reportSites.some(s=>s.id===entry.siteId))
  throw Error('报表步骤或来源已变化，停止保存本轮记录。');
 const old=run.reportCheckpoints?.[entry.siteId]||(
  (entry.finishedEmpty||entry.artifacts.some(file=>file.browserObservation.sync.clueOnly))&&run.reportParentRunId?
   reportOptions(d,g,n,run.reportParentRunId,true).reportCheckpoints[entry.siteId]:null);
 if(old?.inProgress&&!entry.inProgress){
  // Final citations may cover only some of the observed rows. Preserve
  // the original projection separately, never as additional evidence.
  (run.reportReadings??={})[entry.siteId]=old;
 }else if(n.reportGapRetry?.keep.includes(entry.siteId)){
  // The retained sample can cite just a subset of the verified raw rows.
  const prior=d.runs.find(r=>r.id===n.reportGapRetry.runId&&r.goalId===g.id&&r.goalVersion===g.version&&r.flowNodeId===n.id);
  const raw=prior?.reportReadings?.[entry.siteId];
  if(raw)(run.reportReadings??={})[entry.siteId]=structuredClone(raw);
 }
 (run.reportCheckpoints??={})[entry.siteId]=entry;
 const saved=dispatch.reportSites.flatMap(s=>{
  const entry=run.reportCheckpoints[s.id];
  const reading=entry?.finishedEmpty?run.reportReadings?.[s.id]:entry;
  return reading?.artifacts?.length?[reading]:[];
 });
 n.reportSaved=saved.map(e=>e.artifacts[0].browserObservation.siteName);
 n.reportSavedRows=Object.fromEntries(saved.map((e,i)=>[n.reportSaved[i],
  (run.reportReadings?.[e.siteId]||e).artifacts.reduce((total,file)=>total+file.browserObservation.citations.length,0)]));
 if(!saved.length||!dispatch.muyajuProcess||n.supplementalSite||n.reportResearch?.mode!=='study')return;
 publish(g,n,saved.flatMap(e=>e.artifacts),saved.flatMap((e,i)=>e.reportGap?[n.reportSaved[i]+' '+e.reportGap]:[]));
}

// The persisted plan uses node ids for edges, but the acceptance contract
// uses capability ids. Retire an unstarted review branch in both graphs.
export function retireReviews(g,n,methods){
 const f=g.flow,{plan,supervision}=f,{dispatch,contract}=plan;
 const process=dispatch.muyajuProcess;
 const feedback=new Set(['analysis.customer_feedback',...[...methods,dispatch.trial].filter(m=>m?.consumerEvidence).map(m=>m.id)]);
 const webReviews=dispatch.requiresTmall??dispatch.consumer;
 // A local review export is still usable. Only remove branches that depended
 // on the online reader, never a user's attachment or completed analysis.
 const removed=new Set(f.nodes.filter(s=>webReviews&&feedback.has(s.capability)&&s.status==='pending').map(s=>s.id));
 const keep=s=>!removed.has(s.id);
 const keepMethod=s=>!feedback.has(s.id);
 const keepSite=s=>s.id!=='tmall'&&s.name!=='天猫商品评价';
 const prune=nodes=>nodes.filter(keep).map(s=>{
  s.dependsOn=s.dependsOn.filter(id=>!removed.has(id));
  return s;
 });
 if(removed.size){
  // Some old plans contain just one feedback analyst. Keep the handoff
  // connected to a read-only analysis of the report, never to an empty list.
  if(dispatch.skills.length&&dispatch.skills.every(s=>feedback.has(s.id))&&dispatch.reportSites?.length){
   const first=f.nodes.find(s=>removed.has(s.id)),prior=first.capability;
   const replacement={id:'analysis.market_trend',name:'市场趋势分析',version:1};
   const spec={capability:replacement.id,title:replacement.name,objective:'用已核实的报表回答本次选品问题，说明证据缺口，不推断买家评价。',
    acceptance:'仅引用可核对的报表记录，缺少可比期间时不判断增长。'};
   for(const list of [f.nodes,plan.nodes,contract.requirements]){
    const step=list?.find(s=>s.capability===prior);
    if(step)Object.assign(step,spec);
   }
   delete first.assignment;
   removed.delete(first.id);
   for(const check of plan.checks||[])if(check.capability===prior)Object.assign(check,{capability:replacement.id,label:replacement.name});
   const rename=id=>id===prior?replacement.id:id;
   for(const req of contract.requirements||[])req.dependsOn=req.dependsOn.map(rename);
   if(contract.decision?.deliverables)contract.decision.deliverables=contract.decision.deliverables.map(rename);
   dispatch.skills=[replacement];
  }
  f.nodes=prune(f.nodes);
  if(plan.nodes)plan.nodes=prune(plan.nodes);
  const remaining=new Set(f.nodes.map(s=>s.capability));
  const used=id=>!feedback.has(id)||remaining.has(id);
  if(contract.requirements)contract.requirements=contract.requirements.filter(r=>used(r.capability))
   .map(r=>({...r,dependsOn:r.dependsOn.filter(used)}));
  if(contract.decision?.deliverables)contract.decision.deliverables=contract.decision.deliverables.filter(used);
  if(plan.checks)plan.checks=plan.checks.filter(c=>used(c.capability));
  dispatch.skills=dispatch.skills.filter(m=>used(m.id));
  if(dispatch.trial&&!used(dispatch.trial.id))delete dispatch.trial;
 }
 if(supervision?.methods)supervision.methods=supervision.methods.filter(keepMethod);
 dispatch.requiresTmall=false;
 if(webReviews)dispatch.consumer=false;
 delete dispatch.reviewQuery;
 delete n.tmallResumeRunId;
 if(process){
  if(process.sources)process.sources=process.sources.filter(keepSite);
  if(process.research)process.research.sources=process.research.sources.filter(keepSite);
  if(webReviews)process.gaps=[...new Set([...(process.gaps||[]),'已停止访问天猫，不根据缺失的评价推断买家体验。'])];
 }
}

// Recheck the original scope, grants and citations before interrupting an
// active reader. The same projection is verified again by the next run.
export async function finishReportStudy(d,g,n,sites){
 const dispatch=g.flow.plan?.dispatch;
 if(!monitoredNode(g,n)||!dispatch.muyajuProcess?.research||n.supplementalSite||
    n.reportResearch?.mode!=='study'||dispatch.savedStudyOnly||g.flow.nodes.some(s=>s.supplementalSite))
  throw Error('只支持用当前选品调研的报表收尾，逐日和全量任务仍需核对完整范围。');
 const run=d.runs.find(r=>r.id===n.runId&&r.goalId===g.id&&r.goalVersion===g.version&&r.flowNodeId===n.id);
 if(!run||!['running','needs_input','failed','interrupted'].includes(run.status))throw Error('取证记录已变化，请刷新任务。');
 const result=await runBrowserAgent({goal:businessBrief(g).split('；使用场景：')[0],muyajuProcess:dispatch.muyajuProcess},
  {...reportOptions(d,g,n,n.runId),savedStudyOnly:true,guidedReports:true,watchReportProgress:true,
   reviewMode:'report',reportSites:dispatch.reportSites,sites});
 if(result.status!=='succeeded'||!result.artifacts?.length)
  throw Error('当前授权下没有可用于分析的相关报表行。已保留原任务和阶段记录。');
 if(run.status==='running'){
  run.status='interrupted';
  run.finishedAt=new Date().toISOString();
  run.stoppedForStudy=true;
 }
 dispatch.savedStudyOnly=true;
 if(g.flow.supervision)g.flow.supervision.sources=[];
 n.reportResumeRunId=n.runId;
 n.status='pending';
 n.error=null;
 n.missing=[];
 delete n.browserHandoff;
 delete n.browserHandoffIssue;
 delete n.reportRetryable;
}
