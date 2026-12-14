import {randomUUID} from 'node:crypto';
import {workspaceFlowEmployees} from '../taskflows/catalog.js';
import {requireExperienceOperator} from './experience-management.js';

const day=86400000;
function fail(message,status=400){throw Object.assign(new Error(message),{status});}
function itemFor(d,id){return d.employeeExperiences?.find(x=>x.id===id)||fail('当前空间没有这条经验',404);}
function checkRevision(item,input){
 if((item.revision||1)!==input?.revision)fail('数据已更新，请刷新后再操作',409);
}
function trialFor(d,id,input){
 const trial=d.employeeStrategyTrials?.find(t=>t.experienceId===id&&t.id===input?.trialId);
 if(!trial)fail('当前经验没有这项实验',404);
 checkRevision(trial,input);
 return trial;
}
function shortText(text,limit,label){
 if(typeof text!=='string'||!text.trim()||text.trim().length>limit)fail(label+'需为 1–'+limit+' 字');
 return text.trim();
}

// Count distinct current tasks. A successful model call may have received a
// strategy even when there is no evidence that the delivered work used it.
function usage(d,item){
 const supplied=new Set(),applied=new Set(),accepted=new Set();
 const goals=new Map(d.goals.map(g=>[g.id,g]));
 for(const run of d.runs){
  const goal=goals.get(run.goalId);
  if(!goal||goal.version!==run.goalVersion||run.status!=='succeeded')continue;
  const owner=run.input?.assignment?.employeeId||run.config?.employee?.id||run.agentId;
  if(owner!==item.employeeId)continue;
  if((run.trace||[]).some(s=>s.phase==='experience'&&s.status==='supplied'&&s.employeeExperienceIds?.includes(item.id)))supplied.add(goal.id);
  const files=goal.artifacts.filter(file=>file.runId===run.id&&file.version===goal.version&&file.status!=='superseded'&&file.employeeExperienceIds?.includes(item.id));
  if(files.length)applied.add(goal.id);
  if(goal.stage==='completed'&&files.some(file=>file.status==='accepted'))accepted.add(goal.id);
  if(run.purpose==='chat'&&run.result?.artifacts?.some(file=>file.employeeExperienceIds?.includes(item.id)&&
   file.body&&goal.messages.some(m=>m.runId===run.id&&m.employeeId===item.employeeId&&m.status==='succeeded'&&m.text?.includes(file.body))))applied.add(goal.id);
 }
 return {supplied:supplied.size,applied:applied.size,accepted:accepted.size};
}

// Newcombe's hybrid score interval for two independent binomial proportions
// uses each group's Wilson score bounds, including zero and all-success cells.
function wilson(p,n){
 const z=1.959963984540054,z2=z*z,scale=1+z2/n;
 const center=(p+z2/(2*n))/scale;
 const radius=z*Math.sqrt(p*(1-p)/n+z2/(4*n*n))/scale;
 return [Math.max(0,center-radius),Math.min(1,center+radius)];
}
function comparison(trial,groups,changed){
 const t=groups.treatment,c=groups.control;
 const effect={difference:null,interval:null,conclusive:false,message:''};
 if(t.observed&&c.observed){
  const p=t.rate,q=c.rate,delta=p-q,[loT,hiT]=wilson(p,t.observed),[loC,hiC]=wilson(q,c.observed);
  effect.difference=delta;
  effect.interval=[Math.max(-1,delta-Math.hypot(p-loT,hiC-q)),Math.min(1,delta+Math.hypot(hiT-p,q-loC))];
 }
 if(!effect.interval)effect.message='至少一组还没有有效业务结果，暂无法估算成功率差。';
 else if(trial.status==='running')effect.message='实验进行中，当前差值和 95% 区间仅供跟踪。';
 else if(t.observed<trial.targetPerArm||c.observed<trial.targetPerArm||t.missing||c.missing)effect.message='预定样本或业务结果未收齐，已登记样本的差值仅供参考。';
 else if(changed||trial.closeReason)effect.message='实验期间策略、岗位配置或实验条件已变化，结果仅供参考。';
 else if(!t.exposed||c.exposed)effect.message='执行记录未能确认两组按预定方式接触策略，差值仅供参考。';
 else if(effect.interval[0]<=0&&effect.interval[1]>=0)effect.message='95% 区间包含零，现有样本尚不能区分两组成功率。';
 else{
  effect.conclusive=true;
  effect.message=effect.interval[0]>0?'本次随机实验中，策略组的指标达成率较高。':'本次随机实验中，策略组的指标达成率较低。';
  if(t.applied<t.assigned)effect.message+='此差异按最初分组估算，已核实改变交付的任务有 '+t.applied+' / '+t.assigned+' 个。';
 }
 return effect;
}
function automaticAcceptance(goal,row,deadline,now){
 const event=goal.audit?.find(e=>e.action==='complete'&&e.version===row.goalVersion);
 const at=Date.parse(event?.at);
 if(event){
  if(!Number.isFinite(at)||at<Date.parse(row.assignedAt)||at>now)return null;
  return {success:at<=deadline,source:'任务验收记录',auditId:event.id,observedAt:event.at,automatic:true};
 }
 // An old completed task without a versioned event has no reliable acceptance time.
 if(goal.stage==='completed'||now<deadline)return null;
 return {success:false,source:'观察期结束，任务尚未验收',observedAt:new Date(deadline).toISOString(),automatic:true};
}
function projectTrial(d,item,trial){
 const groups={};
 for(const arm of ['treatment','control'])groups[arm]={assigned:0,exposed:0,applied:0,observed:0,successes:0,failures:0,missing:0,rate:null};
 const goals=new Map(d.goals.map(g=>[g.id,g]));
 const now=Date.now(),metricSource=trial.metricSource||'business_record';
 const assignments=trial.assignments.map(row=>{
  const goal=goals.get(row.goalId),stale=goal?.version!==row.goalVersion;
  const deadline=Date.parse(row.assignedAt)+trial.windowDays*day;
  const outcome=metricSource==='goal_acceptance'&&!stale?automaticAcceptance(goal,row,deadline,now):row.outcome||null;
  const group=groups[row.arm];
  group.assigned++;
  if(!stale&&['supplied','applied'].includes(row.delivery))group.exposed++;
  if(!stale&&row.delivery==='applied')group.applied++;
  if(outcome&&!stale){
   group.observed++;
   if(outcome.success)group.successes++;else group.failures++;
  }else group.missing++;
  return {...row,goalTitle:goal?.text||row.goalId,deadlineAt:new Date(deadline).toISOString(),stale,outcome};
 });
 for(const g of Object.values(groups))g.rate=g.observed?g.successes/g.observed:null;
 const person=staff(d,item.employeeId);
 const changed=trial.textChangedDuringTrial||trial.status==='running'&&trial.employeeRevision!==(person?.revision??null);
 return {...trial,metricSource,assignments,groups,effect:comparison(trial,groups,changed)};
}
function staff(d,id){return d.employees.find(x=>x.id===id)||workspaceFlowEmployees(d.workspaceScope).find(x=>x.id===id);}
function scopesOverlap(trial,item){
 return trial.employeeId===item.employeeId&&(!trial.capability||!item.capability||trial.capability===item.capability)&&
  (!trial.channel||!item.channel||trial.channel==='general'||item.channel==='general'||trial.channel===item.channel);
}
export function createExperienceAnalytics({getData,transaction}){
 function stats(id,actor){
  requireExperienceOperator(actor);
  const d=getData(),item=itemFor(d,id);
  const trials=(d.employeeStrategyTrials||[]).filter(t=>t.experienceId===id).map(t=>projectTrial(d,item,t)).reverse();
  return structuredClone({usage:usage(d,item),trials,currentTrial:trials.find(t=>t.status==='running')||null});
 }
 function start(id,input,actor){
  const operator=requireExperienceOperator(actor);
  return transaction(d=>{
   const item=itemFor(d,id);checkRevision(item,input);
   if(item.status!=='active'||item.review?.decision!=='accept')fail('只有运营已采纳的策略可以开始实验',409);
   if(item.publishedAt||item.knowledgeDocumentId)fail('该策略已分享至知识库，对照组可能已接触，无法开始随机实验',409);
   const person=staff(d,item.employeeId);
   if(!person?.enabled)fail('实验岗位已停用或不存在',409);
   const trials=d.employeeStrategyTrials??=[];
   if(trials.some(trial=>trial.status==='running'&&scopesOverlap(trial,item)))fail('同一岗位的适用范围内已有实验在运行',409);
   const metricSource=input.metricSource??'business_record';
   if(!['business_record','goal_acceptance'].includes(metricSource))fail('请选择业务结果或任务验收指标');
   const automatic=metricSource==='goal_acceptance';
   const metricName=automatic?'任务在观察期内获人工验收':shortText(input.metricName,160,'业务成功标准');
   const targetPerArm=input.targetPerArm??20,windowDays=input.windowDays??7,metricMode=automatic?'event':input.metricMode??'window_end';
   if(!['window_end','event'].includes(metricMode))fail('请选择观察期结束判定或期内事件达标');
   if(!Number.isInteger(targetPerArm)||targetPerArm<20||targetPerArm>10000)fail('每组计划样本数需为 20–10000 的整数');
   if(!Number.isInteger(windowDays)||windowDays<0||windowDays>365)fail('观察期需为 0–365 天，0 表示即时判断');
   if(automatic&&!windowDays)fail('任务验收观察期至少为 1 天');
   const trial={id:randomUUID(),experienceId:id,employeeId:item.employeeId,capability:item.capability||null,channel:item.channel||'general',
    revision:1,strategyRevision:item.revision||1,strategyText:item.text,employeeRevision:person.revision??null,
    status:'running',startedAt:new Date().toISOString(),startedBy:operator,metricSource,metricName,metricMode,targetPerArm,windowDays,assignments:[]};
   trials.push(trial);
   return projectTrial(d,item,trial);
  });
 }
 function close(id,input,actor){
  const operator=requireExperienceOperator(actor);
  return transaction(d=>{
   const item=itemFor(d,id),trial=trialFor(d,id,input);
   if(trial.status!=='running')fail('实验已经结束',409);
   const changed=trial.employeeRevision!==(staff(d,item.employeeId)?.revision??null)||trial.strategyText!==item.text;
   Object.assign(trial,{status:'closed',endedAt:new Date().toISOString(),closedBy:operator,textChangedDuringTrial:changed,revision:trial.revision+1});
   return projectTrial(d,item,trial);
  });
 }
 function outcome(id,input,actor){
  const operator=requireExperienceOperator(actor);
  return transaction(d=>{
   const item=itemFor(d,id),trial=trialFor(d,id,input);
   if(trial.metricSource==='goal_acceptance')fail('任务验收指标由系统根据验收记录计算，无需人工登记',409);
   const row=trial.assignments.find(a=>a.goalId===input.goalId&&a.goalVersion===input.goalVersion);
   if(!row||d.goals.find(g=>g.id===row.goalId)?.version!==row.goalVersion)fail('该任务版本未参与本次实验或已经更新',409);
   if(typeof input.success!=='boolean')fail('请选择是否达成预定业务指标');
   const source=shortText(input.source,500,'业务结果来源');
   const at=Date.now(),observed=input.observedAt===undefined?at:Date.parse(input.observedAt);
   const started=Date.parse(row.assignedAt),deadline=started+trial.windowDays*day;
   if(!Number.isFinite(observed)||observed<started||observed>at)fail('观察时间须在任务分组之后且不晚于当前时间');
   if(trial.windowDays>0){
    if(trial.metricMode==='event'&&input.success){
     if(observed>deadline)fail('达标事件须发生在预定观察期内');
    }else if(observed<deadline)fail('须完成预定观察期后再登记该指标结果');
   }
   const outcome={success:input.success,source,observedAt:new Date(observed).toISOString(),recordedAt:new Date(at).toISOString(),operator};
   if(row.outcome)(row.outcomeHistory??=[]).push(row.outcome);
   row.outcome=outcome;trial.revision++;
   return projectTrial(d,item,trial);
  });
 }
 return {stats,start,close,outcome};
}
