import {employeeProfileForTask,requestParts} from '../../public/goal-language.js';

// Only distilled, active strategies cross the execution boundary. Original
// conversations, customer identifiers and reviewer notes stay in the workspace.
export function selectEmployeeExperience(records,employeeId,capabilities,channel,input={}){
 if(!employeeId)return [];
 return (records||[]).filter(row=>row.employeeId===employeeId&&row.status==='active'&&row.review?.decision==='accept'&&typeof row.text==='string'&&row.text.trim()&&
   (!row.capability||capabilities.includes(row.capability))&&(!row.channel||row.channel==='general'||row.channel===channel)&&appliesToCase(row.text,input))
  .sort((a,b)=>String(b.activatedAt||b.createdAt||b.updatedAt||'').localeCompare(String(a.activatedAt||a.createdAt||a.updatedAt||''))||
   Number(Boolean(b.capability))-Number(Boolean(a.capability))||Number(b.channel===channel)-Number(a.channel===channel))
  .slice(0,5).map(({id,text,capability})=>({id,text,capability:capability||null}));
}

export const skillExperience=Symbol('employee skill preferences');

const serviceEvidence=[
 ['photo',/照片|图片|拍照/],['tracking',/运单|物流单号|物流轨迹/],['order',/订单号|订单编号/]
];
const funnelMetrics=[
 ['ctr',/点击率|\bctr\b/i],['cvr',/转化率|\bcvr\b/i],['roas',/投入产出|\broas\b/i],
 ['cpa',/订单成本|\bcpa\b/i],['cpc',/点击成本|\bcpc\b/i]
];

function firstPriority(text,items){
 const first=String(text||'').match(/(?:优先|先)(?!不)([^，,。；;、\n]{1,24}?)(?=再|然后|其次|[，,。；;、\n]|$)/)?.[1];
 return first&&items.find(([,pattern])=>pattern.test(first))?.[0];
}
function appliesToCase(text,input){
 const condition=text.match(/(?:遇到|针对|如果|若|当)(.{1,30}?)(?:时|[，,]|就|优先|先)/)?.[1];
 if(!condition)return true;
 const subject=[input.goal,input.serviceQuestion,input.question].filter(Boolean).join(' ');
 return subject.includes(condition.trim());
}
// Read reviewed instructions newest first. A later withdrawal stays in effect
// even if the older positive rule exists in a workspace upgraded from disk.
function learnedPreference(lessons,identify){
 const rejected=new Map();
 for(const lesson of lessons){
  const {requested,excluded}=requestParts(lesson.text.replace(/(?:不再|别再)/g,'不要再'));
  const withdrawn=identify(excluded);
  if(withdrawn&&!rejected.has(withdrawn))rejected.set(withdrawn,lesson.id);
  const preferred=identify(requested);
  if(preferred&&!rejected.has(preferred))return {value:preferred,id:lesson.id};
 }
 return rejected.size?{rejected}:undefined;
}
// Code skills can change existing choices without treating free text as
// a customer-facing message, an input fact or a new executable command.
export function withEmployeeSkillExperience(capability,input,records,employeeId){
 const service=capability==='service.triage'||capability==='service.evidence';
 if(!service&&capability!=='traffic.funnel')return input;
 const profile=input.employeeProfile;
 const lessons=selectEmployeeExperience(records,employeeId,[capability],profile?.channel,input);
 if(!lessons.length)return input;
 const task=[input.goal,input.question].filter(Boolean).join('，');
 const current=requestParts(task);
 const use={};
 const configured=[profile?.strategy,profile?.persona].filter(Boolean).join('，');
 if(service&&(!profile?.tone||profile.tone==='standard')&&!/语气|口吻|风格|语调|态度|简洁|简短|安抚|共情|关怀|温和|耐心/.test(task+'，'+configured)){
  const tone=learnedPreference(lessons,text=>{
   const choice=employeeProfileForTask(undefined,text)?.tone;
   return choice==='concise'||choice==='empathetic'?choice:null;
  });
  if(tone?.value)use.tone=tone;
 }
 const choices=service?serviceEvidence:funnelMetrics;
 const currentFirst=firstPriority(current.requested,choices)||firstPriority(requestParts(configured).requested,choices);
 if(capability!=='service.evidence'&&currentFirst&&!current.excluded){
  use.first={value:currentFirst};
 }else if(capability!=='service.evidence'&&!current.excluded&&!/优先|先看|先问|先收|首先/.test(task+'，'+configured)){
  const first=learnedPreference(lessons,text=>firstPriority(text,choices));
  if(first)use.first=first;
 }
 return Object.keys(use).length?{...input,[skillExperience]:use}:input;
}

// Preserve all required checks. Only move the first item, and credit the
// strategy only when it actually changed what the employee presented.
export function applyFirstPreference(items,preference,keyFor){
 if(!preference||items.length<2)return null;
 const current=keyFor(items[0]);
 const rejected=preference.rejected;
 if(rejected&&!rejected.has(current))return null;
 const index=items.findIndex(item=>rejected?!rejected.has(keyFor(item)):keyFor(item)===preference.value);
 if(index<=0)return null;
 items.unshift(...items.splice(index,1));
 return rejected?rejected.get(current):preference.id;
}

export function selectFirstEvidence(checklist,preference){
 return applyFirstPreference(checklist,preference,text=>serviceEvidence.find(([,pattern])=>pattern.test(text))?.[0]);
}

// A visual role can carry a composition preference from one brief to the next.
// Only normalized design directions enter the image prompt. A remembered price,
// product attribute or promotion cannot populate a copy slot.
const visualChoices=[
 {axis:/背景|底色|白底|黑底|场景/,values:[
  [/纯白背景|白色背景|纯白底|白底/,'使用纯白背景'],[/浅灰背景|浅灰底/,'使用浅灰背景'],
  [/深色背景|黑色背景|黑底/,'使用深色背景']]},
 {axis:/光照|光源|光线|柔光|侧光|自然光|硬光|逆光/,values:[
  [/自然光/,'使用自然光'],[/柔光|漫射光/,'使用柔和漫射光'],[/侧光/,'采用侧面布光']]},
 {axis:/构图|居中|靠[左右]|偏[左右]|留白/,values:[
  [/主体居中|商品居中|居中构图/,'商品主体居中'],[/主体靠右|主体偏右|左侧留白/,'主体靠右，左侧留白'],
  [/主体靠左|主体偏左|右侧留白/,'主体靠左，右侧留白']]}
];
export function employeeVisualMethods(records,employeeId,capability,profile,brief){
 const preferences=employeeProfileForTask(profile,brief);
 const rows=selectEmployeeExperience(records,employeeId,[capability],preferences?.channel,{goal:brief});
 if(!rows.length)return [];
 return visualChoices.flatMap(({axis,values})=>{
  if(axis.test(brief)||axis.test(profile?.strategy||''))return [];
  const method=learnedPreference(rows,text=>values.find(([pat])=>pat.test(text))?.[1]);
  return method?.value?[method]:[];
 });
}

// Use the random task and trial UUIDs as the reproducible draw. Assignment is
// recorded under the workspace lock; weighting by remaining slots fills each
// predeclared arm exactly once even under concurrent task starts.
function uniformDraw(trialId,goalId){
 let hash=2166136261;
 for(const ch of trialId+'\0'+goalId)hash=Math.imul(hash^ch.charCodeAt(0),16777619);
 hash^=hash>>>16;hash=Math.imul(hash,0x85ebca6b);hash^=hash>>>13;
 return (hash>>>0)/0x100000000;
}
export function assignEmployeeStrategies(d,run,context,eligibleIds){
 const records=(d.employeeExperiences||[]).filter(row=>row.employeeId===context.employeeId&&row.status==='active'&&row.review?.decision==='accept');
 const goal=d.goals.find(g=>g.id===run?.goalId);
 if(!goal||goal.version!==run.goalVersion)return records;
 const withheld=new Set();
 for(const trial of d.employeeStrategyTrials||[]){
  if(trial.employeeId!==context.employeeId)continue;
  const assignments=trial.assignments??=[];
  let assignment=assignments.find(row=>row.goalId===goal.id);
  if(!assignment){
   const item=records.find(row=>row.id===trial.experienceId);
   if(trial.status!=='running'||!item||!eligibleIds.includes(item.id)||!run.id||
    !goal.createdAt||!trial.startedAt||goal.createdAt<trial.startedAt||trial.excludedGoalIds?.includes(goal.id))continue;
   const employee=d.employees?.find(row=>row.id===context.employeeId);
   const changed=trial.strategyText&&trial.strategyText!==item.text||
    trial.employeeRevision!=null&&employee?.revision!==trial.employeeRevision;
   if(changed||item.publishedAt||item.knowledgeDocumentId)continue;
   // A broad lesson may be used on another substep before a task reaches the
   // trial's narrower channel or skill. Keep that task out of the study.
   if(trial.capability&&!context.capabilities.includes(trial.capability)||
    trial.channel&&trial.channel!=='general'&&trial.channel!==context.channel){
    (trial.excludedGoalIds??=[]).push(goal.id);
    continue;
   }
   const target=trial.targetPerArm||20;
   const treatment=target-assignments.filter(row=>row.arm==='treatment').length;
   const control=target-assignments.filter(row=>row.arm==='control').length;
   if(treatment+control<=0)continue;
   const arm=uniformDraw(trial.id,goal.id)<treatment/(treatment+control)?'treatment':'control';
   assignment={goalId:goal.id,goalVersion:goal.version,arm,assignedAt:new Date().toISOString(),runId:run.id,delivery:'eligible'};
   assignments.push(assignment);
  }
  if(assignment.arm==='control')withheld.add(trial.experienceId);
 }
 return records.filter(row=>!withheld.has(row.id));
}

// Resolve at execution rather than enqueue time: a lesson can be archived or a
// trial can begin while a queued task is waiting on materials.
export function employeeStrategyResolver(getData,transaction,run){
 return async (context,eligible)=>{
  const d=getData(),records=d.employeeExperiences||[];
  if(!run?.goalId||!d.employeeStrategyTrials?.some(t=>t.employeeId===context.employeeId))return records;
  return transaction(state=>assignEmployeeStrategies(state,run,context,eligible(state.employeeExperiences||[])));
 };
}
export async function prepareEmployeeSkill(capability,input,records,employeeId,resolve){
 if(!resolve||!employeeId||!['service.triage','service.evidence','traffic.funnel'].includes(capability))
  return withEmployeeSkillExperience(capability,input,records,employeeId);
 const prepare=rows=>withEmployeeSkillExperience(capability,input,rows,employeeId);
 const allowed=await resolve({employeeId,capabilities:[capability],channel:input.employeeProfile?.channel},rows=>{
  const config=prepare(rows)[skillExperience]||{};
  return Object.values(config).flatMap(pref=>pref.id?[pref.id]:[...(pref.rejected?.values()||[])]);
 });
 return prepare(allowed);
}

export function recordEmployeeStrategyDelivery(d,run){
 if(!run.goalId)return;
 // A model can receive guidance before a subsequent tool fails. The image
 // worker records the prepared prompt on enqueue, so wait for its actual job.
 if(run.purpose==='taskflow'&&run.input?.capability?.startsWith('image.')&&run.status!=='succeeded')return;
 const delivered=run.status==='succeeded'?run.result?.artifacts:[];
 const applied=new Set((delivered||[]).flatMap(file=>file.employeeExperienceIds||[]));
 const supplied=new Set((run.trace||run.result?.trace||[]).filter(row=>row.phase==='experience'&&row.status==='supplied').flatMap(row=>row.employeeExperienceIds||[]));
 for(const trial of d.employeeStrategyTrials||[]){
  if(!applied.has(trial.experienceId)&&!supplied.has(trial.experienceId))continue;
  const assignment=trial.assignments?.find(row=>row.goalId===run.goalId&&row.goalVersion===run.goalVersion&&row.arm==='treatment');
  if(!assignment)continue;
  if(applied.has(trial.experienceId))assignment.delivery='applied';
  else if(assignment.delivery==='eligible')assignment.delivery='supplied';
 }
}
