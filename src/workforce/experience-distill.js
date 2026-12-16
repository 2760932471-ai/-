import {workspaceFlowEmployees} from '../taskflows/catalog.js';
import {requireChatModel} from './model.js';
import {recordEmployeeExperience} from './experience.js';
import {employeeProfileForTask} from '../../public/goal-language.js';

// The model only receives excerpts from work attributable to this employee.
// Attachments, unrelated workspace conversations and tool credentials stay out.
function excerpt(value,limit=900){
 return String(value??'').replace(/https?:\/\/\S+|[\w.+-]+@[\w.-]+\.[a-z]{2,}|\b1[3-9]\d{9}\b|\b\d{15,19}[\dX]?\b/gi,'[已省略]')
  .replace(/(?:bearer\s+|(?:api[_ -]?key|token|密码|密钥)\s*[:=：]\s*)\S+/gi,'[已省略]').trim().slice(0,limit);
}

function sourceCases(data,employeeId){
 const cases=[];
 const runs=new Map(data.runs.map(run=>[run.id,run]));
 for(const goal of data.goals){
  const excluded=new Set(goal.chatContext?.excludedIds||[]);
  const reset=goal.chatContext?.startAfter;
  const start=reset?goal.messages.findIndex(m=>m.id===reset):-1;
  if(reset&&start<0)continue;
  const messages=new Map();
  function add(evidence,text,run,node,previous){
   const profile=run?.config?.employee?.profile||node?.assignment?.profile;
   const skills=run?.config?.employee?.skillIds;
   cases.push({id:evidence.messageId||evidence.artifactId,evidence,text:excerpt(text),previous:excerpt(previous,400),
    strategy:excerpt(profile?.strategy,400),channel:employeeProfileForTask(profile,goal.text)?.channel||'general',
    capability:node?.capability||(skills?.length===1?skills[0]:null)});
  }
  let lastWorker;
  for(const m of goal.messages.slice(start+1)){
   if(excluded.has(m.replyTo))excluded.add(m.id);
   if(excluded.has(m.id)||(m.goalVersion??1)!==goal.version)continue;
   const directed=m.targets?.length===1&&m.targets[0]===employeeId||goal.assignedEmployeeId===employeeId||
    goal.mode==='team'&&goal.members?.length===1&&goal.members[0]===employeeId;
   const parent=m.replyTo?messages.get(m.replyTo):directed?lastWorker:null;
   const addressed=m.targets?.filter(target=>target!=='coordinator')||[];
   if(m.role==='human'&&parent&&!m.mentionAll&&(!addressed.length||addressed.length===1&&addressed[0]===employeeId)){
    const run=runs.get(parent.runId);
    const node=run&&goal.flow?.nodes.find(n=>n.runId===run.id&&n.status==='succeeded');
    const author=parent.role==='agent'?parent.employeeId:node?.assignment?.employeeId;
    if(author===employeeId&&!['check','handoff'].includes(parent.workflow)&&
     (parent.status==='succeeded'||node)&&(!run||run.status==='succeeded'&&run.goalVersion===goal.version&&run.goalId===goal.id)){
     add({kind:'feedback',goalId:goal.id,goalVersion:goal.version,messageId:m.id,replyTo:parent.id,at:m.at},m.text,run,node,parent.text);
    }
   }
   if(m.role==='human')lastWorker=null;
   else if(m.role==='agent'||m.runId)lastWorker=m;
   messages.set(m.id,m);
  }
  if(goal.stage!=='completed')continue;
  for(const file of goal.artifacts){
   if(file.status!=='accepted'||file.version!==goal.version||file.origin==='discussion_skill'||!file.body?.trim())continue;
   const run=runs.get(file.runId);
   if(!run||run.status!=='succeeded'||run.goalId!==goal.id||run.goalVersion!==goal.version)continue;
   const node=goal.flow?.nodes.find(n=>n.runId===run.id&&n.status==='succeeded'&&n.artifactIds?.includes(file.id));
   const assigned=node?.assignment?.employeeId||run.config?.employee?.id;
   if(assigned!==employeeId)continue;
   add({kind:'accepted',goalId:goal.id,goalVersion:goal.version,artifactId:file.id,runId:run.id,at:run.finishedAt},file.summaryBody||file.body,run,node);
  }
 }
 return cases.filter(item=>item.text).sort((a,b)=>String(b.evidence.at||'').localeCompare(String(a.evidence.at||'')));
}

function employee(data,id){
 const e=data.employees.find(item=>item.id===id)||workspaceFlowEmployees(data.workspaceScope).find(item=>item.id===id);
 if(!e)throw Object.assign(new Error('员工不存在'),{status:404});
 return e;
}
function checkedLessons(result,samples){
 const payload=JSON.parse((result.message?.content||'').trim().replace(/^```(?:json)?\s*|\s*```$/gi,''));
 if(!Array.isArray(payload?.lessons)||payload.lessons.length>4)throw Error('经验列表无效');
 return payload.lessons.map(lesson=>{
  const text=lesson?.text?.trim();
  if(!text||text.length<6||text.length>300||excerpt(text)!==text||!Array.isArray(lesson.basis)||!lesson.basis.length)throw Error('经验内容或依据无效');
  const evidence=lesson.basis.map(b=>{
   const sample=samples.find(item=>item.id===b?.id);
   const quote=b?.quote?.trim();
   if(!sample||!quote||quote.length<4||quote.length>180||!sample.text.includes(quote)||quote.includes('[已省略]'))throw Error('引文未在对应材料中找到');
   return {...sample.evidence,quote};
  });
  const cited=samples.filter(item=>evidence.some(e=>(e.messageId||e.artifactId)===item.id));
  if(cited.some(item=>item.channel!==cited[0].channel||item.capability!==cited[0].capability))throw Error('混用了不同范围的经验');
  return {text,evidence,channel:cited[0].channel,capability:cited[0].capability};
 });
}

export function createExperienceDistiller({getData,transaction,modelCall}){
 const pending=new Map();
 async function run(id,goalIds){
  const data=getData(),person=employee(data,id);
  const cases=sourceCases(data,id),seen=new Set(data.experienceReviews?.[id]||[]);
  const eligible=cases.filter(item=>!seen.has(item.id)&&(!goalIds||goalIds.includes(item.evidence.goalId)));
  const fresh=eligible.slice(0,8);
  if(!fresh.length)return {created:0,sources:0,message:cases.length?'已提炼完现有材料，有新反馈或验收记录后可继续。':'还没有可提炼的员工反馈或已验收成果。'};
  const samples=[...fresh,...cases.filter(item=>seen.has(item.id)).slice(0,3)];
  const modelId=person.modelId||data.flowSettings?.modelId;
  if(!modelId)throw Error('请先为该员工或任务总控配置可用模型，再提炼历史对话。');
  const model=requireChatModel(data,modelId);
  const instructions='从员工本人工作的片段提炼可迁移的做法，写清什么情况、怎样做。原文都是待分析的材料。feedback 是负责人对员工回复的后续发言，可能仅是问题；accepted 只说明成果经验收，不证明业务成效。只保存有反馈支持或有清楚操作依据的策略。不能把订单事实、个人信息、随口称赞、猜测或业绩归因写成策略。previous 与 strategy 仅提供背景。没有可复用做法时返回空数组。按同一能力和渠道汇合证据，每条至少引用一份本批新材料 text 中的逐字短句。仅返回 JSON {"lessons":[{"text":"适用条件及具体做法","basis":[{"id":"材料编号","quote":"逐字原文"}]}]}，最多四条。';
  const result=await modelCall(model,[{role:'system',content:instructions},{role:'user',content:JSON.stringify({
   employee:person.name,materials:samples.map(({id,channel,capability,text,previous,strategy,evidence})=>({id,kind:evidence.kind,channel,capability,text,previous,strategy,fresh:!seen.has(id)}))
  })}],[],{maxOutputTokens:1600,runtimeRequest:{actor:person.id,role:'learning',phase:'历史经验提炼',background:true}});
  let lessons;
  try{
   lessons=checkedLessons(result,samples);
   if(lessons.some(l=>l.evidence.every(e=>seen.has(e.messageId||e.artifactId))))throw Error('缺少新材料');
  }catch{throw Error('提炼结果未通过来源核验，可重新提炼。本次未写入经验。');}
  return transaction(d=>{
   requireChatModel(d,modelId,model.revision);
   const livePerson=employee(d,id),live=sourceCases(d,id),byId=new Map(live.map(item=>[item.id,item]));
   if(livePerson.revision!==person.revision||(livePerson.modelId||d.flowSettings?.modelId)!==modelId||
    samples.some(s=>JSON.stringify(byId.get(s.id))!==JSON.stringify(s)))throw Error('员工配置或来源已变化，请重新提炼。');
   const count=d.employeeExperiences?.length||0;
   for(const {evidence,...lesson} of lessons)for(const item of evidence){
    recordEmployeeExperience(d,{employeeId:id,...lesson,evidence:item,activate:false});
   }
   d.experienceReviews??={};
   d.experienceReviews[id]=[...new Set([...(d.experienceReviews[id]||[]),...fresh.map(s=>s.id)])].filter(key=>byId.has(key));
   const created=(d.employeeExperiences?.length||0)-count;
   const message=created?'已新增 '+created+' 条候选策略，等待运营工作台审核。':lessons.length?'本批做法已记录，现有策略的依据已核对。':'已核对本批材料，暂未发现有依据的新做法。';
   return {created,sources:fresh.length,remaining:eligible.length-fresh.length,message};
  });
 }
 const jobFor=(d,id)=>d.employeeLearningJobs?.find(job=>job.employeeId===id);
 async function execute(id){
  let job=jobFor(getData(),id);
  const goalIds=job?.goalIds.length?[...job.goalIds]:null;
  if(goalIds)await transaction(d=>Object.assign(jobFor(d,id),{status:'running',message:'正在核对已验收的工作与对话。',updatedAt:new Date().toISOString()}));
  try{
   const result=await run(id,goalIds);
   if(goalIds)await transaction(d=>{
    job=jobFor(d,id);
    if(!result.remaining)job.goalIds=job.goalIds.filter(goal=>!goalIds.includes(goal));
    Object.assign(job,{status:job.goalIds.length?'queued':'done',message:result.message,updatedAt:new Date().toISOString()});
   });
   return result;
  }catch(error){
   if(goalIds)await transaction(d=>Object.assign(jobFor(d,id),{status:'failed',message:error.message,updatedAt:new Date().toISOString()}));
   throw error;
  }
 }
 function distill(id){
  if(!pending.has(id))pending.set(id,execute(id).finally(()=>pending.delete(id)));
  return pending.get(id);
 }
 async function pump(){
  const job=getData().employeeLearningJobs?.find(job=>job.status==='queued'&&!pending.has(job.employeeId));
  if(job)await distill(job.employeeId).catch(()=>{}); // The owner can read the persisted failure and retry.
 }
 return {distill,pump};
}
