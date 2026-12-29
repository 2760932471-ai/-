import {researchProgress as goalResearchProgress} from './research-progress.js';
import {currentMainPlan,readableSelection,referencesPlan} from './selection-design.js';
import {imagePlan} from './image-routing.js';
import {readAudienceRecords,readBusinessTable} from './business-csv.js';
import {formatCdpConditions} from './cdp-conditions.js';
import {evidencePanel,evidenceMarkdown,evidenceCount} from './evidence-chain.js';
import {currentSelection,selectionDocument,selectionDelivery,deliveryDownload} from './selection-report.js';
import {installSelectionReader} from './selection-reader.js';
import {legacyOpenSelection,selectionExampleState} from './selection-example.js';
import {selectionAction,selectionImageAction,selectionLead,hasSelectionLead} from './artifact-reviews.js';
import {analysisStates,modelCallDetail,analysisStatus,liveStudy,offerComparison,decisionMarkdown,supervisorVersion,currentDecisionReview,legacyMenuStop,interruptedReport,recoverableReportStep,missingResearchRoute,selectionModelBlock,skipSelectionTmall,needsTmallBrowser,selectionGapRetry,emptyStationRetry} from './deliberation.js';

export function hasPartialFlowDelivery(goal){
 return goal.flow?.nodes?.some(n=>['needs_input','needs_capability','failed'].includes(n.status))&&
  goal.artifacts?.some(file=>file.version===goal.version&&file.status!=='superseded'&&
   (file.partial||file.requiredForAcceptance&&goal.flow.nodes.some(n=>n.status==='succeeded'&&n.artifactIds?.includes(file.id))));
}

// Match the connector contract: MCP accepts explicit object parameters; HTTP uses saved task material.
export function flowTemplateToolInput(capability,raw='{}'){
 if(!capability?.connectorId)return {};
 const fields={connectorRevision:capability.revision};
 if(!capability.id.startsWith('connector_tool_'))return fields;
 if(typeof raw!=='string'||raw.length>64000)throw new Error('工具参数最多 64 KB，请缩小输入内容。');
 let toolInput;
 try{toolInput=JSON.parse(raw);}catch{throw new Error('工具参数必须是有效的 JSON 对象，请检查引号、逗号与括号。');}
 if(!toolInput||Array.isArray(toolInput)||typeof toolInput!=='object')throw new Error('工具参数必须是 JSON 对象，例如 {"query":"待查询内容"}。');
 return {...fields,toolInput};
}

// Keep the receipt until the server acknowledges it. Retrying that handoff
// must not click Preview again, even after a reload of the workbench tab.
export function createCdpPreviewControl({state,act,previewCdp,cdpReady,currentWorkspace,render,esc}){
 const running=new Set(),buffer=new Map(),attempted=new Set();
 let checking=false;
 const connection=()=>state.connectors?.connectors?.find(c=>c.provider==='browser'&&c.enabled&&c.scope==='audience.preview');
 const key=(g,n)=>['cdp-preview',currentWorkspace(),g.id,g.version,n.id,n.runId,connection()?.id,connection()?.revision].map(encodeURIComponent).join('/');
 const active=request=>request&&Date.parse(request.expiresAt)>Date.now();
 const leaseFor=n=>active(n.browserRequest)&&n.browserRequest.connectionId===connection()?.id&&n.browserRequest.connectionRevision===connection()?.revision?n.browserRequest:null;
 function remember(id,value){
  if(value)buffer.set(id,value);else buffer.delete(id);
  try{if(value)sessionStorage.setItem(id,JSON.stringify(value));else sessionStorage.removeItem(id);}catch{}
 }
 function saved(id){
  let value=buffer.get(id);
  if(!value)try{value=JSON.parse(sessionStorage.getItem(id));}catch{}
  if(value&&!active(value)){remember(id,null);return null;}
  return value;
 }
 function panel(g,n){
  if(state.connectors?.previewOnly)return '<p>请使用完整版工作台连接 CDP，并读取实际人群预览结果。</p>';
  const config=connection();
  if(!config)return '<button class="primary" data-view="ai-config/connectors">配置 CDP 连接器</button>';
  const id=key(g,n),pending=saved(id),busy=running.has(id);
  const lease=leaseFor(n);
  const canSubmit=pending?.kind&&(!lease||lease.id===pending.id);
  const waiting=lease&&(!pending||lease.id!==pending.id||pending.reading&&!pending.kind);
  let label='执行人群预览';
  if(busy)label='正在处理预览…';
  else if(waiting)label='等待浏览器回执';
  else if(canSubmit)label='重新提交回执';
  const conditions=g.flow.plan?.contract?.decision?.cdpPreview?.conditions||[];
  const planned=conditions.length?'<p><strong>本次筛选条件</strong></p><p>'+esc(formatCdpConditions(conditions)).split('\n').join('<br>')+'</p>':'';
  const entry=esc(config.endpoint);
  return `<div data-cloud-workspace="${esc(currentWorkspace())}" data-cdp-entry="${entry}">${planned}<p>在同一 Chrome 窗口<a href="${entry}" target="_blank" rel="noopener noreferrer">打开${esc(config.name)} ↗</a>。首次使用时，在工作台用扩展配对，再在 CDP 页面授权。回到本任务后将自动预览。</p><div class="action-buttons"><button class="primary" data-cdp-preview="${esc(n.id)}" data-goal="${esc(g.id)}" ${waiting&&!busy?'data-cdp-wait-until="'+Date.parse(lease.expiresAt)+'"':''} ${busy||waiting?'disabled':''}>${label}</button><a class="text-button" href="/cloud-browser.zip" download>下载浏览器扩展</a></div>${waiting&&!busy?`<small role="status">本次预览已领取。若浏览器中断，${esc(new Date(lease.expiresAt).toLocaleTimeString())} 后可再次执行。</small>`:''}</div>`;
 }
 async function execute(g,n){
  const workspace=currentWorkspace(),id=key(g,n);
  if(running.has(id)||g.paused||!['needs_input','failed','needs_capability'].includes(n.status))return;
  const verifyScope=()=>{
   if(currentWorkspace()!==workspace||!state.goals.some(goal=>goal.id===g.id&&goal.version===g.version&&!goal.paused))throw Error('任务或工作空间已改变，请返回当前任务核对预览状态。');
  };
  const call=(kind,payload)=>{verifyScope();return act(kind,{expectedVersion:g.version,nodeId:n.id,...payload},g.id);};
  let job=saved(id);
  if(leaseFor(n)&&(!job||job.id!==n.browserRequest.id||job.reading&&!job.kind))throw Error('该步骤已在等待浏览器回执。');
  attempted.add(id);
  try{sessionStorage.setItem(id+'/attempted','1');}catch{}
  if(!job){job={id:crypto.randomUUID(),expiresAt:new Date(Date.now()+60000).toISOString()};remember(id,job);}
  running.add(id);render(true);
  try{
   if(!job.kind){
    const updated=await call('startCdpPreview',{requestId:job.id});
    const request=updated.flow.nodes.find(step=>step.id===n.id)?.browserRequest;
    if(request?.id!==job.id||!active(request))throw Error('本次预览请求已失效，请刷新后再试。');
    verifyScope();
    job={id:request.id,expiresAt:request.expiresAt,reading:true};remember(id,job);
    try{
     const receipt=await previewCdp(request);
     job={...job,kind:'finishCdpPreview',payload:{receipt}};
    }catch(error){
     job={...job,kind:'failCdpPreview',payload:{error:String(error.message||'浏览器未返回预览结果').slice(0,400)}};
    }
    remember(id,job);
   }
   try{await call(job.kind,{requestId:job.id,...job.payload});}
   catch(error){
    if(job.kind!=='finishCdpPreview'||![400,409,422].includes(error.status))throw error;
    // A definitive rejection cannot be repaired by posting that receipt again.
    job={...job,kind:'failCdpPreview',payload:{error:error.message}};remember(id,job);
    try{await call(job.kind,{requestId:job.id,...job.payload});}catch(rejection){
     if(rejection.status!==409)throw rejection;
    }
   }
   remember(id,null);
   if(job.kind==='failCdpPreview')throw Error(job.payload.error);
  }finally{running.delete(id);render(true);}
 }
 function currentTask(){
  if(state.connectors?.previewOnly)return;
  const g=state.goals.find(goal=>state.view==='overview'&&!state.home&&state.goal===goal.id);
  const n=g?.flow?.nodes.find(step=>step.capability==='cdp.preview'&&step.status==='needs_input'&&!step.question);
  const preview=g?.flow?.plan?.contract?.decision?.cdpPreview;
  if(g&&!g.paused&&n&&preview?.conditions?.length&&!preview.question)return {g,n};
 }
 function pairingAttributes(g){
  return connection()&&currentTask()?.g.id===g.id?` data-cloud-workspace="${esc(currentWorkspace())}" data-cdp-entry="${esc(connection().endpoint)}"`:'';
 }
 async function auto(){
  const task=currentTask(),config=connection();
  if(checking||!task||!config||!cdpReady||document.hidden||!document.querySelector('[data-cdp-entry]'))return;
  const {g,n}=task,id=key(g,n);
  if(leaseFor(n)||running.has(id)||attempted.has(id)||saved(id))return;
  try{if(sessionStorage.getItem(id+'/attempted'))return;}catch{}
  if(state.runs?.find(r=>r.id===n.runId)?.trace?.some(row=>row.phase==='browser_failed'))return;
  checking=true;
  try{
   if(!await cdpReady(config.endpoint)||document.hidden)return;
   const live=currentTask();
   if(!live||key(live.g,live.n)!==id||leaseFor(live.n)||attempted.has(id)||saved(id))return;
   await execute(live.g,live.n);
  }finally{checking=false;}
 }
 function evidence(g,n){
  const receipt=n.cdpReceipt;
  if(n.status!=='succeeded'||!receipt)return '';
  remember(key(g,n),null);
  return `<p><strong>预览人数　${esc(String(receipt.count))} 人</strong></p><p>页面生效条件<br>${receipt.appliedRows.map(row=>esc(row)).join('<br>')}</p><p>数据更新时间　${esc(receipt.dataUpdatedAt||'页面未提供')}</p>`;
 }
 return {panel,execute,evidence,auto,pairingAttributes};
}

export function createFlowsUI({thumbnail,browserSessions,tmallBrowser,expandedPanels,readQuotes,previewCdp,cdpReady,pickBrowser,state,api,esc,badge,act,receive,refresh,render,toast,openCreate,discussionUI,drafts,currentWorkspace=()=>'default'}){
 const cdp=createCdpPreviewControl({state,act,previewCdp,cdpReady,currentWorkspace,render,esc});
 const schedulePreview=()=>{
  const waiting=document.querySelector('[data-cdp-wait-until]');
  if(waiting&&Number(waiting.dataset.cdpWaitUntil)<=Date.now())render(true);
  return cdp.auto().catch(error=>toast(error.message));
 };
 if(cdpReady){
  setInterval(schedulePreview,4000);
  window.addEventListener('focus',schedulePreview);
  document.addEventListener('commerce-cloud-ready',schedulePreview);
 }
 const labels={awaiting_context:'等你补充任务信息',planning:'正在规划',planning_running:'模型规划中',planning_failed:'规划未完成',running:'执行中',pending:'等待前置任务',succeeded:'已完成',failed:'执行失败',needs_input:'需要处理',needs_capability:'新能力待验证',waiting_external:'等待图片结果',blocked:'存在阻塞',review:'待验收',completed:'已验收'};
 const label=s=>labels[s]||s;
 const issueLabels={authorization:'等待授权',unavailable:'等待能力',transient:'连接暂时中断',invalid_result:'结果待核验',unknown_outcome:'等待核对回执',budget:'本轮额度用完',missing_input:'待补资料'};
 const stepLabel=n=>(['needs_input','needs_capability','failed'].includes(n.status)&&n.handling?.label)||issueLabels[n.failureKind]||label(n.status);
 function researchProgress(n){
  const data=n?.investigation;
  if(!data)return null;
  if(n.capability==='research.compare'){
   const questions=(data.nextQuestions||[]).map(q=>q.query).filter(Boolean);
   if(data.phase==='followup')return {label:'正在补查比较依据',detail:questions.join('；')};
   if(data.phase==='complete'){
    const sources=new Set((data.observations||[]).map(o=>o.url||o.source).filter(Boolean));
    return {label:'已完成调查',detail:sources.size?'本次调查取得 '+sources.size+' 个来源。':'本次调查尚未取得可引用的来源。'};
   }
  }
  if(data.phase==='search'||data.phase==='assess')return {label:data.phase==='search'?'正在补查资料':'正在复核判断',detail:[data.query,data.why].filter(Boolean).join(' · ')};
  return null;
 }
 function needsResearchSources(g,n){
  return n?.capability==='analysis.reason'&&n.status==='needs_input'&&g.flow.nodes.some(step=>
   step.capability==='research.compare'&&step.status==='succeeded'&&!step.investigation?.observations?.length);
 }
 function nodeIssue(n){
  if(n.status==='failed'&&n.capability?.startsWith('analysis.')&&n.error==='输出额度耗尽，回复被截断')
   return '本次回复达到单次输出上限，未得到完整分析。点「从此步继续」可沿用已保存的资料重试这一步。';
  if(n.question&&n.error)return n.error;
  const missing=(n.missing||[]).filter(Boolean);
  if(missing.length)return missing.join('；');
  if(n.status==='needs_input'&&n.capability==='product.compare'&&/业务输入/.test(n.error||''))return '比较至少需要两个有来源的候选商品。请核对商品编号和报价。';
  return n.error||'';
 }
 const handoffNames={'1688':'1688',tmall:'天猫',bi:'边界 BI',dmp:'达摩盘',sycm:'生意参谋',chanmama:'蝉妈妈'};
 function handoffSite(g,n){
  if(missingResearchRoute(g,n))return '';
  const f=g.flow;
  const reportPlugin=state.agentBrowserStatus?.reportExtension&&['dmp','bi','sycm','chanmama'].includes(n.browserHandoff);
  const tmall=needsTmallBrowser(f.plan?.dispatch);
  if(n.browserHandoff==='tmall'&&skipSelectionTmall(f.plan?.dispatch))return '';
  const native=g.tmallBrowser==='chrome'&&tmall&&n.capability==='browser.investigate';
  if((!state.agentBrowser&&!reportPlugin&&!native)||!browserSessions||g.paused||g.stage==='completed'||g.stage==='review'||n.status!=='needs_input'||
   !n.runId||f.refreshNodes?.length||f.calls>=f.policy?.maxCalls||n.failureKind==='budget'||n.imageJobId||
   f.plan?.contract?.decision?.sources==='workspace')return '';
  if(n.browserHandoff)return Object.hasOwn(handoffNames,n.browserHandoff)||/^custom-[a-f0-9-]{36}$/.test(n.browserHandoff)?n.browserHandoff:'';
  if(n.capability==='browser.investigate'&&!f.model)return '';
  // Older blocked tasks have no retained page. The server can still open
  // the site's login screen and retry the original step on confirmation.
  if(n.capability==='sourcing.1688')return '1688';
  if(n.capability==='browser.investigate'&&tmall&&!f.plan.dispatch.siteId&&!f.plan.dispatch.reportIssue)return 'tmall';
  if(/^(image|copy)\./.test(n.capability)&&n.preparation?.candidate&&
     (n.detailDeadline||n.error?.includes('所选商品的参考图')))return '1688';
  return '';
 }
 function handoffButton(g,n){
  const site=handoffSite(g,n);
  if(recoverableReportStep(g,n)==='route')return '';
  if(site&&legacyMenuStop(n)&&interruptedReport(g,n))return '<button class="primary" data-flow-retry="'+esc(n.id)+'" data-goal="'+esc(g.id)+'">从此步继续</button>';
  return site?browserSessions.button(site,g,n):'';
 }
 function modelBlockReason(n){
  return n.failureKind==='model_connection'?n.error||'分析模型连接未就绪。':
   '分析模型域名校验失败，原任务未交给慕雅居选品负责人。';
 }
 const modelChecks='请在<a href="#ai-config/models">AI 基础能力配置</a>核对分析模型的接口地址和域名，保存后点「测试连接」。通过后回到本任务重新评估。';
 function modelReplan(g){
  return '<button type="button" class="primary" data-flow-replan="'+esc(g.id)+'" data-model-replan-version="'+esc(g.version)+'">重新评估分工与来源</button>';
 }
 function intervention(g,n){
  if(g.flow.plan?.outcomes&&n.handling){
   const h=n.handling,kept=g.flow.nodes.filter(x=>x.decision?.kind==='deliver'&&x.status==='succeeded').length;
   const note=h.next||h.note||'已保留本轮记录。';
   const retry=h.retryable&&!g.paused?'<button class="secondary" data-flow-retry="'+esc(n.id)+'" data-goal="'+esc(g.id)+'">'+(h.owner==='user'?'补充后继续':'服务恢复后继续')+'</button>':'';
   return '<small>'+esc(note)+'</small>'+retry+(kept?'<button class="text-button" data-tab="artifacts">查看已交付的 '+kept+' 项成果</button>':'');
  }
  if(selectionModelBlock(g,n))return '<small>'+modelChecks+'</small>'+modelReplan(g);
  if(missingResearchRoute(g,n))return '<small>原计划没有确定可用来源。总控将重新核对当前空间的岗位、技能和网站，保留历史成果。</small><button class="primary" data-flow-replan="'+esc(g.id)+'">重新评估分工与来源</button>';
  if(g.paused)return '<button class="primary" data-action="pause">恢复后续执行</button>';
  if(n.capability==='cdp.preview'&&n.status==='needs_input'&&!n.question)return cdp.panel(g,n);
  if(recoverableReportStep(g,n))return '<button class="primary" data-flow-retry="'+esc(n.id)+'" data-goal="'+esc(g.id)+'">重新取数并继续</button>';
  if(n.capability==='browser.investigate'&&/本轮浏览器调用预算已用完/.test(n.error))return '<small>本轮调用次数已用完，后续步骤需要预留次数。</small><button class="secondary" data-view="flows" data-flow-open-settings>查看总控执行设置</button><button class="secondary" data-flow-replan="'+esc(g.id)+'">重新规划</button>';
  if(g.flow.calls>=g.flow.policy?.maxCalls)return '<small>本轮调用次数已用完。</small><button class="secondary" data-flow-replan="'+esc(g.id)+'">重新规划</button>';
  const id=esc(n.id),goal=esc(g.id);
  const retry='<button class="secondary" data-flow-retry="'+id+'" data-goal="'+goal+'">从此步继续</button>';
  const empty=emptyStationRetry(g);
  if(empty?.report===n){
   const saved=[...empty.keep,empty.paused].map(s=>s.name+' '+n.reportSavedRows[s.name]+' 行').join('、');
   return '<button class="secondary" data-flow-retry-empty="'+id+'" data-goal="'+goal+'" data-run="'+esc(n.runId)+'" data-version="'+esc(String(g.version))+'">重查空站并继续</button>'+
    '<small>保留'+esc(saved)+'，重查'+esc(empty.gaps.map(s=>s.name).join('、'))+'后从生意参谋断点继续，可能增加模型用量。已接管浏览器时，请先在原页交还。</small>';
  }
  const gapRetry=selectionGapRetry(g);
  if(gapRetry?.failed===n){
   const saved=gapRetry.keep.map(s=>s.name+' '+gapRetry.report.reportSavedRows[s.name]+' 行').join('、');
   const gaps=gapRetry.gaps.map(s=>s.name).join('、');
   return retry+'<button class="primary" data-flow-retry-gaps="'+id+'" data-goal="'+goal+'" data-run="'+esc(n.runId)+'" data-report-run="'+esc(gapRetry.report.runId)+'" data-version="'+esc(String(g.version))+'">仅补查缺站并更新分析</button>'+
    '<small>从此步继续会直接重试分析。补查会保留'+esc(saved)+'，只访问'+esc(gaps)+'，再更新相关分析，可能增加模型用量。</small>';
  }
  if(n.error?.includes('绑定')&&g.flow?.plan?.dispatch?.employeeId)return '<button class="primary" data-flow-replan="'+goal+'">重新评估分工</button>';
  if(n.capability.startsWith('planning.')&&n.status==='needs_input')
   return '<button class="primary" data-tab="facts">核对我方产品资料</button>'+retry;
  const dispatch=g.flow?.plan?.dispatch;
  if(dispatch&&n.status==='needs_input'&&(!dispatch.mixedSourcing||n.capability==='browser.investigate'||dispatch.skills.some(s=>s.id===n.capability))){
   const browser=n.capability==='browser.investigate';
   const settings=browser?'<a class="text-button" href="#ai-config/connectors">管理浏览器连接</a>':'';
   if(browser&&(g.flow.plan.dispatch.reportIssue||g.flow.plan.dispatch.reportSites?.length)&&!n.browserHandoff){
    if(n.error?.includes('重新规划')||dispatch.fitTarget==='常用网站'&&dispatch.reportIssue)return '<button class="primary" data-flow-replan="'+goal+'">重新规划</button>'+settings;
    if(dispatch.muyajuProcess&&!state.agentBrowser&&dispatch.reportIssue?.includes('启动'))return settings;
    if(dispatch.reportIssue||dispatch.fitTarget==='常用网站')return retry+settings;
   }
   if(browser&&needsTmallBrowser(dispatch)){
    const action=!g.flow.model&&state.flows?.modelReady?'<button class="primary" data-flow-replan="'+goal+'">使用已连接模型重新规划</button>':
     !g.flow.model?'<a class="text-button" href="#ai-config/models">查看模型配置</a>':retry;
    return action+'<button class="text-button" data-tab="facts">补充评论表</button><a class="text-button" href="#ai-config/connectors">管理浏览器连接</a>';
   }
   const model=!g.flow.model?'<a class="text-button" href="#ai-config/models">连接分析模型</a><button class="secondary" data-flow-replan="'+goal+'">重新规划</button>':retry;
   return '<button class="primary" data-tab="facts">'+(g.flow.plan.dispatch.consumer?'补充评论表':'补充分析资料')+'</button>'+settings+model;
  }
  if(n.capability==='audience.select'||n.capability==='audience.contact'){
   const select=n.capability==='audience.select';
   const firstImport=select&&!n.question;
   const upload='<button class="'+(firstImport?'primary':'secondary')+'" data-crm-import="'+goal+'">'+(firstImport?'导入 CRM 标签表':'更新 CRM 标签表')+'</button>';
   if(n.question)return '<button class="primary" data-tab="discussion" data-task-destination="reply">回复筛选条件</button>'+upload;
   const files='<button class="'+(select?'text-button':'primary')+'" data-tab="artifacts">查看已有交付物</button>';
   return select?upload+files:files+upload;
  }
  if(n.question)return '<button class="primary" data-tab="discussion" data-task-destination="reply">回复问题</button>';
  if(n.status==='needs_input'&&n.capability==='product.compare')return '<button class="primary" data-offer-input="'+id+'" data-goal="'+goal+'">读取或补入候选报价</button><button class="text-button" data-view="ai-config/sources">管理供应商来源</button>'+retry;
  if(n.status==='needs_capability')return '<button class="secondary" data-flow-replan="'+goal+'">换一种方法重新规划</button>';
  if(n.capability==='sourcing.1688')return n.status==='failed'||state.agentBrowser?retry:'';
  if(n.imageJobId)return `<button class="primary" data-flow-retry="${id}" data-goal="${goal}" data-previous-image="${esc(n.imageJobId)}">从生图步骤继续</button><button class="text-button" data-view="ai-config/models">查看图片模型</button>`;
  if(state.agentBrowser&&(n.detailDeadline||n.error?.includes('所选商品的参考图'))){
   return retry+(n.capability.startsWith('image.')?'<button class="text-button" data-product-upload="'+goal+'">使用我自己的底图</button>':'');
  }
  if(n.detailDeadline&&n.error?.includes('正在读取所选商品'))return '<small>工作台正在收集属性，完成后会继续。</small>';
  if(n.error?.includes('所选商品的参考图'))return '<small role="status">'+esc(pickBrowser.photoStatus(g,n)||'正在尝试获取白底图或商品图，取到后会继续生图。')+'</small><button class="secondary" data-flow-retry="'+id+'" data-goal="'+goal+'">立即重新取图</button><button class="text-button" data-product-upload="'+goal+'">使用我自己的底图</button>';
  if(needsResearchSources(g,n))return '<button class="primary" data-view="knowledge">补充比较资料</button>'+retry;
  if(n.capability==='analysis.reason'&&!g.flow.model&&!g.flow.nodes.some(step=>step.capability==='research.compare'&&step.status==='succeeded')){
   if(state.flows?.modelReady)return retry;
   return '<button class="primary" data-view="flows" data-flow-open-settings>选择分析模型</button><small>选择后回到这里，可继续当前步骤。</small>';
  }
  if(n.capability==='market.offers')return '<button class="primary" data-view="ai-config/market" data-market-method="browser">在浏览器中处理</button><button class="text-button" data-view="ai-config/market" data-market-method="api">管理授权接口</button>'+retry;
  const images=n.capability.startsWith('image.')&&/服务|模型/.test(n.error||'');
  return (images?`<button class="primary" data-view="ai-config/models${state.images?.models?.length?'':'/new/image'}">${state.images?.models?.length?'查看图片模型':'添加图片模型'}</button>`:'<button class="secondary" data-tab="facts">查看与补充资料</button>')+retry;
 }
 function investigationDetails(goal){
  const session=goal.flow.exploration;
  if(!session || session.goalVersion!==goal.version) return '';
  const {method,trials=[],revisions=[],candidates=[]}=session;
  if(!method && !trials.length) return '';

  const titles=new Map(candidates.map(item=>[item.id,item.title]));
  const sources=new Map([['user','用户要求'],['hypothesis','待验证假设'],...titles]);
  const criteria=method?.criteria||[];
  const conditions=criteria.map(item=>{
   const source=sources.get(item.source);
   return `<li><strong>${esc(item.question)}</strong>${item.test?`<p>${esc(item.test)}</p>`:''}${source?`<small>依据 · ${esc(source)}</small>`:''}</li>`;
  }).join('');
  const referenced=new Set(criteria.map(item=>item.source));
  const otherSources=(method?.sourceIds||[]).filter(id=>!referenced.has(id)&&titles.has(id)).map(id=>esc(titles.get(id)));
  const runLink=(runId,text)=>runId?`<button type="button" class="text-button" data-run="${esc(runId)}">${text}</button>`:'';
  const edits=revisions.map(change=>{
   const basis=trials.find(trial=>trial.feedback?.feedbackId===change.feedbackId);
   return `<li><strong>第 ${esc(String(change.to))} 版</strong> · ${esc(change.reason)} ${runLink(basis?.runId,'查看修订依据')}</li>`;
  }).join('');
  const entries=trials.map(trial=>{
   const historical=revisions.find(change=>change.from===trial.revision)?.priorMethod;
   const operations=trial.revision===session.methodRevision?session.compiled?.operations:historical?.operations;
   const operation=operations?.find(row=>row.id===trial.nodeId);
   const name=operation?.objective||state.flows?.capabilities?.find(row=>row.id===trial.capability)?.name||'取证';
   const reason=trial.feedback?.reason;
   return `<li>${esc(name)}${reason?`<p>${esc(reason)}</p>`:''} ${runLink(trial.runId,'查看取证记录')}</li>`;
  }).join('');
  return `<details class="flow-policy" ${disclosure(goal.id+'/'+goal.version+'/trials')}><summary>调查方法与取证记录${trials.length?' · '+trials.length+' 次':''}</summary>
   ${method?.name?`<p>${esc(method.name)}</p>`:''}
   ${conditions?`<h4>判断标准</h4><ul>${conditions}</ul>`:''}
   ${otherSources.length?`<p>参考方法 · ${otherSources.join('、')}</p>`:''}
   ${edits?`<h4>修订依据</h4><ol>${edits}</ol>`:''}
   ${entries?`<h4>取证记录</h4><ol>${entries}</ol>`:''}</details>`;
 }
 function panel(g){
  const f=g.flow,nodes=f.nodes;
  const done=nodes.filter(n=>n.status==='succeeded').length;
  const blocked=nodes.filter(n=>['failed','needs_input','needs_capability'].includes(n.status));
  const active=nodes.filter(n=>['running','waiting_external'].includes(n.status));
  const pick=nodes.find(n=>n.capability==='sourcing.1688');
  const status=g.paused?'已暂停':g.runtimeAttention?(g.runtimeAttention.state==='reviewing'?'复核中':'待核对'):blocked.length?(hasPartialFlowDelivery(g)?'部分完成 · ':'')+blocked.length+' 步待处理':
   g.stage==='review'&&f.supervision?.verdict?.state==='partial'?'待补证':label(f.status);
  const pause='<button class="secondary" data-action="pause">暂停后续执行</button>';
  const card=(title,body='',actions='')=>`<section class="flow-current" data-current-task-action tabindex="-1"><h3>${esc(title)}</h3>${body?`<p>${esc(body)}</p>`:''}${actions?`<div class="action-buttons">${actions}</div>`:''}</section>`;
  const investigation=f.exploration;
  const phaseTitle={retrieving:'正在查找适用的方法和案例',composing:'正在规划调查方法',
   piloting:'正在取证',reviewing:'正在核对调查结果',revising:'正在根据证据调整调查方法'}[investigation?.phase];
  let current,lead='';
  if(g.paused){
   current=card('后续执行已暂停','恢复后会从当前进度继续。','<button class="primary" data-action="pause">恢复执行</button>');
  }else if(f.status==='awaiting_context'){
   current=card('补充任务信息',f.question,'<button class="primary" data-tab="discussion" data-task-destination="reply">回复问题</button>');
  }else if(f.status==='planning_failed'){
   current=f.planningHold?card('等待核对规划回执',f.error,''):card('规划未完成',f.error,`<button class="primary" data-flow-retry data-goal="${esc(g.id)}">重试规划</button><button class="text-button" data-view="flows" data-flow-open-settings>查看总控设置</button>`);
  }else if(phaseTitle){
   current=card(phaseTitle,investigation.method?.name,pause);
  }else if(blocked.length){
   current=blocked.map((n,i)=>{
    const location=`data-flow-intervention="${esc(n.id)}" tabindex="-1" ${i===0?'data-current-task-action':''}`;
    const manual=handoffButton(g,n);
    if(!missingResearchRoute(g,n)&&n===pick&&n.status==='needs_input'&&pickBrowser.hasQuery(g)&&!(f.calls>=f.policy?.maxCalls)){
     return `<div ${location}>${pickBrowser.panel(g,manual)}</div>`;
    }
    const actions=manual+intervention(g,n)||'<button class="primary" data-tab="discussion">在讨论中补充商品信息</button>';
    const selection=n.capability==='browser.investigate'&&f.plan?.dispatch?.muyajuProcess;
    const tmall=n.capability==='browser.investigate'&&needsTmallBrowser(f.plan?.dispatch)&&!f.plan.dispatch.reportIssue;
    const modelBlock=selectionModelBlock(g,n);
    const startup=!modelBlock&&!state.agentBrowser&&!(tmall&&g.tmallBrowser==='chrome')&&(selection&&!f.plan.dispatch.siteId?browserSessions?.bootPanel?.():tmall&&tmallBrowser?.card(true));
    const issue=modelBlock?modelBlockReason(modelBlock):tmall&&!f.model&&state.flows?.modelReady?'本轮规划时尚未连接模型。现在可以使用当前空间的模型重新判断分工，保留原任务记录。':
      manual&&g.tmallBrowser!=='chrome'&&/扩展|Chrome|登记天猫/.test(nodeIssue(n))?'工作台浏览器已启用。可以在这里登录后继续，也可直接重试。':nodeIssue(n);
    return `<section class="flow-attention" ${location}><span class="flow-kicker">${esc(n.handling?.label||"待处理")} · 第 ${nodes.indexOf(n)+1} 步</span><h3>${esc(n.title)}</h3><p>${esc(issue)}</p><div class="action-buttons">${actions}</div>${startup||''}</section>`;
   }).join('');
  }else if(g.runtimeAttention){
   current=card(g.runtimeAttention.state==='reviewing'?'独立复核中':'本轮判断仍有待核对事项',g.runtimeAttention.reason,
    '<button class="primary" data-runtime-goal="'+esc(g.id)+'">查看依据与分歧</button><button class="text-button" data-tab="artifacts">查看现有交付</button>');
  }else if(g.stage==='review'||g.stage==='completed'){
   const delivered=g.artifacts.filter(a=>a.version===g.version&&a.status!=='superseded').length;
   const files='<button class="secondary" data-tab="artifacts">查看交付物</button>';
   const receipt=nodes.find(n=>n.capability==='cdp.preview'&&n.status==='succeeded')?.cdpReceipt;
   const summary=receipt?`${receipt.connectionName} 预览人数为 ${receipt.count} 人。${receipt.dataUpdatedAt?'数据更新于 '+receipt.dataUpdatedAt+'。':'页面未提供数据更新时间。'}`:'';
   const independent=f.supervision?.verdict;
   lead=selectionLead(g,esc,true,selectionExport(g));
   current=lead||(g.stage==='review'&&independent?.state==='partial'?
    card('阶段报告待补证',independent.issues.join('。'),files+'<button class="text-button" data-tab="discussion">在讨论中补充资料</button>'):
    g.stage==='review'?card('交付物待验收',summary||`本轮共有 ${delivered} 份交付物，可逐项核对后确认。`,'<button class="primary" data-tab="artifacts">逐份验收文件</button><button class="text-button" data-tab="review">查看整体验收</button>'):card('任务已验收',summary,files));
  }else{
   const next=active.length?active:nodes.filter(n=>n.status==='pending'&&n.dependsOn.every(id=>nodes.some(parent=>parent.id===id&&parent.status==='succeeded')));
   const researching=next.length===1&&researchProgress(next[0]);
   const title=researching?.label||(!nodes.length?'正在规划执行步骤':active.length?'正在执行':'等待调度');
   current=card(title,researching?.detail||next.map(n=>n.title).join('、'),pause);
  }
  const deliberation=f.plan?.deliberation;
  const openDecision=deliberation?.version===1&&deliberation.mode==='open';
  const adaptive=openDecision&&deliberation.adaptive===true;
  const review=adaptive&&currentDecisionReview(g);
  const observation=review&&nodes.find(n=>n.id===review.basisNodeId);
  let latestDecision='';
  if(observation&&review.reason){
   const direction=deliberation.options?.find(option=>option.id===review.directionId);
   const next=nodes.find(n=>n.id===review.nextNodeId);
   const adjustment=direction?.label||next?.title;
   latestDecision=`<section class="flow-current"><h3>查证后的判断</h3><p>${esc(review.reason)}</p>${adjustment?`<small>执行方向 · ${esc(adjustment)}</small>`:''}<div><button type="button" class="text-button" data-run="${esc(observation.runId)}">查看「${esc(observation.title)}」的运行记录</button></div></section>`;
  }
  const options=adaptive?(deliberation.options||[]):[];
  const assumptions=openDecision?(deliberation.unknowns||[]):[];
  const directions=options.length?`<h4>待验证方向</h4><ul>${options.map(option=>`<li><strong>${esc(option.label)}</strong> · ${esc(option.rationale)}<br><small>核对方法 · ${esc(option.test)}</small></li>`).join('')}</ul>`:'';
  const unknowns=assumptions.length?`<p><strong>待核实</strong> · ${assumptions.map(esc).join('；')}</p>`:'';
  const decisionDetails=adaptive?[
   ['本轮目标',deliberation.objective],
   ['执行约束',(deliberation.constraints||[]).join('、')],
   ['完成条件',deliberation.completion]
  ].filter(([,value])=>value).map(([label,value])=>`<p><strong>${label}</strong> · ${esc(value)}</p>`).join(''):
   openDecision&&!investigation?`<p>${f.model?'本轮采用基础任务流，规划结果未提供可执行的备选方向。':'本轮采用基础任务流。可在总控设置中选择规划模型以启用动态判断。'}</p>`:'';
  const trials=investigationDetails(g);
  const analysis=analysisStatus(g,state.flows?.supervisorVersion);
  const policySummary=[
   f.status==='planning_failed'?'规划未完成':f.plan?.planner==='model'?'模型参与规划':'工作台规划',
   Number.isInteger(f.calls)?'执行预算已计 '+f.calls+' 次':'',
   f.policy?.watchReportProgress?'按数据进展监控，调用、点击和滚动不设固定次数':
    Number.isInteger(f.policy?.maxCalls)?'本轮上限 '+f.policy.maxCalls+' 次':'',
   Number.isInteger(f.policy?.parallel)?'并行上限 '+f.policy.parallel:'',
   f.modelCalls?.length?'模型 '+analysis.count:''
  ].filter(Boolean).join(' · ');
  const dispatch=f.plan?.dispatch;
  const steps=nodes.map((n,i)=>{
   const waiting=n.dependsOn.map(id=>nodes.find(x=>x.id===id)).filter(x=>x&&x.status!=='succeeded');
   const research=researchProgress(n);
   const assignment=n.assignment;
   const owner=assignment?'<p>'+esc(assignment.employeeName)+(dispatch?'':' · '+esc(assignment.reason))+'</p>':'';
   const sourcePlan=n.capability==='cdp.preview'?cdp.evidence(g,n):n.readFallbacks?.length?`<p>首选来源 · ${esc(n.readUrl)}</p><p>不可用时依次读取 · ${n.readFallbacks.map(url=>esc(url)).join('、')}</p>`:'';
   const actions=adaptive?(deliberation.actions||[]).filter(action=>action.nodeId===n.id&&action.capability===n.capability):[];
   const purposes=actions.map(action=>`<p><strong>${esc(action.purpose)}</strong>${action.query?' · '+esc(action.query):''}</p>`).join('');
   const stateLabel=research&&['pending','running'].includes(n.status)?research.label:n.status==='pending'&&!waiting.length?'等待调度':stepLabel(n);
   return `<li class="flow-node" data-flow-node="${esc(n.id)}" data-status="${esc(n.status)}" tabindex="-1"><span class="step-mark" aria-hidden="true">${n.status==='succeeded'?'✓':i+1}</span><div class="step-body"><details ${disclosure(g.id+'/'+g.version+'/step/'+n.id)}><summary aria-label="${esc(n.title)} · ${esc(stateLabel)} · 执行详情"><strong>${esc(n.title)}</strong>${badge(stateLabel,active.includes(n))}</summary>${waiting.length?`<p>等待「${waiting.map(x=>esc(x.title)).join('、')}」完成</p>`:''}${owner}${purposes}${sourcePlan}${research?.detail?`<p>${esc(research.detail)}</p>`:''}<p>${esc(n.objective)} · ${esc(n.acceptance)}</p><small>${esc(state.flows?.capabilities.find(c=>c.id===n.capability)?.name||n.capability)} · 已执行 ${n.attempts||0} 次</small>${n.runId?`<button class="text-button" data-run="${esc(n.runId)}">查看本步运行记录</button>`:''}${n.capabilityProposal?`<p>${esc(n.capabilityProposal.description)}</p><pre>${esc(n.capabilityProposal.implementation)}</pre><p>验证要求：${esc(n.capabilityProposal.tests)}</p>`:''}</details></div></li>`;
  }).join('');
  return `<section class="flow-panel" aria-label="任务流执行"><header class="flow-overview"><h2>${esc(f.plan?.name||'任务执行')}</h2>${badge(status,true)}</header>
   ${current}
   ${dispatch?.muyajuProcess?stageButton(g,true):''}
   ${dispatch?.muyajuProcess&&evidenceCount(g)?'<details class="flow-policy" '+disclosure(g.id+'/'+g.version+'/tasks/evidence')+'><summary>核对取证记录</summary>'+evidencePanel(g,esc,disclosure)+'</details>':''}
   ${dispatch?selectionProcess(g,dispatchSummary(g),'tasks',lead):''}
   ${latestDecision}
   ${trials}
   ${nodes.length?`<div class="task-steps-heading"><h3 class="flow-step-heading">执行步骤</h3><small>${done} / ${nodes.length} 步完成</small><progress value="${done}" max="${nodes.length}" aria-label="已完成步骤"></progress></div><ol class="execution-steps">${steps}</ol>`:''}
   ${pick?.status==='succeeded'?pickBrowser.panel(g):''}
   <details class="flow-policy" ${disclosure(g.id+'/'+g.version+'/policy')}><summary>规划依据与执行设置</summary><p>${esc(f.plan?.rationale||(f.status==='planning_failed'?analysis.reason:'正在选择任务路径。'))}</p>${decisionDetails}${unknowns}${directions}${(f.plan?.corrections?.length||0)>0?`<p>总控已校正计划</p><ul>${f.plan.corrections.map(note=>`<li>${esc(note)}</li>`).join('')}</ul>`:''}<small>${esc(policySummary)}</small>
   <div class="action-buttons">${g.stage==='completed'?`<button class="secondary" data-flow-save="${esc(g.id)}">保存为可复用任务流</button>`:`<button class="secondary" data-flow-replan="${esc(g.id)}" ${g.paused||f.status==='planning_running'?'disabled':''}>重新规划</button>${!g.paused&&(blocked.length||['review','planning_failed','awaiting_context'].includes(f.status))?pause:''}`}<button class="text-button" data-view="flows" data-flow-open-settings>总控设置</button></div></details></section>`;
 }
 function enterOffers(g,nodeId){
  const dialog=document.createElement('dialog');
  dialog.setAttribute('aria-label','比较候选报价');
  const row=(i,c={})=>`<fieldset class="offer-fields"><legend>候选商品 ${i+1}</legend><label>商品名称或编号<input name="sku" required maxlength="160" value="${esc(c.sku||'')}"></label><label>报价（元）<input name="price" type="number" min="0.01" step="0.01" required value="${esc(String(c.price||''))}"></label><label>来源链接或报价单名称<input name="source" maxlength="1000" required value="${esc(c.source||'')}"></label><button type="button" class="text-button" data-remove-quote>移除</button></fieldset>`;
  dialog.innerHTML=`<form><div class="dialog-head"><h2>比较候选报价</h2><button type="button" class="icon-btn" aria-label="关闭">×</button></div><p>自动读取同一窗口里已打开商品的名称、单价和来源。保留本次要比较的商品后即可继续。</p><button type="button" class="secondary" data-read-quotes>从浏览器读取</button><div data-quote-rows>${row(0)+row(1)}</div><button type="button" class="text-button" data-add-quote>添加候选</button><p class="form-error" role="alert"></p><button class="primary" type="submit">保存并继续比较</button></form>`;
  const rows=dialog.querySelector('[data-quote-rows]'),error=dialog.querySelector('[role=alert]');
  dialog.querySelector('[data-add-quote]').onclick=()=>{if(rows.children.length<50)rows.insertAdjacentHTML('beforeend',row(rows.children.length));};
  rows.onclick=e=>{if(e.target.closest('[data-remove-quote]'))e.target.closest('fieldset').remove();};
  dialog.querySelector('[data-read-quotes]').onclick=async e=>{
   const button=e.currentTarget;button.disabled=true;error.textContent='';
   try{
    const quotes=await readQuotes(),existing=new Set([...rows.querySelectorAll('[name=source]')].map(el=>el.value));
    for(const quote of quotes){
     if(existing.has(quote.source))continue;
     const empty=[...rows.children].find(f=>[...f.querySelectorAll('input')].every(el=>!el.value));
     if(empty){for(const el of empty.querySelectorAll('input'))el.value=quote[el.name];}
     else if(rows.children.length<50)rows.insertAdjacentHTML('beforeend',row(rows.children.length,quote));
    }
   }catch(err){error.textContent=err.message;}finally{button.disabled=false;}
  };
  document.body.append(dialog);dialog.onclose=()=>dialog.remove();dialog.querySelector('.icon-btn').onclick=()=>dialog.close();
  dialog.querySelector('form').onsubmit=async e=>{
   e.preventDefault();const b=e.submitter;b.disabled=true;
   try{const candidates=[...dialog.querySelectorAll('fieldset')].map(row=>({sku:row.querySelector('[name=sku]').value,source:row.querySelector('[name=source]').value,price:row.querySelector('[name=price]').valueAsNumber}));
    if(candidates.length<2)throw Error('至少保留两件不同商品才能比较');
    await act('supplyOffers',{nodeId,candidates,expectedVersion:g.version},g.id);dialog.close();toast('报价已保存，任务将继续比较');
   }catch(error){dialog.querySelector('.form-error').textContent=error.message;}finally{b.disabled=false;}
  };dialog.showModal();
 }
 document.addEventListener('click',e=>{const b=e.target.closest('[data-offer-input]');if(b)enterOffers(state.goals.find(g=>g.id===b.dataset.goal),b.dataset.offerInput);});
 function openAudienceImport(goal){
  const dialog=document.createElement('dialog');
  dialog.setAttribute('aria-labelledby','crm-import-title');
  dialog.innerHTML=`<form><div class="dialog-head"><h2 id="crm-import-title">导入 CRM 标签表</h2><button type="button" class="icon-btn" aria-label="关闭">×</button></div>
   <p>从 CRM 导出脱敏编号、标签和可触达状态。文件在浏览器中解析，保存后从客户筛选步骤继续。</p>
   <label>CSV 文件<input type="file" name="file" accept=".csv,text/csv" aria-describedby="crm-columns" required></label>
   <p id="crm-columns" class="field-hint">UTF-8 编码。必填列为「脱敏编号、标签」，多个标签用竖线 | 分隔。「可触达」可填是、否，或留空。</p>
   <details><summary>查看 CSV 格式</summary><pre>脱敏编号,标签,可触达
C001,年轻|女性|白领,是</pre><small>英文列名也可使用 id、tags、contactable。</small></details>
   <label>资料来源<input name="source" required maxlength="120" placeholder="例如：11 月会员标签报表"></label>
   <p class="form-error" role="alert"></p><button type="submit" class="primary">保存并继续筛选</button></form>`;
  const form=dialog.querySelector('form'),error=form.querySelector('[role=alert]');
  const fileInput=form.elements.file,source=form.elements.source;
  fileInput.onchange=()=>{error.textContent='';if(!source.value.trim())source.value=fileInput.files[0]?.name.replace(/\.csv$/i,'').slice(0,120)||'';};
  form.onsubmit=async event=>{
   event.preventDefault();
   const button=event.submitter;
   if(button.disabled)return;
   button.disabled=true;error.textContent='';
   try{
    const file=fileInput.files[0];
    if(!file||file.size>400000)throw new Error('请选择小于 400 KB 的 UTF-8 CSV 文件。');
    const text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
    const records=readAudienceRecords(text);
    await act('inputs',{data:{crmAudience:{source:source.value.trim(),records}},expectedVersion:goal.version},goal.id);
    dialog.close();toast('已导入 '+records.length+' 条客户标签');await refresh();
   }catch(issue){error.textContent=issue instanceof TypeError&&/encod/i.test(issue.message)?'文件编码有误，请另存为 UTF-8 CSV。':issue.message;}
   finally{button.disabled=false;}
  };
  dialog.querySelector('.icon-btn').onclick=()=>dialog.close();
  document.body.append(dialog);dialog.onclose=()=>dialog.remove();dialog.showModal();
 }
 document.addEventListener('click',event=>{
  const button=event.target.closest('[data-crm-import]');
  if(!button)return;
  const goal=state.goals.find(item=>item.id===button.dataset.crmImport);
  if(goal)openAudienceImport(goal);
 });
 const builtinIds=new Set(['product-planning','analysis','compare','content','images']);
 const isBuiltin=template=>template.builtin===true||template.readOnly===true||builtinIds.has(template.id);
 const catalogScopes={all:'全部任务流',builtin:'内置任务流',workspace:'工作空间'};
 let catalogScope='all',catalogQuery='',settingsOpen=false;
 const flowSource=template=>isBuiltin(template)?'内置任务流':template.sourceGoal?'来自已验收任务':'自建任务流';
 function filteredTemplates(){
  const query=catalogQuery.trim().toLowerCase();
  return (state.flows?.templates||[]).filter(template=>{
   if(catalogScope!=='all'&&(catalogScope==='builtin')!==isBuiltin(template))return false;
   return [template.name,template.description,template.rationale,flowSource(template),
    ...template.nodes.map(node=>node.title)].some(value=>String(value||'').toLowerCase().includes(query));
  });
 }
 const detailRoute=id=>'flows/template/'+encodeURIComponent(id);
 const editRoute=template=>detailRoute(template.id)+(isBuiltin(template)?'/copy':'/edit');
 function templateRows(templates){
  return templates.map(template=>{
   const id=esc(template.id);
   return `<tr><td><div class="flow-directory-name"><span class="flow-directory-symbol" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="m3 8 9-5 9 5-9 5-9-5Zm0 4 9 5 9-5M3 16l9 5 9-5"/></svg></span><div><a class="flow-name-link" href="#${detailRoute(template.id)}" data-flow-template-detail="${id}" aria-label="查看${esc(template.name)}的步骤">${esc(template.name)}</a><small>${esc(template.description||template.rationale||'')}</small></div></div></td>
    <td>${flowSource(template)}</td><td>${template.nodes.length} 个步骤</td>
    <td><div class="flow-template-actions"><button type="button" class="text-button" data-flow-template="${id}">使用</button><a class="text-button" href="#${editRoute(template)}" data-flow-template-edit="${id}">${isBuiltin(template)?'复制并编辑':'编辑'}</a>${!isBuiltin(template)?state.recordsUI?.remove('flows/templates',template)||'':''}</div></td></tr>`;
  }).join('')||`<tr><td colspan="4" class="emp-empty">${catalogQuery?'没有匹配的任务流，请调整搜索内容。':catalogScope==='workspace'?'工作空间还没有任务流，可新建任务流，或从已验收任务中保存。':'暂无任务流。'}</td></tr>`;
 }
 function page(){
  const d=state.flows;if(!d)return '<p role="status">正在加载任务流…</p>';
  if(state.flowPage){
   const template=d.templates?.find(item=>item.id===state.flowTemplateId);
   if(state.flowPage!=='new'&&!template)return flowHeading('找不到这条任务流','请返回任务流列表，查看当前工作空间的记录。')+backLink('flows','返回任务流');
   if(state.flowPage==='detail')return templateDetail(template);
   const title=state.flowPage==='new'?'新建任务流':state.flowPage==='copy'||isBuiltin(template)?'复制任务流':'编辑任务流';
   return flowHeading(title,'定义可复用的工作步骤和交付要求。')+`<div class="flow-edit-page">${backLink(template?detailRoute(template.id):'flows',template?'返回任务流详情':'返回任务流')}<div id="flow-editor-slot"></div></div>`;
  }
  const c=d.settings,templates=filteredTemplates();
  const reviewers=(state.workforce?.models||[]).filter(m=>m.enabled!==false&&m.credentialConfigured&&
   m.lastTest?.status==='succeeded'&&m.lastTest.revision===m.revision&&!/^gpt-image-/i.test(m.model));
  const disconnected=c.reviewModelId&&!reviewers.some(m=>m.id===c.reviewModelId);
  const reviewOptions=reviewers.map(m=>'<option value="'+esc(m.id)+'" '+(m.id===c.reviewModelId?'selected':'')+'>'+esc(m.name+' · '+m.model)+'</option>').join('');
  const oversight='<label>独立复核模型<select name="reviewModelId"><option value="">跟随分析模型 · 单独复核</option>'+
   (disconnected?'<option value="'+esc(c.reviewModelId)+'" selected>原复核模型待连接测试</option>':'')+reviewOptions+'</select></label>'+
   '<p class="field-hint">选品研究会单独核对原始引文和员工异议。可指定另一个已测试的模型。指定模型不可用时保留阶段结论。</p>'+
   '<label class="confirm-check"><input type="checkbox" name="autoPublish" '+(c.autoPublish!==false?'checked':'')+'>允许通过复核的只读分析技能和岗位在本空间自动上架</label>'+
   '<p class="field-hint">先查已有能力。新能力需通过缺字段和反例复测，并在不同任务、不同样本中证明有用。关闭后只在任务内试用。</p>';
  return `<header class="page-heading flow-page-heading"><div><h1>任务流</h1><p>保存可复用的执行方法，由总控根据任务目标选择和调整。</p></div></header>
   <div class="config-sections flow-directory"><nav class="config-section-nav" aria-label="任务流范围">${Object.entries(catalogScopes).map(([key,name])=>`<button type="button" data-flow-scope="${key}" aria-pressed="${catalogScope===key}">${name}</button>`).join('')}</nav>
   <section class="panel flow-template-table"><div class="section-title"><h2>任务流列表</h2><span id="flow-catalog-count" aria-live="polite">${templates.length} 项</span><div class="flow-directory-tools">
    <label class="library-query"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="10" cy="10" r="6.5"/><path d="m15 15 5 5"/></svg><input type="search" id="flow-catalog-search" aria-label="搜索任务流名称或内容" placeholder="搜索名称或内容" value="${esc(catalogQuery)}"></label>
    ${state.recordsUI?.bin()||''}<a class="primary" href="#flows/new" data-flow-template-create>＋ 新建任务流</a></div></div>
    <div class="flow-table-scroll" role="region" aria-label="任务流目录" tabindex="0"><table><thead><tr><th scope="col">任务流</th><th scope="col">来源</th><th scope="col">步骤</th><th scope="col">操作</th></tr></thead><tbody>${templateRows(templates)}</tbody></table></div></section>
   <details id="flow-directory-settings" ${settingsOpen?'open':''}><summary>总控执行设置</summary><section class="panel"><div class="section-title"><h2>执行设置</h2><button type="button" class="runtime-trigger" data-runtime-settings>模型路由与岗位指引</button>${badge(d.modelReady?'模型可用':'基础组合')}</div><form id="flow-settings-form"><label>规划与分析模型<select name="modelId"><option value="@auto" ${d.analysisRoute?.source==='auto'?'selected':''}>自动 · 按任务和步骤分工</option><option value="" ${d.analysisRoute?.source==='rules'?'selected':''}>基础组合 · 不调用规划模型</option>${(state.workforce?.models||[]).map(m=>`<option value="${esc(m.id)}" ${m.id===c.modelId?'selected':''}>${esc(m.name)}${m.enabled!==false&&m.credentialConfigured&&m.lastTest?.status==='succeeded'&&m.lastTest.revision===m.revision?'':' · 待连接测试'}</option>`).join('')}</select></label><p class="field-hint">${esc(d.analysisRoute?.model?'当前分析模型为 '+d.analysisRoute.model:'当前使用基础组合。'+(d.analysisRoute?.reason||''))}。自动模式按规划、写作、提取和看图分工。只使用当前版本测试通过的对话模型。图片步骤按成品、精修或创意试稿选择图片模型。</p>${oversight}<div class="data-fields"><label>同时执行的步骤数上限<input name="parallel" type="number" min="1" max="4" value="${c.parallel}" required></label><label>单条计划的步骤上限<input name="maxNodes" type="number" min="2" max="16" value="${c.maxNodes}" required></label><label>常规任务每轮执行预算（次）<input name="maxCalls" type="number" min="4" max="40" value="${c.maxCalls}" required></label></div>
   <p class="field-hint">每启动一个步骤计 1 次，部分规划、复核和浏览决策也会计数。总控会为后续步骤预留次数。模型请求数单独记录。新预算从下次规划起生效。</p>
   <label class="confirm-check"><input type="checkbox" name="monitorReports" ${(c.monitorReports??(c.revision===1&&c.maxCalls===24))?'checked':''}>按数据进展监控报表取数</label>
   <p class="field-hint">使用支持监控的 Chrome 插件读取已授权的达摩盘、生意参谋或边界 BI 报表时，本轮按证据缺口、新增数据和表尾判断何时停止，调用、点击和滚动不设固定次数。单独读取天猫评价等常规任务仍受执行预算限制。模型调用仍会计费。</p><p class="form-error" id="flow-settings-error" role="alert"></p><button class="primary" type="submit">保存总控设置</button></form>
    <p class="field-hint">新能力设计可保留为待验证方案。真实店铺操作需要单独授权。</p></section></details></div>`;
 }
 document.addEventListener('input',event=>{
  if(event.target.id!=='flow-catalog-search')return;
  catalogQuery=event.target.value;
  const templates=filteredTemplates();
  document.getElementById('flow-catalog-count').textContent=templates.length+' 项';
  document.querySelector('.flow-template-table tbody').innerHTML=templateRows(templates);
 });
 document.addEventListener('click',event=>{
  const scope=event.target.closest('[data-flow-scope]')?.dataset.flowScope;
  if(scope&&Object.hasOwn(catalogScopes,scope)){
   catalogScope=scope;render(true);document.querySelector(`[data-flow-scope="${scope}"]`)?.focus({preventScroll:true});
  }
  if(event.target.closest('[data-flow-open-settings]')){
   settingsOpen=true;
   requestAnimationFrame(()=>document.querySelector('#flow-directory-settings summary')?.focus());
  }
 },true);
 document.addEventListener('toggle',event=>{
  if(event.target.id==='flow-directory-settings'&&event.target.isConnected)settingsOpen=event.target.open;
 },true);
 function flowHeading(title,description){
  return `<header class="page-heading flow-page-heading"><div><h1>${esc(title)}</h1><p>${esc(description)}</p></div></header>`;
 }
 const backLink=(route,name)=>`<a class="flow-back" href="#${route}"><span aria-hidden="true">←</span> ${name}</a>`;
 function templateDetail(template){
  const nodes=template.nodes,ability=id=>state.flows.capabilities.find(item=>item.id===id)?.name||id;
  const acceptance=nodes.find(node=>node.capability==='result.compile')?.acceptance;
  const steps=nodes.map((node,index)=>`<li><span class="flow-step-index">${index+1}</span><div><h3>${esc(node.title)}</h3><p>${esc(node.objective)}</p><small>验收要求 · ${esc(node.acceptance)}</small><small>执行能力 · ${esc(ability(node.capability))}</small>${node.dependsOn?.length?`<small>前置步骤 · ${node.dependsOn.map(id=>esc(nodes.find(item=>item.id===id)?.title||id)).join('、')}</small>`:''}</div></li>`).join('');
  return flowHeading(template.name,'查看任务流的输入、步骤与交付要求。')+`<div class="flow-detail-page">${backLink('flows','返回任务流')}<div class="flow-detail-grid">
   <section class="flow-page-card"><header class="flow-card-title"><h2>执行步骤</h2><small>${nodes.length} 个步骤</small></header><ol class="flow-detail-steps">${steps}</ol>
    <footer class="flow-page-actions"><button type="button" class="primary" data-flow-template="${esc(template.id)}">用此任务流创建任务</button><a class="secondary" href="#${editRoute(template)}" data-flow-template-edit="${esc(template.id)}">${isBuiltin(template)?'复制并编辑':'编辑步骤'}</a>${!isBuiltin(template)?state.recordsUI?.remove('flows/templates',template)||'':''}</footer></section>
   <aside class="flow-page-card flow-properties"><h2>任务流信息</h2><dl><dt>适用场景</dt><dd>${esc(template.description||template.rationale||'未填写')}</dd>
    <dt>负责岗位</dt><dd>总控根据步骤所需能力安排执行。</dd>
    <dt>输入</dt><dd>任务目标，可随任务附上业务资料。</dd>
    ${acceptance?`<dt>完成条件</dt><dd>${esc(acceptance)}</dd>`:''}
    <dt>来源</dt><dd>${flowSource(template)}${template.revision?' · v'+esc(template.revision):''}</dd></dl></aside></div></div>`;
 }
 let activeEditor=null,lastFlowPage='';
 function attachEditor(){
  if(state.view!=='flows'){activeEditor=null;lastFlowPage='';return;}
  const view=[currentWorkspace(),state.flowPage||'list',state.flowTemplateId||''].join('/');
  if(lastFlowPage!==view){activeEditor=null;window.scrollTo(0,0);lastFlowPage=view;}
  const slot=document.getElementById('flow-editor-slot');
  if(!slot)return;
  if(!activeEditor){
   const template=state.flows.templates.find(item=>item.id===state.flowTemplateId);
   activeEditor=editTemplate(template,state.flowPage==='edit'&&template&&!isBuiltin(template));
  }
  slot.append(activeEditor);
 }
 function editTemplate(template,updating){
  let nodes=structuredClone(template?.nodes||[
   {id:'evidence',title:'收集相关资料',capability:'evidence.collect',objective:'根据任务目标查找相关资料并保留来源',acceptance:'资料有可回查的来源，明确已知条件与缺口',dependsOn:[],required:true},
   {id:'summary',title:'核验并汇总交付',capability:'result.compile',objective:'整合前序步骤的真实结果',acceptance:'覆盖任务要求，标明来源和未完成事项',dependsOn:['evidence'],required:true}
  ]);
  const form=document.createElement('form');form.className='flow-template-form flow-page-card';form.setAttribute('aria-label','任务流配置');
  const back=template?detailRoute(template.id):'flows';
  form.innerHTML=`<div class="flow-form-body"><label>任务流名称<input name="name" required maxlength="120" value="${esc(template?template.name+(updating?'':'（副本）'):'')}" placeholder="例如：供应商报价核验"></label>
   <label>适用场景<textarea name="description" rows="2" required maxlength="2000" placeholder="说明这套工作步骤适合什么任务">${esc(template?.description||template?.rationale||'')}</textarea></label>
   <div class="flow-step-title"><h2>步骤安排</h2><button type="button" class="text-button" data-template-add>＋ 添加步骤</button></div>
   <div data-template-steps></div><p class="form-error" role="alert"></p></div>
   <footer class="flow-page-actions"><span>总控按步骤所需能力安排执行</span><div><a class="secondary" href="#${back}" data-template-close>取消</a><button type="submit" class="primary">${template?'保存任务流':'创建任务流'}</button></div></footer>`;
  const container=form.querySelector('[data-template-steps]'),error=form.querySelector('[role=alert]');
  const capabilities=state.flows.capabilities||[];
  const maxNodes=Number.isInteger(state.flows.settings?.maxNodes)?state.flows.settings.maxNodes:12;
  const toolDrafts=new Map(nodes.map(node=>[node.id,JSON.stringify(node.toolInput||{},null,2)]));
  function capture(strict=false){
   const captured=[...container.querySelectorAll('[data-template-node]')].map(fieldset=>{
    const previous=nodes.find(node=>node.id===fieldset.dataset.templateNode);
    const value=name=>fieldset.querySelector('[data-node-field="'+name+'"]').value.trim();
    const capability=value('capability'),definition=capabilities.find(item=>item.id===capability),changed=previous.capability!==capability;
    const next={...previous,title:value('title'),capability,objective:value('objective'),acceptance:value('acceptance'),dependsOn:[...fieldset.querySelectorAll('[data-node-dependency]:checked')].map(box=>box.value)};
    delete next.toolInput;delete next.connectorRevision;
    if(definition?.connectorId){
     const raw=changed?'{}':fieldset.querySelector('[data-node-field="toolInput"]')?.value??toolDrafts.get(previous.id)??'{}';
     toolDrafts.set(previous.id,raw);
     if(strict){
      try{Object.assign(next,flowTemplateToolInput(definition,raw));}
      catch(problem){throw new Error('「'+(next.title||'未命名步骤')+'」：'+problem.message);}
     }else{
      next.connectorRevision=definition.revision;
      try{Object.assign(next,flowTemplateToolInput(definition,raw));}catch{if(!changed&&previous.toolInput)next.toolInput=previous.toolInput;}
     }
    }else if(changed)toolDrafts.delete(previous.id);
    return next;
   });
   nodes=captured;
  }
  function toolFields(node){
   const capability=capabilities.find(item=>item.id===node.capability);
   if(!capability?.connectorId)return '';
   if(!capability.id.startsWith('connector_tool_'))return '<p class="field-hint">此 HTTP 能力读取任务已保存的业务资料，使用连接器 v'+esc(capability.revision)+'。</p>';
   const schema=capability.inputSchema||{type:'object'},required=schema.required||[];
   return '<label>工具参数 JSON<textarea data-node-field="toolInput" rows="5" required maxlength="64000" spellcheck="false" autocapitalize="off" autocomplete="off">'+esc(toolDrafts.get(node.id)??JSON.stringify(node.toolInput||{},null,2))+'</textarea></label><p class="field-hint">连接器 v'+esc(capability.revision)+'。'+(required.length?'必填参数：'+required.map(name=>esc(name)).join('、')+'。':'按工具的输入结构填写参数。')+'</p><details><summary>查看工具参数结构</summary><pre>'+esc(JSON.stringify(schema,null,2))+'</pre></details>';
  }
  function drawSteps(reveal){
   const expanded=new Set([...container.querySelectorAll('details[data-step-options][open]')].map(item=>item.dataset.stepOptions));
   container.innerHTML=nodes.map((node,index)=>{
    const options=capabilities.map(capability=>`<option value="${esc(capability.id)}" ${capability.id===node.capability?'selected':''}>${esc(capability.name)}</option>`).join('');
    const legacy=capabilities.some(item=>item.id===node.capability)?'':`<option selected value="${esc(node.capability)}">${esc(node.capability)}（待验证）</option>`;
    return `<fieldset class="flow-step-editor" data-template-node="${esc(node.id)}"><legend class="sr-only">步骤 ${index+1}</legend><span class="flow-step-index" aria-hidden="true">${index+1}</span>
     <div class="flow-step-top"><label>步骤 ${index+1}<input data-node-field="title" required maxlength="120" value="${esc(node.title)}" placeholder="说明这一步要完成什么"></label>
     <button type="button" class="icon-btn" data-template-remove="${esc(node.id)}" aria-label="移除步骤 ${index+1}" ${node.capability==='result.compile'?'disabled':''}>×</button></div>
     <details class="flow-options" data-step-options="${esc(node.id)}" ${expanded.has(node.id)||reveal===node.id?'open':''}><summary>能力、目标与验收要求</summary>
      <label>执行能力<select data-node-field="capability" required>${options}${legacy}</select></label><div data-template-tool>${toolFields(node)}</div>
      <label>目标<textarea data-node-field="objective" required maxlength="1200" rows="2">${esc(node.objective)}</textarea></label>
      <label>验收标准<textarea data-node-field="acceptance" required maxlength="1000" rows="2">${esc(node.acceptance)}</textarea></label>
      <details class="flow-template-dependencies"><summary>前置步骤 · ${node.dependsOn?.length||0} 个</summary><div>${nodes.filter(other=>other.id!==node.id).map(other=>`<label><input type="checkbox" data-node-dependency value="${esc(other.id)}" ${node.dependsOn?.includes(other.id)?'checked':''}>${esc(other.title||other.id)}</label>`).join('')}</div></details></details></fieldset>`;
   }).join('');
   form.querySelector('[data-template-add]').disabled=nodes.length>=maxNodes;
  }
  form.addEventListener('invalid',event=>{
   const section=event.target.closest('details[data-step-options]');if(section)section.open=true;
  },true);
  form.addEventListener('change',event=>{
   if(!event.target.matches('[data-node-field="capability"]'))return;
   capture();const fieldset=event.target.closest('[data-template-node]'),node=nodes.find(item=>item.id===fieldset.dataset.templateNode);
   fieldset.querySelector('[data-template-tool]').innerHTML=toolFields(node);
   fieldset.querySelector('[data-template-remove]').disabled=node.capability==='result.compile';error.textContent='';
  });
  form.addEventListener('click',event=>{
   const button=event.target.closest('button');if(!button)return;
   if(button.hasAttribute('data-template-add')){
    capture();if(nodes.length>=maxNodes)return;
    const id='step-'+Date.now().toString(36),last=nodes.findIndex(node=>node.capability==='result.compile');
    const next={id,title:'新步骤',capability:'analysis.reason',objective:'',acceptance:'',dependsOn:[],required:true};
    if(last>=0){nodes[last].dependsOn=[...new Set([...(nodes[last].dependsOn||[]),id])];nodes.splice(last,0,next);}else nodes.push(next);
    drawSteps(id);[...container.querySelectorAll('[data-template-node]')].find(item=>item.dataset.templateNode===id)?.querySelector('input')?.focus();
   }
   if(button.dataset.templateRemove){capture();const id=button.dataset.templateRemove;nodes=nodes.filter(node=>node.id!==id).map(node=>({...node,dependsOn:node.dependsOn.filter(dep=>dep!==id)}));drawSteps();}
  });
  form.onsubmit=async event=>{
   event.preventDefault();const button=event.submitter||form.querySelector('[type=submit]');if(button.disabled)return;error.textContent='';
   try{capture(true);}catch(problem){error.textContent=problem.message;return;}
   if(nodes.length>maxNodes){error.textContent='当前总控设置最多允许 '+maxNodes+' 个步骤，请减少步骤后保存。';return;}
   if(!nodes.length){error.textContent='请至少添加一个执行步骤。';return;}
   const input={name:form.elements.name.value.trim(),description:form.elements.description.value.trim(),nodes,...(updating?{revision:template.revision||1}:{})};
   const submitLabel=button.textContent;button.disabled=true;button.textContent='正在保存…';
   try{
    const saved=await api('flows/templates'+(updating?'/'+encodeURIComponent(template.id):''),{method:updating?'PUT':'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});
    if(activeEditor===form){
     const list=state.flows.templates,index=list.findIndex(item=>item.id===saved.id);
     if(index<0)list.push(saved);else list[index]=saved;
     location.replace('#'+detailRoute(saved.id));toast('任务流已保存');
    }
    try{await refresh();}catch{toast('任务流已保存，请刷新查看最新名录。');}
   }catch(problem){error.textContent=problem.message;}finally{button.disabled=false;button.textContent=submitLabel;}
  };
  drawSteps();return form;
 }
 function remakeAction(g){
  if(g.paused||g.stage==='completed'||!g.flow?.nodes.some(n=>n.capability==='sourcing.1688'&&n.offers?.length))return '';
  const main=g.flow.nodes.find(n=>n.capability==='image.main'&&n.status==='succeeded');
  const artifact=main?.imageJobId&&g.artifacts.find(a=>a.imageJobId===main.imageJobId&&a.title.includes('概念'));
  if(!artifact||g.flow.nodes.some(n=>n.dependsOn.includes(main.id)&&n.capability!=='result.compile'))return '';
  return '<button class="secondary" data-remake-main="'+esc(main.imageJobId)+'" data-goal="'+esc(g.id)+'">用商品原图重做主图</button>';
 }
 document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-remake-main]');if(!b||!window.confirm('用已选商品重新生成一张主图？将使用一次生图额度。'))return;
  b.disabled=true;
  try{await act('remakeMain',{previousImageJob:b.dataset.remakeMain},b.dataset.goal);}catch(err){toast(err.message);}finally{b.disabled=false;}
 });
 function disclosure(key){
  return `data-flow-activity="${esc(key)}" ${expandedPanels.has(key)?'open':''}`;
 }
 function selectionProcess(g,html,tab,compact){
  if(!html||!compact)return html;
  return `<details class="flow-policy" ${disclosure(g.id+'/'+g.version+'/'+tab+'/selection')}><summary>总控分工与取证计划</summary>${html}</details>`;
 }
 // A plan explains what the employee intends to check. Only the separate
 // evidence panel below the delivery can say which records support a finding.
 function selectionPlan(g){
  const route=g.flow.plan?.dispatch;
  const plan=route?.muyajuProcess;
  if(!plan)return '';
  const paths={opportunity:'寻找新款',upgrade:'在售款升级',extension:'基础款衍生',external:'站外机会验证',internal:'内部推品评估'};
  const focused=plan.research?.outcome==='answer';
  const scope=[focused?'专项核查':paths[plan.path],plan.category,plan.priceBand].filter(Boolean).join(' · ');
  const people=[...new Set((g.flow.nodes||[]).filter(n=>n.assignment?.employeeId&&
   route.skills?.some(s=>s.id===n.capability)).map(n=>n.assignment.employeeName).filter(Boolean))];
  const job=route.commission;
  const division=job?.mode==='lead'?job.employeeName+'主办，负责方案与专业判断。总控核对依据并交付。':
   job?.mode==='consult'?(route.considered?.responded?'已征询':'未收到')+job.employeeName+(route.considered?.responded?'的意见，':'的有效建议，')+'由总控负责执行。':
   job?.mode==='self'?job.issue||'总控自行核对资料并交付。':
   people.length?people.join('、')+'负责专项核查，总控汇总依据并检查分歧。':
   route.employeeId?route.employeeName+'按目标分工，总控交叉核对依据。':
   plan.research?'总控直接组织取证和复核。':'本轮由总控负责，尚未交办给选品岗位。';
  const line=(label,text)=>text?`<p><strong>${esc(label)}</strong><span>${esc(text)}</span></p>`:'';
  const progress=goalResearchProgress(g);
  return '<section class="selection-plan" aria-label="本轮选品计划">'+
   (progress?'<p class="research-progress" data-state="'+(progress.partial?'partial':'active')+'"><strong>总控进展</strong><span>'+esc(progress.status)+'</span></p>':'')+
   line('选品计划',scope||'按本次委托核对资料')+
   line('品类依据',plan.scopeSource==='employee'?'沿用岗位默认经营品类。各渠道只引用与该范围相符的记录。':plan.scopeSource==='request'?'按本次交办指定的商品或类目筛选。':'')+
   (progress?progress.rows.map(([label,text])=>line(label,text)).join(''):'')+
   line('岗位分工',division)+
   line('交付目标',job?.goal)+line('验收条件',job?.completionCriteria)+
   (progress?'':line('工作安排',(plan.steps||[]).join(' → ')))+
   (plan.sources||[]).map(row=>line(row.name,row.purpose)).join('')+
   line('规划时待补',(plan.gaps||[]).join('　'))+
   '</section>';
 }
 // Summarize validated decisions and execution receipts, never raw model responses.
 function analysisSummary(g){
  const f=g.flow,plan=f.plan,route=f.analysisRoute,calls=f.modelCalls||[];
  const {analyst,legacy,outcome,reason,versionNote,count}=analysisStatus(g,state.flows?.supervisorVersion);
  const session=f.exploration,method=session?.method,decision=plan?.deliberation;
  const source={task:'本任务指定',workspace:'工作空间指定',auto:'自动选择',rules:'基础组合'}[route?.source];
  const stage={retrieving:'正在查找适用方法',composing:'正在构建分析框架',piloting:'正在小样本验证',reviewing:'正在核对试验结果',revising:'正在修订判断标准'}[session?.phase];
  const detail=(label,value)=>value?`<p><strong>${label}</strong>${esc(value)}</p>`:'';
  const options=decision?.options||[],frame=plan?.decisionFrame;
  const study=f.nodes.find(n=>n.decisionBrief)?.decisionBrief;
  const market=f.nodes.find(n=>n.marketBrief)?.marketBrief;
  const pick=f.nodes.find(n=>n.capability==='sourcing.1688');
  const evaluation=pick?.offerReview;
  const progress=liveStudy(g);
  const finding=f.nodes.find(n=>n.status==='succeeded'&&n.decisionFinding)?.decisionFinding;
  const application=f.nodes.find(n=>n.status==='succeeded'&&n.appliedDecision);
  const analysisSkill=f.nodes.find(n=>n.analysisSkill)?.analysisSkill;
  const final=f.nodes.find(n=>n.capability==='research.compare'&&n.status==='succeeded')?.selection||pick?.selection;
  const selected=pick?.offers?.find(row=>row.sku===final?.sku);
  const rules=study?.checks||progress?.checks||market?.design?.checks||method?.criteria||(options.length?[]:frame?.tests)||[];
  const basis=rules.length?rules.map(r=>r.question).join(' '):options.length?options.map(o=>o.label).join('、'):plan?.rationale;
  const review=currentDecisionReview(g);
  const design=market?.design||study||progress;
  const studyMethod=study?.strategy==='direct'?'按已有条件执行':study&&[(study.origin==='model'?'模型设计调查':'基础调查框架'),
   {model:'模型比较并引用原文',hypothesis:'模型提出待验证假设',trial:'保留试验方案'}[study.decision.origin]].filter(Boolean).join(' · ');
  const sources=study?.rows||market?.rows;
  const latest=review?.reason||session?.trials?.filter(t=>!t.invalidated).at(-1)?.feedback?.reason;
  const verify=market?.design?.test||progress?.test||rules[0]?.test||options[0]?.test;
  const queries=[...new Set([...(study?.attempts||market?.attempts||progress?.attempts||[]),...(session?.trials||[])].filter(t=>!t.invalidated&&t.query).map(t=>t.query))];
  const chosen=method?.origin==='model'?'模型提出':method?method.sourceIds?.length?'基础方法与历史案例':'基础方法':'';
  const results=(session?.observations||[]).filter(row=>row.factType!=='web.lead').map(row=>row.title).filter(Boolean);
  const callState={running:'调用中',returned:'已返回',failed:'调用失败',interrupted:'服务中断'};
  const records=calls.map(c=>`<li>${esc(c.phase)} · ${esc(c.model)} · ${esc(callState[c.status]||c.status)}${modelCallDetail(c)?' · '+esc(modelCallDetail(c)):''}
   <time datetime="${esc(c.startedAt)}" title="${esc(c.startedAt)}">本地时间 ${esc(new Date(c.startedAt).toLocaleTimeString('zh-CN',{hour12:false}))}</time>
   ${c.runId?`<button class="text-button" type="button" data-run="${esc(c.runId)}">查看记录</button>`:''}</li>`);
  const jobs=state.images?.jobs||[];
  const pictures=f.nodes.filter(n=>n.capability?.startsWith('image.')).map(n=>{
   const job=jobs.find(j=>j.id===n.imageJobId&&j.goalId===g.id);
   const status={queued:'排队中',running:'生成中',succeeded:'出图成功',failed:'出图失败',unknown:'结果待确认'}[job?.status];
   const proposed=imagePlan(state.images,{text:g.text,kind:n.capability.split('.')[1],edits:n.imageEdits,plan});
   const actual=job?.imageRoute||n.imageRoute;
   const design=job?.composition;
   const layout=design&&[design.source==='model'?'总控设计':'套用模板',design.fallback,design.channel||'销售渠道未指定',design.use,design.layout,design.ratio,design.noText?'无字版':design.headline].filter(Boolean).join(' · ');
   return [n.title,...(n.imageJobId?[job?.model||n.imageModel||'模型未记录',actual?.reason,layout,status||'已提交，请查看步骤']
    :['尚未提交',proposed.ready?'计划用 '+proposed.model:proposed.problem,proposed.reason])].filter(Boolean).join(' · ');
  });
  const checks=rules.map(r=>`<li><b>${esc(r.question)}</b><br>${esc(r.test)}</li>`).join('')+options.map(o=>`<li><b>${esc(o.label)}</b> · ${esc(o.rationale)}<br>验证方法 · ${esc(o.test)}</li>`).join('');
  const browser=pickBrowser?.browserStatus?.(g);
  const observed=market?.rows?.filter(r=>market.ids?.includes(r.id)).map(r=>'['+r.id+'] '+r.source+' · '+r.text).join('。');
  const rival=market?.rows?.find(r=>r.kinds?.includes('competition')&&market.ids?.includes(r.id))||
   market?.rows?.find(r=>r.kinds?.includes('competition'));
  const compared=market?.comparison||observed;
  const selection=evaluation?.sku===selected?.sku?evaluation?.reason:final?.sku!==pick?.selection?.sku?
   '后续调查调整了首选。以最新比较报告为准。':pick?.decisionCheck||(!f.supervisorVersion?'旧任务只保留了采集结果，无法还原当时的取舍。':'');
  const routes=progress?.attempts||market?.attempts||study?.attempts||[];
  const routeSummary=[...new Set(routes.map(a=>a.source+' · '+(a.count?a.count+' 条':a.status)))].join('，');
  const revision=market?.review?.status==='overruled'?market.review.note:'';
  const pictureSteps=[...new Set(pictures)].slice(0,2);
  const taskSummary=pictureSteps.length===2&&pictureSteps[0].slice(pictureSteps[0].indexOf(' · '))===pictureSteps[1].slice(pictureSteps[1].indexOf(' · '))?
   [pictureSteps.map(t=>t.split(' · ')[0]).join('、')+pictureSteps[0].slice(pictureSteps[0].indexOf(' · '))]:pictureSteps;
  const decisionNote=market?.review?.status==='rejected'?'复核后已暂停搜索':market?.required?.length?'等待指定来源 · '+market.required.join('、'):market?.query?
   market.query+' · '+market.method:market?.openCategory?'尚未确定安全的采购词':'按原品类核实供货条件';
  return `<section class="analysis-summary" tabindex="-1" aria-label="总控分析摘要">
   <header><strong>总控分析</strong><span>${esc(analyst||(legacy?'模型未记录':plan?'基础组合':'准备中'))}</span><small>${esc(studyMethod||(!analyst&&plan?outcome.replace(/^基础组合 · /,''):outcome))}</small></header>
   ${versionNote?`<p class="decision-warning">${esc(versionNote)}</p>`:''}
   ${selectionProcess(g,plan?.dispatch?.growth?dispatchSummary(g):selectionPlan(g),'chat',hasSelectionLead(g))}
   ${detail('模型请求',count)}
   ${detail('首轮未采纳原因',design?.correction)}${detail('方案未通过核验',design?.validation)}
   ${design?.strategy?detail({direct:'按现有条件执行',research:'调查目的',sample:'试样依据'}[design.strategy],design.reason):''}
   ${detail('当前进度',stage)}${detail(rules.length?'判断标准':options.length?'待验证方向':'规划依据',basis?.slice(0,240))}
   ${progress?detail('调查方案',progress.options.map(o=>(o.query||o.label)+'（'+o.risk+'）').join('、'))+
    detail('调查进度',routeSummary||'正在核对可用资料'):''}
   ${study?detail('成功标准',study.success)+detail('调查记录',routeSummary||(study.strategy==='direct'?'':'暂无可核实来源'))+
    detail(study.partial?'试验方向':study.decision.rejected?'调整方向':'采用方向',study.decision.choice.label+' · '+study.decision.reason)+detail('改选条件',study.decision.counter)+detail('尚待核实',study.missing.join('、')):''}
   ${market?detail('调查假设',market.design?.options?.map(o=>o.query+'（'+(o.reason?o.reason+'，':'')+o.risk+'）').join('、'))+
    detail('选品调查',routeSummary||(!design?.strategy||design.strategy==='research'?'尚无可核对的市场记录':''))+detail('比较依据',compared)+
    detail('优先核对的特征',market.design?.feature)+detail('试查依据',market.tentative?market.reason+' 主要风险 · '+market.risk:'')+
    detail('竞店记录',rival&&!compared?.includes(rival.text)?rival.source+' · '+rival.text:null)+detail('搜索方向',revision||decisionNote):''}
   ${selected?'<div class="analysis-pick">'+detail('实际选款',selected.title+' · ¥'+selected.price+' · '+pick.offers.length+' 款报价')+
    detail(evaluation?.decision&&evaluation.sku===selected.sku?'对照款':'其他报价',offerComparison(pick,selected))+
    detail('选择依据',selection)+'</div>':''}
   ${finding?detail('分析结论',finding.summary)+detail('引用记录',finding.citations.join('、')):''}
   ${application?detail('用于交付',application.title+' · '+application.appliedDecision.label+(application.appliedDecision.origin==='trial'?'（试验稿）':'')):''}
   ${browser?.query?detail('浏览器采集',browser.query+' · '+(browser.message||'等待连接器自动打开')):''}
   ${study?detail('下一步',study.decision.next):detail('验证方法',verify?.slice(0,160))}${detail('最新判断',latest)}${study?'':detail('说明',reason)}${pictures.length?detail('图片任务',taskSummary.join('，')):''}
   <details ${disclosure(g.id+'/'+g.version+'/model-calls')}><summary>分析框架与调用记录${legacy?'':' · '+calls.length+' 次分析请求'}</summary>
    ${study?detail('步骤编排',[outcome,reason].filter(Boolean).join(' · '))+detail('备选方案',study.options.map(o=>o.label+'（风险 · '+o.risk+'）').join('、')):''}
    ${detail('放弃原因',study?.decision.rejected?.map(r=>r.label+' · '+r.reason+' ['+r.evidenceId+']').join('，'))}
    ${detail('版本','页面 '+supervisorVersion+' · 服务 '+(state.flows?.supervisorVersion||'未报告')+' · 本轮规划 '+(f.supervisorVersion||'旧版未记录'))}
    ${market?detail('调查设计',analysisStates[market.design?.status])+detail('市场研判',[analysisStates[market.review?.status],market.review?.query,market.review?.ids?.join('、'),market.review?.status==='invalid'&&market.review.note].filter(Boolean).join(' · '))+detail('候选复核',analysisStates[evaluation?.status]):''}
    ${detail('分析技能',analysisSkill?.name)}
    ${detail('选品方法',pick?.sourcingMethods?.map(m=>m.name).join('、'))}
    ${detail('报价来源',pick?.offerSource)}${detail('采集记录',pick?.sourceAttempts?.join('，'))}
    ${detail('选模方式',source)}${detail('目标',decision?.objective)}${detail('约束',decision?.constraints?.join('、'))}
    ${detail('待核实',decision?.unknowns?.join('、'))}${checks?'<ul>'+checks+'</ul>':''}
    ${detail('分析方法',studyMethod|| (method?method.name+' · '+chosen:frame?frame.direction+' · 基础框架':null))}
    ${detail('检索内容',queries.join('、'))}${detail('修订依据',session?.revisions?.at(-1)?.reason)}${detail('完成条件',decision?.completion)}
    ${detail('取证结果',session?(session.observations?.length||0)+' 条观察，'+(session.trials?.length||0)+' 次试验':null)}
    ${sources?.length?'<ul>'+sources.map(row=>'<li>'+esc([row.id,row.source,row.text,row.observedAt||row.url||row.ref].filter(Boolean).join(' · '))+'</li>').join('')+'</ul>':''}
    ${detail('资料来源',[...new Set(results)].slice(0,4).join('、'))}
    ${records.length?'<ol>'+records.join('')+'</ol>':legacy?'<p>旧任务没有逐次记录，无法确认实际调用次数。</p>':'<p>本轮暂未调用分析模型。</p>'}
    ${investigationDetails(g)}
    ${pictures.length>2?detail('全部图片步骤',pictures.join('，')):''}
   </details></section>`;
 }
 const proofKey=g=>g.id+'/'+g.version+'/chat/evidence';
 // Filter the view only. Raw files and message IDs remain intact for the
 // reviewer, the execution log, retries and explicit discussion requests.
 function selectionMessage(g,m,final){
  if(m.role==='human'||m.imageRequest||m.replyTo)return m;
  if(m.reportStageFor||m.card==='flow-activity'||m.reportVersion&&(final||m.reportVersion!==g.version))return;
  const ids=m.artifactIds||m.upstreamArtifactIds||[];
  if(ids.length){
   const files=ids.map(id=>g.artifacts.find(a=>a.id===id)).filter(Boolean);
   const manual=files.filter(a=>a.origin==='discussion_skill'||a.imageJobId&&!a.selectionExample&&!a.selectionPlan&&!a.taskId);
   if(manual.length)return {...m,artifactIds:manual.map(a=>a.id),upstreamArtifactIds:[]};
   if(m.runId||files.some(a=>a.reportStage||a.selectionExample||a.selectionPlan))return;
   // Keep an actionable error even if it was sent with every ready file.
   if(!m.reportVersion&&!g.flow.nodes.some(n=>n.error&&m.text?.includes(n.error)))return;
   return {...m,artifactIds:[],upstreamArtifactIds:[]};
  }
  if(m.runId&&g.flow.nodes.some(n=>n.runId===m.runId&&n.status==='succeeded'))return;
  if(m.role==='coordinator'&&/^独立复核 · /.test(m.text))return;
  return m;
 }
 function deliveryCard(g){
  if(!['review','completed'].includes(g.stage)||g.flow.refreshNodes?.length)return '';
  const card=readableSelection(g)||currentSelection(g);
  if(!card||!['draft','accepted'].includes(card.status))return '';
  const output=selectionDelivery(g),o=card.opportunity;
  const verdict=g.flow.supervision?.verdict?.state;
  const stateLabel=verdict==='partial'?'依据待补充':verdict==='enough'?'方向判断已复核':'';
  const file=(name,actions)=>'<section class="selection-doc"><strong>'+name+'</strong><div>'+actions+'</div></section>';
  const read=(kind,label)=>'<button class="text-button" type="button" data-read-selection="'+esc(g.id)+'" data-version="'+esc(g.version)+'" data-card="'+esc(card.id)+'" aria-haspopup="dialog" data-report-kind="'+kind+'">'+label+'</button>';
  const download=(kind,label)=>copyButton(g,output,kind,label);
  const decision=file('选品决策报告',read('decision','阅读完整报告')+(output?download('pdf','下载 PDF'):'')+(currentSelection(g)?internalExport(g,output):''));
  const plan=output?.plan?file('形成内容方案',read('plan','在线阅读')+download('plan','下载 HTML')):'';
  const main=selectionExampleState(g),detail=selectionExampleState(g,'detail');
  const production=currentMainPlan(g);
  const approved=production&&g.artifacts.findLast(a=>a.goalId===g.id&&a.version===g.version&&a.imageJobId&&!a.partial&&
   ['draft','accepted'].includes(a.status)&&referencesPlan(a.selectionPlan,production));
  const pending={waiting:'等待主图',blocked:'等待主图',idle:'尚未生成',running:'生成中',queued:'排队中',
   unavailable:'图片模型暂不可用',failed:'生成失败',unknown:'生成结果待核对'};
  const picture=(kind,label,item,job)=>{
   const id=item?.status==='succeeded'?item.jobId:null;
   const image=id?thumbnail?.(id)||'':'';
   const view=id?'<button type="button" class="text-button" data-image-view="'+esc(id)+'">查看原图</button>':'';
   const attachment=job&&job===id?download(kind,'下载 PNG'):'';
   const status=id?(item.kind&&job!==id?'仅供内部核对，未附入报告':''):pending[item?.status]||'尚未生成';
   return '<section class="selection-picture"><strong>'+label+'</strong>'+image+(status?'<small role="status">'+status+'</small>':'')+
    '<div>'+view+attachment+'</div></section>';
  };
  const primary=main?.status==='succeeded'?main:approved?{status:'succeeded',jobId:approved.imageJobId}:main;
  const pictures=primary||output?.plan?'<div class="selection-pictures">'+
   picture('main',primary&&!primary.kind&&primary===main?'内容方案示例图':'商品主图',primary,output?.jobId)+
   picture('detail','商品详情页图',detail,output?.detailJobId)+'</div>':'';
  const retry=[main,detail].map(item=>item?selectionImageAction(g,item,esc,state.images?.previewOnly):'').join('');
  const note=output?.conceptOnly?'内部概念图 · 待复核，图片仅用于讨论。':
   output?.paired&&output.jobId?'AI 概念图，发布前请核对实物。':
   !plan&&!primary?'本轮未形成可交付的内容方案和配图，请先核对决策报告中的依据与缺口。':
   !main&&plan?'本轮尚无可配图的已核实商品，请核对选品依据。':'';
  const message=g.messages.findLast(m=>m.reportVersion===g.version&&m.artifactIds?.includes(card.id));
  const brief=o.briefing||output?.report?.name||o.direction;
  const notes=message?.text&&message.text!==brief?'<details><summary>查看总控交付说明</summary>'+esc(message.text)+'</details>':'';
  return '<section class="chat-outcome selection-final" aria-label="本轮选品交付">'+
   '<header><b>本轮选品交付</b><small>'+esc(stateLabel)+'</small></header>'+
   (brief?'<p>'+esc(brief)+'</p>':'')+decision+plan+pictures+(note?'<small>'+note+'</small>':'')+retry+notes+'</section>';
 }
 function discussionMessages(g,messageView){
  const parts=[],entries=[];
  const selection=!!g.flow.plan?.dispatch?.muyajuProcess;
  const final=selection&&deliveryCard(g);
  // Process deliveries remain on the task. Evidence is available on
  // request, without adding an expanding set of findings to the chat.
  const evidence=!selection||expandedPanels.has(proofKey(g))?evidencePanel(g,esc,disclosure):'';
  const report=evidence&&g.messages.findLast(m=>m.reportVersion===g.version);
  const receipts=new Set(g.flow.nodes.flatMap(n=>(n.artifactIds||[]).map(id=>n.title+'：'+g.artifacts.find(a=>a.id===id)?.title)));
  function flush(){
   if(entries.length){
    const key=g.id+'/'+entries[0].id;
    const items=entries.map(m=>`<li><p>${esc(m.text)}</p>${discussionUI.controls(m)}</li>`).join('');
    parts.push(`<details class="flow-activity" ${disclosure(key)}><summary><span>处理过程</span><small>${entries.length} 条记录</small><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 4 4 4-4 4"/></svg></summary><ol>${items}</ol></details>`);
   }
   entries.length=0;
  }
  for(const original of g.messages){
   const m=selection?selectionMessage(g,original,final):original;
   if(!m)continue;
   const receipt=m.role==='coordinator'&&!m.reportVersion&&!m.artifactIds?.length&&!m.links?.length&&!m.replyTo&&
    (m.card==='flow-activity'||receipts.has(m.text)||/^(基础组合器|总控模型)已(创建|选择)任务流/.test(m.text));
   if(receipt){if(!selection)entries.push(m);}
   else{flush();parts.push(messageView(m,g));}
   if(!selection&&m===report)parts.push(evidence);
  }
  flush();
  if(final)parts.push(final);
  if(evidence&&(selection||!report))parts.push(evidence);
  const summary=analysisSummary(g);
  if(summary)parts.splice(g.messages[0]?.role==='human'?1:0,0,final?'<details class="flow-policy selection-history" '+disclosure(g.id+'/'+g.version+'/chat/history')+'><summary>查看选品计划与分工</summary>'+summary+'</details>':summary);
  return parts.join('');
 }
 const stageRequests=new Set();
 const stageArtifact=g=>g.artifacts?.findLast(a=>a.reportStage&&a.version===g.version&&a.status!=='superseded');
 function stageNode(g){
  const f=g?.flow;
  if(g?.stage==='completed'||g?.paused||f?.refreshNodes?.length||!f?.policy?.watchReportProgress||!f.plan?.dispatch?.muyajuProcess)return;
  return f.nodes.find(n=>n.capability==='browser.investigate'&&!n.supplementalSite&&
   ['running','needs_input','failed'].includes(n.status)&&n.runId);
 }
 function canFinishResearch(g,n){
  const d=g.flow.plan.dispatch;
  return d.muyajuProcess.research&&d.reportSites?.length&&!d.savedStudyOnly&&!g.flow.nodes.some(s=>s.supplementalSite)&&
   g.flow.plan.contract?.decision?.sources!=='workspace'&&
   n.reportResearch?.mode==='study'&&(n.reportSaved?.length||n.stageArtifactId);
 }
 function stageButton(g,steps=false){
  const action=selectionAction(g,esc,true);
  const artifact=stageArtifact(g),n=stageNode(g);
  const preview=artifact?`<button type="button" class="text-button" data-stage-report-action data-preview="${esc(artifact.id)}" data-parent="${esc(g.id)}">查看阶段报告</button>`:'';
  if(action||!n){
   if(!steps)return action;
   return artifact?.partial&&artifact.runId&&artifact.requiredForAcceptance===false&&
    g.flow.nodes.some(row=>row.capability==='browser.investigate'&&row.status==='succeeded'&&
     row.runId===artifact.runId&&row.stageArtifactId===artifact.id)?preview:'';
  }
  const attrs=`data-stage-node="${esc(n.id)}" data-stage-run="${esc(n.runId)}" data-stage-version="${esc(String(g.version))}"`;
  const stage=preview||`<button type="button" class="text-button" data-stage-report-action data-stage-report="${esc(g.id)}" ${attrs} title="用已保存的证据生成阶段报告，列出尚未核实的内容">先出阶段报告</button>`;
  if(steps)return stage;
  if(!canFinishResearch(g,n))return '';
  return `<button type="button" class="primary" data-finish-research="${esc(g.id)}" ${attrs} title="本任务停止补采，跳过天猫评价。仅用已保存的证据分析，报告中列出缺口。">用已有数据出报告</button>`;
 }
 document.addEventListener('click',async event=>{
  const finish=event.target.closest('[data-finish-research]');
  const button=finish||event.target.closest('[data-stage-report]');
  if(!button||button.disabled)return;
  const data=button.dataset;
  const g=state.goals.find(goal=>goal.id===state.goal&&goal.id===(finish?data.finishResearch:data.stageReport));
  const n=stageNode(g);
  if(!n||(finish?!canFinishResearch(g,n):stageArtifact(g))||n.id!==data.stageNode||n.runId!==data.stageRun||String(g.version)!==data.stageVersion)
   return toast('取证进度已更新，请查看当前任务。');
  const runId=n.runId;
  if(stageRequests.has(runId))return toast('正在处理本轮取证，请稍候。');
  stageRequests.add(runId);
  button.disabled=true;
  try{
   await act(finish?'finishResearch':'stageReport',{expectedVersion:g.version,nodeId:n.id,runId},g.id);
   toast(finish?'本任务已停止补采，跳过天猫评价，正在用已有数据分析。':'阶段报告已生成，可在本任务查看。');
  }catch(error){toast(error.message||'暂时无法生成报告。');}
  finally{stageRequests.delete(runId);button.disabled=false;}
 });
 const syncSelectionReader=installSelectionReader({state,currentWorkspace,api,toast});
 function copyButton(g,customer,format,text){
  return '<button type="button" class="text-button" data-customer-copy="'+esc(g.id)+'" data-copy-type="'+format+'" data-copy-card="'+esc(customer.cardId)+'" data-copy-job="'+esc(customer.jobId||'')+'" data-copy-detail="'+esc(customer.detailJobId||'')+'" data-copy-version="'+g.version+'">'+text+'</button>';
 }
 function internalExport(g,customer){
  return '<button type="button" class="text-button" data-selection-export="'+esc(g.id)+'" title="下载含原始引文、员工汇报和分析过程的内部评审版">导出选品报告'+(customer?'（内部版）':'')+'</button>';
 }
 function selectionExport(g){
  if(!currentSelection(g))return '';
  const customer=selectionDelivery(g);
  const button=(format,text)=>copyButton(g,customer,format,text);
  return (customer?button('pdf',customer.conceptOnly?'下载概念版 PDF':'下载客户版 PDF')+(customer.plan?button('plan','下载内容方案'):'')+(customer.jobId?button('main','下载概念主图'):'')+(customer.detailJobId?button('detail','下载详情页图'):''):'')+
   internalExport(g,customer);
 }
 document.addEventListener('click',async event=>{
  const button=event.target.closest('[data-customer-copy]');
  if(!button||button.disabled)return;
  const ws=currentWorkspace(),data=button.dataset,pdf=data.copyType==='pdf',plan=data.copyType==='plan';
  const current=()=>state.goals.find(g=>g.id===state.goal&&g.id===data.customerCopy);
  const goal=current(),time=goal?.updatedAt;
  const fresh=()=>{
   const g=current(),view=g&&selectionDelivery(g);
   return ws===currentWorkspace()&&view&&view.cardId===data.copyCard&&String(g.version)===data.copyVersion&&
    g.updatedAt===time&&(view.jobId||'')===data.copyJob&&(view.detailJobId||'')===data.copyDetail&&
    (pdf||(plan?view.plan:data.copyType==='detail'?view.detailJobId:view.jobId));
  };
  if(!fresh())return toast('任务或交付物已更新，请刷新后重新导出。');
  button.disabled=true;
  try{
   const blob=await deliveryDownload(goal,data.copyType,api);
   if(!fresh())throw Error('工作空间或本轮结果已变化，请重新导出。');
   const url=URL.createObjectURL(blob);
   try{
    const link=document.createElement('a');
    link.href=url;
    link.download='慕雅居-'+(pdf?'选品决策报告':plan?'形成内容方案':data.copyType==='detail'?'商品详情页图':'概念主图')+'-v'+goal.version+(pdf?'.pdf':plan?'.html':'.png');
    document.body.append(link);link.click();link.remove();
   }finally{setTimeout(()=>URL.revokeObjectURL(url),30000);}
   toast(pdf?'已导出三页选品报告，请在分享前核对。':plan?'已导出内容方案。用浏览器打开可查看或打印。':'已导出对应图片，请在使用前核对实物。');
  }catch(error){toast(error.message);}
  finally{button.disabled=false;}
 });
 const exampleRequests=new Set();
 document.addEventListener('click',async event=>{
  const button=event.target.closest('[data-selection-example]');
  if(!button||button.disabled||state.images?.previewOnly)return;
  const data=button.dataset,workspace=currentWorkspace();
  const goal=state.goals.find(g=>g.id===state.goal&&g.id===data.selectionExample);
  const example=goal&&selectionExampleState(goal,data.kind||'main');
  if(!example||(example.kind||'')!==(data.kind||'')||(example.mainJobId||'')!==(data.mainJob||'')||goal.paused||!['review','completed'].includes(goal.stage)||String(goal.version)!==data.version||
     example.cardId!==data.card||(example.briefId||'')!==data.brief||(example.reviewId||'')!==data.review||
     (example.jobId||'')!==data.job||example.status!==data.status||!['idle','unavailable','failed','unknown'].includes(example.status))
   return toast('选品方案或示例图已更新，请核对最新状态。');
  if(exampleRequests.has(goal.id))return;
  const warning=example.status==='unknown'?'上次请求可能已计费，请先核对模型用量。':'';
  const request=example.kind==='detail'?{kind:'detail',mainJobId:example.mainJobId}:example.kind==='main'?{pair:true}:{};
  const work=request.pair?'生成主图，再以主图为参考生成详情页图？最多调用两次图片模型。':
   request.kind==='detail'?'以本轮主图为参考，只补一张详情页图？':'生成一张方案示例图？';
  if(!window.confirm(warning+'使用当前图片模型'+work+'本次会使用生图额度。'))return;
  exampleRequests.add(goal.id);button.disabled=true;
  try{
   await api('images/selection-example',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
    goalId:goal.id,version:goal.version,cardId:example.cardId,briefId:example.briefId||null,reviewId:example.reviewId||null,
    previousJobId:example.jobId||null,confirmed:true,...request
   })});
   if(workspace===currentWorkspace())toast('已提交示例图请求，可先查看文字方案。');
  }catch(error){if(workspace===currentWorkspace())toast(error.message||'提交未确认，请先核对示例图状态。');}
  finally{
   exampleRequests.delete(goal.id);button.disabled=false;
   if(workspace===currentWorkspace())await refresh?.();
  }
 });
 function analysisBar(g){
  const {analyst,outcome,reason,versionNote,count}=analysisStatus(g,state.flows?.supervisorVersion);
  const browser=pickBrowser?.browserStatus?.(g);
  const evidence=g.flow.nodes.find(n=>n.marketBrief||n.decisionBrief);
  const study=evidence?.marketBrief||evidence?.decisionBrief;
  const sources=new Set((study?.rows||[]).map(r=>r.source));
  const quote=g.flow.nodes.find(n=>n.capability==='sourcing.1688')?.offers?.length;
  const active=g.flow.modelCalls?.findLast(c=>c.status==='running');
  const modelBlock=selectionModelBlock(g);
  const canReplan=!modelBlock&&!g.paused&&!g.flow.model&&state.flows?.modelReady&&g.flow.status==='blocked'&&
   g.flow.nodes.some(n=>n.status==='needs_input'&&(
    /请连接.*模型|模型.*未连接/.test(n.error||'')||
    n.capability==='browser.investigate'&&needsTmallBrowser(g.flow.plan?.dispatch)));
  const waiting=!canReplan&&g.flow.nodes.find(n=>handoffSite(g,n));
  const handoff=waiting&&handoffSite(g,waiting);
  const reportWarning=['dmp','sycm','bi','chanmama'].includes(handoff)&&(legacyMenuStop(waiting)&&interruptedReport(g,waiting)?
   '上次在多个入口处暂停。继续后，总控会根据任务选择榜单。':waiting.error);
  const reroute=missingResearchRoute(g);
  const unscoped=!modelBlock&&g.stage==='review'&&!g.paused&&legacyOpenSelection(g);
  const warning=unscoped?'旧计划未限定经营品类，建议按岗位范围重新核实。':reroute?'原计划没有确定可用来源，请重新核对分工。':
   handoff==='1688'&&g.supplyBrowser==='chrome'?browser?.message||'请在本机 Chrome 的 1688 标签页核对报价。':
   canReplan?'当前空间已有分析模型，可在本任务重新规划。':
   handoff==='tmall'&&g.tmallBrowser==='chrome'?waiting.error||'请在本机 Chrome 的天猫标签页完成验证。':
   handoff?reportWarning||(handoffNames[handoff]||'常用网站')+(waiting.browserHandoff?' 需要登录或验证，请接管浏览器。':' 采集未完成，可登录后继续。'):versionNote||(['unpaired','login','verify','popup','unavailable','install'].includes(browser?.phase)&&browser.message);
  const mode=study?.design?.strategy||study?.strategy;
  const sourceStatus=!study?'':mode==='direct'?'按已有条件执行':study.review?.status==='rejected'?'未选定方向':
   study.tentative?'试样方向待验证':sources.size?'已核对 '+sources.size+' 个来源':evidence.marketBrief?'市场资料待核实':'资料待核实';
  const direct=g.flow.plan?.dispatch?.fitTarget==='常用网站'&&!g.flow.modelCalls?.length;
  const progress=goalResearchProgress(g);
  const status=progress?progress.status:direct?'浏览器直接读取 · 无需分析模型':[analyst||reason||outcome,active?'正在'+active.phase:count,g.flow.modelIssue?'模型调用已暂停':'',sourceStatus,quote?quote+' 款报价':''].filter(Boolean).join(' · ');
  return `<div class="analysis-bar" role="group" aria-label="本轮分析与排错">
   <button type="button" class="text-button" data-analysis-jump="${esc(g.id)}"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 16h14M5 13V9m5 4V4m5 9V7"/></svg>${g.flow.plan?.dispatch?.muyajuProcess?'选品计划':'深度分析'}</button>
   ${evidenceCount(g)?'<button type="button" class="text-button" data-evidence-jump="'+esc(g.id)+'">'+(g.flow.plan?.dispatch?.muyajuProcess?(expandedPanels.has(proofKey(g))?'收起依据':'核对依据'):'证据链')+'</button>':''}
   ${!g.paused&&g.stage==='review'&&currentMainPlan(g)?'<button type="button" class="text-button" data-designed-main="'+esc(g.id)+'" title="使用本轮复核的策划与同款实拍制作一张主图">按策划出图</button>':''}
   ${stageButton(g)}
   ${modelBlock?`<div role="status" class="decision-warning">${esc(modelBlockReason(modelBlock))}${modelChecks}</div>`:
    `<span role="status" ${warning||progress?.partial?'class="decision-warning"':''} title="${esc(warning||status)}">${esc(warning||status)}</span>`}
   ${modelBlock?modelReplan(g):unscoped?'<button type="button" class="text-button" data-flow-replan="'+esc(g.id)+'">按岗位品类重新规划</button>':reroute?'<button type="button" class="primary" data-flow-replan="'+esc(g.id)+'">重新评估分工与来源</button>':waiting?handoffButton(g,waiting):''}
   ${canReplan?'<button type="button" class="text-button" data-flow-replan="'+esc(g.id)+'">使用已连接模型重新规划</button>':''}
   <button type="button" class="text-button" data-analysis-export="${esc(g.id)}" title="下载 Markdown 文件，含报价和业务摘要，分享前请复核"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 3v10m-4-4 4 4 4-4M3 13v4h14v-4"/></svg>导出排错记录</button>
  </div>${browserSessions?.panel?.(g,waiting,handoff)||''}`;
 }
 document.addEventListener('click',async event=>{
  const button=event.target.closest('[data-selection-export]');
  if(!button||button.disabled)return;
  const workspace=currentWorkspace(),find=()=>state.goals.find(g=>g.id===state.goal&&g.id===button.dataset.selectionExport);
  const goal=find(),card=currentSelection(goal);
  if(!card)return;
  button.disabled=true;
  try{
   const {html,missingPicture,missingExample}=await selectionDocument(goal,{api,includeConcepts:true});
   const latest=find();
   if(workspace!==currentWorkspace()||currentSelection(latest)?.id!==card.id||latest.updatedAt!==goal.updatedAt)
    throw Error('工作空间或本轮结果已变化，请重新导出。');
   const url=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}));
   const link=document.createElement('a');
   link.href=url;link.download='选品报告-'+goal.id.slice(0,8)+'-v'+goal.version+'.html';
   document.body.append(link);link.click();link.remove();
   setTimeout(()=>URL.revokeObjectURL(url),30000);
   const missing=[missingPicture&&'主图',missingExample&&'示例图'].filter(Boolean).join('、');
   toast(missing?'已导出本轮报告。'+missing+'暂不可用，可稍后重新导出。':'已导出本轮选品报告。含业务资料，分享前请复核。');
  }catch(error){toast(error.message);}
  finally{button.disabled=false;}
 });
 document.addEventListener('input',e=>{
  if(!e.target.matches?.('[data-evidence-filter]'))return;
  const field=e.target,box=field.closest('.evidence-chain'),more=box.querySelector('.evidence-more');
  const query=field.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  let count=0;
  for(const item of box.querySelectorAll('.evidence-finding')){
   const text=item.textContent.toLowerCase();
   item.hidden=!query.every(term=>text.includes(term));
   if(!item.hidden)count++;
  }
  field.nextElementSibling.textContent=query.length?(count?'匹配 '+count+' 条':'没有匹配的证据'):'';
  if(query.length){
   more.dataset.original??=String(more.open);
   more.hidden=!more.querySelector('.evidence-finding:not([hidden])');
   more.open=!more.hidden;
   more.querySelector('summary').hidden=true;
  }else{
   more.hidden=false;
   if(more.dataset.original)more.open=more.dataset.original==='true';
   delete more.dataset.original;
   more.querySelector('summary').hidden=false;
  }
 });
 document.addEventListener('click',e=>{
  const button=e.target.closest('[data-analysis-export],[data-analysis-jump],[data-evidence-export],[data-evidence-jump]');
  if(!button)return;
  const {analysisExport,analysisJump,evidenceExport,evidenceJump}=button.dataset;
  const id=analysisExport||analysisJump||evidenceExport||evidenceJump;
  const g=state.goals.find(row=>row.id===id&&row.id===state.goal&&row.mode==='flow');
  if(!g)return;
  if(analysisJump||evidenceJump){
   const area=button.closest('.chat-area');
   if(evidenceJump&&g.flow.plan?.dispatch?.muyajuProcess){
    const key=proofKey(g);
    if(expandedPanels.has(key)){
     expandedPanels.delete(key);area.querySelector('.evidence-chain')?.remove();
     button.textContent='核对依据';return;
    }
    expandedPanels.add(key);
    area.querySelector('.chat-log').insertAdjacentHTML('beforeend',evidencePanel(g,esc,disclosure));
    button.textContent='收起依据';
   }
   const target=area.querySelector(evidenceJump?'.evidence-chain':'.analysis-summary');
   if(!target)return;
   if(evidenceJump&&!target.querySelector('details[open]'))target.querySelector('details').open=true;
   if(analysisJump){
    const history=target.closest('details.selection-history');
    if(history)history.open=true;
    const plan=target.querySelector('.selection-plan')?.closest('details');
    if(plan)plan.open=true;
   }
   target.focus({preventScroll:true});
   target.scrollIntoView({block:'start'});
   return;
  }
  const markdown=evidenceExport?evidenceMarkdown(g):decisionMarkdown(g,{serverVersion:state.flows?.supervisorVersion,pluginVersion:browserSessions?.reportPluginVersion?.(),images:state.images,browser:pickBrowser?.browserStatus?.(g)});
  if(!markdown)return;
  const url=URL.createObjectURL(new Blob([markdown],{type:'text/markdown;charset=utf-8'}));
  const a=document.createElement('a');
  a.href=url;a.download=(evidenceExport?'分析证据链-':'总控排错记录-')+g.id.slice(0,8)+'-v'+g.version+'.md';
  document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
  toast(evidenceExport?'已导出本轮结论和引用资料，分享前请复核。':'已导出本轮记录。文件含业务摘要与报价，分享前请复核。');
 });
 function discussion(g,messageView,legacyReport){
  const final=['review','completed'].includes(g.stage);
  const old=final&&!g.flow.plan?.dispatch?.muyajuProcess&&!g.messages.some(m=>m.reportVersion===g.version)?legacyReport?.(g):null;
  return `<div class="chat-area"${cdp.pairingAttributes(g)||pickBrowser?.pairingAttributes?.(g)||''}>${analysisBar(g)}<div class="chat-log" tabindex="0" aria-label="群聊消息记录">${discussionMessages(g,messageView)}${remakeAction(g)}${old?messageView({id:'report-'+g.version,derived:true,author:'目标总控',role:'coordinator',text:old.text,at:g.updatedAt,artifactIds:old.imageIds,links:[{title:'查看所选商品',url:old.source,snippet:''}]},g):''}</div><form id="chat-form" class="chat-composer flow-composer" novalidate data-goal="${g.id}">${discussionUI.composer(g)}<label class="sr-only" for="chat-input">目标讨论</label><textarea id="chat-input" aria-describedby="chat-error" rows="1" maxlength="2000" placeholder="${g.flow.status==='awaiting_context'?'在这里回复总控的问题…':'说说你的想法，或告诉总控下一步怎么做…'}">${esc(drafts[g.id]||'')}</textarea><select id="chat-target" hidden><option value="coordinator">总控</option></select><div class="composer-bottom">${discussionUI.uploadButton(g)}<div class="flow-send">${discussionUI.modelPicker(g)}<span>Enter 发送</span><button class="primary" type="submit">发送 ↑</button></div></div><p id="chat-error" class="form-error" role="alert"></p></form></div>`;}
 function context(g){
  const f=g.flow,blocked=f.nodes.filter(n=>['failed','needs_input','needs_capability'].includes(n.status));
  const done=f.nodes.filter(n=>n.status==='succeeded').length;
  return `<section class="context-section task-progress-section"><h3>执行进度</h3>
    <p class="progress-readout"><strong>${done}</strong> / ${f.nodes.length} 项任务完成</p>
    <progress class="progress-bar" max="${f.nodes.length||1}" value="${done}" aria-label="目标执行进度"></progress>
    ${blocked.length?`<p>待处理 · ${blocked.map(n=>esc(n.title)).join('、')}</p><button class="text-button" data-tab="tasks">查看阻塞与处理方式 →</button>`:''}</section>
   <div class="task-info-columns"><section class="context-section"><h3>任务范围</h3><div class="scope-row"><span>店铺</span><strong>${esc(g.scope.store)}</strong></div><div class="scope-row"><span>范围</span><strong>${esc(g.scope.sku)}</strong></div><div class="scope-row"><span>计划版本</span><strong>v${g.version}</strong></div></section>
   ${g.artifacts.some(a=>a.version===g.version&&a.status!=='superseded')?`<section class="context-section"><h3>本轮交付</h3><ul class="context-deliveries">${g.artifacts.filter(a=>a.version===g.version&&a.status!=='superseded').slice(-3).reverse().map(a=>`<li><button class="text-button" data-preview="${esc(a.id)}" data-parent="${esc(g.id)}">${esc(a.title)} ↗</button></li>`).join('')}</ul><button class="text-button" data-tab="artifacts">全部交付物 →</button></section>`:''}</div>
   ${/上架|铺货/.test(g.text)?`<section class="context-section"><h3>店铺上架</h3><p>此流程尚未向店铺提交上架。已有商品可在授权店铺中核对并提交。</p><button class="text-button" data-view="ai-config/stores">打开店铺商品管理 →</button></section>`:''}
   ${g.stage!=='completed'?`<section class="context-section task-control-section"><h3>运行控制</h3><button class="secondary" data-action="pause">${g.paused?'恢复执行':'暂停后续执行'}</button></section>`:''}`;
 }
 function dispatchSummary(g){
  const route=g.flow.plan.dispatch;
  const fit=({high:'高',partial:'部分适配',low:'低'})[route.fit]||'待评估';
  const skills=route.skills.filter(s=>s.id!=='browser.investigate'||route.sources!=='browser').map(s=>{
   const label=esc(s.name)+' v'+esc(s.version);
   return s.id===route.trial?.id&&route.trialStatus!=='saved'?label:'<a href="#ai-config/skills/'+encodeURIComponent(s.id)+'">'+label+'</a>';
  }).join('、');
  const result=route.trialStatus==='saved'?'已验证并保存为本空间技能':route.trialStatus==='not_saved'?'仅保留本次结果，未保存技能':route.trial?'试跑中，尚未保存技能':'';
  const growth=route.growth;
  const role=growth?.role;
  const published=growth?.status==='published';
  const stopped=['blocked','planning_failed','awaiting_context'].includes(g.flow.status)||g.paused;
  const details=growth?'<p><strong>'+(published?'已上架':growth.status==='probation'?'仅本次使用，待其他任务复测':growth.status==='held'?'仅本次使用':stopped?'试跑暂停':'能力试跑')+'</strong>　'+
   esc(growth.message||growth.hold||(stopped?'当前任务有待处理事项，新能力尚未上架。':role?'「'+role.name+'」将依据本轮结果接受独立复核。':'新方法在本任务内核验。'))+
   (published&&role&&state.workforce?.employees?.some(e=>e.id===role.id)?' <a href="#employees/'+encodeURIComponent(role.id)+'">查看数字员工 →</a>':'')+'</p>':'';
  const heading=route.muyajuProcess?'总控分工':'总控分工 · '+esc(route.employeeName);
  const sequence=[route.sources==='browser'&&'<a href="#ai-config/skills/browser.investigate">浏览器执行智能体</a>',skills,
   route.mixedSourcing&&'总控核对零售依据',route.mixedSourcing&&'1688 查价',route.planning&&'产品策划'].filter(Boolean).join('　→　');
  const fitNote='<p>'+esc(route.fitTarget||'任务')+'适配度 · '+esc(fit)+'　'+esc(route.reason)+'</p>';
  const methods='<small>'+sequence+(result&&!growth?'　·　'+result:'')+'</small>';
  return '<section class="selection-dispatch"><h3>'+heading+'</h3>'+
   (growth?details+methods+selectionPlan(g)+'<details><summary>查看最初分工依据</summary>'+fitNote+'</details>':fitNote+selectionPlan(g)+methods)+
   (!route.planning&&g.stage==='review'&&opportunityCard(g)?'<button type="button" class="text-button" data-tab="facts">回填采购资料，继续产品策划 →</button>':'')+'</section>';
 }
 function opportunityCard(g){
  return g.artifacts.find(row=>row.version===g.version&&row.opportunity&&!['superseded','revision_requested'].includes(row.status));
 }
 function businessForms(g){
  const dispatch=g.flow.plan?.dispatch;
  const planning=g.flow.nodes.some(n=>n.capability==='planning.position');
  const card=opportunityCard(g);
  const follow=card&&!planning&&g.stage==='review';
  const fields=' data-goal="'+esc(g.id)+'" data-version="'+g.version+'"';
  if(g.stage==='completed'||g.paused)return '';
  let html='';
  if(planning||follow){
   const brief=g.skillData?.copyBrief||{};
   const input=(key,title,placeholder,required=true)=>'<label>'+title+'<input name="'+key+'" value="'+esc(brief[key]||'')+'" maxlength="150" placeholder="'+placeholder+'" '+(required?'required':'')+'></label>';
   const choices=follow?'<fieldset><legend>继续做哪些策划</legend>'+[['main','主图'],['detail','详情页'],['sku','SKU'],['video','视频分镜']].map(([key,name])=>'<label class="supply-check"><input type="checkbox" name="outputs" value="'+key+'" '+(['main','detail'].includes(key)?'checked':'')+'>'+name+'</label>').join('')+'</fieldset>':'';
   const valid=brief.confirmed===true&&(!card||brief.opportunityId===card.id);
   const waiting=dispatch&&g.flow.nodes.some(n=>n.capability==='analysis.opportunity')&&!card;
   html+='<section class="selection-data"><h3>我方产品资料</h3>'+
    (card?'<p>选品方向　'+esc(card.opportunity.direction)+'　<button class="text-button" data-preview="'+esc(card.id)+'" data-parent="'+esc(g.id)+'">查看交接单 ↗</button></p>':'')+
    '<p class="field-hint">'+(waiting?'等待本轮选品交接单。收到采购反馈后，在这里填写我方能兑现的产品事实。':'仅填写采购、样品或我方产品资料已经确认的内容。竞品描述和采购目标不作为我方承诺。')+'</p>';
   if(card?.opportunity?.concept&&!planning)html+='<p class="field-hint">交接单附有内部策划提案。确认实物资料后，可沿用本轮依据生成内容方案，采购决定仍需另行确认。</p>';
   else if(dispatch?.muyajuProcess&&card&&card.opportunity.decision!=='advance')html+='<p class="field-hint">本轮选品仍需补证或暂缓。请先核对交接单。补充产品资料可以评估方案，不表示总控已建议采购。</p>';
   if(!waiting)html+='<form data-biz-input="product" '+fields+' data-opportunity="'+esc(card?.id||'')+'">'+
    '<div class="supply-grid">'+input('productName','产品名称','已确认的商品名称')+input('sku','SKU 或规格（按策划出图时需要）','款号、规格或颜色',false)+
    input('source','事实来源','样品记录、采购回执或产品手册')+input('channel','销售渠道（可选）','例如天猫店铺',false)+'</div>'+
    '<label>已确认的产品事实，每行一项<textarea rows="4" name="facts" maxlength="6000" required placeholder="逐条填写材质、接口、配件、规格等已核实的事实">'+esc(Array.isArray(brief.facts)?brief.facts.join('\n'):'')+'</textarea></label>'+choices+
    '<label class="supply-check"><input name="confirmed" type="checkbox" required>我已核对'+(card?'本轮交接单和':'')+'我方产品资料，同意按这些事实策划</label>'+
    '<p class="form-error" role="alert"></p><button class="primary" type="submit">'+(valid?'更新资料并重新策划':'确认资料并继续策划')+'</button></form>';
   html+='</section>';
  }
  if(dispatch){
   const slow=g.flow.nodes.some(n=>n.status==='needs_input'&&!n.capability.startsWith('planning.'));
   const table=g.skillData?.table||{};
   html+='<details class="selection-data" '+(slow?'open':'')+'><summary>'+(dispatch.consumer?'补充天猫评论或问答':'补充分析资料')+'</summary>'+
    '<p class="field-hint">'+(dispatch.consumer?'请保留评价内容、SKU 和日期。问大家单列，移除昵称、电话和订单号。':'支持带表头的 CSV，或从表格中直接复制粘贴。请注明统计窗口与来源。')+' 保存后只重做受影响的步骤。</p>'+
    '<form data-biz-input="table" '+fields+'><label>来源<input name="source" maxlength="150" value="'+esc(table.source||'')+'" required placeholder="例如店铺导出 · 近 30 天"></label>'+
    '<label>导入 CSV 文件<input type="file" accept=".csv,text/csv" name="csvFile"></label>'+
    '<label>数据内容<textarea name="csv" rows="6" maxlength="90000" required placeholder="'+(dispatch.consumer?'评价内容,SKU,日期,问大家':'日期,商品,成交量')+'">'+esc(table.csv||'')+'</textarea></label>'+
    '<p class="form-error" role="alert"></p><button class="primary" type="submit">保存资料并继续</button></form></details>';
  }
  return html;
 }
 document.addEventListener('change',async e=>{
  const field=e.target;
  if(field?.name!=='csvFile')return;
  const form=field.closest('form[data-biz-input]'),file=field.files[0];
  if(!form||!file)return;
  const error=form.querySelector('.form-error');error.textContent='';
  try{
   if(file.size>360000)throw Error('请选择更小的 CSV 文件，或在新建任务时上传完整附件。');
   const text=await file.text();
   if(text.length>90000||text.includes('\uFFFD'))throw Error('请使用 UTF-8 编码、9 万字以内的 CSV 文件。');
   form.elements.csv.value=text;
   if(!form.elements.source.value)form.elements.source.value=file.name.slice(0,150);
  }catch(err){error.textContent=err.message;}
 });
 document.addEventListener('submit',async e=>{
  const f=e.target;
  if(!f.dataset?.bizInput)return;
  e.preventDefault();
  const values=new FormData(f),button=e.submitter,info=f.querySelector('.form-error');
  const get=key=>String(values.get(key)||'').trim();
  info.textContent='';button.disabled=true;
  try{
   const payload={expectedVersion:Number(f.dataset.version),data:{}};
   if(!get('source'))throw Error('请注明资料来源');
   if(f.dataset.bizInput==='table'){
    let csv=get('csv');
    if(csv.split(/\r?\n/)[0].includes('\t'))csv=csv.split(/\r?\n/).map(line=>line.split('\t').map(cell=>'"'+cell.replaceAll('"','""')+'"').join(',')).join('\n');
    const checked=readBusinessTable(csv,{maxRows:3000,maxChars:90000});
    if(!checked.rows.length)throw Error('需要表头和至少一条记录。');
    payload.data.table={csv,source:get('source')};
   }else{
    if(!get('productName')||!get('facts')||!values.has('confirmed'))throw Error('请填写并确认我方商品资料');
    payload.data.copyBrief={productName:get('productName'),sku:get('sku'),source:get('source'),channel:get('channel'),facts:get('facts').split(/\r?\n/).map(s=>s.trim()).filter(Boolean),confirmed:true,opportunityId:f.dataset.opportunity||null};
    if(f.elements.outputs){
     payload.planningOutputs=values.getAll('outputs');
     if(!payload.planningOutputs.length)throw Error('请至少勾选一项策划内容。');
    }
   }
   await act('inputs',payload,f.dataset.goal);
   toast('资料已保存，可在执行步骤查看进度。');
   render(true);
  }catch(err){info.textContent=err.message;}
  finally{button.disabled=false;}
 });
 function extraFacts(g){
  return businessForms(g)+`<details class="task-extra-facts"><summary>补充结构化业务数据（高级）</summary><form id="flow-data-form" data-goal="${g.id}"><label>业务数据 JSON<textarea name="data" rows="8" spellcheck="false">${esc(JSON.stringify(g.skillData||{},null,2))}</textarea></label><p class="field-hint">用于已有账单、候选商品等结构化数据。仅更新受影响的步骤。</p><p class="form-error" role="alert"></p><button class="secondary" type="submit">保存数据并继续</button></form></details>`;
 }
 document.addEventListener('submit',async e=>{if(!['flow-settings-form','flow-data-form'].includes(e.target.id))return;e.preventDefault();const f=e.target,b=e.submitter;b.disabled=true;try{const values=Object.fromEntries(new FormData(f));if(f.id==='flow-settings-form')await api('flows/settings',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:state.flows.settings.revision,modelId:values.modelId,reviewModelId:values.reviewModelId||null,autoPublish:values.autoPublish==='on',framework:true,parallel:Number(values.parallel),maxNodes:Number(values.maxNodes),maxCalls:Number(values.maxCalls),monitorReports:values.monitorReports==='on'})});else await act('inputs',{data:JSON.parse(values.data)},f.dataset.goal);await refresh();toast('已保存');}catch(error){f.querySelector('.form-error').textContent=error.message;}finally{b.disabled=false;}});
 document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-flow-replan],[data-flow-retry],[data-flow-save],[data-flow-template],[data-flow-retry-gaps],[data-flow-retry-empty]');
  if(!b||b.disabled)return;
  b.disabled=true;
  try{
   if(b.dataset.flowTemplate){
    const t=state.flows.templates.find(t=>t.id===b.dataset.flowTemplate);
    openCreate('按“'+t.name+'”的方法，完成：','analysis',null,null,null,t);
    return;
   }
   const id=b.dataset.flowReplan||b.dataset.flowSave||b.dataset.goal;
   if(b.dataset.flowRetryEmpty){
    const {version,run,flowRetryEmpty}=b.dataset;
    const retry=emptyStationRetry(state.goals.find(g=>g.id===id&&String(g.version)===version));
    if(id!==state.goal||!retry||retry.report.id!==flowRetryEmpty||run!==retry.report.runId)
     return toast('任务进度已变化，请查看当前步骤。');
    return await act('retryEmptyStation',{expectedVersion:Number(version),nodeId:flowRetryEmpty,runId:run},id);
   }
   if(b.dataset.flowRetryGaps){
    const {version,run,reportRun,flowRetryGaps}=b.dataset;
    const retry=selectionGapRetry(state.goals.find(g=>g.id===id&&String(g.version)===version));
    if(id!==state.goal||!retry||retry.failed.id!==flowRetryGaps||run!==retry.failed.runId||reportRun!==retry.report.runId)
     return toast('任务进度已变化，请查看当前步骤。');
    return await act('retryReportGaps',{expectedVersion:Number(version),nodeId:flowRetryGaps,runId:run,reportRunId:reportRun},id);
   }
   if(b.dataset.modelReplanVersion){
    const current=state.goals.find(g=>g.id===id&&String(g.version)===b.dataset.modelReplanVersion);
    if(state.goal!==id||!current||!selectionModelBlock(current))return toast('任务进度已变化，请查看当前步骤。');
    return await act('replan',{expectedVersion:current.version},id);
   }
   if(b.dataset.previousImage&&!window.confirm('将重新提交一次生图，可能产生用量。已有选品结果会保留。确认继续？'))return;
   if(b.dataset.flowSave){
    await api(`flows/goals/${id}/template`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({expectedVersion:state.goals.find(g=>g.id===id).version})});
    await refresh();toast('已沉淀为可复用任务流');
   }else await act(b.dataset.flowReplan?'replan':'retry',b.dataset.flowRetry?{nodeId:b.dataset.flowRetry,previousImageJob:b.dataset.previousImage,confirmUnknown:!!b.dataset.previousImage}:{},id);
  }catch(error){toast(error.message);}finally{b.disabled=false;}
 });
 document.addEventListener('click',async event=>{
  const button=event.target.closest('[data-cdp-preview]');if(!button)return;
  const goal=state.goals.find(g=>g.id===button.dataset.goal),node=goal?.flow.nodes.find(n=>n.id===button.dataset.cdpPreview&&n.capability==='cdp.preview');
  if(!node)return;
  try{await cdp.execute(goal,node);}catch(error){toast(error.message);}
 });
 return {syncSelectionReader,panel,page,attachEditor,discussion,remakeAction,context,extraFacts,label,stepLabel,nodeIssue,researchProgress,needsResearchSources,needsTmallBrowser,selectionExport};
}
