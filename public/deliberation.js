import {selectionOwnerId} from './employee-categories.js';
import {requestParts,workspaceSourcesOnly} from './goal-language.js';

export const exampleReviewLabel={
 passed:'画面主体已核对',
 unavailable:'未启用看图复核，请核对画面主体',
 mismatch:'画面主角与所选商品不符，已拦截',
 uncertain:'未能确认画面主体，已暂缓配图'
};

// Loaded independently in the server process and the browser. A git pull can
// change the static files while a long-lived Node process still runs old code.
export const supervisorVersion='0.57.15';
export const initialReportGoal='按慕雅居选品流程，初始化花洒近5天的逐日报表数据并增量入库。用达摩盘市场排行、生意参谋搜索需求和边界 BI 竞店上新做交叉分析，逐站说明已覆盖日期和缺口。';

// A retry after fixing the model must re-evaluate assignment and grants.
// It must never throw away a completed station or reissue an image job.
export function selectionModelBlock(goal,step){
 const f=goal.flow,d=f?.plan?.dispatch,p=d?.muyajuProcess;
 if(!d||f.status!=='blocked'||!Array.isArray(f.nodes))return;
 const [first,decision,summary]=f.nodes;
 if(!first||step&&step!==first||goal.mode!=='flow'||goal.stage!=='draft'||
    goal.paused||goal.initiative||goal.requestedTemplate||
    goal.requestedEmployeeId&&goal.requestedEmployeeId!==selectionOwnerId||
    f.refreshNodes?.length||f.pickCheckpoint||f.evidenceChain?.items?.length||f.selectionExample||f.selectionDetail||
    goal.artifacts?.some(a=>a.version===goal.version&&a.status!=='superseded')||
    f.modelCalls?.some(c=>c.status==='running')||first.status!=='needs_input'||
    f.nodes.some((n,i)=>!n||i&&(n.status!=='pending'||n.runId)||n.artifactIds?.length||n.question||
     n.reportSaved?.length||n.reportResearch||n.reportCoverage||n.reportResumeRunId||n.browserProgress||
     n.browserHandoff||n.browserHandoffIssue||n.browserVisits?.length||n.offers?.length||n.marketBrief||
     n.decisionBrief||n.investigation||n.imageJobId))return;
 if(d.roleFallback===true){
  if(d.employeeId===selectionOwnerId&&d.commission?.mode==='lead'&&first.failureKind==='model_connection'&&
     !first.runId)return first;
  return;
 }
 // In 0.57.8, failed model address checks could produce a local-only
 // plan despite the user never requesting a local-only analysis.
 if(f.supervisorVersion!=='0.57.8'||f.plan.planner!=='rules'||goal.assignedEmployeeId||d.employeeId||
    d.commission||d.planning||d.sources!=='workspace'||goal.attachments?.length||goal.references?.length||
    d.considered?.consultedId&&d.considered.consultedId!==selectionOwnerId||d.considered?.responded||
    p?.channelGuide!=='muyaju'||p.path!=='opportunity'||!p.unverifiedPlan||p.sources?.length||p.research||
    d.reportSites?.length||d.reportSite||d.siteId||d.reportIssue)return;
 const {requested,excluded}=requestParts([goal.text,f.plan.contract?.brief].filter(Boolean).join('。'));
 if(!requested||workspaceSourcesOnly(requested,excluded)||/浏览器|网站|外查|外部/.test(excluded)||
    d.reason?.includes('本次仅使用本地资料'))return;
 if(!f.modelCalls?.length||!f.modelCalls.every(c=>c.phase==='目标分析与规划'&&c.status==='failed'&&
    c.transport?.stage==='resolve'))return;
 if(f.nodes.length===3&&first.capability==='analysis.market_trend'&&first.failureKind==='missing_input'&&
    first.error?.includes('需要本任务带来源的业务资料')&&decision.capability==='analysis.opportunity'&&
    summary.capability==='result.compile')return first;
}

// A generic plan from an older planner can ask for a browser even though it
// has no site or procurement brief. Retrying the identical step cannot help.
export function missingResearchRoute(goal,step){
 const f=goal.flow;
 if(f?.plan?.dispatch)return !!selectionModelBlock(goal,step);
 if(!f?.plan||f.plan.contract?.criteria||goal.requestedTemplate||
    f.plan.contract?.decision?.sources==='workspace'||goal.paused||['review','completed'].includes(goal.stage))return false;
 const missing=n=>n.status==='needs_input'&&!n.browserHandoff&&!n.offers?.length&&
  (n.capability==='sourcing.1688'&&/尚未核实可用于采购检索的品类/.test(n.error)||
   n.capability==='browser.investigate'&&/没有找到适用的网站/.test(n.error));
 return step?missing(step):f.nodes?.some(missing);
}

// These selectors are shared by the browser and server. A review belongs to
// one executed observation. Re-running its producer invalidates the decision.
export function currentDecisionReview(goal){
 const review=goal.flow?.decisionReview;
 if(!review || review.version!==goal.version || !['proceed','clarify','fallback'].includes(review.status))return null;
 const basis=goal.flow.nodes.find(node=>node.id===review.basisNodeId);
 if(basis?.status!=='succeeded' || basis.runId!==review.basisRunId)return null;
 if(review.evidenceIds?.some(id=>!basis.artifactIds?.includes(id) || !goal.artifacts?.some(file=>
  file.id===id && file.runId===basis.runId && file.version===goal.version && file.status!=='superseded')))return null;
 return review;
}

export function selectedPlanAction(goal,node){
 const decision=goal.flow?.plan?.deliberation;
 if(decision?.mode!=='open'||decision.adaptive!==true||!node)return null;
 const actions=decision.actions.filter(action=>action.nodeId===node.id && action.capability===node.capability);
 const review=currentDecisionReview(goal);
 if(review?.status==='clarify')return null;
 if(review?.directionId){
  const match=actions.find(action=>action.directionIds?.includes(review.directionId));
  if(match)return match;
 }
 return actions[0] || null;
}

export const analysisStates={
 direct:'按已有条件执行',trial:'按假设试查，未证实销量',rejected:'复核后未采用备选',adopted:'已采纳并核对',overruled:'已按原文核对后改选',no_choice:'模型判断证据不足，使用原文核对结果',no_model:'没有可用分析模型',
 budget:'已为后续步骤保留调用预算',failed:'未取得模型响应',invalid:'返回内容未通过核对',
 abstained:'模型未推荐可比的候选，采用规则初筛',no_evidence:'没有可核实的原文',required_missing:'指定来源缺失',single:'仅一款符合条件'
};
const browserPhases={
 task_mismatch:'工作空间已连接，当前任务页未同步',request:'已请求连接器打开搜索',extension_opened:'扩展已打开或复用搜索页',unpaired:'未连接当前工作空间',
 browser_auto:'浏览器自动开页',browser_manual:'手动开页',received:'报价已回传',scanning:'扫描中',login:'等待登录',
 unavailable:'未找到搜索页或连接器',verify:'等待网站验证',timeout:'连接器未响应',popup:'浏览器拦截了新标签页',
 exhausted:'当前页报价不足',install:'需更新连接器',complete:'搜索页采集完成',connecting:'正在连接浏览器'
};
export function modelCallDetail(call,{verbose=false}={}){
 const t=call.transport||{};
 const phase=call.validation?'工作台核验方案':{config:'检查配置',resolve:'校验域名',headers:'等待响应头',body:'读取响应正文',decode:'解析回复'}[t.stage];
 const labels=[call.failure,call.diagnostic?.hint,call.failure&&phase?'阶段 '+phase:'',
  t.httpStatus&&!call.diagnostic?'HTTP '+t.httpStatus:'',t.finishReason,t.elapsedMs!=null?(t.elapsedMs/1000).toFixed(2)+' 秒':'',
  t.timeoutMs?'时限 '+t.timeoutMs/1000+' 秒':'',t.tokenParameter,t.instructionRole,t.retries?'兼容重试 '+t.retries+' 次':''];
 if(call.selectionLengthRetry===true)labels.push('截断后自动重试 1 次');
 if(t.reasoningEffort==='low')labels.push('推理强度低');
 if(t.finishReason==='length'&&t.reasoningTokens>0&&t.reasoningTokens===t.completionTokens&&t.maxOutputTokens===t.completionTokens)
  labels.push('单次输出上限已全部用于推理，未返回正文');
 if(call.roleLabel)labels.push(call.roleLabel,call.plannedModel&&'计划 '+call.plannedModel,'实际 '+call.model,call.fallbackReason,
  call.adoption==='adopted'?'已采用':call.adoption?'未采用':call.status==='returned'?'未单独记录采纳结果':'');
 if(verbose)labels.push(t.headersMs!=null?'收到响应头 '+t.headersMs+' ms':'',
  t.promptTokens!=null?'输入 '+t.promptTokens:'',t.completionTokens!=null?'输出 '+t.completionTokens:'',
  t.reasoningTokens!=null?'其中推理 '+t.reasoningTokens:'',t.maxOutputTokens?'输出上限 '+t.maxOutputTokens:'',
  t.requestId?'x-request-id '+t.requestId:'',t.clientRequestId?'X-Client-Request-Id '+t.clientRequestId:'');
 return labels.filter(Boolean).join(' · ');
}
// Old readers used the same issue for ordinary menus and shop selection.
export function legacyMenuStop(node){
 return node?.browserHandoffIssue==='ambiguous'&&node.error?.includes('多个候选入口');
}

// An analysis retry uses the existing evidence. Reopening zero-row stations
// is a separate, explicit action. The server also validates every receipt.
export function truncatedSelectionStep(g){
 const f=g?.flow,d=f?.plan?.dispatch;
 if(g?.paused||g?.stage==='completed'||f?.status!=='blocked'||f.refreshNodes?.length||
    d?.employeeId!==selectionOwnerId||!d.muyajuProcess?.research||
    f.nodes.some(n=>!['succeeded','failed','pending'].includes(n.status)))return;
 const failed=f.nodes.filter(n=>n.status==='failed');
 if(failed.length===1&&/^analysis\.(market_trend|market_competition|product_styles|keyword_demand)$/.test(failed[0].capability)&&
    failed[0].runId&&failed[0].error?.includes('回复被截断'))return failed[0];
}

export function selectionGapRetry(g){
 const failed=truncatedSelectionStep(g);
 if(!failed)return;
 const {nodes,policy,plan}=g.flow,d=plan.dispatch,bindings=d.reportSites;
 const reports=nodes.filter(n=>n.capability==='browser.investigate');
 const n=reports[0],study=n?.reportResearch;
 if(!policy?.watchReportProgress||!policy.guidedReports||policy.maxCalls!=null||
    d.savedStudyOnly||d.mixedSourcing||d.reportIssue||d.sources!=='browser'||plan.contract?.decision?.sources==='workspace'||
    d.muyajuProcess.channelGuide!=='muyaju'||reports.length!==1||n.supplementalSite||n.dependsOn?.length||
    n.status!=='succeeded'||!n.runId||n.browserHandoff||n.reportResumeRunId||n.reportGapRetry||
    !failed.dependsOn?.includes(n.id)||study?.mode!=='study'||study.runId!==n.runId||
    nodes.some(row=>row!==n&&row.status==='succeeded'&&!row.capability.startsWith('analysis.'))||
    !bindings?.length||study.sites?.length!==bindings.length||new Set(bindings.map(b=>b.id)).size!==bindings.length)return;
 const keep=[],gaps=[];
 for(const binding of bindings){
  const {id,name}=binding;
  const row=study.sites.find(s=>s.name===name);
  if(!row||!/^agent-browser-(dmp|sycm|bi|chanmama)$/.test(id)||binding.executorId!==id||
     !d.muyajuProcess.research.sources?.some(s=>s.id===id))return;
  if(row.status==='gap'&&row.rows===0&&!n.reportSaved?.includes(name))gaps.push(binding);
  else if(['done','sample'].includes(row.status)&&row.rows>0&&n.reportSaved?.includes(name)&&n.reportSavedRows?.[name]>0)keep.push(binding);
  else return;
 }
 if(keep.length&&gaps.length)return {failed,report:n,keep,gaps};
}

// A popup can interrupt one site after an earlier station finished empty.
// An ordinary handback resumes in place. Reopen the empty station only on
// explicit request and only while the original interrupted run is current.
export function emptyStationRetry(g){
 const f=g?.flow,d=f?.plan?.dispatch,bindings=d?.reportSites,policy=f?.policy;
 const n=f?.nodes?.find(row=>row.capability==='browser.investigate'),study=n?.reportResearch;
 if(!n||g.paused||g.stage!=='draft'||f.status!=='blocked'||f.refreshNodes?.length||
    !['0.57.11','0.57.12','0.57.13','0.57.14',supervisorVersion].includes(f.supervisorVersion)||!policy?.watchReportProgress||!policy.guidedReports||
    policy.maxCalls!=null||policy.monitorReports===false||d?.employeeId!==selectionOwnerId||
    d.savedStudyOnly||d.mixedSourcing||d.reportIssue||d.sources!=='browser'||f.plan.contract?.decision?.sources==='workspace'||
    d.muyajuProcess?.channelGuide!=='muyaju'||!d.muyajuProcess.research?.sweep||n.supplementalSite||n.dependsOn?.length||
    n.status!=='needs_input'||!n.runId||n.question||n.failureKind!=='missing_input'||n.reportResumeRunId||n.reportGapRetry||
    n.browserHandoff!=='sycm'||n.browserHandoffIssue!=='popup'||study?.mode!=='study'||study.runId!==n.runId||
    f.nodes.some(row=>row!==n&&(row.status!=='pending'||row.capability==='browser.investigate'))||
    !bindings?.length||study.sites?.length!==bindings.length||new Set(bindings.map(b=>b.id)).size!==bindings.length)return;
 const keep=[],gaps=[];
 let paused;
 for(const binding of bindings){
  const {id,name}=binding,row=study.sites.find(s=>s.name===name);
  if(!row||!/^agent-browser-(dmp|sycm|bi|chanmama)$/.test(id)||binding.executorId!==id||
     !d.muyajuProcess.research.sources?.some(s=>s.id===id))return;
  const saved=n.reportSaved?.includes(name)&&n.reportSavedRows?.[name]>0;
  if(id==='agent-browser-sycm'&&row.status==='blocked'&&saved)paused=binding;
  else if(['done','sample'].includes(row.status)&&row.rows>0&&saved)keep.push(binding);
  else if(!n.reportSaved?.includes(name)&&!n.reportSavedRows?.[name]&&row.rows===0){
   if(row.status==='gap')gaps.push(binding);
   else if(row.status!=='pending')return;
  }else return;
 }
 if(paused&&gaps.length)return {report:n,keep,gaps,paused};
}
// Only restart an empty first read on an explicit request.
// Never replace a partially delivered task, a user limit or a login challenge.
export function recoverableReportStep(g,n){
 const f=g.flow,bindings=f?.plan?.dispatch?.reportSites;
 if(!n||n.capability!=='browser.investigate'||n.status!=='needs_input'||n.question||
    g.paused||g.stage==='completed'||f.status!=='blocked'||f.refreshNodes?.length||
    f.plan?.contract?.decision?.sources==='workspace'||f.nodes.some(other=>other!==n&&other.status!=='pending'||other.artifactIds?.length)||
    g.artifacts?.some(file=>file.version===g.version&&file.status!=='superseded'&&
     !(file.reportStage&&file.partial&&file.id===n.stageArtifactId&&n.reportRetryable))||
    !bindings?.length||!bindings.every(s=>/^agent-browser-(dmp|sycm|bi|chanmama)$/.test(s.id)&&s.executorId===s.id))return;
 if(f.supervisorVersion==='0.53.3'&&n.browserHandoff==='sycm'&&n.browserHandoffIssue==='unapproved'&&
    bindings.some(s=>s.id==='agent-browser-sycm')&&n.error?.includes('入口不在已授权的报表路径内'))return 'route';
 if(n.browserHandoff||n.browserHandoffIssue)return;
 // A 0.53.4 site could return a free-text reason for empty rows and stop
 // the entire three-site read. Visible row counts alone are not evidence.
 if(f.policy?.guidedReports&&f.policy.watchReportProgress){
  const dispatch=f.plan.dispatch;
  const process=dispatch.muyajuProcess,research=process?.research;
  const sweep=process?.channelGuide==='muyaju'&&research?.sweep===true;
  if(bindings.length>(sweep?4:3)||new Set(bindings.map(b=>b.id)).size!==bindings.length||dispatch.reportIssue||
     ['files','workspace'].includes(dispatch.sources)||f.policy.maxCalls!=null||f.policy.monitorReports===false||
     n.dependsOn?.length||n.failureKind&&n.failureKind!=='missing_input')return;
  // A model can describe other sites as outside this single read. Only
  // the live grants can authorize resuming. Never auto-handle a challenge.
  // The planner lists unconnected optional channels separately from
  // actual reads. Only omit its exact, fixed notice for an unbound site.
  // Challenges on a bound site still block resumption and no grant is added.
  const unbound=new Set();
  if(sweep)for(const [site,name] of Object.entries({dmp:'达摩盘',sycm:'生意参谋',bi:'边界 BI',chanmama:'蝉妈妈'})){
   if(bindings.some(b=>b.id==='agent-browser-'+site))continue;
   const notice=name+' 缺少可用的浏览授权，请核对常用网站入口、登录状态和插件授权。';
   if(research.sweepGaps?.includes(notice)&&n.reportGaps?.includes(notice))unbound.add(notice);
  }
  const gaps=n.reportGaps?.filter(msg=>!unbound.has(msg));
  const actual=msg=>unbound.size&&msg===n.reportGaps.join(' ')?gaps.join(' '):msg;
  // This specific older workbench hint mentioned permissions even when
  // there was no auth challenge. Preserve all other messages for the guard.
  const details=[n.error,...(n.missing||[]),...(gaps||[])].map(actual).join(' ')
   .replaceAll('边界 BI 只识别到「工作台」，未找到可点击的「上新监控」。请核对工作台卡片已加载、当前账号有查看权限，再重试本站。','');
  if(/登录|登陆|验证|扫码|权限|未授权|未获授权|(?:请|需要|重新)授权|授权.{0,6}(?:变化|变更|过期|失效|不足|撤销)|账号|账户|选店|(?:选择|切换|多个|确认)店铺|风控|受限|地区限制|无法访问|拒绝访问|接管浏览器|付费|订购|login|captcha|permission|account/i.test(details))return;
  if(['0.53.6','0.53.7','0.53.8','0.53.9','0.56.1','0.56.2','0.56.3','0.56.4','0.56.5','0.56.6','0.56.7','0.57.7','0.57.8','0.57.9','0.57.10','0.57.11','0.57.12','0.57.13','0.57.14',supervisorVersion].includes(f.supervisorVersion)&&n.reportRetryable===true&&gaps?.length===bindings.length&&
     n.error===n.reportGaps.join(' '))return 'recheck';
  // A preceding empty site in 0.53.5 records exactly zero verified days.
  // Keep actual or unrecognized coverage out of automatic plan replacement.
  const coverage=n.reportCoverage;
  if(coverage?.summaries?.length&&(f.supervisorVersion!=='0.53.5'||coverage.runId!==n.runId||
     !coverage.summaries.every(text=>/ · 近 5 日已核实 0 天，其中复用 0 天。/.test(text))))return;
  if(f.supervisorVersion==='0.53.4'&&bindings.length===3&&
     (n.reportGaps?.length||/未取得可用报表|未读到(?:匹配的)?报表数据行|未找到匹配的可见报表|尚未给出可核对的报表数据行|引用与已读取的报表数据行不符/.test(n.error)))return 'empty';
  if(['0.53.4','0.53.5'].includes(f.supervisorVersion)&&
     /^(?:动作未匹配当前页面的可用控件|浏览器决策格式无效|只支持点击当前只读菜单和上下滚动|总控尚未给出可核对的报表数据行|引用与已读取的报表数据行不符，未采纳本次判断)。?$/.test(n.error))return 'decision';
 }
 if(f.policy?.guidedReports)return;
 if(n.error==='报表网站或执行浏览器已变化，请重新规划。')return 'changed';
 if(bindings.length>1&&f.policy?.revision===1&&f.policy.maxCalls===24&&/^本轮浏览器调用预算已用完。?$/.test(n.error))return 'limit';
}
// A direct browser task may have no selection dispatch. Use the recorded
// handoff, or the exact old transport error together with a matching visit.
export function interruptedReport(g,n){
 const {flow}=g;
 if(n?.capability!=='browser.investigate'||n.status!=='needs_input'||n.failureKind==='budget'||n.question||
    g.paused||g.stage==='completed'||flow.status!=='blocked'||flow.refreshNodes?.length||
    flow.calls>=flow.policy?.maxCalls||flow.plan?.contract?.decision?.sources==='workspace')return;
 const dispatch=flow.plan?.dispatch;
 const bindings=dispatch?.reportSites||(dispatch?.reportSite?[dispatch.reportSite]:[]);
 const transient=['timeout','busy','unavailable','loading','changed','disconnected'];
 for(const [site,name] of Object.entries({dmp:'达摩盘',sycm:'生意参谋',bi:'边界 BI',chanmama:'蝉妈妈'})){
  const id='agent-browser-'+site;
  const binding=bindings.find(row=>row.id===id&&row.executorId===id);
  if(dispatch&&!binding&&dispatch.siteId!==id)continue;
  if(n.browserHandoff===site&&(legacyMenuStop(n)||transient.includes(n.browserHandoffIssue)))return site;
  if(!n.browserHandoff&&!n.browserHandoffIssue&&(binding||n.browserVisits?.[site])&&
     n.error===(binding?.name||name)+' 本机浏览器连接中断，请连接后重试。')return site;
 }
}

// flow.error can also contain provider responses and model-generated text.
// Only include known validator messages, field labels and counts in the export.
function planningIssue(error){
 if(typeof error!=='string')return '';
 if(error==='步骤需包含目标、方法、验收要求及不重复的依赖')
  return error+'。该记录未指明具体步骤和字段。';
 if(/^第 [1-9]\d? 步的(?:编号|标题|目标|验收要求|方法|依赖)(?:无效|重复|不能为空|必须是文本|超过 \d{1,5} 字（当前 \d{1,7} 字）|必须是数组|必须使用步骤编号|超过 \d{1,2} 项|指向不存在的步骤|形成闭环（循环依赖）)$/.test(error))return error;
 if(/^(?:任务流需要名称、选择理由及 1–\d{1,2} 个步骤|完整交付需要 \d{1,3} 个步骤，本轮上限为 \d{1,2}|步骤编号重复或无效|任务流不能存在循环依赖|依赖了不存在的步骤|任务流必须有且只有一个结果核验步骤|最终核验必须覆盖所有步骤，不能遗漏独立分支)$/.test(error))return error;
 return '';
}

export function analysisStatus(g,serverVersion){
 const f=g.flow,plan=f.plan,route=f.analysisRoute,calls=f.modelCalls||[];
 const legacy=!f.supervisorVersion&&!route&&!calls.length;
 const planning=calls.findLast(row=>row.phase==='目标分析与规划');
 const outcome=legacy?'旧任务 · 无逐次调用记录':plan?.planner==='model'?'已采用模型计划':plan?.planner==='template'?'按指定任务流执行':
  planning?.status==='running'?'正在分析目标':f.status==='planning_failed'?'规划失败':
  f.status==='awaiting_context'?'等待澄清':planning?'已回退到基础组合':plan?'基础组合 · 未调用规划模型':'等待规划';
 const analyst=route?.model||f.model?.model||f.model?.name||calls.at(-1)?.model;
 const fallback={format:'模型响应未提供可解析的计划',missing_steps:'模型返回内容缺少可执行步骤',
  validation:'模型计划未通过依赖或能力校验',transport:'未取得规划模型响应'};
 const reason=f.status==='planning_failed'?planningIssue(f.error)||route?.reason||'未记录可核实的具体规划原因。':
  planning&&plan?.planner==='rules'?(planning.status==='failed'?'规划调用失败'+(planning.failure?'（'+planning.failure+'）':'')+'，按目标要求组合步骤':
  fallback[plan.planningFallback]||(plan.corrections?.length?'模型返回的计划未通过任务流校验':'模型建议先调查，沿用平台步骤')):
  route?.reason||(route?.model&&plan?.planner==='rules'&&!planning?'本次使用明确的执行步骤，未向规划模型发起请求':'');
 const versionNote=serverVersion!==supervisorVersion?
  '页面与服务版本不一致。请在运行工作台的终端更新并重启服务，再刷新页面。':
  f.supervisorVersion!==serverVersion?(f.status==='planning_failed'?'旧版规划未完成，可在当前版本重新规划。':'此任务由旧版规划，沿用原任务的步骤和调查范围。'):'';
 const returned=calls.filter(c=>c.status==='returned').length;
 const failed=calls.filter(c=>c.status==='failed'||c.status==='interrupted').length;
 const count=calls.length?calls.length+' 次请求，'+returned+' 次返回'+(failed?'，'+failed+' 次未完成':''):
  legacy?'调用情况未知':f.status==='planning'?'等待规划':'暂无分析模型调用';
 return {outcome,analyst,legacy,reason:f.modelIssue?[reason,'已停止重复调用，'+f.modelIssue.hint].filter(Boolean).join('。'):reason,versionNote,count};
}

export function liveStudy(g){
 const node=g.flow.nodes.find(n=>n.studyProgress?.runId&&n.studyProgress.runId===n.runId&&
  !n.decisionBrief&&!n.marketBrief&&['running','failed','needs_input'].includes(n.status));
 return node?.studyProgress;
}

export function offerComparison(pick,selected){
 if(!pick||!selected)return '';
 const decision=pick.offerReview?.sku===selected.sku?pick.offerReview.decision:null;
 const other=decision&&pick.offers?.find(row=>row.sku===decision.against);
 if(other)return other.title+' · ¥'+other.price;
 // Raw stored listings support a retrospective observation, not a
 // reconstructed decision or a claim that these were the finalists.
 const rest=(pick.offers||[]).filter(o=>o.sku!==selected.sku&&Number.isFinite(o.price));
 if(!rest.length)return '';
 const prices=rest.map(o=>o.price);
 const low=Math.min(...prices),high=Math.max(...prices);
 return '其余 '+rest.length+' 款展示价 ¥'+low+(low===high?'':' 至 ¥'+high)+'，规格和起订量可能不同。';
}

// Build the local report from an allowlist. Never export the goal object, tool
// arguments, chat history, arbitrary error bodies, browser tokens or provider payloads.
export function safeEvidenceText(value){
 if(typeof value!=='string'&&typeof value!=='number')return '';
 const s=String(value);
 if(/<\s*\/?(?:think|analysis|reasoning)\b|reasoning_content|chain.of.thought|data:[^,\s]+;base64,/i.test(s))return '（已省略）';
 return s.replace(/(?:https?|wss?):\/\/[^\s，。；「」“”]+/gi,raw=>{
  try{return new URL(raw).hostname;}catch{return '（链接已省略）';}
 }).replace(/(?:\b(?:authorization|set-cookie|cookie|[a-z0-9_-]*(?:secret|token|password|api[-_]?key|session[-_]?id|cookie)[a-z0-9_-]*|api key|passwd|x-auth)\b|(?:密钥|密码|令牌|口令|验证码|手机号|客户编号|订单号))[\s"']*[:=：]\s*[^\n，。]+/gi,'（敏感信息已隐藏）')
 .replace(/(?:密钥|密码|令牌|口令|验证码)(?:为|是|\s)+[^\n，。]+|(?:token|password|cookie|secret|api[-_ ]?key)\s*(?:%3d|%3a)\S+/gi,'（敏感信息已隐藏）')
 .replace(/\b(?:bearer|basic)\s+\S+|(?:sk-|gh[pousr]_|github_pat_|AKIA)[a-z0-9_-]{4,}|[\w.+-]+@[\w.-]+\.\w+/gi,'（已隐藏）')
 .replace(/(?<!\d)(?:\+?86[ -]?)?1[3-9]\d[ -]?\d{4}[ -]?\d{4}(?!\d)|(?<!\d)\d{17}[\dXx](?!\d)/g,'（号码已隐藏）')
 .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]+/g,' ').trim();
}
function safeLine(value){
 return safeEvidenceText(value).replace(/[\t\r\n]+/g,' ').replace(/[<>\[\]`\\|*!~]/g,' ').trim().slice(0,380);
}
// Keep reproducible citations without propagating account or tracking parameters.
export function safeEvidenceLink(value){
 if(typeof value!=='string'||value.length>2048||!/^https:\/\//i.test(value)||/[\s\\<>"]/u.test(value))return '';
 try{
  const url=new URL(value);
  if(url.username||url.password||url.port||!url.hostname.includes('.')||
   /(?:^|\.)localhost$|\.local$|^\d+(?:\.\d+){3}$/i.test(url.hostname))return '';
  if(url.hostname==='detail.tmall.com'&&url.pathname==='/item.htm'){
   const ids=url.searchParams.getAll('id');
   return ids.length===1&&/^\d{1,22}$/.test(ids[0])?url.origin+'/item.htm?id='+ids[0]:'';
  }
  if(url.search||url.hash&&!/^#!?\/[\p{L}\p{N}._\-/]+$/u.test(decodeURIComponent(url.hash)))return '';
  const route=decodeURIComponent(url.pathname+url.hash.replace(/^#!?/,''));
  if(/[?&#=%<>\\\u0000-\u001f]|(?:token|session|secret|passwd|password|api[-_]?key|cookie|bearer|\bsk-|gh[pousr]_|github_pat_)/i.test(route))return '';
  return url.href;
 }catch{return '';}
}
const duration=(start,end)=>{
 const ms=Date.parse(end)-Date.parse(start);
 return Number.isFinite(ms)&&ms>=0?ms+' ms':'';
};
const modelStates={returned:'已返回',running:'调用中',interrupted:'中断',failed:'调用失败'};
const routeNames={task:'任务指定',workspace:'工作空间指定',auto:'自动选择',rules:'基础组合'};

export function decisionMarkdown(g,{serverVersion,pluginVersion,images,browser,exportedAt=new Date().toISOString()}={}){
 const f=g.flow,plan=f.plan,route=f.analysisRoute,calls=f.modelCalls||[],session=f.exploration;
 const {outcome,analyst,reason,versionNote,count}=analysisStatus(g,serverVersion);
 const brief=f.nodes.find(n=>n.decisionBrief)?.decisionBrief;
 const market=f.nodes.find(n=>n.marketBrief)?.marketBrief;
 const progress=liveStudy(g);
 const study=brief||market||progress,pick=f.nodes.find(n=>n.capability==='sourcing.1688');
 const lines=['# 总控分析与排错记录','','仅含本轮可核对的判断和执行记录。含业务摘要与报价，分享前请复核。'];
 const title=t=>lines.push('','## '+t,'');
 const row=(...fields)=>{
  const line=fields.map(safeLine).filter(Boolean).join(' · ');
  if(line)lines.push('- '+line);
 };
 if(plan?.outcomes){
  title('总控判断和成果状态');
  row('方案 v'+plan.outcomes.version,'任务 v'+g.version,'本轮模型请求 '+calls.length+' 次');
  for(const n of f.nodes){
   const h=n.handling;
   row(n.id,n.title,n.status,h?.label,h?.owner&&({user:'由你决定',system:'系统处理',service:'等待服务'})[h.owner],h?.note,h?.next);
  }
  title('执行及恢复记录');
  for(const log of f.outcomeLog||[]){
   row(log.node,log.result,'模型请求 '+log.calls+' 次','保留成果 '+log.artifacts.length+' 件',log.handling?.note);
   for(const a of log.attempts)row('方法 '+a.key,a.status,'有效记录 '+a.count+' 条');
  }
  return lines.join('\n');
 }
 title('版本与目标');
 row('导出时间',exportedAt,'页面 v'+supervisorVersion,'服务 '+(serverVersion||'未报告'),'规划版本 '+(f.supervisorVersion||'旧任务未记录'));
 if(f.plan?.dispatch?.reportSites?.length)row('导出时本标签页连接的报表插件',
  /^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(pluginVersion)?'v'+pluginVersion:'未确认');
 if(versionNote)row(versionNote);
 row('任务',g.id,'第 '+g.version+' 版',g.createdAt,g.stage,f.status);
 row('目标摘要',g.text);
 const policy=f.policy;
 if(policy?.watchReportProgress)row('执行预算',f.calls,'按数据进展监控，无固定次数');
 else row('执行预算',f.calls,Number.isInteger(policy?.maxCalls)?'上限':'',policy?.maxCalls);
 if(policy)row('本轮规划时的设置',Number.isInteger(policy.parallel)?'并行上限 '+policy.parallel:'',
  Number.isInteger(policy.maxNodes)?'步骤上限 '+policy.maxNodes:'',
  policy.watchReportProgress?'报表进展监控已生效':
   (policy.monitorReports??(policy.revision===1&&policy.maxCalls===24))?'已设置报表监控，本轮尚未启用':
   policy.monitorReports===false?'未勾选报表监控':'');
 if(f.status==='planning_failed'&&!plan&&!f.nodes.length&&f.calls===0&&calls.length)
  row('尚未进入步骤执行。规划期间已发出模型请求，本轮执行预算尚未扣减。');
 else if(policy)row('步骤启动和部分决策计入执行预算，模型请求数单独记录。');
 for(const n of f.nodes){
  const research=n.reportResearch;
  if(n.reportSaved?.length)row('已保存原始行',n.reportSaved.map(name=>name+(n.reportSavedRows?.[name]?' '+n.reportSavedRows[name]+' 行':'')).join('、'));
  if(n.stageArtifactId)row('阶段报告','已生成',n.stageArtifactId);
  if(research?.runId&&research.runId===n.runId)for(const site of research.sites)
   row('分站取证',site.name,site.status==='skipped'?'本次未查':'已读 '+site.rows+' 行',site.resumed?(site.rows||n.reportSavedRows?.[site.name]?'已复用':'沿用缺口'):'',
    site.productScreen?.count?'逐款初筛 '+site.productScreen.count+' 条':'',site.dmpPending?.length?'待核榜单 '+site.dmpPending.length+' 条':'',
    site.question,site.criterion,site.summary||(site.status==='pending'&&!site.resumed?'待取数':''),site.review);
  const p=n.browserProgress;
  if(!p||p.runId!==n.runId)continue;
  // Only export projected navigation labels. Never include a merchant URL,
  // shop or product identity, browser handle, form value or raw model output.
  const screenInfo=({site,screen:s})=>{
   if(!s||!Number.isSafeInteger(s.sourceRows)||s.sourceRows<0)return '';
   const status=(key,label)=>typeof s[key]==='boolean'?label+(s[key]?'已识别':'未识别'):'';
   return ['选品筛选前 '+s.sourceRows+' 行',s.reread===true?'已重读':'',
    site==='达摩盘'&&status('category','类目标记'),site==='达摩盘'&&status('item','宝贝标记'),
    site==='达摩盘'&&status('hot','热销新品标记'),site==='边界 BI'&&status('monitorEntry','上新监控入口')].filter(Boolean).join(' · ');
  };
  for(const step of (p.firstScreens||[]).slice(0,4)){
   if(!['达摩盘','生意参谋','边界 BI','蝉妈妈'].includes(step.site)||!screenInfo(step))continue;
   row('分站首屏',step.site,Number.isSafeInteger(step.items)&&step.items>=0?'可用入口 '+step.items+' 个':'',
    screenInfo(step),Number.isSafeInteger(step.rows)&&step.rows>=0?'筛选后可见 '+step.rows+' 行':'');
  }
  for(const step of (p.actions||[]).slice(-36)){
   if(!['达摩盘','生意参谋','边界 BI','蝉妈妈'].includes(step.site))continue;
   const label=/^(?:分析类目|切换类目|榜单主体 · (?:店铺|宝贝|商品)|热销新品榜?|市场|市场洞察|市场排行|市场榜单|市场分析|商品|交易总量|交易增速|进入后台|进入达摩盘|达摩盘首页|竞争分析|竞争洞察|竞店上新监控|竞店上新|工作台|上新监控(?: · 标题)?|店铺上新|近期上新|下一页|向上滚动|向下滚动|类目 · (?:家装主材|卫浴五金|五金卫浴|花洒|淋浴花洒|花洒套装|手持花洒|全部|厨房|水槽单品|水槽套餐))$/.test(step.label)?step.label:
    /^价格带(?: · |$)/.test(step.label)?'选择价格带':'其他页面操作';
   row('分站操作',step.site,({model:'网页模型',guide:'流程规则',replay:'复用操作'})[step.origin]||'未记录来源',label,
    ({unchanged:'页面未变',observed:'已读取更新',blocked:'操作受阻',reobserved:'已重新读取'})[step.status]||'待核对',
    Number.isInteger(step.items)&&step.items>=0?'后续可用入口 '+step.items+' 个':'',
    Number.isInteger(step.rows)&&step.rows>=0?'筛选后可见 '+step.rows+' 行':'',screenInfo(step));
  }
  for(const item of p.recoveries||[])row('浏览器自动核对',item.site,item.message,item.count+' 次');
 }
 title('规划与判断标准');
 row(outcome,routeNames[route?.source],analyst,count,reason);
 const design=market?.design||brief||progress;
 if(design?.strategy)row('执行方式',{research:'按需调查',direct:'按现有条件执行',sample:'先试样'}[design.strategy],design.reason);
 const checks=brief?.checks||market?.design?.checks||progress?.checks||session?.method?.criteria||plan?.decisionFrame?.tests||[];
 for(const c of checks.slice(0,8))row('核对',c.question,c.test);
 for(const o of (brief?.options||market?.design?.options||progress?.options||plan?.deliberation?.options||[]).slice(0,5))row('候选',o.label||o.query,o.reason,o.risk||o.test);
 if(progress)row('尚未完成调查',analysisStates[progress.status],progress.success,progress.test);
 if(design?.feature)row('优先核对的特征',design.feature);
 if(design?.correction)row('首轮未采纳原因',design.correction);
 if(design?.validation)row('调查方案核验',design.validation);
 if(market?.design)row('调查设计',analysisStates[market.design.status],market.design.test);
 if(session?.method)row('方法',session.method.name,session.method.origin,session.phase);
 for(const trial of (session?.trials||[]).slice(-12))row('试验',trial.capability,trial.query,trial.invalidated?'已失效':trial.feedback?.kind,trial.feedback?.reason);
 for(const revision of (session?.revisions||[]).slice(-4))row('调整',revision.reason);
 const review=currentDecisionReview(g);
 if(review)row('观察后决策',review.status,review.reason);
 title('资料、结论与缺口');
 for(const a of study?.attempts||[])row('来源',a.source,a.status,a.count+' 条',a.query,a.mode,
  Number.isInteger(a.hits)?'检索命中 '+a.hits+' 条，尝试读取 '+a.reads+' 页，取得正文 '+a.pages+' 页':'');
 for(const item of (study?.rows||[]).slice(0,24))row('依据',item.id,item.source,item.text,item.observedAt,item.url);
 if(market){
  if(market.review?.query)row('模型建议方向',market.review.query,market.review.ids?.join('、'));
  row('研判',analysisStates[market.review?.status],market.review?.note,market.method,market.comparison,market.comparisonIds?.join('、'));
  if(market.tentative)row('试查假设',market.reason,market.risk,'未证实近期热销或盈利');
  row('方向',market.review?.status==='rejected'?'复核后已暂停搜索':market.design?.strategy==='direct'?'按原品类核实供货条件':market.required?.length?'仍缺指定来源 '+market.required.join('、'):market.query||(market.openCategory?'尚未核实品类':'缺少细分款证据，保留品类'),market.ids?.join('、'));
 }
 if(brief){
  row('调查设计',brief.origin,brief.success);
  row('选择',brief.decision?.origin,brief.decision?.choice?.label,brief.decision?.reason,brief.decision?.ids?.join('、'));
  for(const a of brief.decision?.rejected||[])row('放弃',a.label,a.reason,a.evidenceId);
  row('改选条件',brief.decision?.counter,brief.decision?.next,brief.missing?.join('、'));
 }
 if(plan?.dispatch?.muyajuProcess){
  const verdict=f.supervision?.verdict;
  const refs=(g.artifacts||[]).filter(a=>a.skillId&&a.verifiedQuotes&&a.version===g.version&&!a.partial&&a.status!=='superseded')
   .flatMap(a=>a.citations||[]);
  const count=new Set(refs.map(r=>JSON.stringify([r.source,r.location,r.quote]))).size;
  const process=plan.dispatch.muyajuProcess;
  row('选品范围',process.category||'原计划未限定品类',process.scopeSource==='employee'?'岗位默认经营品类':process.scopeSource==='request'?'本次交办':'',process.priceBand);
  if(process.kitchenSinks&&process.research?.sweep){
   const missions=process.research.sources||[];
   if(missions.some(s=>s.id==='agent-browser-dmp'&&s.fallbackCategory==='水槽'))row('达摩盘取证计划','先读已确认的厨房水槽入口榜，套餐和单品分开记录，再查卫浴五金各子类，优先花洒。');
   if(missions.some(s=>s.id==='agent-browser-sycm'&&s.category==='水槽单品'))row('生意参谋取证计划','水槽单品，按实际类目、价带和页码核对。');
  }
  const step=f.nodes.find(n=>n.capability==='analysis.opportunity'&&n.status==='succeeded');
  const card=step&&(g.artifacts||[]).find(a=>a.version===g.version&&a.runId===step.runId&&step.artifactIds?.includes(a.id)&&a.opportunity&&!a.partial&&a.status!=='superseded');
  const opportunity=card?.opportunity,first=opportunity?.directions?.[0];
  if(opportunity)row('选品结果',opportunity.decision,first?.priority,first?.name||opportunity.direction,first?.candidateId,opportunity.subject&&'实物主体 '+opportunity.subject);
  for(const example of [f.selectionExample,f.selectionDetail])
  if(card&&example?.cardId===card.id)row(example.kind==='detail'?'商品详情页图':example.kind==='main'?'商品主图':'内容方案示例图',
   example.status,example.model,example.subject&&'画面主体 '+example.subject,
   example.visualReview&&exampleReviewLabel[example.visualReview],example.jobId,example.message);
  row('选品依据',plan.dispatch.muyajuProcess.qualitative?'定性判断，限于方向与验证方案':'按委托要求核实',
   '专项去重引文 '+count+' 条','不同专项引用同一行不增加样本量');
  if(verdict)row('独立复核',verdict.state==='enough'?'通过':'待核',verdict.reason,verdict.issues?.[0]);
 }else if(!study&&!session)row('本轮没有独立调查回执，不能据此宣称已查到市场数据。');
 for(const fact of (session?.observations||[]).slice(0,16))row(fact.factType==='web.lead'?'搜索线索（未核实）':'试验依据',fact.id,fact.title,fact.factType,fact.source,fact.runId);
 for(const n of f.nodes){
  if(n.analysisSkill)row('分析方法',n.analysisSkill.name,n.analysisSkill.source,n.analysisSkill.reason);
  if(n.status!=='succeeded')continue;
  if(n.decisionFinding)row('分析结论',n.decisionFinding.summary,n.decisionFinding.citations.join('、'));
  if(n.appliedDecision)row('落地',n.title,n.appliedDecision.label,n.appliedDecision.origin==='model'?'模型交付':'试验稿');
 }
 if(pick){
  title('1688 采集与候选比较');
  row('原品类',plan?.contract?.criteria?.query||(market?.openCategory||plan?.contract?.criteria?.openCategory?'由总控提出方向':'未指定'),'当前来源',pick.offerSource||'暂无报价',browser?.query);
  for(const a of browser?.activity||[])if(Object.hasOwn(browserPhases,a.phase))row(a.at,browserPhases[a.phase],a.count,a.extension&&'Chrome 连接器 v'+a.extension);
  for(const a of pick.sourceAttempts||[])row('取数',a);
  for(const a of pick.searchHistory||[])row('检索',a.query,'记录 '+(a.skus?.length||0)+' 款');
  for(const m of pick.sourcingMethods||[])row('选品方法',m.name,m.source);
  const evaluation=pick.offerReview;
  if(evaluation){
   row('复核',analysisStates[evaluation.status],'初筛 SKU',evaluation.baseline,'复核 SKU',evaluation.sku,evaluation.reason);
   row('比较',evaluation.summary);
  }
  const final=f.nodes.find(n=>n.capability==='research.compare'&&n.status==='succeeded')?.selection||pick.selection;
  row('最终品号',final?.sku||'未确定','有效报价数',pick.offers?.length||0);
  if(final&&!evaluation)row('存档报价对照',offerComparison(pick,pick.offers?.find(r=>r.sku===final.sku)));
  for(const o of (pick.offers||[]).slice(0,40))row(o.sku===final?.sku?'首选':'候选',o.sku,o.title,'¥'+o.price,o.terms,o.repurchase!=null?'采购方回购率 '+o.repurchase+'%':'');
 }
 title('步骤与图片任务');
 for(const n of f.nodes){
  row(n.title,n.capability,n.assignment?.employeeName,n.status,n.failureKind,n.runId,n.startedAt,duration(n.startedAt,n.finishedAt));
  if(n.capability?.startsWith('image.')){
   const job=(images?.jobs||[]).find(j=>j.id===n.imageJobId&&j.goalId===g.id);
   row(n.imageJobId?'已提交':'未提交',job?.model||n.imageModel,job?.status,(job?.imageRoute||n.imageRoute)?.reason,n.preparation?.candidate?.sku,n.preparation?.visualDirection);
   if(job?.composition){
    const c=job.composition;
    row('主图设计',c.source==='model'?'模型方案':'模板方案',c.fallback,c.channel||'销售渠道未指定',c.use,c.layout,c.ratio,c.reason);
    row('图片交付',job.width&&job.height?job.width+'×'+job.height:'待出图',job.croppedFrom?'已居中裁切':'',c.noText?'无字版':'拟用文案',c.headline,c.subtitle,c.conflict?'需核对冲突的主图要求':'');
   }
  }
 }
 title('分析模型调用');
 row('仅记录实际任务请求。返回响应和采纳结果分开统计。',count);
 for(const c of calls)row(c.startedAt,c.phase,c.model,modelStates[c.status],modelCallDetail(c,{verbose:true}),duration(c.startedAt,c.finishedAt),c.runId);
 return lines.join('\n')+'\n';
}

// Apply the same rule to stored plans and live handoffs, including a
// pending Chrome verification from an earlier run of this selection task.
export function skipSelectionTmall(dispatch){
 return !!(dispatch?.muyajuProcess&&dispatch.reportSites?.length||dispatch?.commission?.employeeId===selectionOwnerId);
}

export function needsTmallBrowser(dispatch){
 return dispatch?.requiresTmall&&!skipSelectionTmall(dispatch);
}
