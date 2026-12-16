import {randomUUID} from 'node:crypto';
import {registerArtifact} from '../artifact-reviews.js';
import {runBrowserAgent} from '../workforce/browser-agent.js';
import {selectionStage} from '../workforce/selection-stage.js';
import {businessBrief} from '../../public/sourcing.js';

export function monitoredNode(g,n){
 return n?.capability==='browser.investigate'&&g.flow.policy?.watchReportProgress&&
  g.flow.plan?.dispatch?.reportSites?.length>0&&g.flow.plan.contract?.decision?.sources!=='workspace';
}

// Follow explicit retries only. A refresh or a different commission must start
// a new chain, even if a previous run happened to visit the same sites.
export function reportOptions(d,g,n,runId){
 const reportScope={goalId:g.id,version:g.version,nodeId:n.id};
 const reportCheckpoints=Object.create(null), seen=new Set();
 const eligible=r=>r.goalId===g.id&&r.goalVersion===g.version&&r.flowNodeId===n.id&&
  r.purpose==='taskflow'&&r.input?.capability===n.capability&&
  (['needs_input','interrupted','failed'].includes(r.status)||r.id===n.runId&&r.status==='running');
 let previous,receipt;
 while(runId&&!seen.has(runId)){
  const run=d.runs.find(r=>r.id===runId);
  if(!run||!eligible(run))break;
  seen.add(runId);
  previous??=run;
  for(const [site,entry] of Object.entries(run.reportCheckpoints||{}))reportCheckpoints[site]??=entry;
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
 return {reportScope,reportCheckpoints,recoverStudyGaps,resumeTrace:(receipt||previous)?.trace,
  resumeArtifacts:receipt?.result?.artifacts,resumeGaps:receipt?.result?.reportGaps};
}

function publish(g,n,files,gaps,explainEmpty=false){
 const dispatch=g.flow.plan.dispatch;
 const stage=selectionStage({goal:g.text,process:dispatch.muyajuProcess,sites:dispatch.reportSites,
  files,gaps,explainEmpty,employee:n.assignment?.employeeName||dispatch.employeeName});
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
  {...reportOptions(d,g,n,n.runId),stageOnly:true,guidedReports:true,watchReportProgress:true,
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
  entry.artifacts.some(file=>file.browserObservation.sync.clueOnly)&&run.reportParentRunId?
   reportOptions(d,g,n,run.reportParentRunId).reportCheckpoints[entry.siteId]:null);
 if(old?.inProgress&&!entry.inProgress){
  // Final citations may cover only some of the observed rows. Preserve
  // the original projection separately, never as additional evidence.
  (run.reportReadings??={})[entry.siteId]=old;
 }
 (run.reportCheckpoints??={})[entry.siteId]=entry;
 const saved=dispatch.reportSites.flatMap(s=>run.reportCheckpoints[s.id]?[run.reportCheckpoints[s.id]]:[]);
 n.reportSaved=saved.map(e=>e.artifacts[0].browserObservation.siteName);
 n.reportSavedRows=Object.fromEntries(saved.map((e,i)=>[n.reportSaved[i],
  (run.reportReadings?.[e.siteId]||e).artifacts.reduce((total,file)=>total+file.browserObservation.citations.length,0)]));
 if(!dispatch.muyajuProcess||n.supplementalSite||n.reportResearch?.mode!=='study')return;
 publish(g,n,saved.flatMap(e=>e.artifacts),saved.flatMap((e,i)=>e.reportGap?[n.reportSaved[i]+' '+e.reportGap]:[]));
}
