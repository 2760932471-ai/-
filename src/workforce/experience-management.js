import {flowCapabilities,workspaceFlowEmployees} from '../taskflows/catalog.js';
import {addKnowledgeTextDocument} from '../knowledge.js';
import {disableExperienceKnowledge} from './experience-knowledge.js';
import {supersededExperiences} from './experience.js';

const channels={general:'通用',taobao:'淘宝',douyin:'抖音'};
function fail(message,status=400){throw Object.assign(new Error(message),{status});}
function employee(d,id){
 return d.employees.find(e=>e.id===id)||workspaceFlowEmployees(d.workspaceScope).find(e=>e.id===id)||fail('当前工作空间没有这位数字员工',404);
}
function experience(d,id){
 return (d.employeeExperiences||[]).find(x=>x.id===id)||fail('当前工作空间没有这条经验',404);
}
export function requireExperienceOperator(actor){
 if(actor?.role!=='operator'||typeof actor.id!=='string'||!actor.id||typeof actor.name!=='string'||!actor.name)fail('仅运营工作台可处理策略',403);
 return {id:actor.id,name:actor.name};
}
function closeTrials(d,id,at){
 for(const trial of d.employeeStrategyTrials||[]){
  if(trial.experienceId===id&&trial.status==='running'){
   trial.status='closed';trial.endedAt=at;trial.closeReason='策略已停用';trial.revision=(trial.revision||1)+1;
  }
 }
}
export function migrateEmployeeExperiences(d){
 for(const item of d.employeeExperiences||[]){
  if(item.knowledgeDocumentId&&!item.publishedAt)item.publishedAt=linkedDocument(d,item)?.updatedAt||item.updatedAt||new Date().toISOString();
  if(item.status!=='active'||item.review?.decision==='accept')continue;
  disableExperienceKnowledge(d,item);
  if(linkedDocument(d,item))item.knowledgeNeedsReview=true;
  item.status='candidate';
  delete item.activatedAt;
  touch(item);
  closeTrials(d,item.id,item.updatedAt);
 }
}
function linkedDocument(d,item){
 return item.knowledgeDocumentId&&d.knowledge.documents.find(x=>x.id===item.knowledgeDocumentId);
}
function present(d,item){
 const {retiredDocumentRevision,...fields}=item;
 const staff=d.employees.find(e=>e.id===item.employeeId)||workspaceFlowEmployees(d.workspaceScope).find(e=>e.id===item.employeeId);
 const old=item.supersedesIds?.length?(d.employeeExperiences||[]).filter(e=>e.employeeId===item.employeeId&&item.supersedesIds.includes(e.id)):[];
 return {...fields,employeeName:staff?.name||item.employeeId,currentStrategy:staff?.profile?.strategy||'',
  previousStrategies:old.map(({id,text,status})=>({id,text,status})),revision:item.revision||1,knowledgeDocumentId:item.knowledgeNeedsReview?null:linkedDocument(d,item)?.id||null};
}
function requireRevision(item,input){
 if(input?.revision!==(item.revision||1))fail('经验已更新，请刷新后再操作',409);
}
function touch(item){
 item.revision=(item.revision||1)+1;
 item.updatedAt=new Date().toISOString();
}
function refine(item,staff,input){
 if(input.text!==undefined){
  if(typeof input.text!=='string'||!input.text.trim()||input.text.trim().length>600)fail('经验内容需为 1–600 字');
  if(item.text!==input.text.trim()){
   item.originalText??=item.text;
   item.text=input.text.trim();
  }
 }
 if(input.channel!==undefined){
  if(!Object.hasOwn(channels,input.channel)||item.channel&&item.channel!=='general'&&item.channel!==input.channel)fail('请选择经验适用范围内的渠道');
  item.channel=input.channel;
 }
 if(input.capability!==undefined){
  if(!staff.skillIds?.includes(input.capability)||item.capability&&item.capability!==input.capability)fail('请选择该岗位可用的适用技能');
  item.capability=input.capability;
 }
}
function knowledgeFields(staff,item,baseId){
 const skill=flowCapabilities.find(c=>c.id===item.capability)?.name||item.capability||'岗位通用';
 const sourceIds=[...new Set((item.evidence||[]).map(row=>row.goalId).filter(Boolean))];
 const body=[item.text,'适用岗位：'+staff.name,'适用渠道：'+(channels[item.channel]||'通用'),'适用技能：'+skill];
 if(sourceIds.length)body.push('来源任务：'+sourceIds.join('、'));
 return {title:('岗位经验 · '+item.text).slice(0,160),source:staff.name+' · 经验 '+item.id,
  body:body.join('\n\n'),baseId,size:700,overlap:100,enabled:true,confirmed:true};
}
export function createExperienceManagement({getData,transaction}){
 function list(employeeId){
  const d=getData();
  employee(d,employeeId);
  const items=(d.employeeExperiences||[]).filter(x=>x.employeeId===employeeId).map(x=>present(d,x));
  items.sort((a,b)=>String(b.updatedAt||b.createdAt||'').localeCompare(String(a.updatedAt||a.createdAt||'')));
  const job=d.employeeLearningJobs?.find(x=>x.employeeId===employeeId);
  return structuredClone({items,...(job?{learning:{status:job.status,message:job.message,updatedAt:job.updatedAt}}:{})});
 }
 function queue(actor){
  requireExperienceOperator(actor);
  const d=getData(),items=(d.employeeExperiences||[]).map(item=>present(d,item));
  items.sort((a,b)=>(b.status==='candidate')-(a.status==='candidate')||String(b.updatedAt||'').localeCompare(String(a.updatedAt||'')));
  return structuredClone({items,canReview:true});
 }
 function recordDecision(item,decision,reviewer,reason,at){
  item.review={decision,actor:reviewer,reason,at};
  (item.reviewHistory??=[]).push(item.review);
  touch(item);
 }
 function retire(d,item,reviewer,reason,at){
  disableExperienceKnowledge(d,item);
  closeTrials(d,item.id,at);
  item.status='retired';
  recordDecision(item,'retire',reviewer,reason,at);
 }
 function decide(id,input,actor){
  return transaction(d=>{
   const reviewer=requireExperienceOperator(actor);
   const item=experience(d,id);
   requireRevision(item,input);
   const staff=employee(d,item.employeeId);
   const decision=input.decision,reason=input.reason??'';
   if(typeof reason!=='string'||reason.length>600)fail('审核说明最多 600 字');
   if(!['accept','reject','retire'].includes(decision))fail('请选择有效的审核决定');
   if(decision==='retire'?item.status!=='active':item.status!=='candidate')fail('策略当前状态不能执行此操作',409);
   const at=new Date().toISOString();
   if(decision==='retire'){
    retire(d,item,reviewer,reason.trim(),at);
   }else{
    if(decision==='accept'){
     refine(item,staff,input);
     const previous=supersededExperiences(d,item);
     item.supersedesIds=previous.map(p=>p.id);
     for(const prior of previous){
      prior.supersededBy=item.id;
      retire(d,prior,reviewer,'由已采纳的新策略替代',at);
     }
     item.status='active';
     item.activatedAt=at;
    }else{
     item.status='rejected';
     disableExperienceKnowledge(d,item);
    }
    recordDecision(item,decision,reviewer,reason.trim(),at);
   }
   return present(d,item);
  });
 }
 function publishReviewed(id,input,actor){
  return transaction(d=>{
   requireExperienceOperator(actor);
   const item=experience(d,id),staff=employee(d,item.employeeId);
   if(item.status!=='active'||item.review?.decision!=='accept')fail('请先在运营工作台采纳这条策略',409);
   if(d.employeeStrategyTrials?.some(t=>t.experienceId===id&&t.status==='running'))fail('试验进行中，结束试验后可归档',409);
   const existing=linkedDocument(d,item);
   if(existing){
    if(input?.baseId&&input.baseId!==existing.baseId)fail('这条经验已经归档到另一个知识库',409);
    if(!item.knowledgeNeedsReview)return present(d,item);
   }
   requireRevision(item,input);
   const fields=knowledgeFields(staff,item,existing?.baseId??input.baseId??'kb-default');
   const doc=existing?addKnowledgeTextDocument(d,{...fields,revision:existing.revision},existing.id):addKnowledgeTextDocument(d,fields);
   item.knowledgeDocumentId=doc.id;
   delete item.knowledgeNeedsReview;
   delete item.retiredDocumentRevision;
   item.publishedAt??=new Date().toISOString();
   touch(item);
   return present(d,item);
  });
 }
 return {list,queue,decide,publishReviewed};
}
