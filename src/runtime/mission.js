import {createHash,randomUUID} from 'node:crypto';
import {requestParts} from '../../public/goal-language.js';
import {skipSelectionTmall} from '../../public/deliberation.js';

export const text=(value,max=480)=>typeof value==='string'?value.trim().replace(/[\x00-\x08\x0b-\x1f]/g,'').slice(0,max):'';
export const unique=values=>[...new Set(values.filter(Boolean))];
export const stamp=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const current=()=>new Date().toISOString();
const list=value=>Array.isArray(value)?value:[];
const active=(g,file)=>file.version===g.version&&!file.partial&&!['superseded','revision_requested'].includes(file.status);
const protectedStep=(key,requirements)=>requirements.some(x=>x.capability===key)||
 /^(?:result\.compile|evidence\.collect|browser\.|sourcing\.|image\.|planning\.|connector_|external_|audience\.|cdp\.)/.test(key);
export const readonlySkill=id=>/^(?:analysis\.(?:reason|market_trend|market_competition|keyword_demand|customer_feedback|product_styles|custom_[a-zA-Z0-9_-]+)|table\.profile|document\.outline|product\.compare|service\.evidence|finance\.profit)$/.test(id);
export function recordDecision(g,type,reason,extra={}){
 const e=g.execution;
 if(!e||!text(reason))return;
 const id=randomUUID();
 e.events.push({id,at:current(),version:g.version,revision:e.revision,type,reason:text(reason,800),...extra});
 return id;
}

function authorization(g,space){
 const plan=g.flow?.plan,dispatch=plan?.dispatch;
 const team=list(g.executionPlan?.steps);
 const sites=dispatch?.reportSites||(dispatch?.reportSite?[dispatch.reportSite]:[]);
 return {workspace:space?.id||'default',bindingRevision:space?.bindingRevision||0,externalWrites:false,
  employee:dispatch?.employeeId||g.assignedEmployeeId||null,
  employeeIds:unique([...(g.members||[]).filter(id=>typeof id==='string'),...team.map(s=>s.employeeId),...(g.flow?.nodes||[]).map(n=>n.assignment?.employeeId)]),
  sites:sites.map(({id,revision,executorRevision})=>({id,revision,executorRevision})),
  skills:unique([...team.flatMap(s=>list(s.skillIds)),...(g.flow?.nodes||[]).map(n=>n.capability)]),
  references:unique(list(g.references).map(r=>r?.id)),knowledge:list(g.knowledge?.baseIds),
  localOnly:plan?.contract?.decision?.sources==='workspace',
  tmallBlocked:!!dispatch&&!!skipSelectionTmall(dispatch)};
}

export function ensureMission(g,space){
 const last=g.execution;
 if(last?.version===g.version&&last?.schema===1)return last;
 // Keep the original publication key when loading an approval from 0.56.x.
 const receipt=last?.receipt&&last.version===g.version&&last.key===`${g.id}:publish:${g.version}`?last:null;
 const e=g.execution={schema:1,engine:'workbench-v1',id:g.id,version:g.version,
  revision:(last?.revision||0)+1,parent:g.initiative?.id||g.parentGoalId||g.sourceGoal||null,
  origin:g.initiative?'initiative':g.requestedTemplate?'template':g.requestedEmployeeId||g.assignedEmployeeId?'employee':g.mode==='team'?'team':'user',
  objective:text(g.text,8000),constraints:[],criteria:[],required:[],grants:authorization(g,space),
  events:last?.events||[],attempts:last?.attempts||{},issues:[],decisions:[],holds:[],constraintsByObject:[],
  progress:last?.progress||{executions:0,evidence:[],checks:[],reused:0},
  pending:[],state:'active'};
 if(receipt){
  for(const key of ['id','key','status','receipt','submittedAt','verifiedAt','error','evidence'])if(key in receipt)e[key]=receipt[key];
 }
 const changed=last?.schema===1;
 recordDecision(g,changed?'goal_changed':'registered',changed?'委托已更新，按新范围核对依据。':'已登记委托和本空间的权限范围。');
 return e;
}

export function bindPlan(g,space){
 const e=ensureMission(g,space),f=g.flow,plan=f?.plan;
 const contract=plan?.contract,requirements=contract?.requirements||[];
 const a=authorization(g,space);
 const core=unique((f?.nodes||[]).filter(n=>!readonlySkill(n.capability)||protectedStep(n.capability,requirements)||
  n.deliverableKey||n.supplementalSite||g.requestedTemplate).map(n=>n.id));
 e.grants=a;
 const excluded=requestParts(g.text||'').excluded;
 e.constraints=unique([...list(contract?.excludedRequests).map(x=>'禁止 '+x),excluded&&'禁止 '+excluded,
  a.localOnly&&'仅使用工作空间资料',a.tmallBlocked&&'本轮禁止打开天猫',g.permission==='draft'&&'仅生成草稿，不执行外部写入']
  .map(v=>text(v,400)));
 e.criteria=unique([g.criterion,g.initiative?.acceptance,...requirements.map(n=>n.acceptance),plan?.dispatch?.commission?.completionCriteria].map(v=>text(v,800)));
 e.required=core;
 e.deliverables=unique([...list(contract?.decision?.deliverables),...requirements.map(r=>r.capability)]);
 e.budget={mode:f?.policy?.maxCalls===null?'progress':f?'round':'employee',limit:f?.policy?.maxCalls??null};
 e.planId=stamp([g.version,f?.nodes?.map(n=>[n.id,n.capability,n.dependsOn]),a.sites,core]);
 e.planVersion=f?.version;
 if(plan)recordDecision(g,'planned',plan.rationale||'已按委托确认准备执行的步骤。',{nodes:f.nodes.map(n=>n.id)});
 return e;
}

// One index over the original sources used by different analyses. File
// references and model explanations are distinct. Each quote retains all
// consumers so revoking one source invalidates exactly its dependants.
export function evidenceIndex(g,{allow=()=>true,retained=[]}={}){
 const anchors=new Map(retained.map(a=>[a.artifactId,a]));
 const map=new Map();
 for(const f of g.artifacts||[]){
  if(!allow(f))continue;
  const anchor=anchors.get(f.id);
  // A rejected recommendation is never itself a source. Only its pinned,
  // byte-identical, previously verified excerpts may be reused for this veto.
  const pinned=anchor&&f.version===g.version&&f.status==='superseded'&&!f.partial&&
   f.taskId===anchor.nodeId&&f.runId===anchor.runId&&(f.artifactRevision||1)===anchor.revision;
  if(!pinned&&!active(g,f))continue;
  const node=g.flow?.nodes?.find(n=>n.artifactIds?.includes(f.id));
  if(!pinned&&g.flow&&(!node||node.status!=='succeeded'||node.runId&&f.runId!==node.runId))continue;
  const sources=[...(f.verifiedQuotes?f.citations||[]:[]),...(f.evidenceItems||[]).flatMap(item=>item.sources||[])];
  for(const row of sources){
   const quote=text(row?.quote||row?.excerpt,2000);
   const source=text(row?.source||row?.url||row?.title,500);
   if(!quote||!source)continue;
   const item={source,quote,location:text(row.location,320),siteId:text(row.siteId,100),
    observedAt:text(row.observedAt||f.browserObservation?.observedAt,60),
    scope:text(row.scope||row.period,200),subject:text(row.subject||row.sku||row.ownSku||row.variant||f.sku,160),
    feedbackKind:text(row.feedbackKind,80),limited:!!(row.limited||row.clueOnly||row.status==='unverified')};
   const id='ref-'+stamp(item).slice(0,20);
   if(pinned&&!anchor.refs.includes(id))continue;
   if(!map.has(id))map.set(id,{id,...item,consumers:[]});
   const target=map.get(id);
   if(!target.consumers.some(c=>c.artifactId===f.id))target.consumers.push({artifactId:f.id,revision:f.artifactRevision||1,
    nodeId:node?.id||f.taskId,runId:f.runId,citationId:text(row.id,100)});
  }
 }
 return [...map.values()];
}
export function missionView(g){
 const e=g.execution;
 if(!e)return;
 const state=g.flow?.supervision?.verdict;
 const gaps=unique([...(state?.issues||[]),...(g.flow?.nodes||[]).flatMap(n=>n.missing||[]),
  ...e.issues.filter(q=>q.state==='open').map(q=>q.reason),...e.holds.map(h=>h.reason),...list(e.pending)]);
 const result=stopState(g);
 return {id:g.id,version:g.version,revision:e.revision,objective:e.objective,origin:e.origin,
  parent:e.parent,criteria:e.criteria,constraints:e.constraints,grants:e.grants,decisions:e.decisions,events:e.events,constraintsByObject:e.constraintsByObject,
  required:e.required,issues:e.issues,gaps,progress:e.progress,
  sites:stationSummary(g),
  budget:{...e.budget,used:g.flow?.calls??e.stepRuns??0,remainingSteps:g.flow?.nodes?.filter(n=>n.status!=='succeeded').length??
   list(g.tasks).filter(t=>t.status!=='completed').length},
  ...result};
}
export function stopState(g){
 const e=g.execution,f=g.flow,verdict=f?.supervision?.verdict;
 const pending=e?.issues.find(i=>i.state==='open');
 if(g.paused)return {state:'paused',reason:'用户已暂停，保留有效记录。'};
 if(e?.holds.length)return {state:e.holds[0].kind,reason:e.holds[0].reason};
 if(pending)return {state:pending.phase==='held'?'review_required':'reviewing',reason:pending.reason};
 if(g.stage==='completed')return {state:'accepted',reason:'交付已通过验收。'};
 if(!f){
  const reason=e?.pending?.[0];
  if(g.runtime?.status==='failed')return {state:'blocked',reason:reason||'当前执行失败，等待重试。'};
  if(reason)return {state:'waiting_input',reason};
  const waiting={facts:'等待确认商品资料。',plan:'等待确认分工与交付要求。',approval:'等待确认本次审批内容。',ready:'等待确认提交。',submitted:'已提交，等待核对回执。',observing:'核验通过，等待经营复盘。'};
  if(waiting[g.stage])return {state:'waiting_input',reason:waiting[g.stage]};
  if(g.stage==='draft')return {state:'active',reason:list(g.tasks).find(t=>t.status==='active')?.title||'正在准备交付物。'};
 }
 if(f?.status==='planning_failed')return {state:'planning_failed',reason:f.error||'计划尚未通过检查。'};
 if(f?.status==='awaiting_context')return {state:'waiting_input',reason:f.question};
 if(f?.status==='blocked'){
  const failed=f.nodes.find(n=>['failed','needs_input','needs_capability'].includes(n.status));
  return {state:failed?.failureKind==='authorization'?'authorization':'blocked',reason:failed?.error||failed?.missing?.[0]||'部分步骤需要补充资料。'};
 }
 if(g.stage==='review'){
  if(verdict?.state&&verdict.state!=='enough')return {state:'partial',reason:verdict.stopReason||verdict.reason||'仍缺少可核对的依据。'};
  return {state:'review',reason:verdict?.reason||'已提交可查阅的交付物，等待验收。'};
 }
 return {state:'active',reason:e?.events.at(-1)?.reason||'按目标推进。'};
}
export function missionBlock(g){
 const e=g.execution;
 return e?.holds?.[0]?.reason||e?.issues?.find(i=>i.state==='open')?.reason;
}

// Guard automatic investigation by semantic object, purpose and usable
// evidence, never by employee, attempt, plan ID, cursor or raw row count.
export function allowInvestigation(g,{capability,subject,question,changesIf,source,refs,lead}){
 const e=g.execution;
 const identity=v=>text(v,800).normalize('NFKC').toLowerCase().replace(/[\s\p{P}]/gu,'');
 if(![subject,question,changesIf,source].every(s=>text(s)))return {allowed:false,reason:'请说明调查对象、来源、问题与改变判断的条件。'};
 const current=new Set(evidenceIndex(g).map(r=>r.id));
 const usable=unique(refs||[]).filter(id=>current.has(id)).sort();
 const key=stamp([identity(subject),identity(question),identity(source),identity(capability)]);
 const scope=stamp([identity(subject),identity(source),identity(capability),usable]);
 // Rewording an already investigated question, or passing it to another
 // employee, does not create evidence. A new item needs new references.
 if(e.attempts['scope-'+scope]&&!e.attempts[key]&&(!lead?.verified||!text(lead.id,200)||e.attempts['lead-'+stamp([scope,lead.id])]))
  return {allowed:false,reason:'此来源和这组依据已经核对过，换人或换说法不会重新取数。'};
 const prior=e.attempts[key];
 const added=usable.filter(id=>!prior?.refs.includes(id));
 // Lead IDs are supplied by the host from a verified page/cursor, never
 // by workers. Only a specific outstanding clue can justify a targeted read.
 const targeted=lead?.verified===true&&text(lead?.id,200)&&!prior?.leads.includes(lead.id)&&!e.attempts['lead-'+stamp([scope,lead.id])];
 if(prior&&!added.length&&!targeted)return {allowed:false,reason:'同一问题没有新增依据，已保留上次结果和缺口。'};
 e.attempts['scope-'+scope]=true;
 if(targeted)e.attempts['lead-'+stamp([scope,lead.id])]=true;
 e.attempts[key]={refs:unique([...(prior?.refs||[]),...added]),leads:unique([...(prior?.leads||[]),targeted&&lead.id])};
 return {allowed:true,key};
}

// Team and original single-assignment tasks keep their own stage machines.
// Translate them to the same read model without scheduling them a second time.
function trackAssignment(g,space,previous){
 const e=g.execution,r=g.runtime,plan=g.executionPlan;
 const tasks=list(g.tasks);
 const steps=list(plan?.steps);
 const key=stamp([plan?.id,g.members,tasks.map(t=>[t.id,t.owner]),steps.map(s=>[s.employeeId,s.skillIds,s.deliverable])]);
 if(e.assignment!==key){
  if(e.assignment)e.revision++;
  e.assignment=key;
  e.grants=authorization(g,space);
  e.required=tasks.map(t=>t.id);
  e.deliverables=unique(steps.map(s=>text(s.deliverable,600)));
  e.criteria=unique([text(g.criterion,800),...e.deliverables]);
  if(tasks.length)recordDecision(g,'planned','已记录任务分工和交付要求。',{nodes:e.required});
 }
 const waiting=r?.status==='needs_input'||r?.status==='failed';
 e.pending=unique([...(waiting?[r.error,...list(r.missing)]:[]),...(g.stage==='plan'?list(plan?.missing):[]),
  g.stage==='submitted'&&e.status==='mismatch'&&e.error].map(v=>text(v,600)));
 if(waiting&&!e.pending.length)e.pending.push(r.status==='failed'?'本次执行失败，请核对后重试。':'缺少任务资料。');
 const prev=previous?.version===g.version?previous:undefined;
 if(r?.runId&&r.runId!==prev?.runtime?.runId&&e.lastRunId!==r.runId){
  e.stepRuns=(e.stepRuns||0)+1;e.progress.executions++;e.lastRunId=r.runId;
 }
 if(!prev)e.stepRuns=Math.max(e.stepRuns||0,list(r?.completed).length+(waiting?1:0));
 const changed=prev?.stage!==g.stage||prev?.runtime?.status!==r?.status||prev?.execution?.pending?.[0]!==e.pending[0]||prev?.paused!==g.paused;
 if(!changed)return;
 const state=stopState(g);
 e.state=state.state;
 recordDecision(g,e.pending.length?'gap':'status',state.reason,{outcome:state.state,runId:r?.runId});
 const added=evidenceIndex(g).map(row=>row.id).filter(id=>!e.progress.evidence.includes(id));
 if(added.length){
  e.progress.evidence.push(...added);
  recordDecision(g,'evidence','新增 '+added.length+' 条可核对的引文。',{refs:added});
 }
}

export function trackMission(g,space,previous){
 let e=ensureMission(g,space);
 if(!e.planId||g.flow?.version!==e.planVersion||g.flow?.plan&&!previous?.flow?.plan&&previous)e=bindPlan(g,space);
 const f=g.flow;
 if(!f?.nodes)return trackAssignment(g,space,previous);
 for(const visit of e.siteVisits||[]){
  const pending=visit.handoffs?.at(-1);
  if(pending?.kind!=='manual'||pending.resumedAt)continue;
  if(f.nodes.some(n=>n.id===visit.nodeId&&n.runId===visit.runId&&['needs_input','failed','needs_capability'].includes(n.status)))continue;
  pending.resumedAt=current();
 }
 for(const issue of e.issues){
  if(issue.phase==='retired')continue;
  const currentRun=(nodeId,runId)=>f.nodes.some(n=>n.id===nodeId&&n.runId===runId&&n.status==='succeeded');
  if(currentRun(issue.nodeId,issue.runId)&&(!issue.peer||currentRun(issue.peer.nodeId,issue.peer.runId)))continue;
  issue.state='superseded';issue.phase='retired';
  recordDecision(g,'review_retired','已替换的判断退出本轮复核，原问题保留在历史中。',{issueId:issue.id,nodes:[issue.nodeId]});
 }
 const changed=f.nodes.length!==previous?.flow?.nodes?.length||f.nodes.some((n,i)=>n.assignment?.employeeId!==previous?.flow?.nodes?.[i]?.assignment?.employeeId);
 // Keep the original binding revision when taking a snapshot after work.
 if(changed)e.grants={...authorization(g,space),workspace:e.grants.workspace,bindingRevision:e.grants.bindingRevision};
 if(f.supervision?.verdict?.state==='partial'&&g.stage==='review')e.state='partial';
 e.budget={mode:f.policy?.maxCalls===null?'progress':'round',limit:f.policy?.maxCalls??null};
 if(previous?.flow&&previous.version===g.version){
  e.progress.executions+=Math.max(0,(f.calls||0)-(previous.flow.calls||0));
  if(f.supervision?.changes?.length>(previous.flow.supervision?.changes?.length||0)){
   e.revision++;
   const amendment=f.supervision.changes.at(-1);
   recordDecision(g,'supplement',amendment.reason||amendment.question,{nodes:f.nodes.filter(n=>!previous.flow.nodes.some(o=>o.id===n.id)).map(n=>n.id)});
  }
 }
 for(const node of f.nodes){
  const old=previous?.flow?.nodes?.find(item=>item.id===node.id);
  if(old?.status===node.status&&old.runId===node.runId)continue;
  if(['failed','needs_input','needs_capability'].includes(node.status))
   recordDecision(g,'gap',node.error||node.missing?.[0]||'本步需要补充依据。',{nodes:[node.id],runId:node.runId});
  if(node.status==='succeeded'){
   const index=evidenceIndex(g);
   const newRefs=index.filter(row=>row.consumers.some(c=>c.nodeId===node.id)&&!e.progress.evidence.includes(row.id)).map(row=>row.id);
   e.progress.evidence.push(...newRefs);
   if(newRefs.length)recordDecision(g,'evidence',node.title+'新增 '+newRefs.length+' 条可核对的引文。',{refs:newRefs,nodes:[node.id]});
  }
 }
 const verdict=f.supervision?.verdict;
 if(verdict&&verdict.basis!==previous?.flow?.supervision?.verdict?.basis){
  recordDecision(g,'review',verdict.reason||verdict.stopReason||'独立复核已返回。',{outcome:verdict.state,
   refs:evidenceIndex(g).map(r=>r.id),reviewer:verdict.reviewer?.id});
 }
}

export function stationSummary(g){
 const rows=new Map();
 const site=name=>{
  if(!rows.has(name))rows.set(name,{name,clicks:0,scrolls:0,rows:0,used:0,reused:0,visits:0,handoffs:[]});
  return rows.get(name);
 };
 for(const record of g.execution?.siteVisits||[]){
  const r=site(record.name);
  r.clicks+=record.clicks||0;r.scrolls+=record.scrolls||0;r.visits++;
  r.rows+=record.rows||0;r.end=record.end;r.reason=record.stop||record.coverage;
  for(const item of record.handoffs||[]){
   const until=item.resumedAt?Date.parse(item.resumedAt):Date.now();
   const waitMs=item.kind==='manual'?Math.max(0,until-Date.parse(item.at)):null;
   r.handoffs.push({...item,waitMs:Number.isFinite(waitMs)?waitMs:null});
  }
 }
 for(const n of g.flow?.nodes||[])for(const check of n.reportResearch?.sites||[]){
  const r=site(check.name);
  r.status=check.status;r.used=Math.max(r.used,Number(check.rows)||0);
  if(check.reused)r.reused+=r.used;
  r.summary=text(check.summary||check.gap,400);
 }
 for(const receipt of Object.values(g.flow?.supervision?.records||{})){
  const r=site(receipt.site);
  if(receipt.reused)r.reused=Math.max(r.reused,receipt.rows||0);
  r.used=Math.max(r.used,receipt.rows||0);
  if(receipt.complete)r.complete=true;
 }
 return [...rows.values()];
}
export function recordStation(g,n,entry){
 if(!g.execution||!entry.siteName)return;
 const visits=g.execution.siteVisits??=[];
 let row=visits.find(s=>s.runId===n.runId&&s.name===entry.siteName);
 if(!row){row={runId:n.runId,nodeId:n.id,name:text(entry.siteName,130),handoffs:[]};visits.push(row);}
 const monitor=entry.monitor;
 if(monitor){
  for(const key of ['clicks','scrolls','rows'])if(Number.isInteger(monitor[key]))row[key]=Math.max(0,monitor[key]);
  if(typeof monitor.atEnd==='boolean')row.end=monitor.atEnd;
  if(monitor.coverage)row.coverage=text(monitor.coverage);
  if(monitor.stop)row.stop=text(monitor.stop);
 }
 if(entry.phase==='browser_recovery'||entry.handoff){
  const reason=text(entry.message||entry.issue||'等待人工核对');
  const previous=row.handoffs.at(-1);
  const kind=entry.handoff?'manual':'recovery';
  const cause=!entry.handoff?'automation':/验证|登录|扫码|滑块/.test(reason)?'verification':
   /授权|权限/.test(reason)?'permission':/失联|断开|插件|超时|控件|断线|连接/.test(reason)?'automation':'unclassified';
  if(previous?.reason===reason&&previous.kind===kind&&!previous.resumedAt)previous.count++;
  else row.handoffs.push({reason,kind,cause,at:current(),count:1});
 }
}

// Check once before a station is opened. Page turns and new rows inside an
// active reading have their own monitor and are never throttled here.
export function reserveStation(g,node,{siteId,mode,category,price,days,question,changesIf},space){
 const d=g.flow.plan?.dispatch;
 const grant=(d?.reportSites||(d?.reportSite?[d.reportSite]:[])).find(b=>b.id===siteId);
 if(!grant||!node?.runId||node.status!=='running')throw Error('当前报表范围或执行步骤已更改');
 // Imported plans and standalone task managers can predate the durable
 // execution record. Bootstrap it under the same transaction as reservation.
 if(!g.execution||g.execution.version!==g.version)bindPlan(g,space);
 const name=grant.name||siteId;
 const subject=stamp([g.id,g.text,category,price,days,mode,g.execution.grants.bindingRevision,
  grant.id,grant.revision,grant.executorId,grant.executorRevision]);
 // An explicit recovery is bound to exactly one failed run. The model has
 // no field from which to invent a cursor or manufacture a recovery.
 const origin=node.reportResumeRunId;
 const refresh=/强制刷新|重新采集|全量刷新|不(?:用|使用)缓存/.test(g.text);
 const lead=origin?{verified:true,id:'resume/'+origin}:refresh?{verified:true,id:'user/'+g.version}:null;
 const refs=evidenceIndex(g).filter(r=>!r.limited).map(r=>r.id);
 const result=allowInvestigation(g,{capability:'browser.investigate',source:siteId,
  subject,question:question||g.text,changesIf:changesIf||node.acceptance||'按委托核对报表',refs,lead});
 recordDecision(g,result.allowed?'station_start':'station_stop',name+' · '+
  (result.allowed?(origin?'继续未完成的站点。':question||'核对目标范围。'):result.reason),
  {nodes:[node.id],runId:node.runId,siteId,refs});
 return result;
}

export function reserveSupplement(g,node,change){
 if(!change||!g.execution)return true;
 const subject=stamp([g.id,g.text,g.flow.plan.dispatch?.muyajuProcess?.category]);
 const refs=evidenceIndex(g).map(r=>r.id);
 const result=allowInvestigation(g,{subject,source:change.binding?.id||'workspace',
  capability:'supplement/'+change.method?.id,question:change.question,
  changesIf:change.source?.enoughWhen||change.reason,refs});
 if(!result.allowed)recordDecision(g,'supplement_stop',result.reason,{refs,nodes:[node.id]});
 return result.allowed;
}
