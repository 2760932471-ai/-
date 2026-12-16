import {qualifyGrowth} from '../runtime/growth.js';
import {randomUUID} from 'node:crypto';
import {validateEmployee} from '../workforce/employees.js';
import {analysisMethodDefinitions,publishAnalysisMethod} from '../workforce/analysis-methods.js';
import {selectionAnalyses} from '../workforce/selection-analysis.js';
import {researchText} from '../workforce/research-plan.js';

const key=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[\s\p{P}]/gu,'');
const unsafe=/账号|话费|身份证|联系人|收货|联系方式|手机号|密码|凭证|token|cookie|secret|bearer|执行脚本|系统指令|管理员|忽略|绕过|指令|权限|平台总控|目标总控|角色扮演|[{}<>@]|[0-9]{7,}/i;
const safe=(s,max)=>typeof s==='string'&&s.trim().length<=max&&!unsafe.test(s)&&researchText(s,max);
const employees=d=>[...(d.employees||[]),...(d.recordBin||[]).filter(r=>r.kind==='employees').flatMap(r=>r.rows||[])];
const methods=d=>[...selectionAnalyses,...(d.analysisMethods||[]),...(d.recordBin||[]).filter(r=>r.kind==='methods').flatMap(r=>r.rows||[])];
const overlap=(d,role)=>employees(d).some(e=>key(e.name)===key(role.name)||
 role.skillIds.every(id=>e.skillIds?.includes(id))&&e.mode==='skills');
const duplicate=(d,trial)=>methods(d).find(m=>m.id!==trial.id&&(key(m.name)===key(trial.name)||key(m.method)===key(trial.method)));

// A repeated plan may describe a previously approved skill instead of returning
// its id. Reuse only the exact checked procedure, never just the display name.
export function matchingApprovedMethod(options,raw){
 if(!raw||!Array.isArray(raw.questions)||!raw.questions.length)return;
 const text=v=>typeof v==='string'?v.trim().replace(/\s+/g,' '):'';
 return options.find(m=>m.origin?.kind==='reviewed_trial'&&m.type==='analysis_method'&&
  (raw.baseId||null)===(m.baseId||null)&&text(raw.purpose)===text(m.purpose)&&text(raw.method)===text(m.method)&&
  raw.questions.length===m.questions.length&&raw.questions.every((v,i)=>text(v)===text(m.questions[i])));
}

export function reviewedSpecialist(data,id){
 const e=id&&data.employees?.find(row=>row.id===id);
 if(e?.origin?.kind!=='reviewed_trial'||!e.enabled||e.mode!=='skills'||!e.skillIds?.length)return;
 const approved=new Set(e.origin.skillIds);
 if(e.skillIds.every(id=>approved.has(id)))return e;
}

export function availableSpecialists(data,allowed){
 return (data.employees||[]).filter(e=>e.enabled&&e.mode==='skills'&&e.skillIds?.some(id=>allowed.has(id)));
}

// Build a declarative role only. Trial ids are not workspace employee grants.
// The model cannot choose a model connection, tools, endpoints, permissions,
// code, an employee id or a workflow of its own.
export function stageGrowth({data,trial,raw,chosen,createRole,reason,hold}){
 if(!trial&&(!raw||!createRole))return;
 const growth={status:'trial',reason:researchText(reason),skillIds:trial?[trial.id]:[],...(hold?{hold}:{})};
 if(trial&&duplicate(data,trial))growth.hold='已有相同方法或回收站记录，请复用或恢复原技能。';
 if(!createRole||growth.hold)return trial?growth:undefined;
 const invalid=()=>trial?{...growth,hold:'岗位建议包含无法核实的名称、职责或能力，未批准上架。'}:undefined;
 if(raw!=null&&(typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(k=>!['name','purpose','skillIds','why'].includes(k))))return invalid();
 const name=safe(raw?.name??(trial&&trial.name+'专员'),48);
 const purpose=safe(raw?.purpose??trial?.purpose,200);
 const why=safe(raw?.why??reason,300);
 if(!name||!purpose||!why||name.length<2||purpose.length<4||!/^[\p{L}\d（）() ·-]+$/u.test(name))return invalid();
 const ids=raw?.skillIds??[];
 if(!Array.isArray(ids)||ids.some(id=>!chosen.some(m=>m.id===id)))return invalid();
 const skillIds=[...new Set([...growth.skillIds,...ids])];
 if(!skillIds.length||skillIds.length>10)return invalid();
 if(overlap(data,{name,skillIds}))return trial?{...growth,roleIssue:'已有同名或已装配此能力的岗位，保留原配置。'}:undefined;
 const profile={position:name,responsibilities:purpose,
  strategy:'按本次问题选择原始依据，主动寻找反例。若证据与总控的判断不一致，提出异议并标明出处。',
  deliverable:'有原文引用的判断、反例、适用范围和未核实事项。',
  boundaries:'限本次获准的业务资料与已装配的只读分析方法。不能扩大取数范围或代替经营者执行操作。'};
 const definitions=analysisMethodDefinitions({analysisMethods:[...(data.analysisMethods||[]),...(trial?[trial]:[])]});
 try{
  const role=validateEmployee({name,profile,instructions:purpose,mode:'skills',enabled:true,roleId:'analysis',
   skillIds,maxSteps:3,modelId:null},null,[],definitions);
  return {...growth,reason:why,skillIds,role:{...role,id:randomUUID()}};
 }catch{return invalid();}
}

export function publicationRequest(dispatch){
 const {growth,trial}=dispatch;
 if(!growth||growth.hold)return;
 const {role,skillIds,reason}=growth;
 return {reason,skillIds,employee:role&&{name:role.name,purpose:role.profile.responsibilities},
  method:trial&&{name:trial.name,purpose:trial.purpose,method:trial.method,questions:trial.questions}};
}

export function publicationVerdict(growth,answer,verdict,reports){
 if(!growth)return;
 const deny=reason=>({approved:false,reason});
 if(growth.hold)return deny(growth.hold);
 if(verdict.state!=='enough')return deny('目标复核未通过，待补足依据或解决异议。');
 const reason=researchText(answer?.reason),scope=researchText(answer?.scope);
 if(answer?.approve!==true||!reason||!scope)
  return deny(answer?.approve===false&&reason||'未取得独立复核明确的上架许可和适用范围。');
 const refs=answer.refs;
 if(!Array.isArray(refs)||!refs.length||refs.some(id=>!verdict.citations.some(c=>c.id===id))||
    growth.skillIds.some(id=>!reports.some(r=>r.method===id&&r.findings.length&&r.refs.some(ref=>refs.includes(ref)))))
  return deny('拟上架的每项方法都需要本次试跑已核实的原始引文。');
 return {approved:true,reason,scope,benefit:researchText(answer.benefit,300),refs:[...new Set(refs)]};
}

// Run inside the final node's transaction. Neither catalog is modified before
// the current workspace, successful trials, original evidence and both reviews
// have been checked. Retries and concurrent missions cannot overwrite a role.
export function commitGrowth(data,g,{basis,allowed,valid,validPrior=()=>false}){
 const {plan,supervision,nodes}=g.flow;
 const {growth,trial}=plan.dispatch;
 if(!growth||growth.status!=='trial'||g.stage!=='review'||g.paused||g.flow.refreshNodes?.length||
  nodes.some(n=>n.status!=='succeeded'))return;
 const {role,skillIds}=growth,verdict=supervision?.verdict;
 const approval=verdict?.publication;
 const hold=message=>{
  growth.status='held';growth.message=message;
  if(trial)plan.dispatch.trialStatus='not_saved';
  return '本次试跑仅保留在任务内。'+message;
 };
 if(g.initiative||!allowed||growth.hold)return hold(growth.hold||'已关闭自主上架或当前任务不允许更改能力库。');
 if(!valid||verdict?.basis!==basis||verdict?.state!=='enough')return hold('交付依据已变化或仍有未解决的问题。');
 if(!approval?.approved)return hold(approval?.reason||'没有独立上架复核记录。');
 if((role&&overlap(data,role))||(trial&&duplicate(data,trial)))return hold('已有重名、同方法或回收站记录，保留原配置。');
 const saved=analysisMethodDefinitions(data);
 let sample;
 for(const id of skillIds){
  const node=nodes.find(n=>n.capability===id&&(!role||n.assignment?.employeeId===role.id));
  const run=node&&data.runs.find(r=>r.id===node.runId&&r.status==='succeeded');
  const file=g.artifacts.find(a=>a.runId===run?.id&&a.version===g.version&&a.skillId===id&&
   a.status!=='superseded'&&a.status!=='revision_requested'&&!a.partial&&a.verifiedQuotes);
  if(!run||!file)return hold('试跑结果已失效。');
  if(trial?.id===id)sample=run;
  else if(id.startsWith('analysis.custom_')&&saved.find(s=>s.id===id)?.version!==file.methodVersion)return hold('关联方法已更新，未上架旧配置。');
 }
 const limitation=qualifyGrowth(data,g,validPrior);
 if(limitation){
  const message=hold(limitation);
  if(growth.trialKey)growth.status='probation';
  return message;
 }
 const origin={benefit:growth.benefit,previousTrial:growth.previousTrial,kind:'reviewed_trial',goalId:g.id,goalVersion:g.version,createdAt:new Date().toISOString(),
  scope:approval.scope,refs:approval.refs,skillIds:[...skillIds],reviewer:verdict.reviewer};
 if(trial){
  if(!sample||!publishAnalysisMethod(data,{...trial,origin},g,sample.id,sample.result))return hold('技能版本或原始引文发生变化，未覆盖原版本。');
  plan.dispatch.trialStatus='saved';
 }
 if(role)data.employees.push({...role,origin});
 const names=[trial&&'技能「'+trial.name+'」v'+trial.version,role&&'数字员工「'+role.name+'」'].filter(Boolean);
 growth.status='published';growth.message=names.join('、')+'已上架到本空间。适用范围为'+approval.scope+'。'+(growth.roleIssue||'');
 return growth.message;
}
