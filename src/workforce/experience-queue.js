import {workspaceFlowEmployees} from '../taskflows/catalog.js';
import {requireChatModel} from './model.js';

// Queue learning in the acceptance transaction. A later idle tick performs the model call.
export function queueAcceptedEmployeeLearning(data,goal){
 if(goal.stage!=='completed')return;
 const owners=new Set();
 const runs=new Map(data.runs.filter(r=>r.goalId===goal.id&&r.goalVersion===goal.version&&r.status==='succeeded').map(r=>[r.id,r]));
 for(const artifact of goal.artifacts){
  if(artifact.status!=='accepted'||artifact.version!==goal.version||artifact.origin==='discussion_skill'||!artifact.body?.trim())continue;
  const run=runs.get(artifact.runId);
  if(!run)continue;
  const assigned=goal.flow?.nodes?.find(n=>n.runId===run.id&&n.status==='succeeded'&&n.artifactIds.includes(artifact.id))?.assignment?.employeeId;
  owners.add(assigned||run.config?.employee?.id);
 }
 for(const id of owners){
  if(!id)continue;
  const person=data.employees.find(p=>p.id===id)||workspaceFlowEmployees(data.workspaceScope).find(p=>p.id===id);
  const model=person?.modelId||data.flowSettings?.modelId;
  if(!person?.enabled||!model)continue;
  try{requireChatModel(data,model);}catch{continue;}
  const jobs=data.employeeLearningJobs??=[];
  let job=jobs.find(x=>x.employeeId===id);
  if(!job){job={employeeId:id,goalIds:[]};jobs.push(job);}
  if(!job.goalIds.includes(goal.id))job.goalIds.push(goal.id);
  if(job.status==='running')continue;
  Object.assign(job,{status:'queued',message:'将从已验收任务提炼经验。',updatedAt:new Date().toISOString()});
 }
}

export function interruptEmployeeLearning(data){
 for(const job of data.employeeLearningJobs||[]){
  if(job.status==='running')Object.assign(job,{status:'failed',message:'上次提炼因服务重启中断，可从历史对话重新提炼。',updatedAt:new Date().toISOString()});
 }
}
