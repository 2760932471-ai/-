import {createRuntimePanel} from './runtime-panel.js';
import {createRecordUI} from './record-management.js';
import {supervisorVersion} from './deliberation.js';
import {legacyOpenSelection} from './selection-example.js';
import {requestAPI} from './api-response.js';
import {createTaskAttachmentUI} from './task-attachment-ui.js';
import {createOfficeExport} from './office-export.js';
import {createBrowserSessions} from './browser-sessions.js';
import {createTmallBrowser} from './tmall-browser.js';
import {createPickBrowser} from './pick-browser.js';
import {createSupplyBrowser} from './supply-browser.js';
import {businessBrief,sourcingReport,sourcingIntent} from './sourcing.js';
import {createFlowsUI,hasPartialFlowDelivery} from './flows.js';
import {createImagesUI} from './images.js';
import {initializeSelects} from './selects.js';
import {createSetupUI} from './setup.js';
import {createContentUI} from './content.js';
import {createDiscussionUI} from './discussion.js';
import {createPlanningUI} from './planning.js';
import {createBusinessUI} from './business.js';
import {createKnowledgeUI} from './knowledge.js';
import {createSourcesUI} from './sources.js';
import {createConnectorsUI} from './connectors.js';
import {createArtifactReviews} from './artifact-reviews.js';
import {createWorkforceUI} from './workforce.js';
const $=s=>document.querySelector(s);
$('.skip-link').addEventListener('click',event=>{event.preventDefault();(state.creating?$('#new-title'):$('#main')).focus();});
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const paths={search:'M10 3a7 7 0 1 0 .01 0 M15 15l6 6',chat:'M4 4h16v12H9l-5 4z',photo:'M3 4h18v16H3z M3 16l5-5 4 4 3-3 6 6 M15 8h.01',chart:'M3 3v18h18 M7 16v-4 M12 16V8 M17 16V5',arrow:'M5 12h14 M13 6l6 6-6 6',back:'M19 12H5 M11 6l-6 6 6 6',clock:'M12 3a9 9 0 1 0 .01 0 M12 7v5l3 2',grid:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',layers:'m12 3 10 5-10 5L2 8z M2 12l10 5 10-5 M2 16l10 5 10-5',users:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M17 4a4 4 0 0 1 0 8',file:'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v6h6 M8 13h8 M8 17h6',link:'M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2 M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2'};
Object.assign(paths,{
 'workflow':'M3 3h6v5H3z M14 9.5h7v5h-7z M3 16h6v5H3z M9 5.5h2.5v13H9 M11.5 12H14',
 'library':'M3 4.7c3.8-.9 6.5-.5 9 1.3 2.5-1.8 5.2-2.2 9-1.3v13.8c-3.8-.9-6.5-.5-9 1.5-2.5-2-5.2-2.4-9-1.5z M12 6v14',
 'step-list':'M8 6h13 M8 12h9 M8 18h13 M3.8 5a1 1 0 1 0 0 2a1 1 0 1 0 0-2 M3.8 11a1 1 0 1 0 0 2a1 1 0 1 0 0-2 M3.8 17a1 1 0 1 0 0 2a1 1 0 1 0 0-2',
 'operations':'M3 3h7v9H3z M14 3h7v5h-7z M3 16h7v5H3z M14 12h7v9h-7z',
 'switch-space':'m8 8 4-4 4 4m-8 8 4 4 4-4',
 'chevron-right':'m9 5 7 7-7 7',
 'paperclip':'M8 13l7-7a2.6 2.6 0 0 1 3.7 3.7l-9 9a4.5 4.5 0 0 1-6.4-6.4l9-9',
 'close':'M6 6l12 12M18 6 6 18',
 'download':'M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4',
 'task-list':'M8 5H5a1.5 1.5 0 0 0-1.5 1.5v13A1.5 1.5 0 0 0 5 21h14a1.5 1.5 0 0 0 1.5-1.5v-13A1.5 1.5 0 0 0 19 5h-3 M9 3h6v4H9z M7 12l1 1 2-2 M12.5 12H17 M7.5 17H9 M12.5 17H17',
 'chevron-right':'m9 5 7 7-7 7',
 'check':'m5 12 4.5 4.5L19 7',
 'plus':'M12 5v14 M5 12h14',
 'task-review':'M9 4H5a1 1 0 0 0-1 1v15a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V5a1 1 0 0 0-1-1h-4 M9 2.5h6v4H9z m-.5 11 2.5 2.5 4.5-5',
 'task-hold':'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z M9.5 9v6 M14.5 9v6',
 'task-progress':'M4 15h3l3.5-7 3 9 2.5-5h4'
});
const icon=name=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]||paths.file}"/></svg>`;
document.querySelectorAll('[data-icon]').forEach(e=>e.innerHTML=icon(e.dataset.icon));
const stageNames={facts:'等待资料',plan:'待确认计划',draft:'待准备草案',approval:'待我审批',ready:'待提交',submitted:'待核验',observing:'观察中',review:'待验收',completed:'已结束'};
const taskNames={completed:'已完成',pending:'待开始',active:'进行中',approval:'待审批',waiting:'等待资料',paused:'已暂停',observing:'观察中',confirmation:'待确认',acceptance:'待验收'};
const artNames={revision_requested:"需要修改",draft:'草案',accepted:'已验收',verified:'已模拟核验',superseded:'已替代'};
const viewNames={overview:'任务',operations:'运营工作台',employees:'数字员工',tasks:'执行明细',knowledge:'知识库','ai-config':'AI基础能力配置',runs:'运行记录',flows:'任务流',artifacts:'交付物'};
const tabNames={discussion:'讨论',tasks:'执行步骤',artifacts:'交付物',review:'复盘',facts:'资料',details:'详情'};
let state={connectors:null,flows:null,images:null,workspaces:[],integrations:null,knowledge:null,sources:null,workforce:null,goals:[],agents:[],runs:[],view:'overview',configTab:'models',goal:sessionStorage.getItem('selectedGoal'),tab:'discussion',filter:'all'};
let fingerprint='',drafts={},targets={},intents={},positions={},sending=new Set(),busy=false,createStep=1,preview=null,sourceGoal=null,createPermission='draft',changeEpoch=0;
sessionStorage.removeItem('platformToken');
async function api(route, options) { return requestAPI(route,options,sessionStorage.getItem('workspaceId')||'default'); }
function canEnter(health){
 const locked=health.authenticationRequired&&!health.authenticated;
 if(locked)clearTaskDraftSession();
 if(locked&&state.agents.length){location.reload();return false;}
 $('#login-screen').hidden=!locked;document.querySelector('.shell').hidden=!!locked;
 $('#logout').hidden=!health.authenticationRequired||locked;
 if(locked){
  const hint=health.accessMode!=='account'?'服务端仍在运行旧版本，请更新并重启后端。':(location.protocol!=='https:'||!health.secureTransport)?'请通过 HTTPS 打开工作台，并核对服务端 HTTPS 代理配置。':!health.accountReady?'管理员尚未初始化。请在服务端设置初始账号密码后重启。':'';
  const first=$('#login-form').hidden;
  $('#login-hint').textContent=hint;$('#login-hint').hidden=!hint;$('#login-form').hidden=!!hint;
  if(!hint&&first)$('#login-form').elements.username.focus();
 }
 return !locked;
}
// Assign a stable ID to a flow discussion before sending. A lost HTTP
// reply may be retried by the user in this tab without charging twice.
const pendingDiscussion=new Map();
async function post(route,input){
 const goalId=input.kind==='message'&&route.match(/^goals\/([^/]+)\/actions$/)?.[1];
 if(!goalId||input.requestId||!state.goals.some(g=>g.id===goalId&&g.mode==='flow'))return submitPost(route,input);
 const key=JSON.stringify([browserWorkspace(),goalId]),signature=JSON.stringify(input);
 let pending=pendingDiscussion.get(key);
 if(pending?.signature!==signature){
  pending={signature,requestId:globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)};
  pendingDiscussion.set(key,pending);
 }
 try{
  const result=await submitPost(route,{...input,requestId:pending.requestId});
  if(pendingDiscussion.get(key)===pending)pendingDiscussion.delete(key);
  return result;
 }catch(error){
  if(!error.retryable&&pendingDiscussion.get(key)===pending)pendingDiscussion.delete(key);
  throw error;
 }
}
async function submitPost(route,input){
 if(route==='goals'&&tmallBrowser.preferred?.())input={...input,tmallBrowser:'chrome'};
 if(route==='goals'&&state.agentBrowser&&supplyBrowser.preferred())input={...input,supplyBrowser:'chrome'};
 const options={method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)};
 if(route==='goals'||/^goals\/[^/]+\/actions$/.test(route)&&(
    ['replan','retry'].includes(input.kind)||input.kind==='message'&&/^(?:请|那就)?(?:继续|接着做|重试)/.test(input.text.trim()))){
  const space=browserWorkspace();
  await browserSessions.restoreReports?.();
  if(space!==browserWorkspace())throw Error('工作空间已切换，请在当前空间重新提交。');
 }
 return api(route,options);
}
const current=()=>state.goals.find(g=>g.id===state.goal);
const agentName=id=>state.workforce?.employees.find(e=>e.id===id)?.name||state.agents.find(a=>a.id===id)?.name||'数字员工';
const shortName=id=>agentName(id).replace(' Agent','');
const date=v=>new Date(v).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
const money=v=>'¥'+Number(v).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
const badge=(text,blue=false)=>`<span class="badge ${blue?'blue':''}">${esc(text)}</span>`;
function toast(text){$('#toast').textContent=text;$('#toast').classList.add('visible');setTimeout(()=>$('#toast').classList.remove('visible'),4000);}
function heading(title,desc){return `<div class="page-heading"><div><h1>${title}</h1><p>${desc}</p></div><button class="primary" data-new>＋ 新建任务</button></div>`;}
function empty(text,desc){return `<div class="empty-state"><h2>${text}</h2><p>${desc}</p><button class="primary" data-new>新建目标 ↗</button></div>`;}
function scopeRow(label,value){return `<div class="scope-row"><span>${label}</span><strong>${esc(value)}</strong></div>`;}
function taskInfoPanel(view, contents){
 return `<div class="tab-scroll task-detail-panel task-info-page ${view}"><div class="task-info-card">${contents}</div></div>`;
}
function context(g){
 if(g.mode==='flow')return taskInfoPanel('task-detail-view',flowsUI.context(g));
 const done=g.tasks.filter(t=>t.status==='completed').length;
 const members=`<div class="member"><span class="avatar">你</span><div><strong>你</strong><small>目标负责人 · 审批与验收</small></div></div><div class="member"><span class="avatar">AI</span><div><strong>${esc(g.coordinator)}</strong><small>统一协调目标与任务</small></div></div>${discussionUI.people(g).map(id=>`<button class="member" data-mention="${id}"><span class="avatar">${esc(shortName(id).slice(0,1))}</span><div><strong>${esc(agentName(id))}</strong><small>${g.mode==='team'?esc(state.workforce?.employees.find(e=>e.id===id)?.readiness.label||'员工'):g.mode==='platform'?'代码 / HTTP 能力':'历史演示能力'}</small></div><span>@</span></button>`).join('')}`;
 return taskInfoPanel('task-detail-view',`
  <section class="context-section task-progress-section"><div class="context-title"><h3>目标进展</h3>${badge(g.paused?'已暂停':stageNames[g.stage],true)}</div>
   <p class="progress-readout"><strong>${done}</strong> / ${g.tasks.length} 项任务完成 · 计划 v${g.version}</p>
   <progress class="progress-bar" value="${done}" max="${g.tasks.length||1}" aria-label="已完成任务"></progress></section>
  <div class="task-info-columns"><section class="context-section"><h3>业务范围</h3>${scopeRow('店铺',g.scope.store)}${scopeRow('平台',g.scope.platform)}${scopeRow('SKU',g.scope.sku)}${scopeRow('执行边界',g.permission==='approval'?'发布前审批':'只准备草案')}<p>${esc(g.criterion)}</p></section>
   <section class="context-section"><h3>协作成员</h3>${members}</section></div>
  <section class="context-section task-control-section"><div><h3>运行控制</h3><p>${g.stage==='completed'?'目标已结束，历史成果已保留。':'暂停后将停止推进后续步骤，任务讨论仍可继续。'}</p></div>
   ${g.stage!=='completed'?`<button class="secondary" data-action="pause">${g.paused?'恢复目标推进':'暂停目标推进'}</button>`:''}</section>`);
}
let inboxFilter='all', historySearch='', historySort='updated', historyReturn=null;
const blockedStep=n=>['needs_input','failed','needs_capability'].includes(n.status);
const needsEvidence=g=>g.stage==='review'&&g.flow?.supervision?.verdict?.state==='partial';
function goalInboxState(g){
 const status=g.flow?.status||g.stage;
 if(g.stage==='completed')return {label:'已完成',group:'done',tab:'artifacts',action:'查看成果'};
 if(g.paused)return {label:'已暂停',group:'paused',tab:'tasks',action:'查看断点'};
 if(g.runtimeAttention)return g.runtimeAttention.state==='reviewing'?
  {label:'复核中',group:'active',tab:'tasks',action:'查看进度'}:{label:'待核对',group:'attention',tab:'tasks',action:'查看异议'};
 if(needsEvidence(g))return {label:'待补证',group:'attention',tab:'tasks',action:'查看缺口'};
 if(g.stage==='review')return {label:'待验收',group:'review',tab:'artifacts',action:'查看交付物'};
 if(status==='awaiting_context')return {label:'等你回复',group:'attention',tab:'discussion',action:'回复问题'};
 if(g.flow?.planningHold)return {label:'等待核对规划回执',group:'paused',tab:'tasks',action:'查看记录'};
 if(g.flow?.plan?.outcomes){
  const stopped=g.flow.nodes.filter(blockedStep);
  if(stopped.length){
   const user=stopped.find(n=>n.handling?.owner==='user'),n=user||stopped[0];
   return {label:n.handling?.label||'已暂停',group:user?'attention':'paused',tab:'tasks',action:user?'查看所需条件':'查看进度'};
  }
 }
 if(hasPartialFlowDelivery(g))return {label:'部分完成',group:'attention',tab:'tasks',action:'查看进度'};
 if(['blocked','planning_failed','approval','facts'].includes(status)||g.flow?.nodes?.some(blockedStep)||['needs_input','failed'].includes(g.runtime?.status)||(!g.flow&&g.tasks?.some(t=>['approval','waiting','confirmation'].includes(t.status))))return {label:'待处理',group:'attention',tab:'tasks',action:'去处理'};
 return {label:'进行中',group:'active',tab:'tasks',action:'查看进度'};
}
const inboxFilters=[['all','全部任务'],['active','执行中'],['review','待验收'],['done','已完成'],['attention','待处理'],['paused','已暂停']];
function historyDetail(g,status){
 if(status.group==='done'||status.group==='review')return g.artifacts?.filter(a=>a.status!=='superseded'&&a.version===g.version).at(-1)?.title||'';
 if(g.flow?.question)return g.flow.question;
 if(g.flow?.status==='planning_failed')return g.flow.error||'任务规划失败';
 const blocked=g.flow?.nodes?.find(blockedStep);
 if(blocked){
  const issue=flowsUI.nodeIssue(blocked);
  return issue&&issue!==blocked.title?blocked.title+(blocked.missing?.length&&(!blocked.failureKind||blocked.failureKind==='missing_input')?' · 待补资料：':' · ')+issue:blocked.title;
 }
 const tasks=g.tasks||[];
 const step=tasks.find(t=>['waiting','approval','confirmation','acceptance','active'].includes(t.status))||tasks.find(t=>t.status!=='completed');
 return step?.title||g.flow?.plan?.name||'';
}
function historyRow({g,status,detail}){
 const tasks=g.tasks||[];
 const done=tasks.filter(t=>t.status==='completed').length;
 const updated=g.updatedAt||g.createdAt;
 const next=['attention','paused','active'].includes(status.group)?taskDestination(g):{tab:status.tab,label:status.action};
 const progress=tasks.length?done+' / '+tasks.length+' 步完成':'待规划';
 const owner=g.assignedEmployeeName||g.coordinator||(g.mode==='flow'?'目标总控':'—');
 return `<li>
  <button class="inbox-row" data-open="${esc(g.id)}" data-open-tab="discussion"><span class="history-title"><span class="history-icon">${icon('file')}</span><span class="history-name"><strong>${esc(g.displayTitle||g.text)}</strong>${detail?`<small title="${esc(detail)}">${esc(detail)}</small>`:''}</span></span></button>
  <span class="history-owner">${esc(owner)}</span>
  <button class="history-open" data-open="${esc(g.id)}" data-open-tab="${next.tab}" data-open-focus="${next.focus||''}" data-step-id="${esc(next.node||'')}" aria-label="${esc(g.displayTitle||g.text)}：${esc(next.label)}" title="${esc(progress+' · '+next.label)}"><span class="history-state ${status.group}">${status.group==='active'?'执行中':status.label}</span></button>
  <div class="history-time record-time"><time datetime="${esc(updated)}">${updated?date(updated):'—'}</time>${recordUI.task(g)}</div></li>`;
}
function historyParts(){
 const rows=state.goals.map(g=>{
  const status=goalInboxState(g);
  return {g,status,detail:historyDetail(g,status)};
 });
 const filters=inboxFilters.filter(([key])=>!['paused','attention'].includes(key)||inboxFilter===key||rows.some(r=>r.status.group===key));
 const query=historySearch.trim().toLocaleLowerCase();
 const matching=rows.filter(({g,detail})=>!query||[g.displayTitle,g.text,detail,g.assignedEmployeeName,g.coordinator].some(v=>v?.toLocaleLowerCase().includes(query)));
 const visible=matching.filter(r=>inboxFilter==='all'||r.status.group===inboxFilter).sort(({g:a},{g:b})=>{
  if(historySort==='name')return (a.displayTitle||a.text).localeCompare(b.displayTitle||b.text,'zh-CN');
  if(historySort==='created')return Date.parse(b.createdAt)-Date.parse(a.createdAt);
  const difference=Date.parse(b.updatedAt||b.createdAt)-Date.parse(a.updatedAt||a.createdAt);
  return historySort==='oldest'?-difference:difference;
 });
 const filtersHTML=filters.map(([key,label])=>{
  const count=key==='all'?matching.length:matching.filter(r=>r.status.group===key).length;
  return `<button data-inbox-filter="${key}" aria-pressed="${inboxFilter===key}" title="${count} 项">${label}</button>`;
 }).join('');
 const rowsHTML=visible.length?`<div class="history-columns"><span>任务名称</span><span>负责员工</span><span>状态</span><label class="history-sort-field"><select id="history-sort" aria-label="任务排序">${[['updated','最近更新'],['created','最近创建'],['name','名称排序'],['oldest','最早更新']].map(([value,label])=>`<option value="${value}" ${historySort===value?'selected':''}>${label}</option>`).join('')}</select></label></div><ul class="history-rows">${visible.map(historyRow).join('')}</ul>`:`<div class="history-empty">${icon('task-list')}<h2>${query?'没有找到匹配的任务':rows.length?'没有符合此状态的任务':'还没有任务'}</h2>${query?'<button class="text-button" data-clear-search>清除搜索</button>':rows.length?'<button class="text-button" data-inbox-filter="all">查看全部任务</button>':'<p>新建任务后，可以在这里跟进执行、查看交付物。</p>'}</div>`;
 return {filtersHTML,rowsHTML,count:visible.length};
}
function workspaceHome(){
 const {filtersHTML,rowsHTML,count}=historyParts();
 return `<section class="task-history" aria-labelledby="history-title">
  <header class="history-heading"><div><h1 id="history-title">任务</h1><p>发起新任务，或回到正在推进的工作。</p></div>${browserWorkspace()==='sofia'?'<button type="button" data-sofia-studio class="secondary">'+icon('photo')+'素材创作</button>':''}</header>
  <nav class="history-filters" aria-label="按任务状态筛选">${filtersHTML}</nav>
  <section class="history-panel" aria-labelledby="history-list-title"><div class="history-controls">
   <div class="history-count"><h2 id="history-list-title">任务列表</h2><small id="history-visible-count" aria-live="polite">${count} 项</small></div>
   <label class="history-search"><span aria-hidden="true">${icon('search')}</span><input type="search" id="history-search" aria-label="搜索任务或当前事项" placeholder="搜索名称或内容" value="${esc(historySearch)}" maxlength="200"></label>
   ${recordUI.bin()}<button class="primary" data-new>${icon('plus')}新建任务</button>
  </div><div id="history-result">${rowsHTML}</div></section></section>`;
}
function workspace(){
 if(state.creating)return '';
 const g=current();
 if(state.home||!g)return workspaceHome();
 const sections={discussion,tasks:goalTasks,artifacts:goalArtifacts,review:reviewView,facts:factsView,details:context};
 const status=g.paused?'已暂停':needsEvidence(g)?'待补证':g.mode==='flow'?flowsUI.label(g.flow.status):stageNames[g.stage];
 const tabs=Object.entries(tabNames).map(([key,label])=>{
  const selected=state.tab===key;
  return `<button role="tab" id="task-tab-${key}" aria-selected="${selected}" tabindex="${selected?0:-1}" aria-controls="task-section" class="${selected?'active':''}" data-tab="${key}">${label}${key==='artifacts'&&g.artifacts.length?' '+g.artifacts.length:''}</button>`;
 }).join('');
 return `<div class="workbench"><section class="goal-space">
  <header class="goal-header"><button class="back-to-goals" data-inbox-home>${icon('back')} 返回任务列表</button>
   <div class="goal-header-top"><h2>${esc(g.displayTitle||g.text)}</h2>${badge(status,true)}<button type="button" class="runtime-trigger" data-runtime-goal="${esc(g.id)}">依据与用量${g.execution?.issues?.some(q=>q.state==='open')?' · 待复核':''}</button>${recordUI.task(g)}</div>
   ${g.assignedEmployeeId?`<button class="text-button goal-lead" data-view="employees/${esc(encodeURIComponent(g.assignedEmployeeId))}">${g.flow?.plan?.dispatch?.commission?.mode==='lead'?'主办人':g.flow?.plan?.dispatch?.muyajuProcess?'取证岗位':'负责人'} · ${esc(g.assignedEmployeeName)} ↗</button>`:''}
  </header>
  <div class="goal-tabs" role="tablist" aria-label="任务内容">${tabs}</div>
  <div class="goal-content" role="tabpanel" id="task-section" aria-labelledby="task-tab-${state.tab}" tabindex="0">${sections[state.tab](g)}</div>
 </section></div>`;
}
document.addEventListener('keydown',e=>{
 const tab=e.target.closest('.goal-tabs [role=tab]');
 if(!tab)return;
 const tabs=Array.from(tab.parentElement.children);
 const index=tabs.indexOf(tab);
 const next={ArrowRight:(index+1)%tabs.length,ArrowLeft:(index+tabs.length-1)%tabs.length,Home:0,End:tabs.length-1}[e.key];
 if(next===undefined)return;
 e.preventDefault();
 tabs[next].click();
});

// Discussion links describe the live task. Opening one never approves or executes a step.
function taskDestination(g){
 const tasks=g.tasks||[],completed=tasks.filter(t=>t.status==='completed').length;
 const task=tasks.find(t=>!['pending','completed'].includes(t.status))||tasks.find(t=>t.status==='pending');
 const base={title:task?.title||'执行计划',meta:tasks.length?`${completed} / ${tasks.length} 步完成`:'',tab:'tasks',focus:'action',icon:'task-list'};
 if(g.paused)return {...base,status:'已暂停',focus:'resume',label:'查看恢复选项',icon:'task-hold'};
 if(g.stage==='completed')return {...base,title:'交付已验收',tab:'review',focus:'section',label:'查看验收记录',icon:'check'};
 if(g.runtimeAttention)return {...base,title:g.runtimeAttention.state==='reviewing'?'正在核对原文和岗位意见':'有待处理的核对事项',label:'查看依据',status:g.runtimeAttention.state==='reviewing'?'复核中':'待核对',icon:'task-review'};
 if(g.stage==='review'&&artifactReviews.qualitativeFile(g))return {...base,title:'定性选品报告已生成',status:needsEvidence(g)?'待补证':'待验收',tab:needsEvidence(g)?'tasks':'artifacts',focus:'section',label:needsEvidence(g)?'查看缺口':'查看报告与验收',icon:'task-review'};
 if(needsEvidence(g))return {...base,title:'阶段报告已生成，仍需核实依据',status:'待补证',tab:'tasks',focus:'section',label:'查看缺口',icon:'task-review'};
 if(g.stage==='review')return {...base,title:'交付物已就绪',status:'待验收',tab:'artifacts',focus:'section',label:'验收交付物',icon:'task-review'};
 if(g.mode==='flow'){
  const flow=g.flow;
  if(flow.status==='awaiting_context')return {...base,title:flow.question||'补充任务信息',status:'等待你的回复',tab:'discussion',focus:'reply',label:'回复问题'};
  const blocked=flow.nodes.find(n=>['needs_input','failed','needs_capability'].includes(n.status));
  if(blocked){
   if(flow.plan?.outcomes&&blocked.handling?.label)return {...base,title:blocked.title,status:blocked.handling.label,focus:'intervention',node:blocked.id,label:'查看处理记录',icon:'task-hold'};
   if(blocked.question)return {...base,title:blocked.question,status:'等你回复',tab:'discussion',focus:'reply',node:blocked.id,label:'回复问题'};
   if(blocked.capability==='browser.investigate'&&flowsUI.needsTmallBrowser(flow.plan?.dispatch)&&!flow.model&&state.flows?.modelReady)
    return {...base,title:'分析模型已就绪',status:'原任务需要重新规划',focus:'intervention',node:blocked.id,label:'查看继续选项',icon:'task-hold'};
   const label=flowsUI.needsResearchSources(g,blocked)?'查看缺少的资料':blocked.capability==='sourcing.1688'?'查看采集进度':blocked.capability==='product.compare'?'核对候选报价':'处理这一步';
   return {...base,title:blocked.title,status:flowsUI.stepLabel(blocked),focus:'intervention',node:blocked.id,label,icon:'task-hold'};
  }
  const running=flow.nodes.find(n=>['running','waiting_external'].includes(n.status));
  const next=running||flow.nodes.find(n=>n.status==='pending'&&(n.dependsOn||[]).every(id=>flow.nodes.some(step=>step.id===id&&step.status==='succeeded')));
  if(next)return {...base,title:next.title,status:flowsUI.researchProgress(next)?.label||(next.status==='pending'?'等待执行':flowsUI.label(next.status)),focus:'step',node:next.id,label:'查看步骤详情',icon:'task-progress'};
  return {...base,title:flow.plan?.name||'规划执行步骤',status:flowsUI.label(flow.status),label:flow.status==='planning_failed'?'查看规划问题':'查看执行计划'};
 }
 if(g.production&&g.production.blocked)return {...base,status:'制作受阻',label:'查看制作要求',icon:'task-hold'};
 if(g.stage==='draft'&&g.runtime?.status==='needs_input')return {...base,status:'待补资料',tab:'facts',focus:'section',label:'补充业务资料',icon:'task-hold'};
 if(g.stage==='draft'&&g.runtime?.status==='failed')return {...base,status:'执行受阻',label:'查看失败原因',icon:'task-hold'};
 if(g.stage==='plan'&&g.planProposal)return {...base,title:'分工草案待确认',status:'待确认',focus:'proposal',label:'核对分工草案'};
 if(g.stage==='plan'&&g.teamSelection==='auto'&&g.matching?.missing?.length)return {...base,title:'调整任务分工',status:'待补成员',tab:'discussion',focus:'team',label:'查看能力缺口',icon:'task-hold'};
 const labels={facts:'核对业务资料',plan:'核对执行计划',draft:'查看执行步骤',approval:'审核发布内容',ready:'核对提交内容',submitted:'核对发布回执',observing:'查看观察数据'};
 return {...base,status:stageNames[g.stage],tab:g.stage==='facts'?'facts':'tasks',focus:g.stage==='facts'?'section':'action',label:labels[g.stage]||'查看执行计划',icon:g.stage==='approval'?'task-review':'task-list'};
}
function taskLinkAttributes(next){
 return `data-tab="${next.tab}" data-task-destination="${next.focus}" ${next.node?`data-step-id="${esc(next.node)}"`:''}`;
}
function discussionTask(g){
 const next=taskDestination(g),meta=[next.meta,next.status].filter(Boolean).join(' · ');
 return `<button type="button" class="discussion-task" ${taskLinkAttributes(next)}>
  <span class="discussion-task-icon">${icon(next.icon)}</span><span class="discussion-task-body"><strong class="discussion-task-title">${esc(next.title)}</strong>${meta?`<small class="discussion-task-meta">${esc(meta)}</small>`:''}</span>
  <span class="discussion-task-link">${esc(next.label)} ${icon('chevron-right')}</span></button>`;
}
function focusTaskDestination(destination,nodeId){
 const panel=$('#task-section');
 if(!panel)return;
 const escapedId=CSS.escape(nodeId||'');
 const targets={
  action:'[data-current-task-action]',proposal:'.planning-panel',resume:'[data-action="pause"]',
  reply:'#chat-input',team:'[data-team-edit]',intervention:`[data-flow-intervention="${escapedId}"], [data-flow-node="${escapedId}"]`,
  step:`[data-flow-node="${escapedId}"]`,section:'.tab-scroll h2, .tab-scroll h3'
 };
 const target=panel.querySelector(targets[destination])||panel.querySelector('[data-current-task-action]')||panel;
 if(destination==='step'){const details=target.querySelector('details');if(details)details.open=true;}
 const enclosing=target.closest('details');
 if(enclosing)enclosing.open=true;
 if(!target.matches('button,textarea,input,[tabindex]'))target.tabIndex=-1;
 target.focus({preventScroll:true});
 target.scrollIntoView({block:'nearest'});
}
function openTaskDestination(id,tab,destination,nodeId){
 const focus=()=>{if(state.goal===id&&state.tab===tab)focusTaskDestination(destination,nodeId);};
 if(state.view==='overview'&&!state.home&&state.goal===id&&state.tab===tab){focus();return;}
 openGoal(id,tab);
 focus();
 // Reapply after the router processes the same navigation in its hashchange listener.
 window.addEventListener('hashchange',focus,{once:true});
}
function messageAttachment(g,id){
 const a=g.artifacts.find(a=>a.id===id);
 if(!a)return '';
 const archived=a.selectionExample&&(a.version!==g.version||legacyOpenSelection(g));
 const media=archived?'<small>历史构图，仅供核对原记录。</small>':a.imageJobId?imagesUI.thumbnail(a.imageJobId):'';
 return media+`<button class="event-link" data-preview="${esc(id)}" data-parent="${esc(g.id)}">${icon('file')} ${esc(a.title)} →</button>`;
}
function messageView(m,g){const source=g.messages.find(x=>x.id===m.replyTo);
 const report=m.reportVersion===g.version&&g.mode==='flow'?sourcingReport(g):null;
 const currentReport=report&&m.text===report.text;
 const filesLink=g.attachments?.length&&m.role==='human'&&m.id===g.messages[0]?.id
  ?`<button class="message-attachments" type="button" data-tab="facts" aria-label="查看 ${g.attachments.length} 个任务附件">${icon('paperclip')}<span>${g.attachments.length} 个附件</span>${icon('chevron-right')}</button>`:'';
 const outcome=currentReport?`<div class="chat-outcome"><small>${esc(report.verdict)}</small><h3>${esc(report.selection.title)}</h3><p>${report.candidateCount} 款候选中选出 · ${report.selection.margin==null?'单件收益待核算':'预计单件收益 ¥'+report.selection.margin.toFixed(2)}</p>${report.mainReports.map(text=>`<p class="image-use-note">${esc(text)}</p>`).join('')}<button class="primary" data-tab="artifacts">查看选品报告 ${icon('arrow')}</button></div>`:'';
 return `<article class="chat-message ${m.role}${m.reportVersion?' decision-message':''}"><span class="avatar">${m.role==='human'?'你':m.role==='coordinator'?'AI':esc(m.author.slice(0,1))}</span><div class="message-body"><div class="message-meta"><strong>${esc(m.author)}${m.chatModelName&&m.role!=='human'?' · '+esc(m.chatModelName):''}</strong><span>${m.role==='human'?'人类':m.workflow==='check'?'本地能力检查':m.workflow==='handoff'?'任务接收':m.workflow==='delivery'?'实际交付':m.role==='agent'?'专业 Agent':'目标统筹'}</span><time>${date(m.at)}</time></div><div class="message-bubble">${source?`<div class="message-quote">回复：${esc(source.text.slice(0,75))}</div>`:''}${currentReport?outcome:artifactReviews.selectionOutcome(g,m)||esc(m.text)}</div>${filesLink}${(m.links||[]).map(l=>/^https?:\/\//.test(l.url)?`<article class="message-source"><a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.title)} ↗</a><p>${esc(l.snippet)}</p></article>`:'').join('')}${m.mentionAll?`<p class="broadcast-receipt">已通知本群 ${m.targets.length} 位员工${m.skippedTargets?.length?` · ${m.skippedTargets.length} 位暂不可用，已跳过`:""}</p>`:""}${(m.artifactIds||m.upstreamArtifactIds||[]).map(id=>messageAttachment(g,id)).join('')}${imagesUI.chatCard(m,g)}${m.derived?'':discussionUI.controls(m,g)}${m.card==='facts'?`<button type="button" class="text-button message-resource" data-tab="facts" data-task-destination="section">查看相关资料 ${icon('chevron-right')}</button>`:''}</div></article>`;}
const expandedPanels=new Set();
function collaborationPanel(g){
 if(g.production)return imagesUI.productionCard(g);
 if(g.mode!=='team'||g.stage==='completed')return '';
 const plan=g.planProposal||g.executionPlan,checks=g.planProposal?.checks||g.collaboration?.checks||[];
 const missing=[...new Set(checks.filter(c=>c.status==='missing').flatMap(c=>c.missing||[]))];
 const unmatched=g.matching?.missing||[],completed=g.runtime?.completed||[];
 const ids=g.planProposal?plan.steps.map(s=>s.employeeId):g.members;
 const people=ids.map(id=>{
  const employee=state.workforce?.employees.find(e=>e.id===id);
  const step=plan?.steps?.find(s=>s.employeeId===id)||g.collaboration?.steps?.find(s=>s.employeeId===id);
  const skills=(step?.skillIds||employee?.skillIds||[]).map(id=>state.workforce?.skills.find(s=>s.id===id)?.name).filter(Boolean);
  return {id,name:step?.employeeName||agentName(id),duty:step?.objective||skills.join('、')||employee?.instructions||'职责待确认'};
 });
 const next=people.find(p=>!completed.includes(p.id));
 const blocked=['needs_input','failed'].includes(g.runtime?.status),review=g.stage==='review',planning=g.stage==='plan';
 const teamEdit='<button class="text-button" data-team-edit>调整分工</button>';
 const facts=style=>`<button class="${style}" data-tab="facts">补充资料</button>`;
 let title='团队正在执行',tone='working',issue='',actions='';
 if(g.paused){
  title='任务已暂停';tone='paused';actions=actionButton('pause','恢复执行');
 }else if(review){
  title='员工交付情况';tone='complete';
  actions='<button class="text-button" data-tab="artifacts">查看全部交付物</button>';
 }else if(planning){
  tone='ready';
  if(unmatched.length){
   title='需要调整分工';tone='attention';issue=unmatched.join('；');
   actions='<button class="primary" data-team-edit>调整目标与成员</button>';
  }else if(g.planProposal){
   title='请审阅新的分工';actions='<button class="primary" data-tab="tasks">审阅分工草案</button>'+teamEdit;
  }else if(!g.collaboration&&!g.executionPlan){
   title='请确认团队分工';actions=actionButton('plan','确认分工并开始')+actionButton('kickoff','检查分工与资料',true)+teamEdit;
  }else{
   title='请确认团队分工';
   if(missing.length)tone='attention';
   actions=missing.length?facts('primary')+actionButton('plan','按现有资料开始',true):actionButton('plan','确认分工并开始');
   actions+=teamEdit;
  }
  if(missing.length&&!issue){issue='待补资料：'+missing.join('、');}
 }else if(blocked){
  title=g.runtime.status==='needs_input'?'需要补充资料':'执行中断';tone='attention';
  issue=g.runtime.missing?.length?g.runtime.missing.join('、'):g.runtime.error||'';
  actions=g.runtime.status==='needs_input'?facts('primary')+actionButton('retry','从这里继续',true):actionButton('retry','重试当前步骤')+facts('text-button');
 }else if(next){
  title=(g.researchRequest?'正在查找资料':next.name+'正在处理');
 }
 if(g.research&&!g.paused&&!review&&(planning||blocked))actions+=actionButton('research',g.researchRequest?'正在查找资料…':'查找可用来源',true,g.researchRequest?'disabled':'');
 const names=people.slice(0,2).map(p=>p.name.replace(/数字员工$/,'')).join('、');
 const summary=people.length?[people.length+' 位员工',names+(people.length>2?' 等':''),planning&&missing.length?missing.length+' 项资料待补':''].filter(Boolean).join(' · '):'待安排成员';
 const rows=people.map((person,i)=>{
  const current=!planning&&!review&&next?.id===person.id;
  const status=review||completed.includes(person.id)?'已交付':planning?'':current?(g.paused?'已暂停':blocked?'待处理':'当前负责'):'待交接';
  const artifact=review&&g.artifacts.find(item=>item.agent===person.id&&item.version===g.version&&item.status!=='superseded');
  const statusView=artifact?`<button class="text-button assignment-state" data-preview="${esc(artifact.id)}" data-parent="${esc(g.id)}" aria-label="预览${esc(person.name)}的${esc(artifact.title)}">预览成果</button>`:status?`<span class="assignment-state">${status}</span>`:'';
  return `<li><span class="assignment-person" aria-hidden="true">${i+1}</span><span class="assignment-duty"><strong>${esc(person.name)}</strong><small>${esc(person.duty)}</small></span>${statusView}</li>`;
 }).join('');
 const issueContent=planning&&!g.paused&&!unmatched.length&&missing.length>3
  ?`<details class="assignment-missing" data-missing-checklist="missing-${esc(g.id)}" ${expandedPanels.has('missing-'+g.id)?'open':''}><summary>待补资料 · ${missing.length} 项 ${icon('chevron-right')}</summary><ul>${missing.map(item=>`<li>${esc(item)}</li>`).join('')}</ul></details>`
  :issue?`<p class="assignment-issue">${esc(issue)}</p>`:'';
 return `<details class="collaboration-status team-assignment" data-collaboration="${esc(g.id)}" data-tone="${tone}" ${expandedPanels.has(g.id)?'open':''}><summary class="assignment-summary"><span class="assignment-mark">${icon('users')}</span><span class="assignment-heading"><strong>${esc(title)}</strong><small>${esc(summary)}</small></span><svg class="assignment-chevron" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="m5 8 5 5 5-5"/></svg></summary><div class="assignment-body">${issueContent}${rows?`<ol class="assignment-list" aria-label="员工交付顺序" data-selection="${g.teamSelection==='auto'?'auto':'manual'}">${rows}</ol>`:''}${actions?`<footer class="assignment-actions">${actions}</footer>`:''}</div></details>`;
}
function discussion(g){if(g.mode==='flow')return discussionTask(g)+flowsUI.discussion(g,messageView,sourcingReport);const target=targets[g.id]||'coordinator',intent=intents[g.id]||'discuss';return `${discussionUI.toolbar(g)}${imagesUI.goalAction(g)}${discussionTask(g)}<div class="chat-area"><div class="chat-log" tabindex="0" aria-label="群聊消息记录">${g.messages.map(m=>messageView(m,g)).join('')}${collaborationPanel(g)}<div class="chat-queue" role="status">${g.repliesPaused?`AI 回复已暂停 · ${g.queue.length} 条待处理`:g.queue.length?`数字员工正在协调回复 · ${g.queue.length} 条待处理`:''}</div></div><form id="chat-form" class="chat-composer" novalidate data-goal="${g.id}">${discussionUI.composer(g)}<label class="sr-only" for="chat-input">群聊消息</label><textarea id="chat-input" rows="1" required maxlength="2000" placeholder="说点什么… 输入 @ 可选员工或所有员工" aria-describedby="chat-input-help">${esc(drafts[g.id]||'')}</textarea><div class="composer-bottom"><div class="composer-shortcuts">${discussionUI.uploadButton(g)}<button type="button" class="text-button" data-chat-choose aria-label="在消息中插入提及" title="在消息中插入 @">@</button><span>输入 @ 提及员工或所有员工</span><span class="sr-only" id="chat-input-help">Enter 发送，Shift + Enter 换行</span></div><div class="composer-send">${discussionUI.modelPicker(g)}<button class="primary" type="submit" ${sending.has(g.id)?'disabled':''}>${sending.has(g.id)?'发送中…':'发送 ↗'}</button></div></div><details class="chat-options"><summary>消息设置</summary><div class="composer-tools"><label for="chat-target">发送给</label><select id="chat-target"><option value="coordinator">数字员工协调</option>${discussionUI.people(g).map(id=>`<option value="${id}" ${target===id?'selected':''}>@${esc(shortName(id))}</option>`).join('')}</select><label class="sr-only" for="chat-intent">消息用途</label><select id="chat-intent">${[['discuss','讨论 / 提问'],['context','补充背景'],['change','请求变更']].map(([v,n])=>`<option value="${v}" ${intent===v?'selected':''}>${n}</option>`).join('')}</select><button type="button" class="text-button reply-pause" data-action="pauseReplies">${g.repliesPaused?'恢复 AI 回复':'暂停 AI 回复'}</button></div></details><p id="chat-error" role="alert"></p></form></div>`;}
function actionButton(kind,text,secondary=false,extra=''){return `<button class="${secondary?'secondary':'primary'}" data-action="${kind}" ${extra}>${text}</button>`;}
function actionCard(g){if(g.paused)return `<section class="action-card"><h3>目标推进已暂停</h3><p>讨论和查看历史不受影响；恢复后从当前检查点继续。</p><div class="action-buttons">${actionButton('pause','恢复目标推进')}</div></section>`;
 if(g.production)return imagesUI.productionCard(g);
 if(['platform','team'].includes(g.mode)&&g.stage==='draft')return platformRuntime(g);
 let title='',desc='',detail='',buttons='';
 if(g.stage==='facts'){title='先核验商品事实，再准备上新';desc='请录入并确认材质、适用规格、成本和库存。代码 Agent 将校验必需信息与配置的价差约束。';buttons='<button class="primary" data-tab="facts">查看并确认资料 →</button>';}
 if(g.stage==='plan'){title='核对执行计划';desc=g.mode==='team'?`核对下方 ${g.members.length} 位员工的分工后，即可开始执行。`:'确认后将按下方步骤执行。';buttons=actionButton('plan','确认计划',false,g.planProposal||g.matching?.missing?.length?'disabled':'')+(g.mode==='team'?'<button class="secondary" data-team-edit>调整成员</button><button class="text-button" data-tab="facts">补充业务资料</button>':'');}
 if(g.stage==='draft'){title='准备有来源的交付物';desc=g.kind==='listing'?'基于已确认样例规格生成标题、参数与售价草案。':'生成分析建议结构；未连接经营数据，不会声称已验证经营结论。';buttons=actionButton('draft','生成演示草案');}
 if(g.stage==='approval'){title=`请审批：新增商品发布 · v${g.version}`;desc='此次授权只覆盖当前版本的单次发布，不包含投放、调价或后续自动经营。';detail=publishDetails(g);buttons=actionButton('approve',g.mode==='platform'?'批准并提交此版本（模拟）':'批准此版本')+'<button class="secondary" data-reject>退回修改</button>';}
 if(g.stage==='ready'){title=`v${g.version} 已批准，尚未提交`;desc='请核对批准内容。此按钮只产生演示回执，不连接真实店铺。';detail=publishDetails(g);buttons=actionButton('execute','模拟提交发布');}
 if(g.stage==='submitted'){title=g.execution.status==='mismatch'?'回读不一致，保持待核验':'请求已提交，等待状态核验';desc=g.execution.status==='mismatch'?g.execution.error+'。重试只回读，不再次发布。':'提交成功不代表上架成功，需要比对平台 SKU、标题、售价与可售状态。';detail=`<p class="note">演示回执 ${esc(g.execution.receipt)} · ${date(g.execution.submittedAt)}</p>`;buttons=actionButton('verify',g.execution.status==='mismatch'?'重试模拟回读':'模拟核验通过')+actionButton('verify','演示回读不一致',true,'data-mismatch="true"');}
 if(g.stage==='observing'){title='核验通过，进入经营观察';desc='观察窗口为上架后7天。尚无实际经营结果；可载入虚构账单体验复盘。';buttons=actionButton('observe','载入 7 天演示观察数据');}
 if(g.stage==='review'){title=g.review?'经营复盘已准备，等待验收':'交付物已准备，等待验收';desc=g.review?'请检查观察窗口、费用口径与目标差距。演示结果不能用于证明真实经营提升。':'此目标只准备草案或建议。请查看交付内容，再决定是否结束。';buttons=`<button class="primary" data-tab="review">查看${g.review?'经营复盘':'交付验收'} →</button>`;}
 if(g.stage==='completed'){title='目标已结束，结果已保留';desc='讨论可以继续。需要新的分析或优化时，另建下一轮目标。';buttons='<button class="secondary" data-followup>创建下一轮优化目标 ↗</button>';}
 if(g.kind==='listing'&&['plan','draft','approval','ready'].includes(g.stage))buttons+='<button class="text-button" data-edit>调整发布内容</button>';
 return `<section class="action-card"><div class="action-kicker">当前事项</div><h3>${title}</h3><p>${desc}</p>${detail}<div class="action-buttons">${buttons}</div></section>`;
}
function publishDetails(g){return `<div class="inline-facts"><span>作用范围<strong>${esc(g.scope.store)} / ${esc(g.scope.sku)}</strong></span><span>变更前<strong>无平台商品（模拟新增）</strong></span><span>发布标题<strong>${esc(g.proposal.title)}</strong></span><span>售价 / 库存<strong>${money(g.proposal.price)} / ${g.facts.stock} 件</strong></span></div><p>成本 ${money(g.facts.cost)}，不含完整平台、履约与广告费用，不能作为贡献利润结论。</p><button class="text-button" data-tab="artifacts">先预览当前版本草案 →</button>`;}
function stepNeedsAttention(t){return ['approval','confirmation','acceptance','waiting','paused'].includes(t.status);}
function stepOwner(t,node){
 if(['approval','confirmation','acceptance'].includes(t.status)||/^(负责人验收|验收|审批|确认(?:协作|分析|分工))/.test(t.title))return '任务负责人';
 if(node?.assignment?.employeeName)return node.assignment.employeeName;
 if(t.owner==='coordinator')return '总控';
 if(t.owner==='任务实例')return '任务流执行';
 return state.workforce?.employees?.find(e=>e.id===t.owner)?.name||state.agents.find(a=>a.id===t.owner)?.name||t.owner||'待分配';
}
function tasksRows(g){
 return (g.tasks||[]).map((t,i)=>`<li class="task-row ${esc(t.status)}" data-status="${esc(t.status)}" data-step="${esc(t.id)}">
   <span class="task-number" aria-hidden="true">${t.status==='completed'?icon('check'):i+1}</span>
   <div class="task-text"><strong>${esc(t.title)}</strong><small>${esc(stepOwner(t))}</small></div>
   ${badge(taskNames[t.status]||t.status,stepNeedsAttention(t)||t.status==='active')}</li>`).join('');
}
const expandedPlans=new Set();
document.addEventListener('toggle',event=>{
 const id=event.target.dataset?.taskPlanning;
 if(!id||!event.target.isConnected)return;
 if(event.target.open)expandedPlans.add(id);else expandedPlans.delete(id);
},true);
function goalTasks(g){
 if(g.mode==='flow')return `<div class="tab-scroll task-detail-panel">${flowsUI.panel(g)}</div>`;
 const tasks=g.tasks||[],done=tasks.filter(t=>t.status==='completed').length;
 const plan=g.production?'':planningUI.panel(g);
 const proposal=Boolean(plan&&g.planProposal&&g.stage==='plan'&&!g.paused);
 const planLabel=g.stage==='plan'?'查看与调整分工':'查看分工记录';
 const otherPlan=plan&&!proposal?`<details class="task-planning" data-task-planning="${esc(g.id)}" ${expandedPlans.has(g.id)?'open':''}><summary>${planLabel}</summary>${plan}</details>`:'';
 const audit=g.audit||[];
 return `<div class="tab-scroll task-detail-panel"><div class="task-plan-card">
  <div data-current-task-action tabindex="-1">${proposal?plan:actionCard(g)}</div>
  <section class="task-steps" aria-label="执行步骤"><div class="task-steps-heading"><h3>执行步骤</h3><small>${done} / ${tasks.length} 步已完成</small><progress value="${done}" max="${tasks.length||1}" aria-label="执行进度"></progress></div>
   <ol class="task-step-list">${tasksRows(g)}</ol></section>
  ${otherPlan}
  ${g.criterion?`<div class="task-criterion"><strong>验收标准</strong><p>${esc(g.criterion)}</p></div>`:''}
  ${audit.length?`<details class="audit-list"><summary>操作记录 <span>${audit.length}</span></summary>${[...audit].reverse().map(a=>`<div class="audit-row"><small>${date(a.at)}</small><div><strong>${esc(a.action)} · v${a.version}</strong><p>${esc(a.detail)}</p></div></div>`).join('')}</details>`:''}</div></div>`;
}
function artifactCard(a,g){return `<article class="artifact-card"><div class="artifact-top">${icon('file')}${badge(artNames[a.status],a.status==='draft')}</div><h3>${esc(a.title)}</h3>${a.imageJobId?imagesUI.thumbnail(a.imageJobId):''}<p>${esc(g.text)}</p><small>v${a.version} · ${esc(g.scope.sku)}</small><p>${esc(a.evidence)}</p>${artifactReviews.controls(g,a)}<div class="artifact-actions"><button class="text-button" data-preview="${a.id}" data-parent="${g.id}">预览完整内容 ↗</button><button class="text-button" data-download="${a.id}" data-parent="${g.id}">下载${officeFormat(a)?' '+officeFormat(a):''} ↓</button></div></article>`;}
function goalArtifacts(g){
 let content;
 if(state.deliveryFile){
  const file=g.artifacts.find(item=>encodeURIComponent(item.id)===state.deliveryFile);
  const {passed,total,label}=artifactReviews.progress(g);
  content=`<div class="delivery-backrow"><button class="text-button" data-tab="artifacts">${icon('back')} 返回交付文件</button><small>${passed} / ${total} 份已通过 · ${esc(label)}</small></div>${artifactReviews.detail(g,file)}`;
 }else{
  content=artifactReviews.listing(g)+deliveryReport(g);
 }
 return `<div class="tab-scroll task-detail-panel delivery-content">${content}</div>`;
}
function deliveryReport(g){
 const report=['review','completed'].includes(g.stage)?sourcingReport(g):null;
 const images=report?.imageIds.map(id=>g.artifacts.find(a=>a.id===id)).filter(Boolean)||[];
 if(report){
  const pictures=images.map(a=>`<button class="report-image" data-preview="${esc(a.id)}" data-parent="${esc(g.id)}">${imagesUI.thumbnail(a.imageJobId)}<span>${esc(a.title)} · 查看原图</span></button>`).join('');
  return `<section class="panel delivery-report"><header class="report-head"><h2>选品交付报告 · ${esc(report.verdict)}</h2><span>计划 v${g.version}</span></header><div class="report-summary ${pictures?'has-pictures':''}"><div><h3 class="report-pick">${esc(report.selection.title)}</h3><a href="${esc(report.source)}" target="_blank" rel="noopener noreferrer">查看所选商品 ↗</a></div>${pictures?'<div class="report-pictures">'+pictures+'</div>':''}</div><dl class="decision-metrics"><div><dt>候选商品</dt><dd>${report.candidateCount} <small>款</small></dd></div><div><dt>采购展示价</dt><dd>¥${esc(report.selection.price)}</dd></div><div><dt>${report.periodGoal?'按历史销量估算贡献':'预计单件收益'}</dt><dd>${(report.periodGoal?report.selection.periodMargin:report.selection.margin)===null?'待核算':'¥'+(report.periodGoal?report.selection.periodMargin:report.selection.margin).toFixed(2)}</dd></div></dl>${report.paragraphs.slice(1).map(line=>`<p>${esc(line)}</p>`).join('')}${flowsUI.remakeAction(g)}</section>`;
 }
 return '';
}
function factsView(g){
 const files=attachmentUI.materials(g);
 let content;
 if(g.mode==='flow'||g.production||g.mode==='team'){
  const sources=`<div class="task-info-columns">${knowledgeUI.goal(g)}${sourcesUI.goal(g)}</div>`;
  if(g.mode==='flow')content=flowsUI.extraFacts(g)+sources;
  else if(g.production)content=contentUI.facts(g)+sources;
  else content=contentUI.facts(g)+businessUI.facts(g)+sources+workforceUI.businessFacts(g,platformFacts(g));
 }else content=g.mode==='platform'?platformFacts(g):legacyFacts(g);
 return taskInfoPanel('task-facts-view',files+content);
}
function legacyFacts(g){
 if(g.kind!=='listing')return `<section class="task-record-facts"><h3>经营资料范围</h3><table class="fact-table"><tr><th>店铺</th><td>${esc(g.scope.store)}</td></tr><tr><th>数据范围</th><td>商品、订单、平台费用与广告费用</td></tr><tr><th>接入状态</th><td>未接入。分析建议仅展示格式，不能据此作出经营决策。</td></tr></table><div class="note">生产接入后，每项分析结论需关联可追溯的数据来源和观察时间。</div><button class="secondary" data-tab="tasks">返回任务计划 →</button></section>`;
 const f=g.facts;return `<section class="task-record-facts"><div class="section-title"><h3>商品事实卡</h3>${badge(f.confirmed?'已确认样例':'待核验',true)}</div><p class="field-hint">商品规格必须来自权威资料，不能由模型猜测补全。</p><table class="fact-table"><caption>${esc(g.scope.product)} · ${esc(g.scope.sku)}</caption>${[['材质',f.material],['接口',f.connector],['采购成本',f.cost===null?'待确认':money(f.cost)],['可售库存',f.stock===null?'待确认':f.stock+' 件'],['资料来源',f.source],['确认记录',f.confirmed?f.confirmedBy+' · '+date(f.confirmedAt):'尚未确认']].map(([k,v])=>`<tr><th>${k}</th><td>${esc(v)}</td></tr>`).join('')}</table><div class="note">全部为虚构样例。原型不会将聊天中的规格直接写入此卡；真实上传、ERP对接与来源冲突处理后续接入。</div>${!f.confirmed?actionButton('facts','载入并确认演示资料',false,g.paused?'disabled':''):'<button class="primary" data-tab="tasks">查看任务计划 →</button>'}${g.paused?'<p class="field-hint">目标暂停中，请从目标详情恢复后再确认。</p>':''}</section>`;}
function reviewView(g){const r=g.review||(g.kind==='analysis'?g.analysis:null);let body='';if(r){body=`<div class="section-title"><h3>经营复盘</h3>${badge(g.review?'虚构样例':'录入账单 · 代码计算')}</div><p class="field-hint">${esc(r.window)} · ${esc(r.source)}</p><div class="review-stats"><div><span>净销售额</span><strong>${money(r.netSales)}</strong></div><div><span>贡献利润</span><strong>${money(r.profit)}</strong></div><div><span>贡献利润率</span><strong>${r.rate===null?'—':esc(r.rate)+'%'}</strong></div></div><table class="fact-table"><caption>贡献利润 = 净销售额 − 全部归属可变成本</caption>${[['净销售额',r.netSales],['商品成本',r.goods],['平台与支付费用',r.fees],['履约费用',r.fulfillment],['归因广告费用',r.ads],['售后额外损失',r.returns],['其他可变费用',r.other],['贡献利润',r.profit]].map(([k,v])=>`<tr><th>${k}</th><td>${money(v)}</td></tr>`).join('')}</table><div class="note">净销售额已扣除退款本金；售后损失只记额外成本，避免重复扣减。<br>${esc(r.result)}</div>`;}
 else if(['review','completed'].includes(g.stage))body=`<h3>交付验收</h3><p class="field-hint">本目标仅准备${g.mode==='flow'?'任务流成果':g.production?'商品图片':g.contentDraft?'内容草稿':g.kind==='listing'?'上新草案':'分析建议'}，没有执行真实或模拟发布。</p><div class="note">验收标准：${esc(g.criterion)}</div>${g.artifacts.filter(a=>a.version===g.version).map(a=>artifactCard(a,g)).join('')}`;
 else {const next=taskDestination(g);body=`<h3>复盘等待中</h3><p class="field-hint">${g.permission==='approval'?'先完成发布核验，再观察7天数据。动作核验通过与经营达标是两个不同结果。':'完成交付物后，在这里确认验收。'}</p><div class="note">当前没有足够资料评估结果，不将缺失数据展示为零收入。</div><button class="secondary" ${taskLinkAttributes(next)}>${esc(next.label)}</button>`;}
 if(g.stage==='review')body+=`${artifactReviews.summary(g)}<div class="action-buttons"><button class="primary" data-tab="artifacts">逐份验收交付文件</button><button class="text-button" data-tab="discussion">继续讨论</button></div>${g.paused?'<p class="field-hint">目标暂停中，请先恢复。</p>':''}`;
 if(g.stage==='completed')body+='<div class="note">负责人已验收，目标已结束。历史结果和讨论将保留。</div><button class="primary" data-followup>创建下一轮优化目标 ↗</button>';
 return `<div class="tab-scroll">${body}</div>`;}
function recordStatus(label,tone){
 return `<span class="ledger-badge ${tone}">${esc(label||'未知')}</span>`;
}
function stepStatus(task){
 const tone=task.status==='completed'?'good':stepNeedsAttention(task)?'attention':task.status==='active'?'progress':'neutral';
 return recordStatus(taskNames[task.status]||task.status,tone);
}
function stepRecord(goal,task){
 const node=goal.flow?.nodes?.find(n=>n.id===task.id);
 const runId=node?.runId||task.runId;
 const run=runId?state.runs.find(r=>r.id===runId):null;
 const at=task.updatedAt||node?.finishedAt||run?.finishedAt||node?.startedAt||run?.startedAt||task.createdAt;
 return {goal,task,node,run,runId,at,owner:stepOwner(task,node)};
}
function stepFilterMatches(t){
 return state.filter==='all'||(state.filter==='attention'&&stepNeedsAttention(t))||(state.filter==='active'&&['active','observing'].includes(t.status))||(state.filter==='completed'&&t.status==='completed');
}
function ledgerOptions(options,current){
 return options.map(([value,label])=>`<option value="${value}"${value===current?' selected':''}>${label}</option>`).join('');
}
function executionTable(){
 const records=state.goals.flatMap(goal=>(goal.tasks||[]).filter(stepFilterMatches).map(t=>stepRecord(goal,t)))
  .sort((a,b)=>(Date.parse(b.at)||0)-(Date.parse(a.at)||0));
 const rows=records.map(({task,goal,owner,at})=>`<tr><td><strong>${esc(task.title)}</strong><small>${esc(goal.text)}</small></td><td>${esc(owner)}</td><td>${stepStatus(task)}</td><td class="ledger-time">${at?date(at):'—'}</td><td class="ledger-end"><button class="ledger-link" data-execution-step="${esc(task.id)}" data-execution-goal="${esc(goal.id)}">查看步骤 ${icon('chevron-right')}</button></td></tr>`).join('');
 return `<div class="ledger-scroll"><table><thead><tr><th>执行步骤 / 所属任务</th><th>执行员工</th><th>状态</th><th>更新时间</th><th class="ledger-end">操作</th></tr></thead><tbody>${rows}</tbody></table></div>
 ${records.length?'':'<p class="ledger-empty">暂无符合条件的执行步骤</p>'}<footer>共 ${records.length} 个步骤</footer>`;
}
function globalTasks(){
 return `<header class="page-heading"><div><h1>执行明细</h1><p>查看任务进行到了哪一步，定位需要处理的阻碍。</p></div></header>
 <section class="work-ledger execution-ledger" aria-label="任务步骤"><div class="ledger-toolbar"><h2>任务步骤</h2><select id="execution-filter" aria-label="按步骤状态筛选">${ledgerOptions([['all','全部步骤'],['attention','待处理'],['active','进行中'],['completed','已完成']],state.filter)}</select></div>
 <div id="execution-results">${executionTable()}</div></section>`;
}
const recordFields=items=>items.map(([k,v])=>`<dt>${esc(k)}</dt><dd>${esc(v||'—')}</dd>`).join('');
let stepOpener=null;
function showStepRecord(goalId,stepId,opener){
 const goal=state.goals.find(g=>g.id===goalId),task=goal?.tasks?.find(t=>t.id===stepId);
 if(!task){toast('该步骤已更新，请查看当前执行步骤。');return;}
 const {node,run,runId,owner,at}=stepRecord(goal,task);
 const dialog=$('#execution-step-dialog');
 stepOpener=opener;
 const blockers=[node?.error,run?.error,...(node?.missing||[])].filter(v=>typeof v==='string'&&v.trim());
 const files=(goal.artifacts||[]).filter(a=>node?.artifactIds?.includes(a.id)||a.taskId===task.id);
 const details=[];
 if(run)details.push(['最近一次执行',runDisplay(run).title+' · '+runTime(run)]);
 else if(at)details.push(['更新时间',date(at)]);
 if(blockers.length)details.push(['阻碍与影响',[...new Set(blockers)].join(' · ')]);
 if(files.length)details.push(['步骤结果',files.map(f=>f.title||f.fileName).filter(Boolean).join('、')]);
 if(!blockers.length&&!files.length&&node?.objective)details.push(['步骤目标',node.objective]);
 $('#execution-step-title').textContent=task.title;
 $('#execution-step-meta').textContent=goal.text+' · '+owner;
 $('#execution-step-fields').innerHTML=`<dt>当前状态</dt><dd>${stepStatus(task)}</dd>`+recordFields(details);
 $('#execution-step-actions').innerHTML=`${runId?`<button type="button" class="primary" data-step-run="${esc(runId)}">查看本次运行 ↗</button>`:''}<button type="button" class="${runId?'secondary':'primary'}" data-step-goal="${esc(goal.id)}">打开任务讨论</button>`;
 if(!dialog.open)dialog.showModal();
}
document.addEventListener('change',e=>{
 if(e.target.id==='execution-filter'){
  state.filter=e.target.value;
  $('#execution-results').innerHTML=executionTable();
 }
});
document.addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b)return;
 if(b.dataset.executionStep)showStepRecord(b.dataset.executionGoal,b.dataset.executionStep,b);
 if(b.dataset.stepRun)openRunDetails(b.dataset.stepRun).catch(err=>toast(err.message));
 if(b.dataset.stepGoal){$('#execution-step-dialog').close();openGoal(b.dataset.stepGoal);}
});
$('#execution-step-close').onclick=()=>$('#execution-step-dialog').close();
$('#execution-step-dialog').addEventListener('close',()=>{
 if($('#execution-step-dialog').open)return;
 if(stepOpener&&!stepOpener.isConnected)document.querySelector(`[data-execution-goal="${CSS.escape(stepOpener.dataset.executionGoal||'')}"][data-execution-step="${CSS.escape(stepOpener.dataset.executionStep||'')}"]`)?.focus({preventScroll:true});
 stepOpener=null;
});

function globalArtifacts(){return heading('交付物','目标内与全局视图共享成果，版本和来源始终可追溯。')+`<div class="artifact-grid">${state.goals.flatMap(g=>g.artifacts.map(a=>artifactCard(a,g))).join('')||'<div class="panel"><h2>等待第一份成果</h2><p>从目标的任务计划生成草案后，这里会同步展示。</p></div>'}</div>`;}
function legacyEmployees(){return heading('数字员工','业务岗位负责目标，专业 Agent 按需提供能力。')+`<div class="role-note"><div><h3>一位目标协调者，组织一支专业团队</h3><p>上新由商品运营数字员工负责；分析由经营分析数字员工负责。每个目标拥有独立的上下文和任务记录。</p></div><span>规划 → 执行 → 检查 → 继续</span></div><div class="agent-grid">${state.agents.map(a=>`<article class="panel agent-card"><div class="artifact-top"><span class="avatar">${esc(a.initials)}</span>${badge('专业能力 · 演示')}</div><h2>${esc(a.name)}</h2><p>${esc(a.role)}</p><p class="field-hint">按需参与目标；尚未接入真实模型与外部工具。</p><button class="text-button" data-agent="${a.id}">邀请到新目标 ↗</button></article>`).join('')}</div>`;}

function renderSidebarRecent(){
 const list=$('#rail-recent-list');
 const recent=[...state.goals].sort((a,b)=>Date.parse(b.updatedAt||b.createdAt)-Date.parse(a.updatedAt||a.createdAt)).slice(0,3);
 list.innerHTML=recent.map(g=>{
  const selected=state.view==='overview'&&!state.home&&state.goal===g.id;
  return `<a class="rail-recent-item" href="#overview/goal/${encodeURIComponent(g.id)}" title="${esc(g.displayTitle||g.text)}"${selected?' aria-current="page"':''}>${icon('chat')}<span>${esc(g.displayTitle||g.text)}</span></a>`;
 }).join('');
}
function fitChatInput(){const el=$('#chat-input');if(el){el.style.height='44px';el.style.height=Math.min(120,Math.max(44,el.scrollHeight))+'px';}}
document.addEventListener('input',e=>{if(e.target.id==='chat-input'){fitChatInput();e.target.removeAttribute('aria-invalid');const error=$('#chat-error');if(error)error.textContent='';}});
function capture(){
 // A native toggle event is asynchronous. Snapshot live disclosure state
 // before replacing the DOM, including an interaction in the current tick.
 for(const panel of document.querySelectorAll('details[data-collaboration],details[data-missing-checklist],details[data-flow-activity]')){
  const key=panel.dataset.collaboration||panel.dataset.missingChecklist||panel.dataset.flowActivity;
  if(panel.open)expandedPanels.add(key);else expandedPanels.delete(key);
 }
 const form=$('#chat-form'),input=$('#chat-input'),log=$('.chat-log');if(!form)return null;
 const id=form.dataset.goal,s={id,focus:document.activeElement===input,start:input?.selectionStart,end:input?.selectionEnd,scroll:log?.scrollTop||0,bottom:!log||log.scrollHeight-log.scrollTop-log.clientHeight<70};positions[id]=s;return s;}
function render(force=false){flowsUI.syncSelectionReader();syncCreationPage();queueMicrotask(browserSessions.tick);queueMicrotask(tmallBrowser.tick);const next=JSON.stringify(state);if(!force&&next===fingerprint)return;if(!force&&(document.querySelector('#mention-menu')?.hidden===false||document.querySelector('#discussion-dialog')?.open))return;if(!force&&document.querySelector('.select-trigger[aria-expanded=true]'))return;if(!force&&!busy&&document.activeElement?.matches('#main input,#main textarea:not(#chat-input),#main select'))return;if(!force&&!busy&&document.activeElement?.closest('[data-pick-estimate],[data-cloud-receipt],[data-voucher-form],#market-search,#market-results,#flow-settings-form,#flow-data-form,[data-biz-input],#image-config-form,#facts-form,#ledger-form,#skill-data-form,#reference-form,#source-search,#kb-search,#kb-goal-form,#business-data-form,#copy-data-form,#search-config-form,#search-query-form,#employee-search'))return;const search=document.activeElement?.id==='history-search'?document.activeElement:null;const focusedRow=document.activeElement?.closest('.inbox-row')?.dataset.open;const restoreTab=document.activeElement?.matches('.goal-tabs [role=tab]');capture();discussionUI.hide();fingerprint=next;$('#main').classList.toggle('conversation-page',state.view==='overview'&&!state.home&&!state.creating&&!!current());workforceUI.detachEditor();$('#main').innerHTML=({overview:workspace,employees:workforceUI.employeesPage,operations:workforceUI.operations.page,flows:flowsUI.page,tasks:globalTasks,artifacts:globalArtifacts,knowledge:workforceUI.knowledgePage,'ai-config':workforceUI.capabilityPage,runs:runsView}[state.view])();workforceUI.attachEditor();flowsUI.attachEditor();if(search&&$('#history-search')){const input=$('#history-search');input.focus({preventScroll:true});input.setSelectionRange(search.selectionStart,search.selectionEnd);}
 if($('.task-history')&&(historyReturn||focusedRow)){
  const id=historyReturn?.id||focusedRow;
  const row=Array.from(document.querySelectorAll('.inbox-row')).find(button=>button.dataset.open===id);
  (row||$('#history-search'))?.focus({preventScroll:true});
  if(historyReturn){window.scrollTo(0,historyReturn.scroll);historyReturn=null;}
 }
 renderSidebarRecent();
 $('#page-crumb').textContent=viewNames[state.view];const pendingCount=state.goals.flatMap(g=>g.tasks).filter(t=>['waiting','approval','confirmation','acceptance'].includes(t.status)).length;$('#nav-count').textContent=pendingCount||'';document.querySelectorAll('.sidebar .nav-item[data-view],#navigation-dialog .nav-item[data-view]').forEach(b=>{b.classList.toggle('active',b.dataset.view.split('/')[0]===state.view);b.setAttribute('aria-current',b.dataset.view.split('/')[0]===state.view?'page':'false');});const saved=positions[state.goal]||{bottom:true},log=$('.chat-log'),input=$('#chat-input');fitChatInput();if(log)log.scrollTop=saved.bottom?log.scrollHeight:saved.scroll;if(restoreTab){$('.goal-tabs [aria-selected=true]')?.focus({preventScroll:true});}else if(input&&saved.focus){input.focus({preventScroll:true});input.setSelectionRange(saved.start,saved.end);}imagesUI.hydrate();}
let recordRoute='';
function syncRecordDialogs(route){
 if(route===recordRoute)return;
 recordRoute=route;
 const run=$('#run-dialog'),step=$('#execution-step-dialog');
 if(!run.open&&!step.open)return;
 runOpener=null;stepOpener=null;runPreviewId=null;
 if(run.open)run.close();
 if(step.open)step.close();
 queueMicrotask(()=>{if(document.activeElement===document.body&&!document.querySelector('dialog[open]'))$('#main').focus({preventScroll:true});});
}
function applyRoute(route){
 const aliases={'ai-config/images':'ai-config/models','flows/skills':'ai-config/skills',applications:'flows',capabilities:'flows',connections:'ai-config/models',agents:'employees/code',sources:'knowledge/sources',runs:'operations/logs','ai-config/legacy':'employees/code','ai-config/sources':'knowledge/sources','ai-config/search':'ai-config/connectors','ai-config/external':'ai-config/connectors'};
 route=Object.hasOwn(aliases,route)?aliases[route]:route;
 syncRecordDialogs(route);
 const [view,tab,section,item]=route.split('/');
 const flowId=view==='flows'&&tab==='template'&&/^[a-zA-Z0-9_-]+$/.test(section||'')?section:null;
 state.flowTemplateId=flowId;
 state.flowPage=view==='flows'&&tab==='new'?'new':flowId?(['copy','edit'].includes(item)?item:'detail'):null;
 state.creating=view==='overview'&&tab==='new';
 state.view=Object.hasOwn(viewNames,view)?view:'overview';
 state.modelEdit=state.view==='ai-config'&&tab==='models'&&section==='edit'&&/^[a-zA-Z0-9_-]+$/.test(item||'')?item:null;
 state.modelForm=state.view==='ai-config'&&tab==='models'&&(section==='new'||state.modelEdit);
 state.newImageModel=!!state.modelForm&&section==='new'&&item==='image';
 workforceUI.routeModelForm(state.modelForm?(state.modelEdit||(state.newImageModel?'new/image':'new')):'');
 state.employeeSection=state.view==='employees'&&['new','code','roles','recipes','agent','department'].includes(tab)?tab:'staff';
 state.employeeSourceNew=state.employeeSection==='new'&&section==='code';
 state.employeeDepartment=state.employeeSection==='department'&&workforceUI.directoryDepartments.includes(section)?section:'all';
 state.employeeId=null;
 if(state.view==='employees'){
  const candidate=state.employeeSection==='agent'?section:state.employeeSection==='staff'?tab:null;
  if(candidate&&/^[a-zA-Z0-9_-]+$/.test(candidate))state.employeeId=candidate;
 }
 const knowledgeRoute=knowledgeUI.setRoute(state.view,tab,section,item);
 state.knowledgeTab=state.view==='knowledge'&&['sources','recall'].includes(tab)?tab:'documents';
 state.employeeTab=state.employeeId&&['deliveries','experiences','settings','source'].includes(section)?section:'work';
 workforceUI.experienceRoute(state.employeeTab==='experiences'?state.employeeId:null);
 state.operationsTab=state.view==='operations'&&['history','effects','logs','initiative'].includes(tab)?tab:'review';
 state.operationsEmployee=state.view==='operations'&&state.operationsTab!=='initiative'&&/^[a-zA-Z0-9_-]+$/.test(section||'')?section:null;
 state.operationsItem=state.operationsEmployee&&state.operationsTab!=='effects'&&/^[a-zA-Z0-9_-]+$/.test(item||'')?item:null;
 workforceUI.operations.route();
 if(state.view==='operations')return ['operations',state.operationsTab,state.operationsEmployee,state.operationsItem].filter(Boolean).join('/');
 state.configTab=['connectors','market','models','search','stores','skills','external','sources','catalog','legacy'].includes(tab)?tab:'models';
 state.skillDetail=state.view==='ai-config'&&tab==='skills'&&/^[a-zA-Z0-9_.-]+$/.test(section||'')?section:null;
 if(state.modelForm)return 'ai-config/models/'+(state.modelEdit?'edit/'+state.modelEdit:state.newImageModel?'new/image':'new');
 if(state.skillDetail)return 'ai-config/skills/'+state.skillDetail;
 state.home=state.view==='overview'&&tab!=='goal';
 if(view==='overview'&&tab==='goal'&&route.split('/')[2]){
  const [, ,id,section,file]=route.split('/');state.goal=id;state.deliveryFile=section==='artifacts'?file||null:null;state.tab=Object.hasOwn(tabNames,section)?section:'discussion';sessionStorage.setItem('selectedGoal',id);
 }
 if(view==='overview'&&tab==='goal'&&state.tab==='artifacts'&&state.deliveryFile)return 'overview/goal/'+state.goal+'/artifacts/'+state.deliveryFile;
 if(state.flowPage)return state.flowPage==='new'?'flows/new':'flows/template/'+flowId+(state.flowPage==='detail'?'':'/'+state.flowPage);
 if(state.creating)return 'overview/new';
 if(state.view==='knowledge')return knowledgeRoute||'knowledge'+(state.knowledgeTab==='documents'?'':'/'+state.knowledgeTab);
 if(state.employeeSourceNew)return 'employees/new/code';
 if(state.employeeSection==='department')return 'employees'+(state.employeeDepartment==='all'?'':'/department/'+state.employeeDepartment);
 if(state.employeeSection==='agent')return state.employeeId?'employees/agent/'+state.employeeId:'employees';
 if(state.view==='employees'&&!state.employeeId)return 'employees'+(state.employeeSection==='staff'?'':'/'+state.employeeSection);
 if(state.employeeId)return 'employees/'+state.employeeId+(state.employeeTab==='work'?'':'/'+state.employeeTab);
 const canonical=state.home?'overview/home':view==='overview'&&tab==='goal'&&state.goal?'overview/goal/'+state.goal+(state.tab==='discussion'?'':'/'+state.tab):state.view==='ai-config'?'ai-config/'+state.configTab:state.view;
 return canonical;
}
function go(route){const canonical=applyRoute(route);$('#navigation-dialog')?.close();location.hash=canonical;render(true);}

function openGoal(id,tab='discussion'){capture();state.goal=id;state.tab=tab;sessionStorage.setItem('selectedGoal',id);go('overview/goal/'+id+(tab==='discussion'?'':'/'+tab));}
function receive(g){changeEpoch++;if(preview){const file=(g.artifacts||[]).find(a=>a.id===preview.id);if(file){preview=file;$('#artifact-meta').textContent=`文件 v${file.artifactRevision||file.version} · ${artNames[file.status]||file.status} · 数据来源见正文`;$('#artifact-review-controls').innerHTML=artifactReviews.controls(g,file);}}const i=state.goals.findIndex(x=>x.id===g.id);if(i<0)state.goals.unshift(g);else state.goals[i]=g;render();}
async function act(kind,extra={},id=state.goal){const result=await post(`goals/${id}/${kind==='offerDetail'&&extra.detail?.base64?'offer-photo':'actions'}`,{kind,expectedVersion:state.goals.find(g=>g.id===id)?.version,...extra});receive(result);return result;}
async function refresh(){const epoch=changeEpoch;try{const health=await api('health');if(!canEnter(health))return;const [agents,goals,runs,workforce,sources,knowledge,workspaces,integrations,images,flows,connectors]=await Promise.all([api('agents'),api('goals'),api('runs'),api('workforce'),api('sources'),api('knowledge'),api('workspaces'),api('integrations'),api('images'),api('flows'),api('connectors')]);if(busy||epoch!==changeEpoch)return;state.agentBrowser=health.agentBrowser===true;state.agentBrowserStatus=health.agentBrowserStatus;state.agents=agents;state.goals=goals;state.runs=runs;state.workforce=workforce;state.sources=sources;state.knowledge=knowledge;state.workspaces=workspaces;state.integrations=integrations;state.images=images;state.flows=flows;state.connectors=connectors;setupUI.update();workforceUI.refreshExperiences();workforceUI.operations.refresh();await updateRunPreview();$('#connection-state').textContent='服务已连接';render();}catch(err){if(err.status===404&&err.message==='工作空间已删除'&&browserWorkspace()!=='default'){void switchWorkspace('default');return;}$('#connection-state').textContent='连接中断';if(!state.agents.length)$('#main').innerHTML='<div class="panel empty-state"><h2>暂时无法连接</h2><p>请确认服务已启动，页面将自动重试。</p></div>';}}
let assignedEmployee=null,creationTemplate=null,creationReady=false,draftScope=null;
function assignEmployee(employee,prompt=''){openCreate(prompt,'analysis',null,null,employee);}
function openCreate(text='',kind='analysis',only=null,source=null,assigned=null,template=null){
 if(state.creating||submittingCreate)return;
 const origin=location.hash.slice(1)||'overview/home';
 history.pushState({taskOrigin:origin,taskRequest:{text,kind,only,source,employeeId:assigned?.id,templateId:template?.id}},'','#overview/new');
 applyRoute('overview/new');render(true);window.scrollTo(0,0);
}
function syncCreationPage(){
 const page=$('#task-dialog');
 page.hidden=!state.creating;$('#main').hidden=!!state.creating;
 if(!state.creating){
  if(creationReady){createFiles.reset();creationReady=false;draftScope=null;$('#task-form').inert=false;}
  return;
 }
 if(creationReady||!state.workforce)return;
 creationReady=true;
 const request=history.state?.taskRequest||{};
 assignedEmployee=[...state.workforce.employees,...(state.flows?.employees||[])].find(e=>e.id===request.employeeId)||null;
 creationTemplate=state.flows?.templates?.find(t=>t.id===request.templateId)||null;
 if((request.employeeId&&!assignedEmployee)||(request.templateId&&!creationTemplate)){
  go(history.state?.taskOrigin||'overview/home');toast('这项岗位或任务流已不可用，请重新选择。');return;
 }
 const {text='',kind='analysis',only=null,source=null}=request;
 const origin=history.state?.taskOrigin||'overview/home';
 $('#create-back-label').textContent=origin==='overview/home'||origin==='overview'?'返回任务列表':'返回上一页';
 createFiles.reset();sourceGoal=source;createMembersTouched=false;createKindManual=kind==='listing'||!!only;
 createRequestId=globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
 createStep=1;createPermission='draft';$('#goal').value=text;$('#pick-example').hidden=!!assignedEmployee||!!creationTemplate;
 $('#create-model').innerHTML=`<option value="">${state.flows?.analysisRoute?.source==='auto'?'总控自动分工':'工作空间默认'} · ${esc(state.flows?.analysisRoute?.model||'基础组合')}</option>`+(state.workforce.models||[]).filter(m=>m.enabled!==false&&m.credentialConfigured&&m.lastTest?.status==='succeeded'&&m.lastTest.revision===m.revision).map(m=>`<option value="${esc(m.id)}">${esc(m.name)}</option>`).join('');
 $('#team-recommendation').textContent='';$('#goal-kind').value=kind;$('#create-store').value='未关联店铺';$('#create-store').readOnly=false;
 $('#create-connected-store').innerHTML='<option value="">未关联店铺 · 仅草案</option>'+(state.integrations?.stores||[]).filter(s=>s.enabled).map(s=>`<option value="${esc(s.id)}">${esc(s.name)} · ${esc(s.platform)}</option>`).join('');
 $('#create-sku').value=kind==='listing'?'DEMO-JF-001':'全店汇总';$('#create-product').value=kind==='listing'?'角阀':'经营分析';$('#create-price').value='29.90';
 clearCreateError();$('#create-engine').value=only&&state.agents.some(a=>a.id===only)?'legacy':only?'team':'flow';
 $('#team-selection').value=only?'manual':'auto';syncTeamChoice();updateCreateMembers(kind,only);
 $('#create-extra').hidden=!!assignedEmployee||!!creationTemplate;$('#create-extra').open=!!only;
 showCreateStep();pickHint();$('#new-title').focus({preventScroll:true});
 draftScope=!text&&!only&&!source&&!assignedEmployee&&!creationTemplate?(sessionStorage.getItem('workspaceId')||'default'):null;
 $('#save-task-draft').hidden=!draftScope;
 if(draftScope)restoreTaskDraft(createRequestId);
}
function leaveCreatePage(){
 if(submittingCreate||!state.creating)return;
 const restoreFocus=()=>($('#main [data-new]')||$('#main [data-agent]')||$('#main [data-employee-goal]')||$('#main')).focus({preventScroll:true});
 if(history.state?.taskOrigin){
  window.addEventListener('hashchange',restoreFocus,{once:true});
  history.back();
 }else{
  history.replaceState(null,'','#overview/home');go('overview/home');restoreFocus();
 }
}
// A session-owned database keeps the original File objects through tab reloads.
let loadedTaskDraft=null;
const draftSessionKey='taskDraftSession';
function taskDraftToken(){
 return Array.from(crypto.getRandomValues(new Uint32Array(4)),word=>word.toString(16).padStart(8,'0')).join('');
}
function clearTaskDraftSession(){
 const token=sessionStorage.getItem(draftSessionKey);
 if(!token)return;
 sessionStorage.removeItem(draftSessionKey);
 if(globalThis.indexedDB)indexedDB.deleteDatabase('workbench-task-drafts-'+token);
}
async function taskDraftRecord(workspace,action,record,version){
 let token=sessionStorage.getItem(draftSessionKey);
 if(!token&&action!=='put')return null;
 if(!token){token=taskDraftToken();sessionStorage.setItem(draftSessionKey,token);}
 return new Promise((resolve,reject)=>{
  const request=indexedDB.open('workbench-task-drafts-'+token,1);
  request.onupgradeneeded=()=>request.result.createObjectStore('drafts');
  request.onerror=()=>reject(request.error);
  request.onsuccess=()=>{
   const db=request.result;
   const tx=db.transaction('drafts',action==='get'?'readonly':'readwrite'),store=tx.objectStore('drafts');
   let result;
   if(action==='put'){store.put(record,workspace);}
   else{
    const read=store.get(workspace);
    read.onsuccess=()=>{result=read.result;if(action==='delete'&&result?.version===version)store.delete(workspace);};
   }
   tx.oncomplete=()=>{db.close();resolve(result);};
   tx.onabort=()=>{db.close();reject(tx.error||Error('草稿未写入'));};
  };
 });
}
async function restoreTaskDraft(requestId){
 loadedTaskDraft=null;
 const form=$('#task-form');form.inert=true;
 try{
  const draft=await taskDraftRecord(draftScope,'get');
  if(!draft||!state.creating||createRequestId!==requestId)return;
  loadedTaskDraft=draft.version;$('#goal').value=draft.text;
  if([...$('#create-model').options].some(o=>o.value===draft.modelId))$('#create-model').value=draft.modelId;
  $('#create-engine').value=draft.engine;$('#goal-kind').value=draft.kind;$('#team-selection').value=draft.team;
  syncTeamChoice();updateCreateMembers(draft.kind);createMembersTouched=true;createKindManual=true;
  for(const check of document.querySelectorAll('[name=agents]'))check.checked=draft.memberIds.includes(check.value);
  $('#create-extra').open=draft.more;createFiles.restore(draft.files);showCreateStep();
 }catch{if(state.creating&&createRequestId===requestId)toast('浏览器无法读取这份草稿。');}
 finally{if(state.creating&&createRequestId===requestId)form.inert=false;}
}
$('#save-task-draft').onclick=async event=>{
 const button=event.currentTarget,scope=draftScope,requestId=createRequestId;
 if(!scope||button.disabled)return;
 if(!$('#goal').value.trim()&&!createFiles.count()){createFieldError($('#goal'),'先填写任务目标或添加附件。');return;}
 button.disabled=true;$('#task-form').inert=true;
 const draft={version:taskDraftToken(),text:$('#goal').value,files:createFiles.files(),modelId:$('#create-model').value,
  engine:$('#create-engine').value,kind:$('#goal-kind').value,team:$('#team-selection').value,more:$('#create-extra').open,
  memberIds:[...document.querySelectorAll('[name=agents]:checked')].map(input=>input.value)};
 try{
  await taskDraftRecord(scope,'put',draft);
  if(state.creating&&createRequestId===requestId){loadedTaskDraft=draft.version;toast('草稿已保存。在当前标签页重新打开新建任务即可继续。');}
 }catch{toast('草稿保存失败，请检查浏览器的本地存储空间。');}
 finally{button.disabled=false;if(state.creating&&createRequestId===requestId)$('#task-form').inert=false;}
};
$('#pick-example').onclick=()=>{$('#create-engine').value='flow';$('#goal').value='在 1688 上找高性价比、高利润的露营灯';syncTeamChoice();clearCreateError();$('#goal').focus();$('#goal').setSelectionRange($('#goal').value.length-3,$('#goal').value.length);};
function creationPickIntent(text){
 if(assignedEmployee&&assignedEmployee.mode!=='flow')return null;
 return sourcingIntent(businessBrief({text,assignedEmployeeId:assignedEmployee?.id}));
}
function pickHint(){
 const flow=$('#create-engine').value==='flow',hint=$('#pick-intent');
 const intent=flow&&creationPickIntent($('#goal').value);
 const route=state.flows?.analysisRoute;
 const notes=[];
 if(intent?.openCategory)notes.push('总控会先核对目标、岗位和可用资料，按需安排调研。');
 else if(intent&&!intent.query)notes.push('可以补充目标客群、使用场景或采购条件，帮助总控确定选品方向。');
 if(flow&&state.flows&&state.flows.supervisorVersion!==supervisorVersion)
  notes.push('页面与总控服务版本不一致，请更新并重启工作台后再刷新。');
 else if(flow&&$('#goal').value.trim()&&!$('#create-model').value&&route?.reason)
  notes.push('本轮将使用基础组合。'+route.reason+'。可在本次任务选择已连接的对话模型。');
 hint.hidden=!notes.length;
 hint.textContent=notes.join(' ');
 if(flow)$('#submit-task').textContent='开始任务';
}
$('#goal').addEventListener('input',pickHint);
$('#create-model').addEventListener('change',pickHint);
function syncTeamChoice(){pickHint();const flow=$('#create-engine').value==='flow';$('label[for=team-selection]').hidden=flow;$('label[for=goal-kind]').hidden=flow;$('#goal-kind').hidden=flow;$('#team-selection').hidden=flow;const manual=$('#create-engine').value==='legacy'||$('#team-selection').value==='manual';$('#manual-team-options').hidden=flow||!manual;$('#auto-team-hint').hidden=flow||manual;$('#team-selection').disabled=$('#create-engine').value==='legacy';}
$('#team-selection').onchange=syncTeamChoice;
$('#create-engine').addEventListener('change',syncTeamChoice);
function showCreateStep(){
 $('.create-model-field').hidden=$('#create-engine').value!=='flow'||!!(assignedEmployee&&assignedEmployee.mode!=='flow');const first=createStep===1;$('#create-step-one').hidden=!first;$('#create-step-two').hidden=first;$('#create-back').hidden=first;const flow=$('#create-engine').value==='flow';
 $('#new-step').hidden=flow;$('#save-task-draft').hidden=!first||!draftScope;
 $('#new-step').textContent=flow?'':'第 '+createStep+' / 2 步';
 $('#new-title').textContent=assignedEmployee?'交办给'+assignedEmployee.name:first?'新建任务':'确认任务范围';
 if(first)$('#goal').after($('#form-error'));else $('#task-form .dialog-footer').before($('#form-error'));
 if(flow)pickHint();else $('#submit-task').textContent=first?'下一步':'创建任务';
 if(!first){const listing=$('#goal-kind').value==='listing';$('#scope-preview').innerHTML=`<h3>${esc($('#goal').value)}</h3>${scopeRow('负责成员',$('#create-engine').value==='team'?($('#team-selection').value==='auto'?'总控将按目标自动安排，无需手动选人':'保留你指定的成员'):listing?'商品运营数字员工':'经营分析数字员工')}${scopeRow('业务范围','由下方填写的店铺与 SKU / 分析范围确定')}${scopeRow('交付标准',listing?(createPermission==='draft'?'核验规格、准备上新草案并验收；不执行发布':'核验规格、准备草案；审批发布后观察7天'):'形成分析建议，负责人确认验收')}${createFiles.count()?scopeRow('任务附件',createFiles.count()+' 个文件'):''}${scopeRow('资料准备度',listing?'待核验 · 创建后补齐演示资料':'创建后自动检查各员工所需资料')}`;$('#goal-permission').disabled=!listing||$('#create-engine').value==='team';$('#goal-permission').value=listing&&$('#create-engine').value!=='team'?createPermission:'draft';$('#create-price').parentElement.hidden=!listing;$('#scope-note').textContent='填写业务范围后，商品资料和经营账单在目标内补充。输入数据未自动同步店铺；发布动作仍为模拟。';}}
$('#goal-kind').onchange=()=>{createKindManual=true;const listing=$('#goal-kind').value==='listing';$('#create-sku').value=listing?'DEMO-JF-001':'全店汇总';$('#create-product').value=listing?'角阀':'经营分析';updateCreateMembers($('#goal-kind').value);};
$('#goal-permission').onchange=e=>{createPermission=e.target.value;showCreateStep();};
$('#close-dialog').onclick=leaveCreatePage;$('#create-back').onclick=()=>{createStep=1;clearCreateError();showCreateStep();$('#goal').focus();};
async function recommendTeam(){
 const text=$('#goal').value.trim();if(!text||$('#create-engine').value!=='team')return;
 let recommendation=await post('workforce/recommend',{text});if(!recommendation.recipes.length&&!recommendation.employeeIds.length){$('#team-recommendation').textContent='暂未匹配业务工作包，请手动选择员工；不会猜测不存在的能力。';return;}
 for(const recipe of recommendation.recipes)await post('workforce/install',{recipeId:recipe.id});await refresh();recommendation=await post('workforce/recommend',{text});
 if(recommendation.missing.length)throw new Error('所需员工尚未就绪：'+recommendation.missing.join('、'));
 updateCreateMembers($('#goal-kind').value);document.querySelectorAll('[name=agents]').forEach(c=>c.checked=recommendation.employeeIds.includes(c.value));createMembersTouched=true;
 $('#team-recommendation').textContent='按关键词与已装配能力推荐：'+(recommendation.labels||recommendation.recipes.map(r=>r.name)).join(' → ')+'。请确认成员和业务范围；不是模型自主规划。';
}
$('#recommend-team').onclick=async()=>{const b=$('#recommend-team');b.disabled=true;try{await recommendTeam();}catch(err){$('#form-error').textContent=err.message;}finally{b.disabled=false;}};
function clearCreateError(){
 $('#task-form [aria-invalid=true]')?.removeAttribute('aria-invalid');
 $('#form-error').textContent='';
}
function createFieldError(field,message){
 const error=$('#form-error');
 field.after(error);
 field.setAttribute('aria-invalid','true');
 field.setAttribute('aria-describedby',field.id==='goal'?'create-goal-help form-error pick-intent':'form-error');
 error.textContent=message;
 field.focus();
}
let submittingCreate=false;
async function submitNewTask(input){
 const button=$('#submit-task'),scope=draftScope,draftVersion=loadedTaskDraft;
 const setBusy=value=>{
  submittingCreate=value;busy=value;button.disabled=value;createFiles.setBusy(value);
  for(const selector of ['#create-step-one','#create-step-two'])$(selector).inert=value;
  $('#close-dialog').disabled=value;$('#create-back').disabled=value;$('#save-task-draft').disabled=value;$('#create-model').disabled=value;
 };
 setBusy(true);button.textContent='正在创建…';
 try{
  const files=await createFiles.fields();
  const created=await post('goals',{...input,...files,...((input.executionMode==='flow'||assignedEmployee?.mode==='flow')?{modelId:$('#create-model').value||undefined,...(creationTemplate?{templateId:creationTemplate.id,templateRevision:creationTemplate.revision||1}:{})}:{})});
  if(scope&&draftVersion)await taskDraftRecord(scope,'delete',null,draftVersion).catch(()=>toast('任务已创建，本地草稿清理失败。'));
  return created;
 }finally{
  setBusy(false);
  if(state.creating)showCreateStep();
 }
}
document.addEventListener('keydown',event=>{if(state.creating&&event.key==='Escape'&&!event.defaultPrevented&&!document.querySelector('dialog[open],.select-trigger[aria-expanded=true]')){event.preventDefault();leaveCreatePage();}});
$('#task-form').addEventListener('input',clearCreateError);
$('#task-form').onsubmit=async e=>{
 e.preventDefault();
 const goal=$('#goal'),text=goal.value.trim(),button=$('#submit-task');
 if(button.disabled)return;
 clearCreateError();
 if(!text||text.length>2000){
  createFieldError(goal,text?'请把任务要求缩短到 2000 字以内。':'写下想完成的事，再创建任务。');
  return;
 }
 if($('#create-engine').value==='flow'){
  try{
   const g=await submitNewTask({...(assignedEmployee?{assignedEmployeeId:assignedEmployee.id}:{executionMode:'flow'}),text,requestId:createRequestId});
   pickBrowser.arm(g);
   receive(g);
   if(state.creating)openGoal(g.id);
  }catch(error){$('#form-error').textContent=error.message;}
  return;
 }
 const automatic=$('#create-engine').value==='team'&&$('#team-selection').value==='auto',members=[...document.querySelectorAll('[name=agents]:checked')].map(x=>x.value);if(!automatic&&!members.length){
 $('#goal-advanced').open=true;
 $('#form-error').textContent='请选择至少一位已就绪的成员。';
 $('#manual-team-options').append($('#form-error'));
 const choice=$('#agent-options input:not(:disabled)')||$('#recommend-team');
 choice.focus();
 return;
 }
 if(createStep===1){if(!createKindManual){$('#submit-task').disabled=true;try{const suggestion=await post('goal-preview',{text:$('#goal').value});const previousKind=$('#goal-kind').value;$('#goal-kind').value=suggestion.kind;if(previousKind!==suggestion.kind&&!createMembersTouched&&$('#create-engine').value==='legacy')updateCreateMembers(suggestion.kind);$('#create-sku').value=suggestion.sku||(suggestion.kind==='listing'?'DEMO-JF-001':'全店汇总');$('#create-product').value=suggestion.product||(suggestion.kind==='listing'?'角阀':'经营分析');}catch(err){$('#form-error').textContent=err.message;return;}finally{$('#submit-task').disabled=false;}}createStep=2;showCreateStep();$('#new-title').tabIndex=-1;$('#new-title').focus();return;}
 const price=$('#create-price');
 if($('#goal-kind').value==='listing'&&!price.validity.valid){
  createFieldError(price,'售价应为 0.01 至 100000 元，最多保留两位小数。');
  return;
 }
 try{const g=await submitNewTask({text:$('#goal').value,...($('#create-engine').value==='team'?{employeeIds:automatic?[]:members,teamSelection:automatic?'auto':'manual',startCollaboration:true}:{members}),kind:$('#goal-kind').value,permission:$('#goal-permission').value,sourceGoal,requestId:createRequestId,storeConnectionId:$('#create-connected-store').value||undefined,scope:{store:$('#create-store').value,sku:$('#create-sku').value,product:$('#create-product').value},proposal:$('#goal-kind').value==='listing'?{price:$('#create-price').value,title:$('#create-product').value}:undefined});receive(g);if(state.creating)openGoal(g.id);toast('任务已创建');}catch(err){$('#form-error').textContent=err.message;}};
function setArtifactText(element,content){
 const text=String(content??'');element.replaceChildren();
 let offset=0;
 for(const match of text.matchAll(/https?:\/\/[^\s<>"“”，。；、）]+/gi)){
  let url;try{url=new URL(match[0]);}catch{continue;}
  if(url.username||url.password)continue;
  element.append(text.slice(offset,match.index));
  const link=document.createElement('a');link.href=url.href;link.target='_blank';link.rel='noopener noreferrer';link.textContent=match[0];element.append(link);
  offset=match.index+match[0].length;
 }
 element.append(text.slice(offset));
}
function officeFormat(a){
 if(a.skillId==='document.outline')return 'Word';
 if(a.skillId==='table.profile'&&Array.isArray(a.tableMetrics?.columns))return 'Excel';
 return '';
}
function download(a,useOffice=false){
 let file;
 if(useOffice){
  file=createOfficeExport(a.skillId,{status:'succeeded',artifacts:[a],metrics:a.tableMetrics});
  if(!file){toast('这份结果缺少生成 Office 文件所需的信息');return;}
 }else{
  const text=`# ${a.title}\n\n版本：v${a.artifactRevision||a.version} · ${artNames[a.status]||a.status}\n\n> 根据录入资料准备，未自动核对外部平台\n\n${a.body}\n\n来源：${a.evidence}`;
  file={filename:a.title+'-v'+(a.artifactRevision||a.version)+'.md',blob:new Blob([text],{type:'text/markdown;charset=utf-8'})};
 }
 const url=URL.createObjectURL(file.blob),link=document.createElement('a');
 link.href=url;link.download=file.filename;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}

$('#team-close').onclick=()=>$('#team-dialog').close();
$('#team-edit-mode').onchange=()=>{$('#team-edit-members').hidden=$('#team-edit-mode').value==='auto';};
document.addEventListener('click',e=>{if(!e.target.closest('[data-team-edit]'))return;const g=current();$('#team-dialog').dataset.goal=g.id;$('#team-dialog').dataset.version=g.version;$('#team-goal-text').value=g.text;$('#team-edit-mode').value=g.teamSelection||'manual';$('#team-edit-members').hidden=$('#team-edit-mode').value==='auto';$('#team-edit-error').textContent='';$('#team-member-options').innerHTML=state.workforce.employees.map(e=>`<label class="team-member-option"><input type="checkbox" name="teamEmployee" value="${esc(e.id)}" ${g.members.includes(e.id)?'checked':''} ${e.readiness.ready?'':'disabled'}><span>${esc(e.name)}<small>${esc(e.readiness.ready?e.skillIds.map(id=>state.workforce.skills.find(s=>s.id===id)?.name||id).join('、'):e.readiness.blockers.join('；'))}</small></span></label>`).join('');$('#team-dialog').showModal();});
$('#team-form').onsubmit=async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;try{const g=await post(`goals/${$('#team-dialog').dataset.goal}/actions`,{kind:'setTeam',expectedVersion:Number($('#team-dialog').dataset.version),text:$('#team-goal-text').value,teamSelection:$('#team-edit-mode').value,employeeIds:[...document.querySelectorAll('[name=teamEmployee]:checked')].map(e=>e.value)});receive(g);$('#team-dialog').close();toast('总控已保存新的成员安排');}catch(error){$('#team-edit-error').textContent=error.message;}finally{b.disabled=false;}};
$('#close-artifact').onclick=()=>$('#artifact-dialog').close();$('#download-preview').onclick=()=>{if(preview)download(preview);};$('#download-office').onclick=()=>{if(preview)download(preview,true);};$('#close-edit').onclick=()=>$('#edit-dialog').close();$('#close-reject').onclick=()=>$('#reject-dialog').close();
$('#edit-form').onsubmit=async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;busy=true;try{await act('revise',{title:$('#publish-title').value,price:$('#publish-price').value},$('#edit-dialog').dataset.goal);$('#edit-dialog').close();state.tab='tasks';render(true);toast('已生成新版本，旧审批已失效');}catch(err){$('#edit-error').textContent=err.message;}finally{b.disabled=false;busy=false;}};
$('#reject-form').onsubmit=async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;busy=true;try{await act('reject',{reason:$('#reject-reason').value,approvalId:state.goals.find(g=>g.id===$('#reject-dialog').dataset.goal)?.approval?.id},$('#reject-dialog').dataset.goal);$('#reject-dialog').close();toast('审批已退回，需重新准备');}catch(err){$('#reject-error').textContent=err.message;}finally{b.disabled=false;busy=false;}};
document.addEventListener('input',e=>{if(e.target.id==='chat-input')drafts[e.target.form.dataset.goal]=e.target.value;});
document.addEventListener('change',e=>{if(e.target.name==='agents')createMembersTouched=true;if(e.target.id==='chat-target')targets[state.goal]=e.target.value;if(e.target.id==='chat-intent')intents[state.goal]=e.target.value;});
document.addEventListener('keydown',e=>{if(e.target.id==='chat-input'&&e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229){e.preventDefault();e.target.form.requestSubmit();}});
document.addEventListener('submit',async e=>{if(e.target.id!=='chat-form')return;e.preventDefault();const id=e.target.dataset.goal;if(sending.has(id))return;const field=$('#chat-input'),text=field.value;if(!text.trim()){field.setAttribute('aria-invalid','true');$('#chat-error').textContent='写下想说的话，再发送。';field.focus();return;}const target=$('#chat-target').value,intent=$('#chat-intent')?.value;const b=e.submitter||e.target.querySelector('[type=submit]');sending.add(id);b.disabled=true;try{const g=await post(`goals/${id}/actions`,{kind:'message',text,target,intent,...discussionUI.submission(state.goals.find(g=>g.id===id),text)});discussionUI.sent(id);if(drafts[id]===text)drafts[id]='';receive(g);if(state.goal===id){$('#chat-input')?.focus();const log=$('.chat-log');if(log)log.scrollTop=log.scrollHeight;}}catch(err){if(state.goal===id&&$('#chat-error'))$('#chat-error').textContent=err.message;else toast(err.message);}finally{sending.delete(id);if(state.goal===id){const live=$('#chat-form [type=submit]');if(live){live.disabled=false;live.textContent='发送 ↗';}}}});
function filterHistory(value){
 historySearch=value;
 const {filtersHTML,rowsHTML,count}=historyParts();
 $('.history-filters').innerHTML=filtersHTML;
 $('#history-visible-count').textContent=count+' 项';
 $('#history-result').innerHTML=rowsHTML;
}
document.addEventListener('input',e=>{if(e.target.id==='history-search')filterHistory(e.target.value);});
document.addEventListener('change',e=>{if(e.target.id==='history-sort'){historySort=e.target.value;filterHistory(historySearch);}});
document.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;let ownsAction=false;try{
 if(b.hasAttribute('data-business-center'))go('flows');
 if(b.hasAttribute('data-kb-center'))go('knowledge');
 if(b.hasAttribute('data-source-center'))go('ai-config/sources');
 if(b.dataset.seed)openCreate(b.dataset.seed);
 if(b.hasAttribute('data-new')){b.closest('#navigation-dialog')?.close();openCreate();}
 if(b.hasAttribute('data-sample'))openCreate('为角阀准备商品资料、内容大纲与经营测算，交付后由我验收','listing');
 if(b.dataset.agent)openCreate('',b.dataset.agent==='product'||b.dataset.agent==='content'?'listing':'analysis',b.dataset.agent);
 const targetEmployee=b.dataset.employeeGoal||b.dataset.employeeExample;
 if(targetEmployee){
  const employee=[...(state.flows?.employees||[]),...(state.workforce?.employees||[])].find(e=>e.id===targetEmployee);
  if(!employee?.enabled||!employee.readiness?.ready){toast('该员工当前无法接单，请查看岗位设置。');return;}
  assignEmployee(employee,b.dataset.prompt);
 }
 if(b.hasAttribute('data-nav-more')){$('#navigation-dialog').showModal();b.setAttribute('aria-expanded','true');}
 if(b.hasAttribute('data-nav-close'))$('#navigation-dialog').close();
 if(b.hasAttribute('data-clear-search')){const search=$('#history-search');search.value='';filterHistory('');search.focus();}
 if(b.dataset.inboxFilter){inboxFilter=b.dataset.inboxFilter;render(true);document.querySelector('[data-inbox-filter="'+inboxFilter+'"]')?.focus();}
 if(b.hasAttribute('data-inbox-home'))go('overview/home');
 if(b.dataset.view==='operations'&&b.querySelector('[data-initiative-count]:not([hidden])'))go('operations/initiative');
 else if(b.dataset.view)go(b.dataset.view==='overview'?'overview/home':b.dataset.view);
 if(b.dataset.open){
  if(b.closest('.task-history'))historyReturn={id:b.dataset.open,scroll:window.scrollY};
  if(b.dataset.openFocus)openTaskDestination(b.dataset.open,b.dataset.openTab,b.dataset.openFocus,b.dataset.stepId);
  else openGoal(b.dataset.open,b.dataset.openTab||'discussion');
 }
 if(b.dataset.tab&&Object.hasOwn(tabNames,b.dataset.tab)&&state.view==='overview'&&current()){
  if(b.dataset.taskDestination)openTaskDestination(state.goal,b.dataset.tab,b.dataset.taskDestination,b.dataset.stepId);
  else {openGoal(state.goal,b.dataset.tab);$('.goal-tabs [aria-selected=true]')?.focus();}
 }
 if(b.dataset.filter){state.filter=b.dataset.filter;render(true);}
 if(b.dataset.mention){targets[state.goal]=b.dataset.mention;openGoal(state.goal,'discussion');$('#chat-input')?.focus();}
 if(b.dataset.action){if(busy)return;busy=true;ownsAction=true;b.disabled=true;const g=current(),extra={};if(b.dataset.action==='approve'){extra.version=g.version;extra.approvalId=g.approval.id;}if(b.dataset.mismatch)extra.mismatch=true;await act(b.dataset.action,extra);if(b.dataset.action==='facts'){state.tab='tasks';render(true);}if(b.dataset.action==='observe'||b.dataset.action==='complete'){state.tab='review';render(true);}toast('操作已记录');}
 if(b.hasAttribute('data-edit')){const g=current();$('#edit-dialog').dataset.goal=g.id;$('#publish-title').value=g.proposal.title;$('#publish-price').value=g.proposal.price;$('#edit-error').textContent='';$('#edit-dialog').showModal();}
 if(b.hasAttribute('data-reject')){$('#reject-dialog').dataset.goal=state.goal;$('#reject-reason').value='';$('#reject-error').textContent='';$('#reject-dialog').showModal();}
 if(b.dataset.preview||b.dataset.download){const g=state.goals.find(x=>x.id===b.dataset.parent),a=g.artifacts.find(x=>x.id===(b.dataset.preview||b.dataset.download));if(a.imageJobId){await imagesUI.openJob(a.imageJobId);}else if(b.dataset.download)download(a,b.dataset.downloadFormat!=='Markdown'&&!!officeFormat(a));else{preview=a;const format=officeFormat(a),button=$('#download-office');button.hidden=!format;button.textContent=format?'下载 '+format+' ↓':'';$('#download-preview').className=format?'secondary':'primary';$('#artifact-title').textContent=a.title;$('#artifact-meta').textContent=`v${a.artifactRevision||a.version} · ${artNames[a.status]||a.status} · 数据来源见正文`;setArtifactText($('#artifact-body'),a.body);setArtifactText($('#artifact-evidence'),'来源：'+a.evidence);$('#artifact-review-controls').innerHTML=artifactReviews.controls(g,a);$('#artifact-dialog').showModal();}}
 if(b.hasAttribute('data-followup')){const g=current();openCreate('基于上一轮目标，分析商品贡献利润与退款情况，提出下一轮优化建议','analysis',null,g.id);}
 }catch(err){toast(err.message);}finally{if(ownsAction){busy=false;b.disabled=false;}}});
$('#nav-open').setAttribute('aria-expanded','false');
$('#navigation-dialog').addEventListener('close',()=>$('#nav-open').setAttribute('aria-expanded','false'));
window.matchMedia('(min-width:761px)').addEventListener('change',e=>{if(e.matches&&$('#navigation-dialog').open)$('#navigation-dialog').close();});
window.addEventListener('hashchange',event=>{
 const canonical=applyRoute(location.hash.slice(1));
 if(location.hash.slice(1)!==canonical)history.replaceState(null,'','#'+canonical);
 $('#navigation-dialog')?.close();
 for(const dialog of document.querySelectorAll('#artifact-dialog[open],#image-result-dialog[open]'))dialog.close();
 render(true);
 if(state.view!=='overview'||state.home||state.tab!=='artifacts')return;
 if(state.deliveryFile){
  $('[data-delivery-title]')?.focus({preventScroll:true});
 }else{
  const oldHash=new URL(event.oldURL).hash;
  const fileLink=Array.from(document.querySelectorAll('.delivery-file-info a')).find(link=>link.hash===oldHash);
  if(fileLink){
   const historyGroup=fileLink.closest('details');
   if(historyGroup)historyGroup.open=true;
   fileLink.focus();
  }
 }
});
const runNames={queued:'排队中',running:'执行中',succeeded:'成功',needs_input:'等待资料',needs_capability:'等待能力',waiting_external:'等待外部结果',failed:'失败',interrupted:'已中断',discarded:'旧版本已丢弃',waiting_resume:'等待恢复'};
let configEditing=null,testRunId=null,runPreviewId=null,createRequestId=null,createKindManual=false,createMembersTouched=false;
function runRows(runs){return runs.length?runs.slice(0,100).map(r=>`<button class="task-row" data-run="${r.id}"><span class="avatar">${r.purpose==='test'?'测':'执'}</span><div class="task-text"><strong>${esc(r.agentName)} · ${['test','skill_test','model_test','model_diagnostic','employee_test','external_test'].includes(r.purpose)?'配置测试':r.purpose==='skill_run'?'技能运行':r.purpose==='chat'?'任务讨论':'目标执行'}</strong><small>${date(r.createdAt)}${r.configVersion!=null?' · 配置 v'+esc(r.configVersion):r.goalVersion!=null?' · 计划 v'+esc(r.goalVersion):''}${r.durationMs!=null?' · '+esc(r.durationMs)+' ms':['queued','running'].includes(r.status)?' · 等待完成':''}${r.error?' · '+esc(r.error):''}</small></div>${badge(runNames[r.status]||r.status,['queued','running'].includes(r.status))}</button>`).join(''):'<div class="note">暂无运行记录。可以在 Agent 配置中执行测试，或确认目标计划。</div>';}
function platformEmployees(selected){
 const agents=selected?[selected]:state.agents;
 const runs=state.runs.filter(run=>agents.some(agent=>agent.id===run.agentId)).slice(0,5);
 const history=`<section class="panel runtime-panel"><div class="section-title"><h2>最近调用</h2><button class="text-button" data-view="runs">全部运行记录 →</button></div>${runRows(runs)}</section>`;
 const configButton=a=>`<button class="secondary" data-config="${esc(a.id)}">配置与测试</button>`;
 const assignButton=a=>`<button class="primary" data-agent="${esc(a.id)}" ${a.enabled?'':'disabled'}>交办任务</button>`;
 const metadata=a=>[
  ['接入方式',a.adapter==='builtin'?'内置代码 Agent':'外部 HTTP Agent'],
  ['配置版本','v'+a.revision],['超时时间',a.timeoutMs/1000+' 秒'],['可调用能力',a.capabilities.join(' / ')]
 ];
 if(selected){
  const fields=metadata(selected).map(([label,value])=>`<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`).join('');
  return `<header class="emp-head"><div><h1>${esc(selected.name)}</h1><p>${esc(selected.role)}</p></div>${assignButton(selected)}</header>
   <section class="emp-section"><div class="emp-section-head"><h2>代码实现</h2>${configButton(selected)}</div>
    <dl class="emp-profile"><div><dt>岗位状态</dt><dd>${selected.enabled?'已启用':'已停用'}</dd></div>${fields}</dl></section>${history}`;
 }
 return '<div class="emp-head"><h1>已有代码 Agent</h1></div>'+ `<div class="agent-grid">${agents.map(a=>`<article class="panel agent-card">
  <div class="artifact-top"><span class="avatar">${esc(a.initials)}</span>${badge(a.enabled?'已启用':'已停用',a.enabled)}</div>
  <h2>${esc(a.name)}</h2><p>${esc(a.role)}</p><div class="config-meta">${metadata(a).map(([label,value])=>scopeRow(label,value)).join('')}</div>
  <div class="action-buttons">${configButton(a)}${assignButton(a)}</div></article>`).join('')}</div>${history}`;
}
const logFilter={status:'all',period:'week',query:''};
const runPurposes={test:'Agent 配置测试',skill_test:'技能测试',model_test:'模型测试',model_diagnostic:'总控联调',employee_test:'岗位测试',external_test:'外部能力测试',skill_run:'技能运行',chat:'任务讨论',draft:'准备交付物',taskflow:'执行任务流步骤'};
function runDisplay(run){
 const goal=state.goals.find(g=>g.id===run.goalId);
 const match=n=>n.runId===run.id||(run.flowNodeId&&n.id===run.flowNodeId);
 const current=goal?.flow&&(goal.version===run.goalVersion||run.goalVersion==null)?goal.flow.nodes?.find(match):null;
 const historical=goal?.flow?.history?.find(v=>v.version===run.goalVersion)?.nodes?.find(match);
 const node=current||historical;
 const title=node?.title||run.title||runPurposes[run.purpose]||'目标执行';
 const capability=run.input?.capability||node?.capability||run.skillId;
 if(run.purpose==='model_test'||run.purpose==='model_diagnostic')
  return {goal,node,current,title,capability:runPurposes[run.purpose]};
 const skill=capability&&state.workforce?.skills?.find(s=>s.id===capability||s.capability===capability);
 return {goal,node,current,title,capability:skill?.name||capability};
}
const logDay=value=>Math.floor((Date.parse(value)+8*3600000)/86400000);
const runClock=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false});
function runTime(run){const value=Date.parse(run.startedAt||run.createdAt);return Number.isFinite(value)?runClock.format(value):'—';}
function runDuration(run){
 const ms=Number.isFinite(run.durationMs)?run.durationMs:Date.parse(run.finishedAt)-Date.parse(run.startedAt);
 return Number.isFinite(ms)&&ms>=0?(ms/1000).toFixed(1)+' s':'—';
}
function runStatus(status){
 return recordStatus(runNames[status]||status,status==='succeeded'?'good':status==='failed'?'failed':['queued','running'].includes(status)?'progress':'neutral');
}
function logPeriodRows(){
 const today=logDay(new Date().toISOString());
 return state.runs.filter(r=>{
  if(logFilter.period==='all')return true;
  const daysAgo=today-logDay(r.startedAt||r.createdAt);
  return logFilter.period==='today'?daysAgo===0:logFilter.period==='yesterday'?daysAgo===1:daysAgo>=0&&daysAgo<7;
 });
}
function logTabs(rows){
 return [['all','全部'],['succeeded','成功'],['failed','失败']].map(([status,label])=>`<button type="button" data-log-status="${status}" aria-pressed="${logFilter.status===status}">${label} <span>${status==='all'?rows.length:rows.filter(r=>r.status===status).length}</span></button>`).join('');
}
function logTable(rows){
 const query=logFilter.query.trim().toLocaleLowerCase();
 const records=rows.filter(r=>logFilter.status==='all'||r.status===logFilter.status).map(r=>({r,...runDisplay(r)})).filter(({r,goal,title,capability})=>!query||[r.id,r.agentName,goal?.text,title,capability].filter(Boolean).join(' ').toLocaleLowerCase().includes(query));
 if(!records.length)return '<div class="ledger-empty"><p>没有符合条件的运行记录</p><button type="button" class="secondary" data-log-reset>清除筛选</button></div>';
 return `<div class="ledger-scroll"><table><thead><tr><th>执行内容 / 关联任务</th><th>数字员工</th><th>运行状态</th><th>开始时间</th><th class="ledger-end">耗时</th><th aria-label="详情"></th></tr></thead><tbody>${records.map(({r,goal,title})=>`<tr data-log-row="${esc(r.id)}"><td><button type="button" class="ledger-title" data-run="${esc(r.id)}">${esc(title)}</button>${goal?`<small>${esc(goal.text)}</small>`:''}</td><td>${esc(r.agentName||'—')}</td><td>${runStatus(r.status)}</td><td class="ledger-time">${runTime(r)}</td><td class="ledger-end ledger-time">${runDuration(r)}</td><td aria-hidden="true">${icon('chevron-right')}</td></tr>`).join('')}</tbody></table></div><footer>共 ${records.length} 条记录</footer>`;
}
function updateLogFilter(){
 const tabs=$('#log-statuses'),table=$('#log-table');if(!tabs||!table)return;
 const rows=logPeriodRows();
 for(const b of tabs.querySelectorAll('[data-log-status]')){
  const status=b.dataset.logStatus;b.setAttribute('aria-pressed',String(status===logFilter.status));b.querySelector('span').textContent=status==='all'?rows.length:rows.filter(r=>r.status===status).length;
 }
 table.innerHTML=logTable(rows);
}
function runHistory(){
 const rows=logPeriodRows();
 return `<section class="work-ledger runtime-ledger" aria-label="运行记录"><div class="ledger-toolbar"><div class="ledger-segments" id="log-statuses" role="group" aria-label="按运行状态筛选">${logTabs(rows)}</div><div class="ledger-controls"><label class="ledger-search">${icon('search')}<input type="search" id="log-search" aria-label="搜索任务、员工或编号" placeholder="搜索任务、员工或编号" value="${esc(logFilter.query)}"></label><select id="log-period" aria-label="时间范围">${ledgerOptions([['week','近 7 天'],['today','今天'],['yesterday','昨天'],['all','全部时间']],logFilter.period)}</select></div></div><div id="log-table">${logTable(rows)}</div></section>`;
}
function runsView(){return runHistory();}
document.addEventListener('input',e=>{if(e.target.id==='log-search'){logFilter.query=e.target.value;updateLogFilter();}});
document.addEventListener('change',e=>{if(e.target.id==='log-period'){logFilter.period=e.target.value;updateLogFilter();}});
document.addEventListener('click',e=>{
 const button=e.target.closest('button');
 if(button?.dataset.logStatus){logFilter.status=button.dataset.logStatus;updateLogFilter();}
 if(button?.hasAttribute('data-log-reset')){Object.assign(logFilter,{query:'',status:'all',period:'all'});$('#log-search').value='';$('#log-period').value='all';$('#log-period').dispatchEvent(new Event('change',{bubbles:true}));$('#log-search').focus();}
 const row=e.target.closest('[data-log-row]');
 if(row&&!button)row.querySelector('button[data-run]')?.click();
});

function platformRuntime(g){const r=g.runtime||{};return `<section class="action-card"><div class="action-kicker">后端自动执行 · ${esc(runNames[r.status]||'等待调度')}</div><h3>${r.status==='failed'?'本步骤调用失败':r.status==='needs_input'?'需要补齐数据后继续':'数字员工正在按计划推进'}</h3><p>${esc(r.error||'无需反复点击生成。主协调器按顺序调用所选能力，并保存每一步的交付物。')}</p>${r.missing?.length?`<div class="note">待处理：${r.missing.map(esc).join('、')}</div>`:''}<div class="action-buttons">${['failed','needs_input'].includes(r.status)?`<button class="primary" data-tab="facts">检查并补充资料</button>${actionButton('retry','重试当前步骤',true)}${g.mode==='team'?actionButton('replan','重新安排分工',true):''}`:''}${g.kind==='listing'?'<button class="text-button" data-edit>调整发布内容</button>':''}${r.runId?`<button class="text-button" data-run="${r.runId}">查看本次调用 →</button>`:''}</div></section>`;}
function field(name,label,value='',type='text',attrs=''){return `<div><label for="field-${name}">${label}</label><input id="field-${name}" name="${name}" type="${type}" value="${esc(value??'')}" ${attrs}></div>`;}
function platformFacts(g){const locked=g.paused||!(g.kind==='listing'?['facts','plan','draft']:['plan','draft']).includes(g.stage);const f=g.facts||{},ledger=g.financials||{};
 const itemFields=g.kind==='listing'&&g.assignedEmployeeId?`${field('product','商品名称',g.scope.product,'text','required maxlength="120"')}${field('sku','SKU',g.scope.sku,'text','required maxlength="120"')}${field('price','售价（元）',g.proposal?.price,'number','required min="0.01" max="100000" step="0.01"')}`:'';
 const controls=g.kind==='listing'?`${itemFields}${field('material','材质',f.confirmed?f.material:'','text','required maxlength="500"')}${field('connector','接口 / 适用规格',f.confirmed?f.connector:'','text','required maxlength="500"')}${field('cost','采购成本（元）',f.cost,'number','required min="0" max="1000000000" step="0.01"')}${field('stock','可售库存（件）',f.stock,'number','required min="0" max="1000000000" step="1"')}${field('source','资料来源',f.confirmed?f.source:'','text','required maxlength="500"')}`:`${[['netSales','净销售额'],['goods','商品成本'],['fees','平台及支付费用'],['fulfillment','履约费用'],['ads','归因广告费用'],['returns','售后额外损失'],['other','其他可变成本']].map(([k,n])=>field(k,n+'（元，可留空）',ledger[k],'number','min="0" max="1000000000000" step="0.01"')).join('')}${field('window','统计期间',ledger.window,'text','required maxlength="120"')}${field('source','账单来源',ledger.source,'text','required maxlength="500"')}`;
 return `<section class="task-record-facts"><div class="section-title"><div><h3>${g.kind==='listing'?'商品资料录入':'经营账单录入'}</h3><p class="field-hint">数据保存在后端，Agent 将据此校验或计算。缺失数值请留空，不以 0 代替未知。</p></div></div><div class="note">${esc(g.scope.store)} · ${esc(g.scope.sku)}${g.kind==='listing'&&g.proposal?.price!=null?' · 售价 '+money(g.proposal.price):''}</div><form id="${g.kind==='listing'?'facts-form':'ledger-form'}" data-goal="${g.id}"><fieldset ${locked?'disabled':''}><div class="data-fields">${controls}</div>${g.kind==='listing'?'<label class="confirm-check"><input name="confirmed" type="checkbox" required> 我已核对所填资料及来源</label>':'<p class="field-hint">净销售额已扣退款本金；售后损失只计额外成本，避免重复扣减。</p>'}<div class="action-buttons"><button type="submit" class="primary">保存${g.kind==='listing'?'并确认资料':'账单'}</button><button type="button" class="secondary" data-fill-data="${g.kind}">填入演示样例</button></div></fieldset><p class="form-error" id="data-error" role="alert"></p></form>${locked?'<div class="note">当前阶段不允许覆盖已确认输入。暂停时先恢复；已生成成果后，另建跟进目标或按内容变更重新审批。</div>':''}</section>`;
}
async function openConfig(id){const a=state.agents.find(a=>a.id===id);configEditing=structuredClone(a);testRunId=null;$('#test-agent').disabled=false;$('#config-title').textContent=a.name+' · 配置与测试';for(const key of ['name','role','adapter','timeoutMs','endpoint','secretEnv','instructions'])$('#cfg-'+key).value=a[key];$('#cfg-enabled').checked=a.enabled;$('#cfg-threshold').value=a.id==='product'?a.settings.minGrossMargin:a.settings.targetProfitRate;$('#threshold-label').textContent=a.id==='product'?'最低采购价差率（%）':'贡献利润率目标（%）';$('#config-revision').textContent='当前已保存版本 v'+a.revision;$('#config-error').textContent='';$('#agent-test-result').textContent='测试使用服务端已保存的配置。修改后请先保存。';$('#agent-test-input').value=JSON.stringify(await api(`agents/${id}/sample`),null,2);updateAdapterFields();$('#agent-config-dialog').showModal();}
function updateAdapterFields(){const remote=$('#cfg-adapter').value==='http';$('#remote-config').hidden=!remote;$('#cfg-instructions').disabled=!remote;$('#builtin-note').hidden=remote;}
let runOpener=null;
async function openRunDetails(id){
 const dialog=$('#run-dialog');
 runOpener=document.activeElement;
 runPreviewId=id;$('#run-title').textContent='运行详情';$('#run-status').textContent='';$('#run-meta').textContent='';$('#run-result-heading').textContent='执行结果';$('#run-diagnosis').textContent='正在载入运行记录…';
 $('#run-input').textContent='';$('#run-output').textContent='';$('#run-step-action').hidden=true;$('#run-pick-action').hidden=true;$('#run-data').open=false;
 if(!dialog.open)dialog.showModal();
 try{await updateRunPreview();}catch(err){if(runPreviewId===id)$('#run-diagnosis').textContent=err.message;}
}
async function updateRunPreview(){
 if(testRunId&&$('#agent-config-dialog').open){const id=testRunId;const r=await api('runs/'+id);if(id!==testRunId||!$('#agent-config-dialog').open)return;$('#agent-test-result').textContent=`${runNames[r.status]} · 配置v${r.configVersion}\n${r.error||''}\n${r.result?JSON.stringify(r.result,null,2):'等待后端执行…'}`;$('#test-agent').disabled=['queued','running'].includes(r.status);}
 if(runPreviewId&&$('#run-dialog').open){const id=runPreviewId;const r=await api('runs/'+id);if(id!==runPreviewId||!$('#run-dialog').open)return;const pick=r.input?.capability==='sourcing.1688'&&r.status==='needs_input';
 const goal=pick?state.goals.find(g=>g.id===r.goalId):null,node=goal?.flow?.nodes.find(n=>n.runId===r.id);
 const active=node?.status==='needs_input'&&!goal.paused;
 const count=active?(node.offers?.length||0):r.result?.offers?.length;
 const progress=count==null?'当时收集到的报价不足两件。':('已保存 '+count+'/2 件报价。');
 const diagnosis=pick?progress+(active?'还需 '+(2-count)+' 件不同商品，每件需要商品名称、页面报价和 1688 商品详情链接。工作台会通过浏览器连接器读取搜索结果，收齐后自动比较。':'本条记录保留当时的等待状态，最新进展见目标任务。'):[...new Set([r.error,...(r.result?.missing||[])].filter(Boolean))].join(' · ');
 const info=runDisplay(r),summary=[r.result?.summary,r.result?.message,r.result?.text].find(v=>typeof v==='string'&&v.trim());
 const probing=r.purpose==='model_diagnostic'&&r.status==='running'&&r.trace?.map(step=>step.phase+' · '+(step.status==='running'?'请求中，时限 '+step.timeoutMs/1000+' 秒':step.failure||'通过')).join('\n');
 $('#run-diagnosis').textContent=probing||diagnosis||summary||(['running','queued'].includes(r.status)?'等待本次运行完成。':r.result?'详细结果见下方运行数据。':'本次运行暂无结果摘要。');
 $('#run-title').textContent=pick?r.agentName+' · 等待商品报价':info.title;
 $('#run-result-heading').textContent=r.status==='failed'?'失败原因':r.status==='needs_input'?'待补资料':'执行结果';
 $('#run-status').innerHTML=runStatus(r.status);
 const fields=[['运行编号',r.id],['数字员工',r.agentName],['关联任务',info.goal?.text],['调用能力',info.capability],['开始时间',runTime(r)],['耗时',runDuration(r)]];
 if(r.configVersion!=null)fields.push(['配置版本','v'+r.configVersion]);else if(r.goalVersion!=null)fields.push(['计划版本','v'+r.goalVersion]);
 $('#run-meta').innerHTML=recordFields(fields);
 const jump=$('#run-step-action'),task=info.goal?.tasks?.find(t=>t.runId===r.id||t.id===info.current?.id);
 jump.hidden=!info.goal||pick;jump.textContent=task?'查看执行明细':'打开关联任务';jump.dataset.goal=info.goal?.id||'';jump.dataset.step=task?.id||'';
 const button=$('#run-pick-action');button.hidden=!goal;button.dataset.goal=goal?.id||'';button.dataset.stepId=active?node.id:'';button.textContent=active?'查看自动采集进度':goal?taskDestination(goal).label:'';
 $('#run-input').textContent=JSON.stringify(r.input,null,2);$('#run-output').textContent=JSON.stringify({status:r.status,error:r.error||undefined,result:r.result,trace:r.trace},null,2);}
}
$('#close-config').onclick=()=>{$('#agent-config-dialog').close();testRunId=null;};$('#cfg-adapter').onchange=updateAdapterFields;
$('#agent-config-form').onsubmit=async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;try{const input={revision:configEditing.revision,enabled:$('#cfg-enabled').checked,settings:{[configEditing.id==='product'?'minGrossMargin':'targetProfitRate']:Number($('#cfg-threshold').value)}};for(const key of ['name','role','adapter','timeoutMs','endpoint','secretEnv','instructions'])input[key]=$('#cfg-'+key).value;const result=await api('agents/'+configEditing.id,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});configEditing=result;$('#config-revision').textContent='已保存版本 v'+result.revision;$('#config-error').textContent='';toast('配置已保存，后续调用使用新版本');await refresh();}catch(err){$('#config-error').textContent=err.message;}finally{b.disabled=false;}};
$('#test-agent').onclick=async()=>{const b=$('#test-agent');b.disabled=true;try{let input;try{input=JSON.parse($('#agent-test-input').value);}catch{throw new Error('测试输入不是有效JSON');}const r=await post(`agents/${configEditing.id}/test`,{input});testRunId=r.id;await updateRunPreview();await refresh();}catch(err){$('#agent-test-result').textContent=err.message;b.disabled=false;}};
$('#run-pick-action').onclick=e=>{const button=e.currentTarget,g=state.goals.find(g=>g.id===button.dataset.goal);if(!g)return;$('#run-dialog').close();if($('#execution-step-dialog').open)$('#execution-step-dialog').close();runPreviewId=null;const next=button.dataset.stepId?{tab:'tasks',focus:'intervention',node:button.dataset.stepId}:taskDestination(g);openTaskDestination(g.id,next.tab,next.focus,next.node);};
$('#run-step-action').onclick=e=>{
 const {goal,step}=e.currentTarget.dataset;$('#run-dialog').close();
 if($('#execution-step-dialog').open)return;
 if(!step){openGoal(goal);return;}
 state.filter='all';go('tasks');
 const row=document.querySelector(`[data-execution-goal="${CSS.escape(goal)}"][data-execution-step="${CSS.escape(step)}"]`);
 row?.focus();showStepRecord(goal,step,row);
};
$('#close-run').onclick=()=>$('#run-dialog').close();
$('#run-dialog').addEventListener('close',()=>{
 if($('#run-dialog').open)return;
 runPreviewId=null;
 if(runOpener?.dataset.run&&!runOpener.isConnected)document.querySelector(`[data-run="${CSS.escape(runOpener.dataset.run)}"]`)?.focus({preventScroll:true});
 runOpener=null;
});
document.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;try{if(b.dataset.config)await openConfig(b.dataset.config);if(b.dataset.run)await openRunDetails(b.dataset.run);if(b.dataset.fillData){const values=b.dataset.fillData==='listing'?{material:'黄铜（演示）',connector:'G1/2（演示）',cost:12,stock:200,source:'内置虚构商品样例'}:{netSales:3000,goods:1200,fees:150,fulfillment:300,ads:600,returns:150,other:0,source:'内置虚构经营账单',window:'演示第1–7天'};for(const [k,v] of Object.entries(values))$('#field-'+k).value=v;toast('已填入演示数据，请核对后保存');}}catch(err){toast(err.message);}});
document.addEventListener('submit',async e=>{if(!['facts-form','ledger-form'].includes(e.target.id))return;e.preventDefault();const form=e.target,id=form.dataset.goal,b=e.submitter;b.disabled=true;busy=true;try{const data=Object.fromEntries(new FormData(form));const g=state.goals.find(g=>g.id===id);await act(form.id==='facts-form'?'facts':'ledger',form.id==='facts-form'?{facts:data,confirmed:data.confirmed==='on',expectedVersion:g.version}:{financials:data,expectedVersion:g.version},id);state.tab='tasks';render(true);toast('资料已保存，请确认当前版本计划');}catch(err){$('#data-error').textContent=err.message;}finally{b.disabled=false;busy=false;}});
$('#login-form').onsubmit=async e=>{
 e.preventDefault();const f=e.target,b=e.submitter;b.disabled=true;$('#login-error').textContent='';
 try{await post('auth/login',Object.fromEntries(new FormData(f)));f.reset();await refresh();}
 catch(err){$('#login-error').textContent=err.message;f.elements.password.select();}finally{b.disabled=false;}
};
$('#logout').onclick=async()=>{try{await post('auth/logout',{});clearTaskDraftSession();location.reload();}catch(err){toast(err.message);}};



function updateCreateMembers(kind,only){$('#agent-options').innerHTML=$('#create-engine').value==='team'?workforceUI.memberOptions(kind,only):state.agents.filter(a=>a.enabled).map(a=>`<label class="agent-option"><input type="checkbox" name="agents" value="${a.id}" ${!only||only===a.id?'checked':''}>${esc(a.name)}</label>`).join('');}
$('#create-connected-store').onchange=()=>{const s=state.integrations?.stores.find(s=>s.id===$('#create-connected-store').value);$('#create-store').value=s?.name||'未关联店铺';$('#create-store').readOnly=!!s;};
$('#create-engine').onchange=()=>{updateCreateMembers($('#goal-kind').value);showCreateStep();};
const sourcesUI=createSourcesUI({state,api,esc,badge,toast,refresh,render,act});
const knowledgeUI=createKnowledgeUI({state,api,esc,badge,toast,refresh,render,act});
const discussionUI=createDiscussionUI({state,api,esc,receive,render,targets,drafts,storage:sessionStorage,navigate:go});
const planningUI=createPlanningUI({state,api,esc,badge,receive,render});
const businessUI=createBusinessUI({state,api,esc,badge,toast,refresh,render,openCreate,act});
const imagesUI=createImagesUI({state,api,esc,toast,refresh,render});
const attachmentUI=createTaskAttachmentUI({api,esc,icon,toast});
const createFiles=attachmentUI.picker($('#task-attachments-picker'));
const contentUI=createContentUI({state,api,esc,receive,openGoal,render,act,attachmentUI});
const browserWorkspace=()=>sessionStorage.getItem('workspaceId')||'default';
const tmallBrowser=createTmallBrowser({state,api,esc,currentWorkspace:browserWorkspace,act,toast});
const supplyBrowser=createSupplyBrowser({state,esc,currentWorkspace:browserWorkspace,act,toast,reconnect:(...args)=>pickBrowser.reconnect(...args)});
const browserSessions=createBrowserSessions({state,api,esc,currentWorkspace:browserWorkspace,refresh,toast,tmallBrowser,supplyBrowser,
 importBiReport(text,file){
  if(state.creating||submittingCreate)return;
  openCreate(text);
  createFiles.restore([file]);
 }
});
const browserCards=()=>browserSessions.cards?.()||'<p class="field-hint">静态预览无法启动浏览器。请打开服务端工作台。</p>';
const switchWorkspace=async id=>{sessionStorage.setItem('workspaceId',id);sessionStorage.removeItem('selectedGoal');if(id==='sofia'){location.replace('/sofia.html');return;}history.replaceState(null,'','#overview/home');location.reload();};
const recordUI=createRecordUI({state,api,esc,refresh:()=>{changeEpoch++;return refresh();},toast,go,currentWorkspace:browserWorkspace,switchWorkspace});
Object.defineProperty(state,'recordsUI',{value:recordUI});
const setupUI=createSetupUI({browserCards,state,api,esc,badge,toast,refresh,render,currentWorkspace:browserWorkspace,switchWorkspace});
function browserConnections(){
 return browserCards()+(state.agentBrowser?'':setupUI.searchConnection()+(browserSessions.enabled?.('tmall')===false?'':tmallBrowser.card()));
}
const connectorsUI=createConnectorsUI({searchConnection:browserConnections,state,api,esc,badge,toast,refresh,render,icon});
connectorsUI.mount();
const artifactReviews=createArtifactReviews({state,esc,act,toast,refresh,agentName,officeFormat,thumbnail:imagesUI.thumbnail,
 selectionExport:goal=>flowsUI.selectionExport(goal),
 linkedText(text){const node=document.createElement('span');setArtifactText(node,text);return node.innerHTML;}});
const workforceUI=createWorkforceUI({currentWorkspace:browserWorkspace,browserSessions,connectorsUI,goalPhaseLabel:phase=>phase==='paused'?'已暂停':stageNames[phase]||flowsUI.label(phase),logsPage:runHistory,imagesUI,setupUI,contentUI,businessUI,knowledgeUI,sourcesUI,state,api,esc,badge,toast,refresh,render,navigate:go,assignEmployee,legacyPage:platformEmployees,openRun:openRunDetails});

const pickBrowser=createPickBrowser({state,act,esc,render,supplyBrowser,hasDraft:()=>sending.size>0||Object.values(drafts).some(Boolean)});
createRuntimePanel({api,esc,state,refresh,act,toast});
const flowsUI=createFlowsUI({thumbnail:imagesUI.thumbnail,browserSessions,tmallBrowser,expandedPanels,readQuotes:setupUI.readQuotes,previewCdp:setupUI.previewCdp,cdpReady:setupUI.cdpReady,pickBrowser,state,api,esc,badge,act,receive,refresh,render,toast,openCreate,discussionUI,drafts,currentWorkspace:()=>sessionStorage.getItem('workspaceId')||'default'});
const loadedWorkspace=browserWorkspace();
window.addEventListener('pageshow',event=>{if(event.persisted&&browserWorkspace()!==loadedWorkspace)location.replace('/#overview/home');});
if(location.hash==='#studio-request'){
 const raw=sessionStorage.getItem('sofia.task.v1');
 sessionStorage.removeItem('sofia.task.v1');
 let draft;
 try{draft=JSON.parse(raw);}catch{}
 if(loadedWorkspace==='sofia'&&draft?.workspace==='sofia'&&Math.abs(Date.now()-draft.at)<120000&&typeof draft.text==='string'&&draft.text.length<=2000){
  history.replaceState({taskRequest:{text:draft.text,kind:'analysis'},taskOrigin:'overview/home'},'','#overview/new');
 }else history.replaceState(null,'','#overview/home');
}
const studioSwitch=location.hash==='#studio-switch';
const initialRoute=applyRoute(studioSwitch?'overview/home':location.hash.slice(1)||'overview');if(!studioSwitch&&location.hash.slice(1)!==initialRoute)history.replaceState(null,'','#'+initialRoute);
initializeSelects();await refresh();setInterval(refresh,1800);
