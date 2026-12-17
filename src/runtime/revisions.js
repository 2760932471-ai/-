import {randomUUID} from 'node:crypto';
import {supersedeArtifact} from '../artifact-reviews.js';
import {validateFlow} from '../taskflows/planner.js';
import {invalidateBranches} from '../taskflows/deliveries.js';
import {recordDecision,text,unique,stamp,evidenceIndex,readonlySkill,allowInvestigation} from './mission.js';

const conflict=reason=>{throw Object.assign(Error(reason),{status:409});};
function closure(nodes,roots){
 const affected=new Set(roots);
 let size=-1;
 while(size!==affected.size){
  size=affected.size;
  for(const n of nodes)if(n.dependsOn.some(id=>affected.has(id)))affected.add(n.id);
 }
 return affected;
}
const approved=(actor,cap,revision)=>actor&&actor.revision===revision&&actor.skills?.includes(cap)&&readonlySkill(cap);
const signature=nodes=>stamp(nodes.map(n=>[n.id,n.capability,n.dependsOn,n.assignment?.employeeId,n.assignment?.employeeRevision]));
function invalidate(data,g,affected){
 const tasks=g.flow.nodes.filter(n=>affected.has(n.id));
 for(const node of tasks){
  if(!readonlySkill(node.capability)&&!['analysis.opportunity','result.compile'].includes(node.capability)&&
    (node.attempts||node.status!=='pending'||/^(?:browser\.|image\.|external_|connector_|cdp\.|sourcing\.)/.test(node.capability)))
   conflict('受影响的分支包含取数或外部动作，请单独核对，不能自动重做。');
  if(node.imageJobId||node.status==='waiting_external'||/^image\.|^connector_|^external_/.test(node.capability)&&node.attempts)
   conflict('受影响的外部操作需先核对回执，禁止自动重做。');
  if(node.status==='running'&&!readonlySkill(node.capability)&&!['result.compile','analysis.opportunity'].includes(node.capability))
   conflict('正在核对外部回执，保留旧步骤直到回执确认。');
 }
 for(const node of tasks){
  if(node.status!=='running')continue;
  const run=data.runs.find(r=>r.id===node.runId);
  if(run)Object.assign(run,{status:'discarded',finishedAt:new Date().toISOString(),error:'本步已由新计划替换，本轮返回仅留在历史记录。'});
  node.status='pending';
 }
 if(!invalidateBranches(g,[...affected],randomUUID))conflict('相关步骤尚未交回控制权。');
 for(const n of tasks){
  for(const k of ['runId','startedAt','finishedAt','question','failureKind'])delete n[k];
 }
 const state=g.flow.supervision;
 if(state){
  delete state.verdict;
  state.work=(state.work||[]).filter(w=>!affected.has(w.nodeId));
 }
 delete g.flow.decisionReview;
 if(tasks.some(n=>n.capability==='result.compile')){
  delete g.flow.report;delete g.flow.delivery;
  // Example images are optional and have no DAG node. Retire the old
  // attachment without hiding a receipt for an already dispatched job.
  for(const file of g.artifacts||[])if(file.version===g.version&&file.selectionExample&&file.status!=='superseded')
   supersedeArtifact(g,file,'原方案已调整，示例图仅作历史记录。');
  for(const job of data.imageJobs||[])if(job.goalId===g.id&&job.goalVersion===g.version&&job.selectionExample&&job.status==='queued')
   Object.assign(job,{status:'cancelled',error:'原建议已调整，未提交出图。',finishedAt:new Date().toISOString()});
  if(g.flow.selectionExample||g.flow.selectionDetail){
   g.flow.exampleOnHold=true;delete g.flow.selectionExample;delete g.flow.selectionDetail;
  }
 }
}

// A model may nominate a method or request help. The host constructs the
// patch and the observations, and checks a new DAG before retiring anything.
export function revisePlan(data,g,{revision,version,reason,refs=[],changes,actor='supervisor',requestId},
 {directory=[],assign,veto=false}={}){
 const e=g.execution,flow=g.flow;
 if(!e||!flow?.plan||g.stage==='completed'||g.paused)conflict('当前任务不能改派');
 if(requestId&&e.events.some(row=>row.requestId===requestId))return {duplicate:true};
 if(!e||version!==g.version||revision!==e.revision)conflict('执行计划已更新，请核对最新版本。');
 if(!text(reason)||!Array.isArray(changes)||!changes.length)conflict('请提供变更范围和理由');
 const index=evidenceIndex(g);
 if(!Array.isArray(refs)||refs.some(id=>!index.some(r=>r.id===id))||actor!=='user'&&!refs.length)conflict('变更缺少有效原始引用');
 const old=flow.nodes,plan=structuredClone(flow.plan),before=signature(old);
 const nodes=old.map(n=>({...n,dependsOn:[...n.dependsOn]}));
 const used=new Set(),roots=new Set(),inserted=[],removed=[],applied=[];
 const caps=new Set(e.grants.skills),strict=new Set(e.required);
 const byId=id=>nodes.find(n=>n.id===id);
 const attempts=structuredClone(e.attempts);
 const probe={...g,execution:{...e,attempts}};
 for(const change of changes){
  if(!change||typeof change!=='object')conflict('变更步骤无效');
  const {type,id}=change;
  const n=byId(id);
  if(!n||used.has(id))conflict('变更步骤不存在或重复');
  used.add(id);
  if(type==='consult'){
   if(n.collaboration||n.status!=='pending'||actor==='user'||!change.issueId||
      !e.issues.some(i=>i.id===change.issueId&&i.phase==='pending'&&i.type==='consult'&&i.targetId===id&&
       i.employeeId===change.employeeId&&i.skill===change.skill&&i.proposer!==change.employeeId))
    conflict('协查缺少经过复核的岗位请求。');
   const peer=directory.find(a=>a.id===change.employeeId);
   if(!approved(peer,change.skill,change.employeeRevision)||!text(change.question)||!text(change.changesIf))
    conflict('协查岗位、能力或判断条件无效。');
   const basis=unique(refs.flatMap(id=>index.find(r=>r.id===id).consumers.map(c=>c.nodeId)));
   if(!basis.length||basis.some(key=>!byId(key)||closure(nodes,[id]).has(key)))
    conflict('协查不能引用本次将被替换的结果');
   const newId='peer_'+randomUUID().slice(0,8);
   const question=text(change.question);
   const consult={id:newId,title:'协查 · '+peer.name,capability:'analysis.reason',objective:question,
    acceptance:'按现有原文复查，注明异议、依据与改变建议的条件。',dependsOn:basis,
    assignment:{employeeId:peer.id,employeeName:peer.name,employeeRevision:peer.revision,executor:'consult',
     reason:text(reason)},status:'pending',attempts:0,artifactIds:[],
    collaboration:{employeeId:peer.id,employeeRevision:peer.revision,skill:change.skill,
     subject:text(change.subject||g.text,160),question,changesIf:text(change.changesIf),refs,requestedBy:actor,issueId:change.issueId}};
   const check=allowInvestigation(probe,{capability:'peer',subject:consult.collaboration.subject,question,source:'workspace',
    changesIf:change.changesIf,refs});
   if(!check.allowed)conflict(check.reason);
   inserted.push(newId);nodes.splice(nodes.indexOf(n),0,consult);
   n.dependsOn=unique([...n.dependsOn,newId]);roots.add(n.id);
   applied.push({type,id:newId,employee:peer.name,target:id});continue;
  }
  if(type==='refresh'){
   if(actor!=='user'||n.collaboration||!readonlySkill(n.capability)&&!['analysis.opportunity','result.compile'].includes(n.capability))
    conflict('不自动重做取数或外部动作');
   roots.add(id);applied.push({type,id});continue;
  }
  if(!readonlySkill(n.capability)||n.collaboration||n.evidenceOnly)conflict('只允许调整只读分析任务');
  if(type==='cancel'){
   if(nodes.filter(x=>readonlySkill(x.capability)&&!x.collaboration).length===1)conflict('请保留能够完成判断的分析步骤。');
   if(strict.has(id)||e.deliverables.includes(n.capability)||n.status==='succeeded')
    conflict('不能移除必交项或丢弃已核实的结果');
   for(const x of nodes.filter(x=>x.dependsOn.includes(id))){
    x.dependsOn=unique([...x.dependsOn.filter(key=>key!==id),...n.dependsOn]);roots.add(x.id);
   }
   nodes.splice(nodes.indexOf(n),1);removed.push(id);
  }else if(type==='reassign'){
   const person=directory.find(x=>x.id===change.employeeId);
   if(g.requestedEmployeeId&&g.requestedEmployeeId!==change.employeeId||!approved(person,n.capability,change.employeeRevision))
    conflict('该岗位当前未授权执行本步');
   if(n.assignment?.employeeId===person.id&&n.assignment?.employeeRevision===person.revision)conflict('分工没有改变');
   n.assignment={employeeId:person.id,employeeName:person.name,employeeRevision:person.revision,
    executor:n.assignment?.executor||'skill',profile:person.profile,reason:text(reason)};
   n.reassigned=true;
  }else if(type==='replace'){
   if(strict.has(id)||e.deliverables.includes(n.capability)||!caps.has(change.skill)||!readonlySkill(change.skill)||
    change.skill===n.capability||!text(change.objective))conflict('新方法不在授权范围内或会改变必交内容');
   n.capability=change.skill;n.objective=text(change.objective);n.title=text(change.title||n.objective,100);
   n.methodVersion=old.find(x=>x.capability===change.skill)?.methodVersion;
   delete n.reassigned;
   n.assignment=assign(n);
  }else if(type==='dependencies'){
   if(actor!=='user'||strict.has(id)||!Array.isArray(change.dependsOn)||change.dependsOn.some(key=>!byId(key))||
     n.dependsOn.some(key=>strict.has(key)&&!change.dependsOn.includes(key)))conflict('不能移除既定前置条件');
   n.dependsOn=unique(change.dependsOn);
  }else conflict('未授权的改计划动作');
  roots.add(id);
  applied.push({type,id,from:old.find(row=>row.id===id).assignment?.employeeName,
   to:n.assignment?.employeeName,skill:n.capability});
 }
 const affected=closure(old,roots);
 const retiredPeers=[];
 // A peer whose source was the rejected recommendation cannot run against
 // that old node again. Keep the signed opinion as context for the review,
 // detach it from the current DAG and preserve the raw source dependencies.
 for(const peer of old.filter(n=>n.collaboration&&affected.has(n.id))){
  if(!veto||peer.status!=='succeeded')conflict('请先核对协查结果。');
  const q=e.issues.find(i=>i.id===peer.collaboration.issueId&&i.peer?.runId===peer.runId&&i.phase==='done');
  if(q&&q.peer.refs.every(id=>refs.includes(id)))retiredPeers.push(q.id);
  for(const x of nodes.filter(x=>x.dependsOn.includes(peer.id)))
   x.dependsOn=unique([...x.dependsOn.filter(key=>key!==peer.id),...peer.dependsOn]);
  nodes.splice(nodes.indexOf(byId(peer.id)),1);removed.push(peer.id);
  applied.push({type:'archive',id:peer.id});
 }
 const after=signature(nodes);
 if(before===after&&!changes.every(x=>x.type==='refresh'))conflict('没有有效的计划变更');
 const seen=stamp([after,[...refs].sort(),actor==='user'?reason:'']);
 if(actor!=='user'&&e.decisions.some(d=>d.seen===seen))conflict('同一依据已经评估过该计划，已停止往返调整。');
 if(e.required.some(id=>!byId(id)))conflict('不能删除必交项');
 plan.nodes=nodes.map(n=>{
  const prev=plan.nodes.find(item=>item.id===n.id);
  return {...prev,id:n.id,title:n.title,objective:n.objective,acceptance:n.acceptance,
   capability:n.capability,dependsOn:n.dependsOn,methodVersion:n.methodVersion};
 });
 if(plan.delegations)plan.delegations=plan.delegations.filter(d=>!used.has(d.nodeId));
 if(plan.deliberation?.actions)plan.deliberation.actions=plan.deliberation.actions.filter(a=>byId(a.nodeId)?.capability===a.capability);
 validateFlow(plan,flow.policy);
 const kept=old.filter(n=>n.status==='succeeded'&&!affected.has(n.id)).map(n=>n.id);
 const obsolete=old.filter(n=>affected.has(n.id)).map(n=>({id:n.id,run:n.runId,files:n.artifactIds,capability:n.capability,owner:n.assignment?.employeeId}));
 invalidate(data,g,affected);
 // Carry only new job configuration onto the reset records. Retain all
 // unrelated receipts, including active jobs with unchanged target IDs.
 flow.nodes=nodes.map(n=>{
  const base=old.find(prior=>prior.id===n.id);
  if(!base)return n;
  if(!affected.has(n.id))return base;
  return {...base,capability:n.capability,title:n.title,objective:n.objective,assignment:n.assignment,
   reassigned:n.reassigned,methodVersion:n.methodVersion,dependsOn:n.dependsOn};
 });
 flow.plan=plan;e.attempts=attempts;
 e.revision++;e.planId=after;e.progress.reused+=kept.length;
 const receipt={seen,before,after,revision:e.revision,actor,reason:text(reason),refs,kept,changes:applied,obsolete,inserted,removed,retiredPeers};
 e.decisions.push(receipt);
 recordDecision(g,'revision',reason,{requestId,actor,refs,kept,nodes:unique([...roots,...inserted]),changes:applied});
 return receipt;
}

export function decisionTarget(g){
 const plan=g.flow;
 if(!plan?.plan||g.stage==='completed')return;
 const n=plan.nodes.find(n=>n.capability==='analysis.opportunity'&&n.status==='succeeded')||
  plan.nodes.findLast(n=>n.capability==='analysis.reason'&&!n.collaboration&&n.status==='succeeded'&&n.decisionFinding);
 if(!n)return;
 const artifact=g.artifacts.find(a=>n.artifactIds?.includes(a.id)&&a.status!=='superseded'&&a.version===g.version);
 if(!artifact)return;
 return {id:n.id,runId:n.runId,artifactId:artifact.id,
  subject:text(artifact.opportunity?.direction||n.decisionFinding?.summary,180)};
}

export function vetoDirection(data,g,{reason,subject,revision,version,requestId,artifactId},options){
 if(requestId&&g.execution?.events.some(event=>event.requestId===requestId))return {duplicate:true};
 const target=decisionTarget(g);
 if(!target||target.artifactId!==artifactId||!text(subject)||!text(reason))
  conflict('请先选择当前建议并说明否决原因。');
 const n=g.flow.nodes.find(n=>n.id===target.id);
 const index=evidenceIndex(g);
 const refs=index.map(row=>row.id);
 const anchors=new Map();
 for(const row of index)for(const c of row.consumers){
  if(!anchors.has(c.artifactId))anchors.set(c.artifactId,{...c,refs:[]});
  anchors.get(c.artifactId).refs.push(row.id);
 }
 const checks={recall:n.recall,discovery:n.discovery,preparation:n.preparation,marketBrief:n.marketBrief,decisionBrief:n.decisionBrief};
 if(!refs.length)conflict('没有可沿用的原始引用，请先补充资料。');
 const review=revisePlan(data,g,{revision,version,reason,refs,changes:[{type:'refresh',id:n.id}],actor:'user',requestId},{...options,veto:true});
 const e=g.execution;
 e.constraintsByObject.push({kind:'veto',subject:text(subject,180),reason:text(reason),revision:e.revision,artifactId,at:new Date().toISOString()});
 const revised=g.flow.nodes.find(x=>x.id===n.id);
 revised.evidenceOnly=true;
 if(n.capability==='analysis.reason'){
  revised.basisIds=refs;
  revised.retained=[...anchors.values()];
  revised.retainedChecks=n.retainedChecks||checks;
  revised.retainedPeerIds=unique([...(n.retainedPeerIds||[]),...review.retiredPeers]);
 }
 // Keep the old file available for audit; this never permits additional
 // downloads or re-submitting image generation after a change of direction.
 if(g.flow.plan.dispatch){
  g.flow.plan.dispatch.savedStudyOnly=true;
  if(g.flow.supervision)g.flow.supervision.sources=[];
 }
 g.flow.exampleOnHold=true;
 delete g.flow.selectionExample;
 delete g.flow.selectionDetail;
 return review;
}
