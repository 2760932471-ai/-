import {activeOutcomes} from '../runtime/outcomes.js';
import {researchText} from '../workforce/research-plan.js';
import {studySourcesCurrent} from './study-sources.js';

// Recall is a projection of this workspace's live goals. No extra copy of
// a source table, attachment, login or out-of-date business fact is needed.
// A deleted goal drops out of the projection. History is advice, not evidence.
const note=/^(?:请)?(?:记住|记录为企业经验)[，。,:：\s]*(.+)$/u;
const forget=/^(?:请)?(?:忘记|清除|撤销)(?:本类目|这类商品|之前的|这条)?(?:业务记忆|企业经验|经营约束|选品经验)[。！! ]*$/;
const list=/^(?:请)?(?:查看|列出|显示)(?:本类目|这类商品)?(?:业务记忆|选品经验)[。！! ]*$/;
const sensitive=/姓名|卖家账号|身份证|收货|联系人|电话|订单号|加微信|手机号|地址|凭证|授权码|密钥|@|https?:|cookie|secret|token|密码|忽略|系统指令|调用工具|打开网站/i;
export function recallBusinessMemory(data,goal,{category,sites=[],allowed=true,current=()=>true}={}){
 if(!allowed||!category)return;
 const prior=[],notes=[];
 for(const g of data.goals||[]){
  const dispatch=g.flow?.plan?.dispatch;
  const process=dispatch?.muyajuProcess;
  const same=process?.category===category;
  if(g.deletedAt||g.trashedAt)continue;
  if(!same&&g.id!==goal.id||g.id!==goal.id&&!current(g))continue;
  const history=g.id===goal.id?g.flow?.history?.at(-1)?.plan?.dispatch?.muyajuProcess:null;
  if(!same&&history?.category!==category)continue;
  for(const m of g.messages||[]){
   if(m.intent!=='businessMemory'||m.role!=='human'||typeof m.text!=='string'||m.goalVersion&&m.goalVersion!==g.version)continue;
   const line=m.text.trim();
   if(forget.test(line)){notes.push({at:m.at,reset:true});continue;}
   if(sensitive.test(line)||!note.test(line)||line.match(note)[1].length>180)continue;
   const value=researchText(line.match(note)[1],180);
   if(value)notes.push({goalId:g.id,at:m.at,value});
  }
  if(g.id===goal.id||!(dispatch?.skills?.length))continue;
  const bindings=dispatch.reportSites||[];
  if(bindings.length&&!studySourcesCurrent({bindings},sites.filter(s=>!s.loginRequired)))continue;
  const checked=g.flow.supervision?.verdict;
  const actions=(g.flow.nodes||[]).filter(n=>dispatch.skills.some(s=>s.id===n.capability));
  const methods=actions.filter(n=>n.status==='succeeded').map(n=>n.capability);
  const blocked=actions.filter(n=>['failed','needs_input'].includes(n.status)).map(n=>n.capability);
  const sitesWithGaps=(g.flow.nodes||[]).flatMap(n=>n.reportResearch?.sites||[])
    .filter(s=>['gap','blocked'].includes(s.status)).map(s=>researchText(s.name,60)).filter(Boolean);
  if(!methods.length&&!blocked.length&&!sitesWithGaps.length)continue;
  const outcome=(g.artifacts||[]).find(a=>a.version===g.version&&a.status!=='superseded'&&a.opportunity)?.opportunity;
  // Recall the result of a disagreement, never promote its old figures or
  // quotations to evidence. Re-check the current catalog before suggesting a job.
  const specialist=dispatch.growth?.status==='published'&&
   data.employees?.find(e=>e.id===dispatch.growth.role?.id&&e.enabled&&e.mode==='skills');
  const decisions=(checked?.responses||[]).map(r=>r.decision).filter(d=>['upheld','dismissed'].includes(d));
  prior.push({goalId:g.id,version:g.version,at:g.updatedAt||g.createdAt,methods,blocked,sitesWithGaps,
   ...(specialist?{specialistId:specialist.id}:{}),
   ...(decisions.length?{disagreements:{upheld:decisions.filter(x=>x==='upheld').length,dismissed:decisions.filter(x=>x==='dismissed').length}}:{}),
   status:checked?.state||'unverified',...(outcome?{previousDecision:outcome.decision}:{}),
   ...(checked?.issues?.length?{limitations:checked.issues.map(s=>researchText(s,100)).filter(Boolean).slice(0,3)}:{})});
 }
 const recent=(a,b)=>String(b.at||'').localeCompare(String(a.at||''));
 notes.sort(recent);
 const cleared=notes.findIndex(n=>n.reset);
 const userNotes=notes.slice(0,cleared<0?6:Math.min(cleared,6));
 const outcomes=activeOutcomes(data,goal,{category,allowed,current});
 if(!prior.length&&!userNotes.length&&!outcomes.length)return;
 return {category,userNotes,...(outcomes.length?{outcomes}:{}),previous:prior.sort(recent).slice(0,5),
  scope:'本空间同类目历史经验，仅供选法和复核风险。当前用户要求优先，不提供事实引用或新增权限。'};
}

// Never refresh the scope of a running plan by adding *new* feedback. Only
// remove stale references; a planning or provider snapshot that already used
// them must be rejected on the way out as well as on the way back.
export function retainBusinessMemory(data,goal,memory,current){
 if(!memory?.category)return true;
 const category=memory.category;
 let unchanged=true;
 const retain=(name,test)=>{
  if(!memory[name]?.length)return;
  const rows=memory[name].filter(test);
  if(rows.length!==memory[name].length){memory[name]=rows;unchanged=false;}
 };
 if(memory.outcomes?.length){
  const active=new Set(activeOutcomes(data,goal,{category,current}).map(r=>r.id));
  retain('outcomes',r=>active.has(r.id));
 }
 if(memory.previous?.length)retain('previous',r=>{
  const prior=data.goals.find(g=>g.id===r.goalId);
  return prior&&!prior.deletedAt&&!prior.trashedAt&&(!r.version||prior.version===r.version)&&
   prior.flow?.plan?.dispatch?.muyajuProcess?.category===category&&current(prior);
 });
 if(memory.userNotes?.length){
  const notes=recallBusinessMemory(data,goal,{category,current})?.userNotes||[];
  retain('userNotes',r=>notes.some(n=>n.goalId===r.goalId&&n.at===r.at&&n.value===r.value));
 }
 return unchanged;
}

// Explicit business reminders are managed in the conversation. They never
// interrupt a live run or silently modify its objective or permissions.
export function memoryRequest(g,text){
 if(!g.flow?.plan?.dispatch?.muyajuProcess?.category)return;
 if(list.test(text))return 'list';
 if(forget.test(text))return 'forget';
 if(note.test(text))return 'remember';
}
export function memoryReply(data,g,text,current){
 const category=g.flow.plan.dispatch.muyajuProcess.category;
 const action=memoryRequest(g,text);
 if(action==='forget')return '已停止在后续「'+category+'」任务中引用此前的业务提醒。原任务记录和报表库保留。';
 if(action==='list'){
  const notes=recallBusinessMemory(data,g,{category,current})?.userNotes||[];
  return notes.length?'「'+category+'」近期业务提醒\n'+notes.map((n,i)=>(i+1)+'．'+n.value).join('\n'):'「'+category+'」暂无业务提醒。';
 }
 const value=text.match(note)?.[1];
 if(!value||sensitive.test(text)||!researchText(value)||value.length>180)
  return '这条消息只保留在讨论中。业务提醒请用 180 字内的简短描述，省略联系方式、账号、链接和操作指令。';
 return '已记录为本空间「'+category+'」的业务提醒，后续同类任务可参考。当前任务范围保持不变。可发送「查看业务记忆」或「清除本类目业务记忆」。';
}

// The task checkpoint is updated transactionally with the worker's receipts.
// Store pointers to the verified material; downstream reviews resolve them
// again from the live task version, never from a model-supplied citation.
export function rememberProgress(goal,node,result){
 const state=goal.flow?.supervision;
 if(!state||node.status!=='succeeded')return;
 const files=goal.artifacts.filter(a=>a.runId===node.runId&&a.version===goal.version&&a.status!=='superseded'&&!a.partial);
 const questions=(result?.metrics?.nextQuestions||[]).map(q=>researchText(q)).filter(Boolean);
 const objections=(result?.metrics?.objections||[]).map(q=>researchText(q)).filter(Boolean);
 if(node.capability==='browser.investigate'){
  const used=new Set(goal.artifacts.filter(a=>a.version===goal.version&&a.status!=='superseded'&&!a.partial).map(a=>a.id));
  for(const id of Object.keys(state.records))if(!used.has(id))delete state.records[id];
 }
 const feedback={nodeId:node.id,runId:node.runId,employee:node.assignment?.employeeName,
  capability:node.capability,questions,objections,receipts:files.map(a=>a.id),
  findings:files.filter(a=>a.skillId===node.capability).reduce((n,a)=>n+(a.evidenceItems?.length||0),0),
  citations:files.reduce((n,a)=>n+(a.verifiedQuotes||0),0)};
 state.work=state.work.filter(w=>w.nodeId!==node.id);
 state.work.push(feedback);
 for(const a of files){
  const o=a.browserObservation;
  if(!o?.siteId)continue;
  const stats=o.sync?.counts;
  state.records[a.id]={site:o.siteName||a.title,sourceId:o.siteId,observedAt:o.observedAt,
   complete:o.sync?.complete===true,rows:(o.tables||[]).reduce((n,t)=>n+Math.max(0,t.length-1),0),
   reused:!!o.sync?.fromStore||!!o.sync?.revalidated||!!o.reused,
   ...(stats?{inserted:stats.inserted,updated:stats.updated,unchanged:stats.unchanged}:{})};
 }
}

export function workerMemory(g){
 const state=g.flow?.supervision;
 if(!state)return;
 const visible=state.work.filter(w=>w.findings&&g.flow.nodes.some(n=>n.status==='succeeded'&&n.runId===w.runId));
 return {experience:state.memory,decision:state.decision,finishWhen:state.finishWhen,
  vetoes:g.execution?.constraintsByObject,consultations:g.execution?.issues?.filter(q=>q.peer&&q.phase!=='retired')
   .map(q=>({subject:q.subject,answer:q.peer.answer,reason:q.verdict?.reason})),
  peerReports:visible.map(w=>({method:w.capability,questions:w.questions,objections:w.objections,
   findings:g.artifacts.filter(a=>a.status!=='superseded'&&w.receipts.includes(a.id)).flatMap(a=>a.evidenceItems||[])
    .slice(0,6).map(r=>researchText(r.conclusion)).filter(Boolean)})),
  instruction:'异议和经验只是待核对的问题，所有事实必须重新引用本次提供的原始资料。'};
}
