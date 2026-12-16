import {randomUUID} from 'node:crypto';
import {agentRuntime,agentMessages,agentDirectory} from '../workforce/agent-runtime.js';
import {evidenceIndex,recordDecision,readonlySkill,stamp,text,unique} from './mission.js';
import {revisePlan} from './revisions.js';

const options=new Set(['consult','reassign','cancel','replace','counterexample','conflict','preference']);
const changeKinds=new Set(['consult','reassign','cancel','replace']);
const stampTime=()=>new Date().toISOString();
const short=v=>text(v,240);
const parse=response=>{
 const content=response?.message?.content;
 if(!content||response.message.tool_calls?.length)throw Error('未收到可验证的业务判断');
 const item=JSON.parse(content.replace(/^```(?:json)?\s*|\s*```$/g,''));
 if(!item||typeof item!=='object'||Array.isArray(item))throw Error('核对结果格式无效');
 return item;
};
const acceptable=(ids,rows)=>Array.isArray(ids)&&ids.length&&ids.every(id=>rows.some(r=>r.id===id));
const sanitized=row=>({id:row.id,source:row.source,quote:row.quote,location:row.location,siteId:row.siteId,feedbackKind:row.feedbackKind,observedAt:row.observedAt,scope:row.scope,subject:row.subject,limited:row.limited});

export function collaborators(employees,methods){
 const staff=agentDirectory(employees,methods);
 return staff.map(a=>({...a,skills:a.skills.filter(readonlySkill),
  profile:employees.find(person=>person.id===a.id)?.profile})).filter(a=>a.skills.length);
}

export function proposalContext(g,n,directory){
 const plan=g.flow.plan;
 const peers=directory.filter(a=>a.id!==n.assignment?.employeeId).map(a=>({
  id:a.id,name:a.name,responsibilities:a.responsibilities,skills:a.skills
 }));
 return {proposer:n.id,decisions:g.execution?.constraintsByObject,peers,
  steps:g.flow.nodes.filter(row=>row.id!==n.id&&row.status==='pending').map(row=>({
   id:row.id,title:row.title,skill:row.capability,required:g.execution?.required.includes(row.id)
  })),allowedMethods:g.execution?.grants.skills.filter(readonlySkill),fixedProcedure:!!plan?.templateId,
  opinions:g.execution?.issues.filter(i=>i.peer).map(i=>({subject:i.subject,advice:i.peer.answer,reason:i.verdict?.reason}))};
}
export const proposalInstructions=' 发现足以改变选项的反例、分歧、需要其他岗位核对或改分工时，附加 proposal 对象。字段为 type (counterexample/conflict/preference/consult/reassign/cancel/replace)、subject、observation、counterexample、question、changesIf、reason、citationIds (本次引用原文编号)、targetId (后续步骤)、employeeId、skill。分工只能选 collaboration 提供的岗位和分析方法，缺资料或权限不申请新岗位。用户已否决的方向须停止推荐并比较替代方案。没有实质问题时不返回该对象。';

function cited(g,n,raw){
 const list=evidenceIndex(g);
 const own=row=>row.consumers.filter(c=>c.nodeId===n.id&&c.runId===n.runId);
 const ids=raw?.citationIds;
 if(!ids)return list.filter(row=>own(row).length);
 if(!Array.isArray(ids)||!ids.length||ids.some(id=>!list.some(row=>own(row).some(c=>c.citationId===id)||own(row).length&&row.id===id)))return [];
 return list.filter(row=>own(row).some(c=>ids.includes(c.citationId)||ids.includes(row.id)));
}
function block(issue,reason){
 issue.state='open';issue.reason=text(reason);
 issue.phase='held';
}
function register(g,n,raw,directory){
 const e=g.execution;
 const rows=cited(g,n,raw),refs=rows.map(r=>r.id);
 const type=raw?.type;
 if(!type||(!options.has(type)&&type!=='conclusion'))return;
 const key=stamp([type,n.capability,raw.subject,raw.observation,raw.question,refs.slice().sort()]);
 if(e.issues.some(i=>i.key===key&&i.runId===n.runId))return;
 const person=directory.find(a=>a.id===raw.employeeId);
 const issue={id:randomUUID(),key,runId:n.runId,nodeId:n.id,version:g.version,revision:e.revision,type,
  proposer:n.assignment?.employeeId||n.capability,name:n.assignment?.employeeName||n.title,
  subject:short(raw.subject||n.title),observation:text(raw.observation,1200),reason:text(raw.reason)||'核对本轮结论及反例',
  question:text(raw.question),changesIf:text(raw.changesIf),counterexample:text(raw.counterexample),refs,
  targetId:short(raw.targetId),skill:short(raw.skill),employeeId:person?.id,employeeRevision:person?.revision,
  state:'open',phase:'pending',at:stampTime()};
 if(!issue.observation||!refs.length){
  if(type==='conclusion'||['conflict','counterexample'].includes(type))block(issue,'本步没有可核对的原始引用，保留为待核实判断。');
  else {issue.state='rejected';issue.phase='done';issue.reason='提案缺少经本步核实的原始依据，未改变分工。';}
 }
 if(type==='preference'&&issue.state==='open')block(issue,'涉及业务取舍，待负责人决定。'+issue.reason);
 if(e.issues.some(i=>i.key===key&&i.phase==='done'&&i.runId!==n.runId)&&changeKinds.has(type)){
  issue.state='rejected';issue.phase='done';issue.reason='相同依据已评估，避免在不同岗位间重复发起同一请求。';
 }
 e.issues.push(issue);
 recordDecision(g,type==='conclusion'?'review_request':'proposal',issue.reason,
  {issueId:issue.id,actor:issue.proposer,nodes:[n.id],refs,outcome:issue.phase});
 return issue;
}

export function captureProposal(g,n,result,directory){
 if(n.status!=='succeeded'||!g.execution)return;
 if(n.collaboration){
  const issue=g.execution.issues.find(i=>i.id===n.collaboration.issueId&&i.phase==='consulting');
  if(!issue)return;
  const peer=result.peer;
  if(!peer||!acceptable(peer.refs,issue.refs.map(id=>({id}))))return block(issue,'协查没有返回可核对的原文。');
  issue.peer={employeeId:n.collaboration.employeeId,runId:n.runId,nodeId:n.id,answer:text(peer.answer,1200),
   counterexample:text(peer.counterexample),refs:peer.refs};
  issue.phase='pending';
  recordDecision(g,'consulted',peer.answer,{actor:issue.peer.employeeId,issueId:issue.id,nodes:[n.id],refs:peer.refs});
  return issue;
 }
 const proposal=result.metrics?.proposal||result.proposal;
 const requested=options.has(proposal?.type)?register(g,n,proposal,directory):undefined;
 // Review material business conclusions independently even where no employee
 // objects. Drafting, deterministic reports and selection have their own gates.
 if(n.capability==='analysis.reason'&&!g.flow.supervision&&!g.flow.exploration&&g.flow.model&&
     (n.decisionFinding?.citations?.length||g.initiative||g.flow.plan?.contract?.decision?.requireEvidence)&&
     result.artifacts?.some(a=>a.evidenceItems)){
  return register(g,n,{type:'conclusion',subject:n.title,observation:n.decisionFinding?.summary||result.summary,
   reason:'核对经营结论、原文和适用条件。'},directory)||requested;
 }
 return requested;
}

function inputs(g,issue){
 const refs=evidenceIndex(g).filter(r=>issue.refs.includes(r.id)).map(sanitized);
 const n=g.flow.nodes.find(n=>n.id===issue.nodeId&&n.runId===issue.runId&&n.status==='succeeded');
 if(!n||refs.length!==issue.refs.length||!refs.length)throw Error('原始引用已变化，需重新核实受影响的判断。');
 return {goal:g.text,limits:[...g.execution.constraints,...g.execution.constraintsByObject],
  proposal:{type:issue.type,subject:issue.subject,observation:issue.observation,question:issue.question,
   reason:issue.reason,counterexample:issue.counterexample,changesIf:issue.changesIf,
   skill:issue.skill,employeeId:issue.employeeId,targetId:issue.targetId},
  acceptance:n.acceptance,peer:issue.peer,refs};
}

export async function peerReview(g,n,employee,call){
 const request=n.collaboration;
 const issue=g.execution.issues.find(i=>i.id===request.issueId);
 if(!employee||employee.id!==request.employeeId||employee.revision!==request.employeeRevision||
  !employee.skills?.includes(request.skill)||!issue||issue.phase!=='consulting')throw Error('协查联系人或本轮授权已改变。');
 const context=inputs(g,issue);
 const runtime=agentRuntime({actor:{...employee,skillIds:employee.skills},stage:'consult',goal:request.question,
  constraints:['只核对提供的原文，不能新增访问或转派。',...g.execution.constraints],skills:[request.skill],
  evidence:['refs'],completionCriteria:request.changesIf});
 const reply=parse(await call(g.flow.model,agentMessages(runtime,
  '独立给出本岗位协查意见。区分产品、规格、时间与计量单位。返回 JSON {answer,counterexample,refs:[逐条使用的原文编号]}。缺证据明确给出不确定性。',context),[],{maxOutputTokens:1300}));
 if(!text(reply.answer)||!acceptable(reply.refs,context.refs))throw Error('协查缺少与本次问题对应的原文编号。');
 const peer={answer:text(reply.answer,1200),counterexample:text(reply.counterexample),refs:unique(reply.refs)};
 return {status:'succeeded',summary:peer.answer,peer,artifacts:[{title:employee.name+' · 协查意见',
  body:[peer.answer,peer.counterexample,peer.refs.join('、')].filter(Boolean).join('\n\n'),referenceOnly:true,
  evidence:'沿用本任务引文，不新增独立来源'}]};
}

export async function independentReview(g,issue,review,supervise){
 const context=inputs(g,issue);
 const reviewer=agentRuntime({role:'reviewer',stage:'review',goal:g.text,evidence:['refs'],
  constraints:g.execution.constraints,completionCriteria:context.acceptance});
 const instruction='独立复核业务判断。按同一对象和 SKU、时间、范围、单位逐项核对原文，同源不算交叉验证。区分能并存的口径、真实矛盾、偏好和证据不足。只按原目标判断，定性线索可支持有边界的假设。输出 JSON {verdict:"supported"|"unsupported"|"conflict"|"compatible"|"preference"|"insufficient",reason,refs:[核对过的原文编号],counterexample,changesIf}。supported 表示有据支持本提案或结论。unsupported 表示已能举证否定。缺依据用 insufficient。协查返回后审查双方是否已解开分歧。';
 const raw=parse(await review(g.flow.model,agentMessages(reviewer,instruction,context),[],{maxOutputTokens:1600}));
 if(!acceptable(raw.refs,context.refs)||!text(raw.reason)||!['supported','unsupported','conflict','compatible','preference','insufficient'].includes(raw.verdict))
  throw Error('独立复核没有给出可核对的理由和原文编号。');
 const decision={verdict:raw.verdict,reason:text(raw.reason,700),refs:unique(raw.refs),
  counterexample:text(raw.counterexample),changesIf:text(raw.changesIf)};
 if(changeKinds.has(issue.type)&&!issue.peer&&decision.verdict==='supported'){
  const supervisor=agentRuntime({role:'supervisor',stage:'plan',goal:g.text,constraints:g.execution.constraints,
   evidence:['refs'],completionCriteria:context.acceptance});
  const choice=parse(await supervise(g.flow.model,agentMessages(supervisor,
   '根据本次目标与独立复核决定是否采纳原分工提案。只能接受或拒绝原提案，不得修改权限与提交新动作。返回 JSON {adopt:boolean,reason,refs:[原文编号]}。',
   {...context,review:decision}),[],{maxOutputTokens:800}));
  if(!acceptable(choice.refs,context.refs)||typeof choice.adopt!=='boolean'||!text(choice.reason))
   throw Error('总控未给出有依据的分工决定。');
  decision.supervisor={adopt:choice.adopt,reason:text(choice.reason),refs:unique(choice.refs)};
 }
 return decision;
}

export function resolveIssue(data,g,issue,decision,options){
 const e=g.execution;
 if(!e||issue.phase!=='pending'||!e.issues.includes(issue))return;
 try{
  const context=inputs(g,issue);
  if(!decision||!acceptable(decision.refs,context.refs))throw Error('复核未核对有效引文。');
  issue.verdict={...decision,at:stampTime()};
  e.progress.checks.push(issue.id);
  const {verdict,supervisor}=decision;
  const unsolved=['conflict','preference','insufficient'].includes(verdict)||
   issue.type==='conclusion'&&verdict!=='supported'||
   ['counterexample','conflict'].includes(issue.type)&&verdict==='supported';
  if(unsolved){issue.preference=verdict==='preference';block(issue,decision.reason);}
  else if(changeKinds.has(issue.type)&&!issue.peer&&supervisor?.adopt&&verdict==='supported'){
   const node=g.flow.nodes.find(x=>x.id===issue.targetId);
   if(!node||node.status!=='pending'||!issue.question||!issue.changesIf||issue.type==='consult'&&issue.employeeId===issue.proposer)throw Error('目标步骤已执行或缺少改变判断的条件，需重新核对。');
   const change={type:issue.type,id:issue.targetId,subject:issue.subject,employeeId:issue.employeeId,
    employeeRevision:issue.employeeRevision,skill:issue.skill,question:issue.question,objective:issue.question,
    changesIf:issue.changesIf,issueId:issue.id};
   revisePlan(data,g,{revision:e.revision,version:g.version,reason:supervisor.reason,refs:issue.refs,
    actor:'supervisor',changes:[change]},options);
   issue.phase=issue.type==='consult'?'consulting':'done';
   if(issue.phase==='done')issue.state='adopted';
   issue.reason=supervisor.reason;
  }else{
   issue.phase='done';
   issue.state=verdict==='unsupported'||supervisor?.adopt===false?'rejected':'resolved';
   issue.reason=supervisor?.reason||decision.reason;
  }
 }catch(error){block(issue,error.message);}
 recordDecision(g,'arbitration',issue.reason,{issueId:issue.id,outcome:issue.state,refs:issue.refs,nodes:[issue.nodeId],
  actor:'reviewer',decision:issue.verdict?.verdict});
}

// A veto never needs a new browser visit. Only anchored current records may
// be quoted by the revised analysis, with the trade-off supplied by the user.
export async function reconsider(g,n,call,directory=[]){
 const refs=evidenceIndex(g,{retained:n.retained}).filter(r=>n.basisIds?.includes(r.id)).map(sanitized);
 if(!refs.length||refs.length!==n.basisIds?.length)throw Error('待重判的依据已不可用。');
 const opinions=g.execution.issues.filter(q=>n.retainedPeerIds?.includes(q.id)&&q.peer&&
  directory.some(actor=>actor.id===q.peer.employeeId&&actor.revision===q.employeeRevision&&actor.skills.includes(q.skill))&&
  acceptable(q.peer.refs,refs)).map(q=>({answer:q.peer.answer,refs:q.peer.refs,counterexample:q.peer.counterexample}));
 const runtime=agentRuntime({stage:'execute',goal:g.text,constraints:g.execution.constraints,
  evidence:['refs'],completionCriteria:n.acceptance});
 const result=parse(await call(g.flow.model,agentMessages(runtime,
  '用户已否决原建议。只用现有原文比较替代方案，说明放弃事项、机会边界和最小验证。返回 JSON {conclusion,refs:[原文编号],limitations:[尚缺依据]}。',
  {refs,opinions,vetoes:g.execution.constraintsByObject}),[],{maxOutputTokens:1600}));
 if(!text(result.conclusion)||!acceptable(result.refs,refs))throw Error('替代方案没有提供有效引用。');
 const sources=refs.filter(r=>result.refs.includes(r.id));
 const conclusion=text(result.conclusion,3000);
 const limitations=(Array.isArray(result.limitations)?result.limitations:[]).map(short).filter(Boolean);
 return {status:'succeeded',summary:conclusion,decisionFinding:{summary:conclusion,citations:result.refs},
  artifacts:[{title:n.title,body:[conclusion,...limitations].join('\n\n'),evidenceItems:[{conclusion,limitations,sources}]}]};
}
