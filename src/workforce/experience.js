import {randomUUID} from 'node:crypto';
import {employeeProfileForTask} from '../../public/goal-language.js';
import {workspaceFlowEmployees} from '../taskflows/catalog.js';
import {queueAcceptedEmployeeLearning} from './experience-queue.js';

const normalise=text=>text.trim().replace(/[。.!！]+$/u,'').replace(/\s+/gu,' ');
const sameRule=(a,b)=>normalise(a).toLowerCase()===normalise(b).toLowerCase();

// Evidence belongs to an observed message or accepted artifact. Its identity
// survives retries and restarts. Accepting a file says nothing about its ROI.
export function recordEmployeeExperience(data,{employeeId,text,channel='general',capability=null,evidence}){
 if(!employeeId||typeof text!=='string'||!evidence?.goalId||!evidence.kind)return null;
 text=normalise(text);
 if(!text||text.length>600)return null;
 const records=data.employeeExperiences??=[];
 let record=records.find(r=>r.employeeId===employeeId&&(r.capability||null)===capability&&
  (r.channel||'general')===channel&&(sameRule(r.text,text)||r.originalText&&sameRule(r.originalText,text)));
 const now=new Date().toISOString();
 if(!record){
  record={id:randomUUID(),employeeId,text,capability,channel,status:'candidate',
   revision:1,createdAt:now,updatedAt:now,evidence:[evidence]};
  const supersedesIds=supersededExperiences(data,record).map(r=>r.id);
  if(supersedesIds.length)record.supersedesIds=supersedesIds;
  records.push(record);
  return record;
 }
 const seen=record.evidence.some(e=>e.goalId===evidence.goalId&&e.goalVersion===evidence.goalVersion&&e.kind===evidence.kind&&
  e.messageId===evidence.messageId&&e.artifactId===evidence.artifactId);
 if(seen)return record;
 record.evidence.push(evidence);
 record.revision++;
 record.updatedAt=now;
 return record;
}

const durable=/^(?:请|麻烦你|你|我们)?(?:以后|今后|往后|下次|从今以后|记住(?:这条规则|我的偏好)?[：:，,]?|把这条作为(?:长期)?策略[：:，,])\s*([\s\S]+)$/u;
const correction=/^(?:我的(?:建议|反馈)是|建议(?:你)?|应该|应当|最好|改为|改成|应该改为|别直接|不要直接)/u;
const actionable=/先|再|核对|检查|核实|复核|说明|确认|比较|标[出明注]|列[出明]|给出|追问|询问|分开|回复|输出|写|避免|引用|区分|不要|不用|不再|保持|采用|提供|附[上带]|优先|补充|对比|安抚|提醒|推荐|承诺|根据|按照|使用|按.{1,12}(?:处理|拆分|提供)/u;
// Do not turn quoted client speech, credentials or a current case's details
// into a reusable preference. Keep the source message in the task itself.
const unsuitable=/[“”「」『』"`]|\bhttps?:\/\/|[\w.+-]+@[\w.-]+\.\w{2,}|(?:^|\D)1[3-9]\d{9}(?!\d)|\d{8,}|(?:密码|密钥|凭证串|身份证号|订单号|订单编号|客户编号|手机号|住址|地址|token|secret|api[_ -]?key)\s*[：:=]\s*\S|(?:今天|本单|这单|本次|这一次|仅这次)|(?:不要|别|不用|无需)(?:把.{0,6})?(?:记住|记入|记录|记下|保存|沉淀)|(?:举例|假设|打个比方)|(?:客户|同事|资料|文档|原文|邮件)(?:说|写|提到|要求|建议|反馈)[：:，,]/iu;
function feedbackRule(message,employee){
 const words=message.text.trim().replace(/^[@＠]\s*/u,'');
 const addressed=words.startsWith(employee.name)?words.slice(employee.name.length).replace(/^[\s，,:：]+/u,''):words;
 if(unsuitable.test(addressed)||/[？?]|(?:能否|是否|可以吗|要不要)/u.test(addressed))return null;
 // Preserve both halves of a rule such as “出现异议先问预算，再给建议”.
 // A lead-in before the durable instruction is merely local context.
 const sentences=addressed.split(/[。！!\n]+/u).map(s=>s.trim()).filter(Boolean);
 for(const sentence of sentences){
  const clause=sentence.replace(/^(?:对了|对|好的|可以|我建议|请记住|记住)[，,：:]\s*/u,'');
  const match=clause.match(durable);
  const repeated=/^每(?:次|当)/u.test(clause);
  const text=match?.[1]?.trim()||clause;
  if(!match&&!repeated&&!correction.test(text))continue;
  if(!actionable.test(text)||text.length<5||text.length>600)continue;
  if(/都?按(?:这个|这种|之前的|刚才的)(?:来|做|方法|策略|处理)|照(?:这样|着做)|照旧/u.test(text))continue;
  return {text,durable:Boolean(match)||repeated};
 }
 return null;
}

function feedbackRecipient(data,goal,message){
 if(message.mentionAll||message.targets?.length>1)return null;
 const reply=message.replyTo?goal.messages.find(m=>m.id===message.replyTo):null;
 const version=message.goalVersion??goal.version;
 const nodes=goal.flow?.nodes||[];
 let node,run,employeeId;
 if(message.replyTo){
  if(!reply||(reply.goalVersion??reply.reportVersion??1)!==version||
   ['failed','discarded','needs_input'].includes(reply.status)||['check','handoff'].includes(reply.workflow))return null;
  run=reply.runId&&data.runs.find(r=>r.id===reply.runId&&r.goalId===goal.id&&r.goalVersion===version&&r.status==='succeeded');
  if(reply.runId&&!run)return null;
  if(run?.flowNodeId)node=nodes.find(n=>n.id===run.flowNodeId&&n.status==='succeeded'&&n.runId===run.id);
  employeeId=reply.employeeId||node?.assignment?.employeeId;
  if(!employeeId)return null;
  if(run&&!node&&employeeId!==run.agentId)return null;
 }
 const direct=message.targets?.find(id=>id!=='coordinator');
 if(employeeId&&direct&&employeeId!==direct)return null;
 employeeId||=direct||goal.assignedEmployeeId;
 if(!employeeId){
  const people=goal.mode==='team'?goal.members:[...new Set(nodes.map(n=>n.assignment?.employeeId).filter(Boolean))];
  if(people.length!==1)return null;
  employeeId=people[0];
 }
 const employee=[...data.employees,...workspaceFlowEmployees(data.workspaceScope)].find(e=>e.id===employeeId);
 if(!employee?.enabled)return null;
 const executedSkills=[...new Set((run?.result?.trace||run?.trace||[]).filter(step=>step.phase==='verify'&&step.status==='succeeded').map(step=>step.skillId).filter(Boolean))];
 const capability=node?.capability||(executedSkills.length===1?executedSkills[0]:null);
 const profile=node?.assignment.profile||run?.config?.employee?.profile||employee.profile;
 return {employee,capability,profile,runId:run?.id,nodeId:node?.id};
}

// Identify exactly which procedures an operator would replace by approving
// the candidate. Capturing the suggestion never changes those procedures.
export function supersededExperiences(data,replacement){
 const change=replacement.text.match(/^(.*?)(?:不要再|别再|不用再|不再)([^，,。；;！!]+)(?:[，,。；;！!]|$)/u);
 if(!change||change[2].trim().length<4)return [];
 const compact=s=>s.replace(/[，,\s]/gu,'');
 const prefix=compact(change[1]+change[2]);
 return (data.employeeExperiences||[]).filter(prior=>{
  if(prior.id===replacement.id||prior.employeeId!==replacement.employeeId||prior.status!=='active')return false;
  if(replacement.channel!=='general'&&replacement.channel!==prior.channel||
     replacement.capability&&replacement.capability!==prior.capability)return false;
  // Compare clause boundaries so "先核对订单" cannot disable "先核对订单金额".
  const clauses=prior.text.split(/[，,。；;！!]+/u);
  let leading='';
  return clauses.some(clause=>(leading+=compact(clause))===prefix);
 });
}

export function learnFromEmployeeMessage(data,goal,message){
 if(message.role!=='human')return;
 const recipient=feedbackRecipient(data,goal,message);
 if(!recipient)return;
 const rule=feedbackRule(message,recipient.employee);
 if(!rule)return;
 const channel=employeeProfileForTask(employeeProfileForTask(recipient.profile,goal.text),rule.text)?.channel||'general';
 const evidence={kind:'feedback',signal:rule.durable?'preference':'correction',goalId:goal.id,goalVersion:message.goalVersion??goal.version,
  messageId:message.id,replyTo:message.replyTo||undefined,runId:recipient.runId,nodeId:recipient.nodeId,at:message.at};
 return recordEmployeeExperience(data,{employeeId:recipient.employee.id,text:rule.text,capability:recipient.capability,channel,evidence});
}

export function learnFromAcceptedDelivery(data,goal){
 if(goal.stage!=='completed')return;
 for(const artifact of goal.artifacts.filter(a=>a.version===goal.version&&a.status==='accepted')){
  const run=data.runs.find(r=>r.id===artifact.runId&&r.goalId===goal.id&&r.goalVersion===goal.version&&r.status==='succeeded');
  if(!run)continue;
  const node=run.flowNodeId&&goal.flow?.nodes.find(n=>n.id===run.flowNodeId&&n.status==='succeeded'&&n.artifactIds.includes(artifact.id));
  const employeeId=node?.assignment?.employeeId||run.config?.employee?.id;
  if(!employeeId)continue;
  const evidence={kind:'accepted',goalId:goal.id,goalVersion:goal.version,artifactId:artifact.id,runId:run.id,nodeId:node?.id,at:new Date().toISOString()};
  for(const id of artifact.employeeExperienceIds||[]){
   const used=data.employeeExperiences?.find(r=>r.id===id&&r.employeeId===employeeId);
   if(used)recordEmployeeExperience(data,{...used,evidence});
  }
  // A configured strategy is only eligible when the accepted output actually
  // contains it. An enabled profile alone is not evidence of adoption.
  const profile=node?.assignment.profile||run.config?.employee?.profile;
  const strategy=profile?.strategy?.trim();
  if(strategy&&strategy.length>=5&&!unsuitable.test(strategy)&&artifact.body?.includes(strategy)){
   const channel=employeeProfileForTask(profile,goal.text)?.channel||'general';
   recordEmployeeExperience(data,{employeeId,text:strategy,channel,capability:node?.capability||null,evidence});
  }
 }
 queueAcceptedEmployeeLearning(data,goal);
}
