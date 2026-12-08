import {experienceEvidenceRows,experienceScope} from './employee-experiences.js';
import {createOperationEffects} from './operation-effects.js';
import {createInitiativeUI} from './initiative.js';

const statusNames={candidate:'待审核',active:'已采纳',retired:'已停用',rejected:'已拒绝'};
const actions={accept:['编辑并采纳','确认采纳'],reject:['拒绝','确认拒绝'],retire:['停用策略','确认停用'],publish:['存入知识库','确认存入']};

export function createOperations({state,api,esc,render,navigate,logsPage,goalPhaseLabel}){
 const effects=createOperationEffects({state,api,esc,render});
 const initiative=createInitiativeUI({state,api,esc,render,goalPhaseLabel});
 let listOrigin=null;
 let data=null,error='',notice='',loading=false,sequence=0,checkedAt=0,dialog,drawer,submitting=false,routeKey='',query='',drawerKey='';
 const visible=()=>state.view==='operations';
 const path=(section,employee)=>'operations/'+section+(employee?'/'+encodeURIComponent(employee):'');
 const staff=()=>[...(state.workforce?.employees||[]),...(state.flows?.employees||[])];
 const byId=id=>staff().find(e=>e.id===id);
 function redraw(){if(visible())render(true);}
 function route(){
  initiative.route();
  const next=visible()?[state.operationsTab,state.operationsEmployee,state.operationsItem].join('/'):'';
  if(next!==routeKey){dialog?.close();drawer?.close();drawerKey='';routeKey=next;}
  if(!visible()||!state.operationsItem||listOrigin?.id!==state.operationsItem)listOrigin=null;
  effects.route(visible()&&state.operationsTab==='effects');
  if(visible())return;
  sequence++;data=null;error='';notice='';loading=false;dialog?.close();drawer?.close();drawerKey='';query='';
 }
 async function load(){
  const seq=++sequence;
  loading=true;checkedAt=Date.now();
  const previous=error;
  try{
   const latest=await api('operations/experiences');
   if(seq!==sequence)return;
   const changed=JSON.stringify(latest)!==JSON.stringify(data);
   data=latest;error='';
   if(changed||previous)redraw();
  }catch(problem){
   if(seq!==sequence)return;
   error=problem.message;if(previous!==error)redraw();
  }finally{if(seq===sequence)loading=false;}
 }
 function refresh(){
  initiative.refresh();
  if(!visible()||state.operationsTab==='logs'||state.operationsTab==='initiative')return;
  if(!loading&&!submitting&&!document.querySelector('dialog[open]')&&Date.now()-checkedAt>8000){
   if(state.operationsTab==='effects')effects.refresh();
   load();
  }
 }
 function baseline(item){
  const previous=(item.previousStrategies||[]).map(s=>s.text).filter(Boolean);
  if(previous.length)return previous;
  const profile=item.currentStrategy||byId(item.employeeId)?.profile?.strategy;
  const related=data.items.filter(other=>other.id!==item.id&&other.employeeId===item.employeeId&&other.status==='active'&&
   (!other.capability||!item.capability||other.capability===item.capability)&&
   (other.channel==='general'||item.channel==='general'||other.channel===item.channel)).map(s=>s.text);
  return [...new Set([profile,...related].filter(Boolean))];
 }
 function riskNotes(item){
  const notes=[];
  const sources=item.evidence||[],tasks=new Set(sources.map(e=>e.goalId).filter(Boolean));
  if(item.supersedesIds?.length)notes.push('采纳后将替换 '+item.supersedesIds.length+' 条现行策略。');
  if(/降价|涨价|调价|折扣|优惠券|赔付|退款/.test(item.text))notes.push('涉及价格或售后金额，请核对岗位可承诺的额度。');
  if(/群发|批量触达|主动私信/.test(item.text))notes.push('涉及主动触达，请核对收件范围与客户授权。');
  if(!tasks.size)notes.push('缺少可回查的任务来源。');
  else if(tasks.size===1)notes.push('目前仅有一个任务提供依据，跨场景使用前需再验证。');
  if(sources.length&&sources.every(e=>e.kind==='accepted'))notes.push('现有依据只记录了交付验收，业务成效仍待验证。');
  if(!notes.length)notes.push('请核对原文和适用范围，再决定是否推广。');
  return notes;
 }
 const date=value=>value&&Number.isFinite(Date.parse(value))?new Date(value).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}):'—';
 const employeeFor=item=>byId(item.employeeId)||{name:item.employeeName||item.employeeId};
 const status=item=>'<span class="ops-status" data-status="'+esc(item.status)+'">'+esc(statusNames[item.status]||item.status)+'</span>';
 const filteredEmployee=()=>state.operationsItem&&listOrigin?.id===state.operationsItem?listOrigin.employee:state.operationsEmployee;
 function selectedRows(){
  const pending=(state.operationsTab||'review')==='review';
  return (data?.items||[]).filter(item=>(!filteredEmployee()||item.employeeId===filteredEmployee())&&
   (pending?item.status==='candidate':item.status!=='candidate')&&(!query||[item.text,item.id,employeeFor(item).name,experienceScope(state,item,employeeFor(item))].join(' ').toLocaleLowerCase().includes(query.toLocaleLowerCase())));
 }
 function tableRows(){
  return selectedRows().map(item=>{
   const target='#'+path(item.status==='candidate'?'review':'history',state.operationsEmployee||item.employeeId)+'/'+encodeURIComponent(item.id);
   return '<tr><td><a class="ops-strategy-name" data-ops-detail-link="'+esc(item.id)+'" href="'+target+'" title="'+esc(item.text)+'">'+esc(item.text)+'</a><small class="ops-record-id" title="'+esc(item.id)+'">'+esc(item.id)+'</small></td><td>'+esc(employeeFor(item).name)+'<small>'+esc(experienceScope(state,item,employeeFor(item)))+'</small></td><td>'+esc(item.evidence?.length||0)+' 条</td><td>'+status(item)+'</td><td>'+esc(date(item.createdAt||item.updatedAt))+'</td><td><a class="text-button" data-ops-detail-link="'+esc(item.id)+'" href="'+target+'">查看 <span aria-hidden="true">›</span></a></td></tr>';
  }).join('')||'<tr><td class="emp-empty" colspan="6">'+(query?'没有符合条件的策略。':state.operationsTab==='history'?'当前没有已处理的策略。':'当前没有待审核的策略。')+'</td></tr>';
 }
 function scopeFields(item,employee){
  const skill=state.workforce?.skills?.find(s=>s.id===item.capability)||state.flows?.capabilities?.find(s=>s.id===item.capability);
  const channel=state.workforce?.profileOptions?.channels?.find(c=>c.id===item.channel);
  const channelName=channel?.name||(item.channel&&item.channel!=='general'?item.channel:'通用');
  return [['适用岗位',employee.name],['工作环节',skill?.name||item.capability||'岗位通用'],['渠道',channelName],
   ...(item.context?[['适用情形',item.context]]:[])].map(([label,value])=>'<div><dt>'+label+'</dt><dd>'+esc(value)+'</dd></div>').join('');
 }
 function evidenceList(item){
  const rows=experienceEvidenceRows(state,item);
  return rows.map(row=>{
   const source=row.href?'<a href="'+row.href+'">'+esc(row.title)+'<span aria-hidden="true">↗</span></a>':esc(row.title);
   return '<article class="ops-evidence"><h4>'+source+'</h4><small>'+esc(row.label)+(row.at?' · '+esc(date(row.at)):'')+'</small>'+
    (row.quote?'<p>'+esc(row.quote)+'</p>':'')+'</article>';
  }).join('')||'<p class="field-hint">尚无来源记录</p>';
 }
 function openDetail(item){
  if(dialog?.open)return;
  const key=item.id+'/'+item.revision;
  if(drawer?.open&&drawerKey===key)return;
  if(!drawer){
   drawer=document.createElement('dialog');drawer.id='ops-strategy-detail';drawer.className='ops-detail-drawer';drawer.setAttribute('aria-labelledby','ops-detail-title');document.body.append(drawer);
   drawer.addEventListener('cancel',event=>{event.preventDefault();closeDetail();});
  }
  const current=baseline(item),employee=employeeFor(item);
  let controls='';
  const action=(kind,primary=false)=>'<button type="button" class="'+(primary?'primary':'secondary')+'" data-ops-action="'+kind+'">'+actions[kind][0]+'</button>';
  if(data.canReview&&item.status==='candidate')controls=action('reject')+action('accept',true);
  if(data.canReview&&item.status==='active')controls=action('retire')+(item.knowledgeDocumentId?'':action('publish',true));
  if(item.knowledgeDocumentId)controls+='<button type="button" class="text-button" data-kb-chunks="'+esc(item.knowledgeDocumentId)+'">查看知识条目</button>';
  const history=item.reviewHistory?.length?item.reviewHistory:item.review?[item.review]:[];
  const details=item.status==='candidate'?'<details class="ops-drawer-addendum"><summary>审核提示</summary><ul class="ops-review-notes">'+riskNotes(item).map(note=>'<li>'+esc(note)+'</li>').join('')+'</ul></details>':'';
  const audit=history.length?'<details class="ops-drawer-addendum"><summary>处理记录 · '+history.length+' 条</summary><ol class="ops-audit">'+history.map(review=>'<li><strong>'+esc({accept:'采纳策略',reject:'不采纳',retire:'停用策略'}[review.decision]||review.decision)+'</strong><small>'+esc([review.actor?.name||review.actor?.id,date(review.at)].filter(Boolean).join(' · '))+'</small>'+(review.reason?'<p>'+esc(review.reason)+'</p>':'')+'</li>').join('')+'</ol></details>':'';
  const review=history.at(-1);
  const footerNote=item.status==='candidate'?'<button type="button" class="text-button" data-ops-scope>查看适用范围</button>':
   '<span class="field-hint">'+esc([review?.actor?.name||review?.actor?.id,statusNames[item.status]].filter(Boolean).join(' · '))+(item.knowledgeDocumentId?' · 已存入知识库':'')+'</span>';
  drawer.innerHTML=`<div class="ops-drawer-content" data-ops-item="${esc(item.id)}">
   <header class="dialog-head"><h2 id="ops-detail-title">策略审核</h2><button type="button" class="icon-btn" data-ops-detail-close aria-label="关闭策略详情">×</button></header>
   <div class="ops-drawer-body"><div class="ops-drawer-meta"><span>${esc(item.id)}</span><time>${esc(date(item.createdAt||item.updatedAt))}</time>${status(item)}</div>
    <h3 class="ops-drawer-title">${esc(item.text)}</h3><dl class="ops-fields" data-ops-scope-fields tabindex="-1" aria-label="适用范围">${scopeFields(item,employee)}</dl>
    <section class="ops-drawer-section"><h3>策略变更</h3><div class="ops-change"><small>现行做法</small>${current.length?current.map(text=>'<p>'+esc(text)+'</p>').join(''):'<p>该范围暂无已记录的做法。</p>'}</div>
     <div class="ops-change next"><small>${item.status==='candidate'?'候选做法':'已审核做法'}</small><p>${esc(item.text)}</p></div>
     ${item.originalText&&item.originalText!==item.text?'<details class="ops-drawer-addendum"><summary>查看候选原文</summary><p>'+esc(item.originalText)+'</p></details>':''}</section>
    <section class="ops-drawer-section"><h3>来源依据 <small>${esc(item.evidence?.length||0)} 条</small></h3>${evidenceList(item)}</section>${details}${audit}</div>
   <footer class="ops-drawer-footer">${footerNote}<div class="ops-actions">${controls}</div></footer></div>`;
  drawerKey=key;if(!drawer.open)drawer.showModal();
 }
 function closeDetail(){
  const id=state.operationsItem,employee=filteredEmployee();
  drawer?.close();drawerKey='';
  if(!id)return;
  const restoreFocus=()=>{
   const links=document.querySelectorAll('.ops-strategy-name');
   const focus=[...links].find(link=>link.dataset.opsDetailLink===id)||document.querySelector('.ops-switch [aria-current="page"]');
   focus?.focus({preventScroll:true});
  };
  window.addEventListener('hashchange',restoreFocus,{once:true});
  navigate(path(state.operationsTab||'review',employee));
  restoreFocus();
 }
 function sectionLink(key,label,active,count){
  return '<a href="#'+path(key,state.operationsEmployee)+'" '+(active?'aria-current="page"':'')+'>'+esc(label)+(count===undefined?'':' <small>'+esc(count)+'</small>')+'</a>';
 }
 function page(){
  const tab=state.operationsTab||'review',isEffect=tab==='effects',isLogs=tab==='logs',isInitiative=tab==='initiative',pending=tab==='review';
  if(!isLogs&&!isInitiative&&!data&&!loading&&!error)load();
  const employeeId=filteredEmployee(),items=data?.items||[];
  const selected=items.filter(item=>!employeeId||item.employeeId===employeeId);
  const candidates=selected.filter(item=>item.status==='candidate'),processed=selected.filter(item=>item.status!=='candidate');
  const people=new Map(staff().map(e=>[e.id,e.name]));
  for(const item of items)if(!people.has(item.employeeId))people.set(item.employeeId,item.employeeName||item.employeeId);
  const filter='<label class="ops-filter"><span class="sr-only">按岗位筛选</span><select data-ops-employee aria-label="按岗位筛选"><option value="">全部岗位</option>'+Array.from(people,([id,name])=>'<option value="'+esc(id)+'" '+(id===employeeId?'selected':'')+'>'+esc(name)+'</option>').join('')+'</select></label>';
  const issue=!isLogs&&!isInitiative&&error?'<div class="exp-feedback" role="alert">'+esc(error)+' <button class="text-button" data-ops-reload>重试</button></div>':'';
  let body='';
  if(isInitiative)body=initiative.page();
  else if(isLogs)body=logsPage?logsPage():'<p class="emp-empty">运行记录暂不可用。</p>';
  else if(!data){if(!error)body='<p class="emp-empty" role="status">正在读取策略…</p>';}
  else if(isEffect)body=effects.page(items,data.canReview,employeeId,filter);
  else{
   body='<section class="panel ops-review-table"><div class="ops-toolbar"><nav class="ops-switch" aria-label="审核状态">'+sectionLink('review','待审核',pending,candidates.length)+sectionLink('history','已处理',!pending,processed.length)+'</nav><div class="ops-toolbar-tools"><label class="ops-search"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/></svg><input type="search" data-ops-search aria-label="搜索策略、岗位或编号" placeholder="搜索策略、岗位或编号" value="'+esc(query)+'"></label>'+filter+'</div></div>'+(!data.canReview?'<p class="field-hint">当前账号具有查看权限。</p>':'')+'<div class="ops-table-scroll" tabindex="0" role="region" aria-label="策略审核列表"><table><thead><tr><th scope="col">'+(pending?'候选策略':'已处理策略')+'</th><th scope="col">适用岗位 / 范围</th><th scope="col">来源依据</th><th scope="col">状态</th><th scope="col">提交时间</th><th scope="col">操作</th></tr></thead><tbody data-ops-rows>'+tableRows()+'</tbody></table></div><footer class="ops-table-footer" data-ops-count>共 '+selectedRows().length+' 条策略</footer></section>';
   if(state.operationsItem){
    const item=items.find(item=>item.id===state.operationsItem&&(!state.operationsEmployee||item.employeeId===state.operationsEmployee));
    if(item)queueMicrotask(()=>{if(visible()&&state.operationsItem===item.id)openDetail(item);});
    else body='<p class="exp-feedback" role="status">这条策略暂不可用，请刷新列表后重试。</p>'+body;
   }
  }
  return '<div class="staff-view ops-view"><div class="emp-head"><div><h1>运营工作台</h1><p class="emp-muted">查看总控发现，审核员工策略并跟踪应用效果。</p></div>'+(data?.previewOperator?'<span class="emp-method">'+esc(data.previewOperator)+'</span>':'')+'</div><nav class="emp-tabs" aria-label="运营工作台">'+sectionLink('review','策略审核',!isEffect&&!isLogs&&!isInitiative)+sectionLink('effects','效果分析',isEffect)+'<a href="#operations/initiative" '+(isInitiative?'aria-current="page"':'')+'>总控发现 <small data-initiative-count '+(initiative.count()?'':'hidden')+'>'+esc(initiative.count()||'')+'</small></a>'+(logsPage?sectionLink('logs','运行记录',isLogs):'')+'</nav>'+issue+(notice&&!isLogs&&!isInitiative?'<p class="exp-feedback" role="status">'+esc(notice)+'</p>':'')+body+'</div>';
 }
 function controls(item,kind){
  const employee=byId(item.employeeId),channels=state.workforce?.profileOptions?.channels||[];
  if(kind==='accept'){
   const skills=[...(state.workforce?.skills||[]),...(state.flows?.capabilities||[])];
   const select=(name,label,options)=>'<label>'+label+'<select name="'+name+'">'+options.map(([id,text])=>'<option value="'+esc(id)+'">'+esc(text)+'</option>').join('')+'</select></label>';
   const channel=(!item.channel||item.channel==='general')&&channels.length?select('channel','适用渠道',channels.map(c=>[c.id,c.name])):'';
   const capability=!item.capability&&employee?.skillIds?.length?select('capability','适用技能',[['','岗位通用'],...employee.skillIds.map(id=>[id,skills.find(s=>s.id===id)?.name||id])]):'';
   return '<label>采纳后的做法<textarea name="text" required maxlength="600" rows="4">'+esc(item.text)+'</textarea><small>可修正不准确的做法，采纳时一并保存，保留原候选内容与来源。</small></label>'+
    (channel||capability?'<div class="data-fields">'+channel+capability+'</div>':'')+
    '<p class="field-hint">采纳后，'+esc(employeeFor(item).name)+'会在此范围的任务中参考这条策略。</p>'+
    '<label>审核说明（选填）<textarea name="reason" maxlength="600" rows="3" placeholder="记录本次决定的依据"></textarea></label>';
  }
  if(kind==='publish'){
   const bases=(state.knowledge?.bases||[]).filter(b=>b.enabled);
   return '<label>目标知识库<select name="baseId" required>'+bases.map(b=>'<option value="'+esc(b.id)+'">'+esc(b.name)+'</option>').join('')+'</select></label><p class="field-hint">归档时保存策略内容、适用岗位、渠道、技能与来源任务，方便后续检索。</p><p class="field-hint">参与效果试验的策略，须先结束试验再归档。</p>'+(!bases.length?'<p>请先启用一个知识库。</p>':'');
  }
  const impact=kind==='retire'?'后续任务将停止使用这条策略。历史任务和审核记录保留，关联的知识条目随策略停用，进行中的效果试验会结束。':'拒绝后保留来源与审核说明。';
  return '<p class="field-hint">'+impact+'</p><label>'+ (kind==='reject'?'拒绝原因':'停用原因')+'（选填）<textarea name="reason" maxlength="600" rows="3"></textarea></label>';
 }
 function openDecision(item,kind){
  if(!dialog){
   dialog=document.createElement('dialog');dialog.id='experience-editor';dialog.setAttribute('aria-labelledby','experience-editor-title');document.body.append(dialog);
  }
  const publish=kind==='publish',buttons=actions[kind];
  dialog.onclose=()=>{const latest=data?.items.find(value=>value.id===item.id);if(visible()&&state.operationsItem===item.id&&latest)openDetail(latest);};
  const title={accept:'编辑并采纳候选做法',reject:'拒绝这条策略？',publish:'存入知识库',retire:'停用这条策略？'}[kind];
  dialog.innerHTML='<form><div class="dialog-head"><h2 id="experience-editor-title">'+title+'</h2><button type="button" class="icon-btn" aria-label="关闭" data-ops-close>×</button></div>'+
   '<div class="ops-editor-body"><strong class="ops-editor-subject">'+esc(item.text)+'</strong>'+controls(item,kind)+'<p class="form-error" role="alert"></p></div><div class="dialog-footer">'+
   '<button type="button" class="secondary" data-ops-close>取消</button><button type="submit" class="primary">'+buttons[1]+'</button></div></form>';
  const form=dialog.querySelector('form'),button=form.querySelector('[type=submit]');
  if(publish&&!form.elements.baseId.options.length)button.disabled=true;
  for(const close of form.querySelectorAll('[data-ops-close]'))close.onclick=()=>dialog.close();
  form.onsubmit=async event=>{
   event.preventDefault();if(submitting||!visible()||state.operationsTab==='effects')return;
   const values=Object.fromEntries(new FormData(form));if(!values.capability)delete values.capability;
   if(kind==='accept'&&!values.text.trim()){form.querySelector('.form-error').textContent='请填写采纳后的做法。';return;}
   submitting=true;button.disabled=true;button.textContent='正在保存…';
   try{
    const url='operations/experiences/'+encodeURIComponent(item.id)+'/'+(publish?'publish':'decision');
    await api(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:item.revision,...(publish?{}:{decision:kind}),...values})});
    dialog.close();notice={accept:'策略已采纳，可在已处理记录中查看。',reject:'已记录本次未采纳决定。',retire:'策略已停用。',publish:'策略已存入知识库。'}[kind];
    if(state.operationsItem===item.id)navigate(path('history',state.operationsEmployee)+'/'+encodeURIComponent(item.id));
    await load();redraw();
   }catch(problem){form.querySelector('.form-error').textContent=problem.message;await load();}
   finally{submitting=false;button.disabled=false;button.textContent=buttons[1];}
  };
  dialog.showModal();
 }
 document.addEventListener('click',event=>{
  if(!visible())return;
  const link=event.target.closest('[data-ops-detail-link]');
  if(link&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey)listOrigin={id:link.dataset.opsDetailLink,employee:filteredEmployee()};
  const button=event.target.closest('button');
  if(button?.hasAttribute('data-ops-scope')){drawer?.querySelector('[data-ops-scope-fields]')?.focus();return;}
  if(button?.hasAttribute('data-ops-reload')){load();return;}
  if(button?.hasAttribute('data-ops-detail-close')){closeDetail();return;}
  const action=button?.dataset.opsAction;
  if(!action||!Object.hasOwn(actions,action)||!data?.canReview)return;
  const item=data.items.find(i=>i.id===button.closest('[data-ops-item]')?.dataset.opsItem);
  if(item)openDecision(item,action);
 });
 document.addEventListener('input',event=>{
  if(!visible()||!event.target.matches('[data-ops-search]'))return;
  query=event.target.value;
  const rows=document.querySelector('[data-ops-rows]'),count=document.querySelector('[data-ops-count]');
  if(rows)rows.innerHTML=tableRows();if(count)count.textContent='共 '+selectedRows().length+' 条策略';
 });
 document.addEventListener('change',event=>{
  if(event.target.matches('select[data-ops-employee]'))navigate(path(state.operationsTab,event.target.value));
 });
 return {route,page,refresh};
}
