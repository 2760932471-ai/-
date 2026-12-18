import {exampleReviewLabel} from './deliberation.js';
import {canReassessSelection} from './selection-mode.js';
import {selectionExampleState,legacyOpenSelection,draftSelectionExample} from './selection-example.js';
import {availableSelectionFile,readableSelection as qualitativeFile} from './selection-design.js';

// A file review records one deliverable decision. Overall task completion remains a server-side check.
const names={draft:'待验收',accepted:'已通过',revision_requested:'待修改',superseded:'历史版本',verified:'已核验'};
function fileRoute(goal,file){return '#overview/goal/'+encodeURIComponent(goal.id)+'/artifacts'+(file?'/'+encodeURIComponent(file.id):'');}
function exampleShortcut(goal,esc){
 return ['main','detail'].map(kind=>{
  const item=selectionExampleState(goal,kind);
  if(!item)return '';
  const label=item.kind==='detail'?'详情页图':item.kind==='main'?'主图':'方案示例图';
  if(item.status==='succeeded')return `<button type="button" class="text-button" data-image-view="${esc(item.jobId)}">查看${label}</button>`;
  if(['queued','running'].includes(item.status))return '<small role="status">'+label+'生成中</small>';
  if(item.status==='waiting')return '<small role="status">详情页图等待主图</small>';
  return '';
 }).join('');
}
function reassessNode(goal){
 if(goal&&canReassessSelection(goal))return goal.flow.nodes.find(n=>n.capability==='analysis.opportunity'&&n.runId);
}
export function hasSelectionLead(goal){
 return Boolean(qualitativeFile(goal)||reassessNode(goal));
}
export function selectionAction(goal,esc,compact=false){
 const file=qualitativeFile(goal);
 if(file)return `<button type="button" class="${compact?'text-button':'selection-open'}" data-stage-report-action data-read-selection="${esc(goal.id)}" data-version="${esc(goal.version)}" data-card="${esc(file.id)}" aria-haspopup="dialog">${compact?'查看选品报告':'阅读完整报告'}</button>`;
 const node=reassessNode(goal);
 return node?`<button type="button" class="${compact?'text-button':'primary'}" data-stage-report-action data-reassess-selection="${esc(goal.id)}" data-version="${esc(goal.version)}" data-node="${esc(node.id)}" data-run="${esc(node.runId)}">用现有证据出定性报告</button>`:'';
}
export function selectionImageAction(goal,example,esc,preview){
  const {status,jobId,cardId,briefId,reviewId,kind,mainJobId}=example;
  const action=kind==='main'?'生成主图和详情页图':kind==='detail'?'生成详情页图':'生成示例图';
  const retry=!preview&&!legacyOpenSelection(goal)&&!goal.paused&&['review','completed'].includes(goal.stage)&&['idle','unavailable','failed','unknown'].includes(status);
  return retry?`<button type="button" class="secondary" data-selection-example="${esc(goal.id)}" data-version="${esc(goal.version)}" data-card="${esc(cardId)}" data-brief="${esc(briefId||'')}" data-review="${esc(reviewId||'')}" data-job="${esc(jobId||'')}" data-status="${esc(status)}" data-kind="${esc(kind||'')}" data-main-job="${esc(mainJobId||'')}">${jobId?'重新':''}${action}</button>`:'';
}
function blockerList(blockers,esc,compact){
 if(!blockers?.length)return '';
 const messages=blockers.map(item=>typeof item==='string'?item:item.message||item.reason||'有待处理事项');
 const list='<ul class="artifact-review-blockers">'+messages.map(text=>'<li>'+esc(text)+'</li>').join('')+'</ul>';
 if(!compact)return list;
 const first=messages[0];
 const preview=first.length<=90?first:first.slice(0,90)+'…';
 return `<details class="selection-issues"><summary>独立复核 · 待补证 ${messages.length} 项<span>${esc(preview)}</span></summary>${list}</details>`;
}
export function selectionLead(goal,esc,steps=false,exportButton=''){
 const action=selectionAction(goal,esc);
 if(!action)return '';
 const file=qualitativeFile(goal),report=file?.opportunity;
 const verdict=goal.flow?.supervision?.verdict,partial=verdict?.state==='partial';
 // The brief already contains the first suggestion and its test.
 const legacy=report&&legacyOpenSelection(goal);
 const correct=legacy&&goal.stage==='review'&&!goal.paused?
  '<button type="button" class="secondary" data-flow-replan="'+esc(goal.id)+'">按岗位品类重新规划</button>':'';
 const directions=(report?.directions||[]).slice(1).map(item=>
  `<li><span>${esc(item.priority)}</span><strong>${esc(item.name)}</strong><span>${item.pathLabel?esc(item.pathLabel)+' · ':''}${esc(item.test)}</span></li>`).join('');
 const issues=steps&&partial?blockerList(verdict.issues,esc,true):'';
 return `<section class="selection-lead${steps?' flow-current':''}"${steps?' data-current-task-action tabindex="-1"':''}>
  <div class="selection-heading"><h3>${report?'定性选品报告':'重新评估已有样本'}</h3>${report&&partial?'<small>依据待补充</small>':''}</div>
  ${legacy?'<p role="status">原计划未限定经营品类，产品和示例图可能偏离主营范围。重新规划会保留原报告，并按当前授权重新取证。</p>':''}
  <p>${report?esc(report.briefing):'保留已有取证记录，从样本中提炼产品方向、其他可能的解释和验证办法。无需重新采集。'}</p>
  ${directions?'<ul class="selection-directions" aria-label="候选方向与验证办法">'+directions+'</ul>':''}
  <div class="action-buttons">${action}${correct}${report?exampleShortcut(goal,esc)+exportButton:''}${steps?'<button class="secondary" data-tab="artifacts">查看交付物</button>':''}
   ${steps&&partial?'<button class="text-button" data-tab="discussion">在讨论中补充资料</button>':''}</div>${issues}</section>`;
}
export function currentDeliveryFiles(goal){
 return (goal.artifacts||[]).filter(file=>file.version===goal.version&&file.status!=='superseded'&&file.requiredForAcceptance!==false&&file.origin!=='discussion_skill');
}
export function artifactReviewState(goal,file){
 const current=file.version===goal.version&&file.status!=='superseded';
 const awaitingNewVersion=!current&&file.version===goal.version&&file.status==='superseded'&&file.review?.decision==='revise'&&goal.stage!=='completed'&&
  !(goal.artifacts||[]).some(other=>other!==file&&other.version===file.version&&other.deliveryKey===file.deliveryKey&&(other.artifactRevision||1)>(file.artifactRevision||1));
 const required=file.requiredForAcceptance!==false&&file.origin!=='discussion_skill';
 const producer=goal.flow?.nodes?.find(node=>(node.artifactIds||[]).includes(file.id)||file.taskId===node.id||file.imageJobId&&file.imageJobId===node.imageJobId);
 const ready=goal.flow?producer?.status==='succeeded':goal.stage==='review';
 return {current,required,awaitingNewVersion,revision:file.artifactRevision||1,
  canReview:current&&required&&file.status==='draft'&&ready&&!goal.paused&&goal.stage!=='completed',
  label:awaitingNewVersion?'待修改':!current?'历史版本':file.status==='draft'&&!required?'参考资料':names[file.status]||file.status};
}
export function createArtifactReviews({state,esc,act,toast,refresh,agentName,thumbnail,officeFormat,linkedText=esc,selectionExport}){
 const working=new Set();
 const key=(goal,file)=>goal.id+'/'+file.id;
 const resolve=(goalId,fileId)=>{const goal=state.goals.find(item=>item.id===goalId);return {goal,file:goal?.artifacts?.find(item=>item.id===fileId)};};
 function progress(goal){
  const files=[...currentDeliveryFiles(goal),...goal.artifacts.filter(file=>artifactReviewState(goal,file).awaitingNewVersion&&file.requiredForAcceptance!==false)],passed=files.filter(file=>file.status==='accepted').length;
  let label='待逐份验收';
  if(goal.stage==='completed')label=files.length&&passed===files.length?'全部交付已验收':'任务已结束';
  else if(goal.runtimeAttention)label=goal.runtimeAttention.state==='reviewing'?'复核中':'待核对';
  else if(goal.stage==='review'&&goal.flow?.supervision?.verdict?.state==='partial')label='待补证';
  else if(goal.deliveryReview?.status==='blocked')label='整体复核需要处理';
  else if(files.length&&passed===files.length)label='待总控复核';
  else if(files.some(file=>file.status==='revision_requested'||file.review?.decision==='revise'))label='部分文件待修改';
  else if(!files.length)label='暂无待验收文件';
  return {total:files.length,passed,label};
 }
 function summary(goal){
  const current=goal.artifacts.filter(file=>{const view=artifactReviewState(goal,file);return view.current||view.awaitingNewVersion;});
  const {passed,total,label}=progress(goal);
  const blockers=goal.runtimeAttention?[goal.runtimeAttention.reason]:label==='待补证'?goal.flow.supervision.verdict.issues||[]:Array.isArray(goal.deliveryReview?.blockers)?goal.deliveryReview.blockers:[];
  const selection=label==='待补证'&&goal.flow.plan?.dispatch?.muyajuProcess;
  const instruction=goal.runtimeAttention?'交付文件可以先查看。独立复核和异议处理结束后才能完成整体验收。':selection?'本轮证据仍有缺口，需补充依据并重新复核后完成验收。':label==='待补证'?'本轮可以查阅阶段报告。核实下列缺口并重新复核后，才能完成验收。':'每份文件单独验收，全部必需文件通过后，总控再复核整体目标。';
  return `<header class="artifact-review-summary"><div><h2>交付文件 <small>${current.length} 份</small></h2><p>${instruction}</p>${qualitativeFile(goal)?'':exampleShortcut(goal,esc)}</div>
   <div class="delivery-count" aria-live="polite"><strong>${passed} / ${total}</strong> 已通过 <span>${esc(label)}</span></div>
   ${blockerList(blockers,esc,selection)}</header>`;
 }
 function feedback(goal,file){
  if(file.review?.reason)return file.review.reason;
  return [...(goal.artifactReviews||[])].reverse().find(review=>review.artifactId===file.id&&review.artifactRevision===(file.artifactRevision||1))?.reason;
 }
 function statusTag(view,file){
  return `<span class="artifact-review-status" data-status="${esc(view.awaitingNewVersion?'revision_requested':view.current?file.status:'superseded')}"${view.required?'':' data-supporting'}>${esc(view.label)}</span>`;
 }
 const fileIcon='<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h8l5 5v13H6z M14 3v5h5 M9.5 12.5h6 M9.5 16h5"/></svg>';
 const chevron='<svg viewBox="0 0 16 16" fill="none" aria-hidden="true" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><path d="m6 3.5 4.5 4.5L6 12.5"/></svg>';
 function format(file){return file.imageJobId?'PNG':officeFormat?.(file)||'Markdown';}
 function producer(goal,file){
  const node=goal.flow?.nodes?.find(node=>(node.artifactIds||[]).includes(file.id)||file.taskId===node.id);
  return node?.assignment?.employeeName||file.agentName||(file.agent&&agentName?.(file.agent))||'';
 }
 function row(goal,file){
  const view=artifactReviewState(goal,file),href=fileRoute(goal,file),note=feedback(goal,file);
  const description=String(file.purpose||file.description||file.evidence||'').trim();
  const media=file.imageJobId&&thumbnail?thumbnail(file.imageJobId):fileIcon;
  return `<article class="artifact-card delivery-row"><span class="delivery-file-icon">${media}</span><div class="delivery-file-info">
   <h3><a href="${href}">${esc(file.title)}</a></h3>${description?`<p class="delivery-description">${esc(description)}</p>`:''}
   <small>v${view.revision} · ${esc(format(file))} · ${view.required?'必需交付':'补充资料'}</small>${note?`<p>修改要求：${esc(note)}</p>`:''}</div>
   <div class="delivery-row-actions">${statusTag(view,file)}<a href="${href}" aria-label="查看文件：${esc(file.title)}">查看文件 ${chevron}</a></div></article>`;
 }
 function listing(goal){
  const current=[],history=[];
  for(const file of goal.artifacts){const view=artifactReviewState(goal,file);(view.current||view.awaitingNewVersion?current:history).push(file);}
  const {total,passed,label}=progress(goal);
  const footer=label==='待补证'?'请先补充依据并重新复核。':goal.stage==='completed'?'任务已结束，可查看各文件的验收结果。':total&&total===passed?label==='待总控复核'?'文件已全部通过，等待整体目标检查结果。':'查看上方的整体复核结果。':'内容发生变化的文件，需按新版本重新验收。';
  const report=qualitativeFile(goal);
  const featured=[report,...['main','detail'].map(kind=>{
   const example=selectionExampleState(goal,kind);
   if(example?.status==='succeeded')return current.find(f=>f.imageJobId===example.jobId);
  })].filter(file=>file&&current.includes(file));
  current.sort((a,b)=>(featured.includes(b)?featured.length-featured.indexOf(b):0)-(featured.includes(a)?featured.length-featured.indexOf(a):0));
  return `${selectionLead(goal,esc,false,report&&selectionExport?.(goal))}<section class="delivery-sheet">${summary(goal)}<div class="delivery-rows">
   ${current.map(file=>row(goal,file)).join('')||'<p class="delivery-empty">暂无当前版本的交付文件。</p>'}</div>${current.length?`<footer>${footer}</footer>`:''}</section>
   ${history.length?`<details class="delivery-sheet delivery-history"><summary>历史版本 <small>${history.length} 份</small></summary><div class="delivery-rows">${history.map(file=>row(goal,file)).join('')}</div></details>`:''}`;
 }
 function controls(goal,file,context='inline'){
  const view=artifactReviewState(goal,file),busy=working.has(key(goal,file)),note=feedback(goal,file);
  const attr=`data-review-goal="${esc(goal.id)}" data-review-artifact="${esc(file.id)}" data-review-version="${esc(goal.version)}" data-review-revision="${view.revision}" data-review-context="${context}"`;
  const meta=context==='page'?`<h3>本文件验收</h3><p>${view.required?'当前文件版本 v'+view.revision+'，验收结果单独记录。':'此文件为补充资料，无需单独验收。'}</p>`:`<div class="artifact-review-meta">${statusTag(view,file)}<small>文件 v${view.revision} · 任务 v${esc(file.version)}</small>${!view.required?'<small>参考资料，无需单独验收</small>':''}</div>`;
  const accepted=file.review?.decision==='accept'&&file.review.reviewedBy?`<p>${esc(file.review.reviewedBy)}已通过 v${esc(file.review.artifactRevision)}</p>`:'';
  return `<div class="artifact-review" ${attr}>${meta}${accepted}${note?`<p class="artifact-review-feedback"><strong>修改要求</strong> ${esc(note)}</p>`:''}
   ${file.status==='revision_requested'||view.awaitingNewVersion?'<p class="field-hint">正在根据反馈修改。新版本生成后可以继续验收。</p>':''}
   ${view.canReview?`<div class="artifact-review-actions"><button type="button" class="secondary" data-artifact-review="revise" ${busy?'disabled':''}>要求修改</button><button type="button" class="primary" data-artifact-review="accept" ${busy?'disabled':''}>${busy?'正在保存…':'通过此文件'}</button></div>`:''}</div>`;
 }
 function examplePanel(goal,file){
  const example=selectionExampleState(goal);
  if(!example)return '';
  // A reviewed product may differ from the concept in the original handoff.
  const summary=availableSelectionFile(goal,'result.compile');
  if(file.id!==summary?.id&&(file.id!==example.cardId||example.briefId))return '';
  const detail=selectionExampleState(goal,'detail');
  const first=picturePanel(goal,example);
  return detail?'<div class="selection-pair">'+first+picturePanel(goal,detail)+'</div>':first;
 }
 function picturePanel(goal,example){
  const {status,model,prompt,jobId,kind}=example;
  const name=kind==='main'?'商品主图 · 1:1':kind==='detail'?'商品详情页图 · 三屏长图':'内容方案示例图';
  const preview=state.images?.previewOnly;
  const label=kind==='main'?'主图':kind==='detail'?'详情页图':'示例图';
  const messages={
   waiting:'主图生成后将以它为参考出图。',blocked:'需先取得本轮主图。',
   idle:kind==='detail'?'可根据本轮主图单独补一张详情页图。':kind==='main'?'可先生成主图，再以主图为参考生成详情页图。':'可按本轮内容方案补一张构图示例。',
   queued:label+'已排队，可先阅读或导出文字方案。',running:'正在生成'+label+'，可先阅读或导出文字方案。',
   failed:'本次未生成'+label+'，文字方案已保留。',
   unavailable:'图片模型暂不可用，可先阅读或导出文字方案。',unknown:'暂时无法确认生成结果。请先核对模型用量，避免重复计费。'
  };
  const notice=preview?'请在已连接图片模型的工作台生成示例图。':messages[status]||'暂时无法读取示例图。';
  const media=status==='succeeded'?`<button type="button" class="example-zoom" data-image-view="${esc(jobId)}" aria-label="放大查看${name}">${thumbnail?.(jobId)||'查看大图'}</button>
   <button type="button" class="text-button" data-image-view="${esc(jobId)}">查看原图与下载 PNG</button>`:
   `<p role="status">${esc(notice)}</p>${example.message&&example.message!==notice?'<small>'+esc(example.message)+'</small>':''}
   ${selectionImageAction(goal,example,esc,preview)}
   ${!preview&&status==='unavailable'?'<button type="button" data-view="ai-config/models" class="text-button">检查图片模型</button>':''}`;
  return `<figure class="selection-example"><figcaption><strong>${name}</strong><small>AI 概念示意 · 非商品实拍</small></figcaption>
   ${legacyOpenSelection(goal)||draftSelectionExample(goal,example)?'<small>仅供内部核对，导出的选品报告不附此图。</small>':''}
   ${example.subject?'<small>所选商品 · '+esc(example.subject)+'</small>':''}
   ${example.visualReview&&status==='succeeded'?'<small>'+esc(exampleReviewLabel[example.visualReview]||'待核对画面主体')+'</small>':''}
   ${media}${model?'<small>'+esc(model)+'</small>':''}
   ${prompt?'<details><summary>查看生图提示词</summary><p>'+esc(prompt)+'</p></details>':''}</figure>`;
 }
 function textBody(text,example=''){
  // Keep source text intact while giving common Markdown headings a readable hierarchy.
  const markup=String(text||'').split(/(?:\r?\n){2,}/).map(block=>block.split(/\r?\n(?=#{1,6}\s)/).map(part=>{
   const heading=part.match(/^#{1,6}\s+([^\n]+)(?:\r?\n([\s\S]*))?$/);
   if(heading){
    const tag=part.startsWith('#### ')?'h5':part.startsWith('### ')?'h4':'h3';
    const panel=heading[1].trim()==='形成内容方案'?example:'';
    if(panel)example='';
    return '<'+tag+'>'+esc(heading[1])+'</'+tag+'>'+panel+(heading[2]?'<p>'+linkedText(heading[2])+'</p>':'');
   }
   return '<p>'+linkedText(part)+'</p>';
  }).join('')).join('');
  return markup+example;
 }
 function selectionOutcome(goal,message){
  if(message.role!=='coordinator'||message.reportVersion!==goal.version)return '';
  const file=qualitativeFile(goal);
  if(!file||!message.artifactIds?.includes(file.id))return '';
  const verdict=goal.flow.supervision?.verdict;
  const status=verdict?.state==='partial'?' · 待补证':verdict?.state==='enough'?' · 方向判断已复核':'';
  const brief=file.opportunity.briefing;
  const notes=message.text&&message.text!==brief?`<details><summary>查看总控交付说明</summary>${esc(message.text)}</details>`:'';
  return `<div class="chat-outcome"><small>定性选品报告${status}</small><p>${esc(brief)}</p>${selectionAction(goal,esc)}${notes}</div>`;
 }
 function detail(goal,file){
  if(!file)return '<section class="delivery-sheet delivery-paper"><h2 data-delivery-title tabindex="-1">找不到这份交付文件</h2><p class="delivery-caption">可返回交付文件清单查看当前版本。</p></section>';
  const view=artifactReviewState(goal,file),owner=producer(goal,file),target=`data-parent="${esc(goal.id)}"`;
  const imageAction=`<button class="text-button" data-preview="${esc(file.id)}" ${target}>打开原图与下载 PNG</button>`;
  const download=type=>`<button class="text-button" data-download="${esc(file.id)}" data-download-format="${type}" ${target}>下载 ${type}</button>`;
  const media=file.imageJobId&&thumbnail?`<div class="delivery-image">${thumbnail(file.imageJobId)}${imageAction}</div>`:'';
  const body=file.opportunity?.qualitative?String(file.body||'').replace(/^##(?=#? )/gm,'###').replace(/^([1-5]\. [^\n]{1,24})$/gm,'## $1'):file.body;
  const reportExport=qualitativeFile(goal)?.id===file.id?selectionAction(goal,esc)+(selectionExport?.(goal)||''):'';
  return `<div class="delivery-columns"><section class="delivery-sheet delivery-paper"><div class="delivery-paper-title"><h2 data-delivery-title tabindex="-1">${esc(file.title)}</h2>${statusTag(view,file)}</div>
   <p class="delivery-caption">${esc([owner,'v'+view.revision,format(file)].filter(Boolean).join(' · '))}</p>${media}
   <div class="delivery-body">${textBody(body,examplePanel(goal,file))||(!media?'<p>这份文件没有正文。</p>':'')}</div>
   ${!file.imageJobId?`<footer>${reportExport}${download('Markdown')}${officeFormat?.(file)?download(officeFormat(file)):''}</footer>`:''}</section>
   <aside class="delivery-sheet delivery-checks">${controls(goal,file,'page')}<h3>交付检查摘要</h3>
    <dl><div><dt>文件内容</dt><dd>${file.imageJobId?'图片交付':'文档交付'} · ${view.required?'必需交付':'补充资料'} · 任务 v${esc(file.version)}</dd></div>
    <div><dt>来源依据</dt><dd>${file.evidence?linkedText(file.evidence):'此文件尚无来源记录。'}</dd></div>
    ${goal.criterion?`<div><dt>任务验收要求</dt><dd>${esc(goal.criterion)}</dd></div>`:''}</dl></aside></div>`;
 }
 async function save(goal,file,decision,reason,version,revision){
  const id=key(goal,file);if(working.has(id))return false;
  working.add(id);
  const affected=[...document.querySelectorAll('[data-review-artifact]')].filter(element=>element.dataset.reviewArtifact===file.id&&element.dataset.reviewGoal===goal.id).flatMap(element=>[...element.querySelectorAll('button')]);
  for(const button of affected)button.disabled=true;
  try{
   await act('artifact_review',{expectedVersion:version,artifactId:file.id,artifactRevision:revision,decision,reason},goal.id);
   if(refresh)await refresh();
   toast(decision==='accept'?'此文件已通过验收，总控会继续核对整项任务。':'已记录修改意见，请查看执行步骤中的后续处理安排。');
   return true;
  }finally{
   working.delete(id);
   const latest=resolve(goal.id,file.id);
   for(const holder of document.querySelectorAll('[data-review-artifact]')){
    if(holder.dataset.reviewArtifact===file.id&&holder.dataset.reviewGoal===goal.id&&latest.goal&&latest.file)holder.outerHTML=controls(latest.goal,latest.file,holder.dataset.reviewContext);
   }
   for(const button of affected)button.disabled=false;
  }
 }
 function revise(goal,file,version,revision){
  const dialog=document.createElement('dialog');dialog.className='artifact-review-dialog';dialog.setAttribute('aria-labelledby','artifact-revise-title');
  dialog.innerHTML='<form><header class="dialog-head"><h2 id="artifact-revise-title">修改这份文件</h2><button type="button" class="icon-btn" data-review-close aria-label="关闭">×</button></header><p>'+esc(file.title)+' · 文件 v'+esc(revision)+'</p><label>需要修改什么<textarea name="reason" rows="4" required maxlength="2000" placeholder="说明需要调整的内容，以及修改后的验收要求。"></textarea></label><p class="field-hint">仅返工相关文件，其他文件的验收结果会保留。</p><p class="form-error" role="alert"></p><footer class="dialog-footer"><button type="button" class="secondary" data-review-close>取消</button><button type="submit" class="primary">提交修改意见</button></footer></form>';
  for(const button of dialog.querySelectorAll('[data-review-close]'))button.onclick=()=>dialog.close();
  const form=dialog.querySelector('form');
  form.onsubmit=async event=>{
   event.preventDefault();const reason=form.elements.reason.value.trim(),button=event.submitter,error=form.querySelector('[role=alert]');
   if(!reason){error.textContent='请说明需要修改的内容。';form.elements.reason.focus();return;}
   if(button.disabled)return;button.disabled=true;error.textContent='';
   try{if(await save(goal,file,'revise',reason,version,revision))dialog.close();}catch(problem){error.textContent=problem.message;}finally{button.disabled=false;}
  };
  const leaveFile=()=>dialog.close();
  window.addEventListener('hashchange',leaveFile);
  dialog.onclose=()=>{window.removeEventListener('hashchange',leaveFile);dialog.remove();};
  document.body.append(dialog);dialog.showModal();
 }
 document.addEventListener('click',async event=>{
  const button=event.target.closest('[data-reassess-selection]');
  if(!button||button.disabled)return;
  const data=button.dataset;
  const goal=state.goals.find(g=>g.id===state.goal&&g.id===data.reassessSelection),node=reassessNode(goal);
  if(!node||String(goal.version)!==data.version||node.id!==data.node||node.runId!==data.run)
   return toast('任务已更新，请核对最新的选品结果。');
  const id=goal.id+'/reassess/'+node.runId;
  if(working.has(id))return toast('正在重新评估已有样本。');
  working.add(id);button.disabled=true;
  try{
   await act('qualitativeReport',{expectedVersion:goal.version,nodeId:node.id,runId:node.runId},goal.id);
   toast('已提交定性分析，可在执行步骤查看进度。');
  }catch(problem){toast(problem.message||'暂时无法生成定性选品报告。');}
  finally{working.delete(id);button.disabled=false;}
 });
 document.addEventListener('click',async event=>{
  const button=event.target.closest('[data-artifact-review]');if(!button)return;
  const holder=button.closest('[data-review-artifact]');if(!holder)return;
  const {goal,file}=resolve(holder.dataset.reviewGoal,holder.dataset.reviewArtifact);if(!goal||!file)return;
  const version=Number(holder.dataset.reviewVersion),revision=Number(holder.dataset.reviewRevision);
  if(version!==goal.version||revision!==(file.artifactRevision||1)){toast('文件已更新，请重新打开最新版本。');return;}
  if(!artifactReviewState(goal,file).canReview){toast('这份文件当前不能验收，请查看最新状态。');return;}
  if(button.dataset.artifactReview==='revise'){revise(goal,file,version,revision);return;}
  try{await save(goal,file,'accept','',version,revision);}catch(problem){toast(problem.message);}
 });
 return {summary,controls,listing,detail,progress,qualitativeFile,selectionOutcome};
}
