import {knowledgeFileAccept,knowledgeKinds,knowledgeKind,knowledgeReadLabel,knowledgeFileSize,renderKnowledgeTable,renderKnowledgeDocument} from './knowledge-library.js';
export function createKnowledgeUI({state,api,esc,badge,toast,refresh,render,act}){
 const $=s=>document.querySelector(s),data=()=>state.knowledge||{bases:[],documents:[],embedding:{configured:false}};
 const post=(route,input)=>api('knowledge/'+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});
 const workspaceId=()=>sessionStorage.getItem('workspaceId')||'default';
 const save=(type,id,input,workspace=workspaceId())=>api('knowledge/'+type+(id?'/'+id:''),{method:id?'PUT':'POST',headers:{'Content-Type':'application/json','X-Workspace-ID':workspace},body:JSON.stringify(input)});
 const states={not_indexed:'未建向量索引',indexing:'向量索引中',ready:'向量索引就绪',failed:'向量索引失败',stale:'模型已变更，需重建向量索引'};
 let baseId='',editing=null,editingBase=null,lastRecall=null,recallError='',searching=false,query='',searchSequence=0,searchSettings={mode:'bm25',topK:5,sku:''};
 let activeTab='documents',kind='all',filterQuery='',moving=null,batchFiles=[],batchResults=[],batchBusy=false;
 let detail=null,detailTab='original',returnRoute='#knowledge',importView=false;
 let batchDraft={baseId:'',source:'',body:'',enabled:true,confirmed:false},batchError='';
 const selectedBase=()=>baseId||data().bases.find(base=>base.enabled)?.id||'';
 function resetBatch(){
  batchFiles=[];batchResults=[];batchError='';
  batchDraft={baseId:selectedBase(),source:'',body:'',enabled:true,confirmed:false};
 }
 function setRoute(view,tab,id,panel){
  importView=view==='knowledge'&&tab==='import';
  const documentId=view==='knowledge'&&tab==='document'&&/^[\w-]+$/.test(id||'')?id:'';
  if(documentId!==(detail?.id||'')||(detail&&detail.workspace!==workspaceId())){
   if(detail?.original?.url)URL.revokeObjectURL(detail.original.url);
   detail=documentId?{id:documentId,workspace:workspaceId()}:null;
  }
  detailTab=['chunks','references'].includes(panel)?panel:'original';
  if(!documentId&&view!=='knowledge')returnRoute='#knowledge';
  if(importView){returnRoute='#knowledge';return 'knowledge/import';}
  if(documentId)return 'knowledge/document/'+documentId+(detailTab==='original'?'':'/'+detailTab);
  return '';
 }
 const activeDetail=ticket=>detail===ticket&&ticket.workspace===workspaceId();
 function loadDetail(ticket){
  ticket.loading=true;
  api('knowledge/documents/'+ticket.id,{headers:{'X-Workspace-ID':ticket.workspace}}).then(doc=>{
   if(!activeDetail(ticket))return;
   ticket.doc=doc;ticket.error='';
  }).catch(err=>{if(activeDetail(ticket))ticket.error=err.message;})
    .finally(()=>{if(activeDetail(ticket)){ticket.loading=false;render(true);}});
 }
 function loadOriginal(ticket){
  ticket.original={loading:true};
  api('knowledge/documents/'+ticket.id+'/media',{headers:{'X-Workspace-ID':ticket.workspace}}).then(file=>{
   if(!activeDetail(ticket))return;
   const bytes=Uint8Array.from(atob(file.base64),char=>char.charCodeAt(0));
   ticket.original={url:URL.createObjectURL(new Blob([bytes],{type:file.mime})),mime:file.mime};
  }).catch(err=>{if(activeDetail(ticket))ticket.original={error:err.message};})
    .finally(()=>{if(activeDetail(ticket)&&detailTab==='original')render(true);});
 }
 function documentPage(){
  if(detail.workspace!==workspaceId())setRoute('knowledge','document',detail.id,detailTab);
  const summary=data().documents.find(doc=>doc.id===detail.id);
  if(detail.doc&&summary&&detail.doc.revision!==summary.revision&&!detail.loading&&detail.summaryRevision!==summary.revision){
   if(detail.original?.url)URL.revokeObjectURL(detail.original.url);
   detail={id:detail.id,workspace:workspaceId(),summaryRevision:summary.revision};
  }
  if(!detail.doc){
   if(!detail.error&&!detail.loading)loadDetail(detail);
   return `<section class="kb-studio"><header class="page-heading kb-heading"><h1>资料详情</h1></header><a class="kb-sub-back" href="${esc(returnRoute)}">← 返回</a><div class="kb-detail-paper" role="status">${detail.error?`${esc(detail.error)} <button class="text-button" data-kb-reload>重试</button>`:'正在读取资料…'}</div></section>`;
  }
  const doc=detail.doc;
  if(detailTab==='original'&&doc.media&&!detail.original)loadOriginal(detail);
  const index=summary?.index||doc.index||{};
  return renderKnowledgeDocument({doc:{...doc,index,indexLabel:states[index.status]||'尚未构建向量索引'},category:data().bases.find(b=>b.id===doc.baseId),tab:detailTab,original:detail.original,goals:state.goals||[],esc,returnRoute});
 }
 function batchRows(){
  if(!batchFiles.length)return '';
  return `<table class="kb-selected-files"><thead><tr><th>资料名称</th><th>大小</th><th>状态</th><th><span class="sr-only">操作</span></th></tr></thead><tbody>${batchFiles.map((file,i)=>{
   const row=batchResults[i];
   return `<tr><td>${esc(file.name)}</td><td>${knowledgeFileSize(file.size)}</td><td class="${row?.error?'form-error':''}">${esc(row?.label||'待导入')}</td><td>${!batchBusy&&!row?.saved?`<button type="button" class="text-button" aria-label="移除 ${esc(file.name)}" data-kb-remove="${i}">×</button>`:row?.saved?`<a class="text-button" href="#knowledge/document/${encodeURIComponent(row.id)}">查看</a>`:''}</td></tr>`;
  }).join('')}</tbody></table>`;
 }
 function batchSummary(){
  const done=batchResults.filter(result=>result?.saved).length,failed=batchResults.filter(result=>result?.error).length;
  if(batchBusy)return `正在导入 · ${done} 份成功${failed?'，'+failed+' 份失败':''}`;
  if(done||failed)return `${done} 份成功${failed?'，'+failed+' 份失败':''}`;
  return batchFiles.length?`已选择 ${batchFiles.length} 份资料`:'导入后可查看原文与检索片段';
 }
 function importPage(){
  const allSaved=batchFiles.length>0&&batchFiles.every((f,i)=>batchResults[i]?.saved);
  const retry=batchResults.some(row=>row?.error);
  return `<section class="kb-studio kb-import-page"><header class="page-heading kb-heading"><div><h1>导入资料</h1><p>图片、文档、表格与视频都可以作为工作资料。</p></div></header>
  <div class="kb-import-layout"><a class="kb-sub-back" href="#knowledge">← 返回知识库</a>
  <form id="kb-import-form" class="kb-import-card"><fieldset ${batchBusy?'disabled':''}><h2>上传资料</h2>
  <div class="kb-dropzone"><span class="kb-clip" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="m20 11-8 8a6 6 0 0 1-8.5-8.5l8-8a4.3 4.3 0 0 1 6 6l-8.1 8.1a2.3 2.3 0 0 1-3.2-3.2l8-8" stroke-linecap="round"/></svg></span><p>将文件拖到这里，或选择本地文件</p><label class="primary kb-choose-files">＋ 选择文件<input id="kb-batch-file" type="file" multiple accept="${knowledgeFileAccept}"></label><small>支持 PDF、Word、TXT、Excel、图片和视频，可多选</small></div>
  <div id="kb-import-files" aria-live="polite">${batchRows()}</div>
  <div class="kb-import-fields"><label>资料分类<select name="baseId" required>${baseOptions(batchDraft.baseId||selectedBase())}</select></label><label>来源说明（可选）<input name="source" maxlength="500" value="${esc(batchDraft.source)}" placeholder="填写资料的来源"></label></div>
  <label>资料说明（可选）<textarea name="body" maxlength="10000" rows="2" placeholder="补充这批资料的内容或用途">${esc(batchDraft.body)}</textarea></label>
  <label class="confirm-check"><input name="enabled" type="checkbox" ${batchDraft.enabled?'checked':''}>保存后启用可读内容，供员工检索</label><label class="confirm-check"><input name="confirmed" type="checkbox" required ${batchDraft.confirmed?'checked':''}>我已核对这些资料与来源，可供员工参考</label>
  <details class="kb-index-info"><summary>支持的文件与大小限制</summary><p>每批最多 8 份，共 64 MB。TXT / Markdown 最大 256 KB，图片、PDF、DOCX、XLSX、CSV 最大 8 MB，视频最大 32 MB。未提取正文的资料可在导入后补充说明。</p></details></fieldset>
  <p class="form-error" role="alert">${esc(batchError)}</p>
  <footer><span id="kb-import-summary" aria-live="polite">${batchSummary()}</span><a class="secondary" href="#knowledge">${allSaved||batchBusy?'返回知识库':'取消'}</a><button class="primary" type="submit" ${batchBusy||allSaved?'disabled':''}>${batchBusy?'导入中…':allSaved?'导入完成':retry?'重试失败项':'导入资料'}</button></footer></form></div></section>`;
 }
 const modes=(current='bm25')=>[['bm25','BM25 关键词召回'],['vector','向量语义召回'],['hybrid','混合召回 · RRF']].map(([id,name])=>`<option value="${id}" ${current===id?'selected':''} ${id!=='bm25'&&!data().embedding.configured?'disabled':''}>${name}${id!=='bm25'&&!data().embedding.configured?'（需配置 Embedding）':''}</option>`).join('');
 const baseOptions=(selected,all=false)=>`${all?'<option value="">全部分类</option>':''}${data().bases.map(b=>`<option value="${b.id}" ${b.id===selected?'selected':''}>${esc(b.name)}${b.enabled?'':' · 已停用'}</option>`).join('')}`;
 function results(r){const stale=r?.hits.some(h=>!data().documents.some(d=>d.id===h.documentId&&d.revision===h.revision&&d.enabled&&data().bases.find(b=>b.id===d.baseId)?.enabled));return r?` ${stale?'<p class="note">这是历史测试结果，文档或知识库已改变，请重新检索。</p>':''}<div class="kb-recall-meta">${esc(r.algorithm)} · 检索 ${r.totalChunks} 个切片 · 返回 ${r.hits.length} 项</div>${r.hits.length?r.hits.map(h=>`<article class="kb-hit"><div class="artifact-top"><strong>${esc(h.title)}</strong>${badge('得分 '+h.score)}</div><p class="field-hint">${esc(h.baseName)} · v${h.revision} · 切片 ${h.ordinal} · ${esc(h.sku||'通用知识')}</p><pre>${esc(h.text)}</pre><p class="field-hint">来源：${esc(h.source)}</p>${!stale&&data().documents.find(d=>d.id===h.documentId)?.media?`<button class="text-button" data-kb-chunks="${esc(h.documentId)}">查看原件</button>`:''}</article>`).join(''):'<div class="note">未召回相关切片。请检查文档是否启用、知识库范围和关键词；不会用虚构内容补足结果。</div>'}`:'';}
 let recallOptionsOpen=false;
 document.addEventListener('keydown',event=>{
  const menu=event.target.closest?.('.kb-row-menu-items');if(!menu||!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;
  const options=[...menu.querySelectorAll('button:not(:disabled)')],index=options.indexOf(document.activeElement);event.preventDefault();
  options[event.key==='Home'?0:event.key==='End'?options.length-1:(index+(event.key==='ArrowDown'?1:-1)+options.length)%options.length]?.focus();
 });
 document.addEventListener('toggle',e=>{if(e.target.id==='kb-recall-options'&&e.target.isConnected)recallOptionsOpen=e.target.open;},true);
 function page({tab=activeTab,sourcesContent}={}){
  if(importView)return importPage();
  if(detail)return documentPage();
  if(['documents','recall','sources'].includes(tab))activeTab=tab;
  const d=data(),docs=d.documents.filter(doc=>(!baseId||doc.baseId===baseId)&&(kind==='all'||knowledgeKind(doc)===kind)&&(!filterQuery||[doc.title,doc.source,doc.sku].some(v=>String(v||'').toLowerCase().includes(filterQuery.toLowerCase()))));
  return `<section class="kb-studio" aria-labelledby="kb-title">
   <header class="page-heading kb-heading"><div><h1 id="kb-title">知识库</h1><p>管理数字员工可以检索和引用的资料。</p></div>
    <nav class="kb-utility-nav" aria-label="知识库工具">${[['recall','召回测试'],...(sourcesContent!==undefined?[['sources','资料来源']]:[])].map(([id,label])=>`<button type="button" class="text-button" data-kb-tab="${id}" ${activeTab===id?'aria-current="page"':''}>${label}</button>`).join('')}</nav></header>
   <nav class="kb-page-tabs" aria-label="资料类型">${Object.entries(knowledgeKinds).map(([id,label])=>`<button type="button" data-kb-kind="${id}" aria-pressed="${activeTab==='documents'&&kind===id}">${label}</button>`).join('')}</nav>
   ${activeTab==='sources'&&sourcesContent!==undefined?sourcesContent:activeTab==='recall'?`<section class="kb-recall kb-library-card" aria-labelledby="kb-recall-title">
    <header class="kb-pane-title"><h2 id="kb-recall-title">召回测试</h2></header>
    <label>检索分类<select id="kb-filter" aria-label="检索分类">${baseOptions(baseId,true)}</select></label>
    <form id="kb-search"><label>检索问题<textarea name="query" rows="3" required maxlength="2000" placeholder="例如，角阀漏水时需要提供哪些售后凭证？">${esc(query)}</textarea></label>
     <details id="kb-recall-options" ${recallOptionsOpen?'open':''}><summary>检索设置</summary><label>召回方式<select name="mode">${modes(searchSettings.mode)}</select></label><div class="data-fields"><label>返回数量 Top K<input name="topK" type="number" min="1" max="8" value="${searchSettings.topK}" required></label><label>限定 SKU（可选）<input name="sku" maxlength="120" value="${esc(searchSettings.sku)}" placeholder="如 JF-001"></label></div><p class="field-hint">向量检索的最低余弦相似度为 0.3，混合检索根据结果排名融合。</p></details>
     <button class="primary" ${searching?'disabled':''}>${searching?'正在检索…':'测试召回'}</button><p class="form-error" role="alert">${esc(recallError)}</p>
    </form><div id="kb-results" aria-live="polite">${results(lastRecall)}</div>
   </section>`:`<section class="kb-library-card" aria-labelledby="kb-library-title"><div class="kb-toolbar"><div class="kb-pane-title"><h2 id="kb-library-title">空间资料</h2><span>${docs.length} 份资料</span></div><div class="kb-toolbar-actions"><select id="kb-filter" aria-label="按分类筛选">${baseOptions(baseId,true)}</select><button class="secondary" data-kb-manage>管理分类</button><label class="library-query"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="10" cy="10" r="6.5"/><path d="m15 15 5 5"/></svg><input id="kb-library-search" type="search" aria-label="搜索资料名称或来源" placeholder="搜索名称、来源或 SKU" value="${esc(filterQuery)}"></label><button class="primary" data-kb-import>＋ 导入资料</button></div></div>${renderKnowledgeTable({docs,bases:d.bases,esc,badge,embedding:d.embedding})}</section><div class="kb-library-links"><button class="text-button" data-kb-manual>新建文本资料</button><button class="text-button" data-kb-starters>企业知识资料</button></div>`}
   <details class="kb-support"><summary>资料如何用于检索</summary><p>启用资料后，已解析正文或手动填写的说明会参与关键词检索。PDF 扫描件、图片和视频不会自动识别画面；没有可读正文的原件会标为“待补正文”。部分解析的资料只检索已提取的文字。向量检索需要先配置 Embedding 并为资料构建索引。</p></details>
  </section>`;
 }
 function goal(g){const config=g.knowledge||{baseIds:[],mode:'bm25',topK:5},locked=g.paused||!['plan','draft'].includes(g.stage);return `<section class="reference-section"><div class="section-title"><div><h3>知识库自动召回</h3><p class="field-hint">员工按目标或最新提问检索所选库，并保留切片引用。</p></div><button class="text-button" data-kb-center>管理知识库 →</button></div><form id="kb-goal-form" data-goal="${g.id}" data-version="${g.version}"><fieldset ${locked?'disabled':''}><div class="reference-options">${data().bases.map(b=>`<label><input type="checkbox" name="baseId" value="${b.id}" ${config.baseIds.includes(b.id)?'checked':''} ${!b.enabled&&!config.baseIds.includes(b.id)?'disabled':''}><span><strong>${esc(b.name)}</strong><small>${b.enabled?esc(b.description):'已停用，请取消选用'}</small></span></label>`).join('')}</div><div class="data-fields"><label>召回方式<select name="mode">${modes(config.mode)}</select></label><label>每次最多召回<input name="topK" type="number" min="1" max="8" value="${config.topK}" required></label></div><div class="action-buttons"><button class="secondary">保存知识库范围</button><button class="text-button" type="button" data-kb-goal-test>按当前目标测试召回</button></div></fieldset><p class="form-error" role="alert"></p></form><div id="kb-goal-results"></div>${locked?'<p class="field-hint">检索配置已锁定；需要更改时请恢复目标或新建跟进目标。</p>':''}</section>`;}
 const chunksHTML=chunks=>`<p class="field-hint">共 ${chunks.length} 个切片，按原文段落 / 句末优先分割，保留有限重叠。</p>${chunks.map(c=>`<details class="kb-chunk"><summary>切片 ${c.ordinal} · ${c.text.length} 字符 · 原文位置 ${c.start}–${c.end}</summary><pre>${esc(c.text)}</pre></details>`).join('')}`;
 function mount(){if($('#kb-document-dialog'))return;document.body.insertAdjacentHTML('beforeend',`
 <dialog id="kb-base-dialog" aria-labelledby="kb-base-title"><form id="kb-base-form"><div class="dialog-head"><h2 id="kb-base-title">分类设置</h2><button type="button" class="icon-btn" data-kb-close="kb-base-dialog" aria-label="关闭分类设置">×</button></div><label>分类名称<input name="name" required maxlength="80"></label><label>说明<textarea name="description" rows="2" maxlength="500"></textarea></label><label class="confirm-check"><input type="checkbox" name="enabled" checked>启用此分类中的资料检索</label><p class="field-hint">停用分类后，员工将不再检索此分类中的资料。</p><p class="form-error" role="alert"></p><button class="primary">保存分类</button></form></dialog>
 <dialog id="kb-document-dialog" aria-labelledby="kb-document-title"><form id="kb-document-form"><div class="dialog-head"><h2 id="kb-document-title">导入与切片</h2><button type="button" class="icon-btn" data-kb-close="kb-document-dialog" aria-label="关闭文档导入">×</button></div><label>所属知识库<select name="baseId" required></select></label><label>选择文档、图片或视频<input id="kb-file" type="file" accept=".txt,.md,.markdown,.jpg,.jpeg,.png,.webp,.mp4,.webm"></label><p class="field-hint">TXT / Markdown 最大 256 KB，JPG / PNG / WebP 最大 8 MB，MP4 / WebM 最大 32 MB。</p><div class="data-fields"><label>文档标题<input name="title" required maxlength="160"></label><label>对应 SKU（通用知识留空）<input name="sku" maxlength="120"></label></div><label>来源说明<input name="source" required maxlength="500" placeholder="如：售后部门审核，政策 v2"></label><label><span id="kb-body-label">文档正文</span><textarea name="body" required maxlength="80000" rows="8"></textarea></label><div class="data-fields"><label>切片长度<input name="size" type="number" min="200" max="1600" value="700" required></label><label>重叠长度<input name="overlap" type="number" min="0" max="800" value="100" required></label></div><button type="button" class="secondary" data-kb-preview>预览切片</button><div id="kb-split-preview"></div><label class="confirm-check"><input name="enabled" type="checkbox" checked>保存后启用，参与关键词召回</label><label class="confirm-check"><input name="confirmed" type="checkbox" required>我已核对正文和来源，可供员工参考</label><p class="form-error" role="alert"></p><div class="dialog-footer"><span>修改会重建切片，旧向量索引失效</span><button class="primary">保存并切片入库</button></div></form></dialog>
 <dialog id="kb-manage-dialog" aria-labelledby="kb-manage-title"><div class="dialog-head"><h2 id="kb-manage-title">管理分类</h2><button class="icon-btn" data-kb-close="kb-manage-dialog" aria-label="关闭分类管理">×</button></div><div id="kb-category-list"></div><div class="dialog-footer"><span>有资料的分类需要先迁出资料才能删除</span><button class="primary" data-kb-base-new>＋ 新建分类</button></div></dialog>
 <dialog id="kb-move-dialog" aria-labelledby="kb-move-title"><form id="kb-move-form"><div class="dialog-head"><h2 id="kb-move-title">归类资料</h2><button type="button" class="icon-btn" data-kb-close="kb-move-dialog" aria-label="关闭归类资料">×</button></div><p id="kb-move-document"></p><label>目标分类<select name="baseId" required></select></label><p class="field-hint">移动后会更新资料版本和检索范围，已有引用需要重新检索。</p><p class="form-error" role="alert"></p><button class="primary">保存分类</button></form></dialog>
 `);
 $('#kb-file').accept=knowledgeFileAccept;
 $('#kb-file').closest('label').nextElementSibling.textContent='保留原件并提取可读正文。TXT / Markdown 最大 256 KB，PDF / DOCX / XLSX / CSV / 图片最大 8 MB，视频最大 32 MB。';
 }
 function showCategories(){
  $('#kb-category-list').innerHTML=data().bases.map(base=>`<div class="kb-category-row"><div><strong>${esc(base.name)}</strong><p class="field-hint">${data().documents.filter(doc=>doc.baseId===base.id).length} 份资料 · ${base.enabled?'已启用':'已停用'}</p></div><div class="action-buttons"><button class="text-button" data-kb-base-edit="${base.id}">编辑</button><button class="text-button" data-kb-base-delete="${base.id}" ${data().documents.some(doc=>doc.baseId===base.id)?'disabled':''}>删除</button></div></div>`).join('')||'<p>暂无分类，请先新建。</p>';
 }
 function showBatch(){
  const list=$('#kb-import-files');
  if(!list)return;
  list.innerHTML=batchRows();
  $('#kb-import-summary').textContent=batchSummary();
 }
 function addFiles(files){
  if(batchBusy||!files?.length)return;
  const list=[...batchFiles,...files];
  batchError=list.length>8||list.reduce((n,file)=>n+file.size,0)>64*1024*1024?'每次最多导入 8 份资料，总大小不超过 64 MB':'';
  if(!batchError)batchFiles=list;
  render(true);
 }
 function validateFile(file){
  const ext='.'+file.name.split('.').at(-1).toLowerCase();
  if(!knowledgeFileAccept.split(',').includes(ext))throw Error('不支持此文件格式');
  const max=/\.(mp4|webm)$/i.test(file.name)?32*1024*1024:/\.(txt|md|markdown)$/i.test(file.name)?256000:8*1024*1024;
  if(!file.size||file.size>max)throw Error('文件为空或超过 '+knowledgeFileSize(max)+' 限制');
 }
 function mediaFields(file){
  $('#kb-document-form').elements.body.required=!file;
  $('#kb-body-label').textContent=file?(file instanceof File?'补充说明（可选，文件正文将在保存时提取）':'可检索正文 / 资料说明'):'文档正文';
 }
 function encodeFile(file){return new Promise((resolve,reject)=>{
  const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);
  reader.onerror=()=>reject(new Error('文件读取失败'));reader.readAsDataURL(file);
 });}
 function fill(form,values){for(const [key,value]of Object.entries(values)){const el=form.elements.namedItem(key);if(el){if(el.type==='checkbox')el.checked=!!value;else el.value=value??'';}}form.querySelector('.form-error').textContent='';}
 function syncBatchField(target){
  if(target.closest('#kb-import-form')&&Object.hasOwn(batchDraft,target.name))batchDraft[target.name]=target.type==='checkbox'?target.checked:target.value;
 }
 document.addEventListener('dragover',e=>{if(e.target.closest('.kb-dropzone'))e.preventDefault();});
 document.addEventListener('drop',e=>{if(e.target.closest('.kb-dropzone')){e.preventDefault();addFiles(Array.from(e.dataTransfer.files));}});
 document.addEventListener('input',e=>{
  syncBatchField(e.target);
  if(e.target.closest('#kb-document-form')&&['body','size','overlap'].includes(e.target.name))$('#kb-split-preview').innerHTML='';
  if(e.target.id==='kb-library-search'){filterQuery=e.target.value;const start=e.target.selectionStart,end=e.target.selectionEnd;render(true);const field=$('#kb-library-search');field?.focus();field?.setSelectionRange(start,end);}
 });
 document.addEventListener('change',async e=>{
  syncBatchField(e.target);
  if(e.target.id==='kb-filter'){baseId=e.target.value;searchSequence++;searching=false;lastRecall=null;recallError='';render(true);}
  if(e.target.id==='kb-batch-file')addFiles(Array.from(e.target.files));
  if(e.target.id==='kb-file'){const f=$('#kb-document-form'),file=e.target.files[0];if(!file){mediaFields(editing?.media);return;}
   try{validateFile(file);fill(f,{title:file.name,body:'',source:'上传文件：'+file.name,confirmed:false});mediaFields(file);$('#kb-split-preview').innerHTML='';}
   catch(err){e.target.value='';mediaFields(editing?.media);f.querySelector('.form-error').textContent=err.message;}
  }
 });
 document.addEventListener('click',async e=>{
  const b=e.target.closest('button');if(!b||!Object.keys(b.dataset).some(k=>k.startsWith('kb')))return;mount();
  const oldText=b.textContent;try{
   if(b.dataset.kbMenu){e.preventDefault();const menu=$('#kb-actions-'+b.dataset.kbMenu);if(menu.matches(':popover-open')){menu.hidePopover();return;}menu.showPopover();const anchor=b.getBoundingClientRect(),size=menu.getBoundingClientRect();menu.style.cssText=`position:fixed;margin:0;right:auto;left:${Math.max(8,Math.min(anchor.right-size.width,window.innerWidth-size.width-8))}px;top:${Math.max(8,Math.min(anchor.bottom+4,window.innerHeight-size.height-8))}px`;menu.querySelector('button:not(:disabled)')?.focus();return;}
   b.closest('.kb-row-menu-items')?.hidePopover();
   if(b.dataset.kbTab){activeTab=b.dataset.kbTab;state.knowledgeTab=activeTab;window.location.hash=activeTab==='documents'?'#knowledge':'#knowledge/'+activeTab;render(true);return;}
   if(b.dataset.kbKind){
    kind=b.dataset.kbKind;activeTab='documents';state.knowledgeTab=activeTab;
    if(window.location.hash!=='#knowledge')window.location.hash='#knowledge';
    render(true);document.querySelector(`[data-kb-kind="${kind}"]`)?.focus({preventScroll:true});return;
   }
   if(b.hasAttribute('data-kb-manage')){showCategories();$('#kb-manage-dialog').showModal();return;}
   if(b.dataset.kbMove){
    const route=location.hash,doc=await api('knowledge/documents/'+b.dataset.kbMove);
    if(location.hash!==route||!b.isConnected)return;
    moving=doc;$('#kb-move-document').textContent=moving.title;
    const f=$('#kb-move-form');f.elements.baseId.innerHTML=baseOptions(moving.baseId);
    f.querySelector('.form-error').textContent='';$('#kb-move-dialog').showModal();return;
   }
   if(b.hasAttribute('data-kb-import')){if(!batchBusy)resetBatch();location.hash='#knowledge/import';return;}
   if(b.hasAttribute('data-kb-remove')){if(!batchBusy){const i=Number(b.dataset.kbRemove);batchFiles.splice(i,1);batchResults.splice(i,1);render(true);}return;}
   if(b.hasAttribute('data-kb-reload')&&detail){if(!detail.doc)detail.error='';else detail.original=null;render(true);return;}
   if(b.hasAttribute('data-kb-starters')){let dialog=$('#kb-starters-dialog');if(!dialog){document.body.insertAdjacentHTML('beforeend','<dialog id="kb-starters-dialog" aria-labelledby="kb-starters-title"><div class="dialog-head"><h2 id="kb-starters-title">企业知识资料</h2><button class="icon-btn" data-kb-close="kb-starters-dialog" aria-label="关闭">×</button></div><p>知识是企业事实与可查询的业务资料，不是员工执行步骤。这里包含有出处的方案摘录、通用商品知识和待补齐的企业台账；待补台账默认不参与召回。</p><div id="kb-starters-list"></div></dialog>');dialog=$('#kb-starters-dialog');}$('#kb-starters-list').innerHTML=(data().starters||[]).map(t=>`<article class="starter-row"><div><strong>${esc(t.title)}</strong><p class="field-hint">${esc(t.kind)} · ${esc(t.source)}</p></div><button class="secondary" data-kb-starter="${esc(t.id)}">预览并导入</button></article>`).join('');dialog.showModal();}
   if(b.dataset.kbStarter){const t=data().starters.find(t=>t.id===b.dataset.kbStarter);if(!data().bases.some(b=>b.enabled))throw new Error('请先创建并启用一个知识库');editing=null;$('#kb-file').value='';mediaFields(null);const f=$('#kb-document-form');f.elements.baseId.innerHTML=baseOptions(baseId||data().bases.find(b=>b.enabled).id);f.elements.baseId.disabled=false;fill(f,{title:t.title,body:t.body,source:t.source,sku:'',size:700,overlap:100,enabled:!t.needsFill});f.elements.confirmed.checked=false;$('#kb-split-preview').innerHTML='';$('#kb-starters-dialog').close();$('#kb-document-dialog').showModal();}
   if(b.dataset.kbDelete||b.dataset.kbBaseDelete){const isBase=!!b.dataset.kbBaseDelete,id=b.dataset.kbDelete||b.dataset.kbBaseDelete,row=data()[isBase?'bases':'documents'].find(x=>x.id===id);if(!confirm(isBase?'删除空分类「'+row.name+'」？已有任务将移除此检索范围。':'删除资料「'+row.title+'」及其全部切片和向量？历史交付保留，但引用将失效。'))return;await api('knowledge/'+(isBase?'bases/':'documents/')+id,{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({confirmed:true,revision:row.revision})});if(isBase)baseId='';lastRecall=null;await refresh();if($('#kb-manage-dialog')?.open)showCategories();render(true);toast('已删除，后续检索不再使用该资料');}
   if(b.dataset.kbClose){$('#'+b.dataset.kbClose).close();}
   if(b.hasAttribute('data-kb-base-new')||b.dataset.kbBaseEdit){editingBase=data().bases.find(x=>x.id===b.dataset.kbBaseEdit)||null;fill($('#kb-base-form'),editingBase||{name:'',description:'',enabled:true});$('#kb-base-dialog').showModal();}
   if(b.hasAttribute('data-kb-manual')||b.dataset.kbEdit){const from=location.hash,row=b.dataset.kbEdit?await api('knowledge/documents/'+b.dataset.kbEdit):null;if(location.hash!==from)return;editing=row;const f=$('#kb-document-form');f.elements.baseId.innerHTML=baseOptions(editing?.baseId||baseId||data().bases.find(base=>base.enabled)?.id);f.elements.baseId.disabled=false;mediaFields(editing?.media);fill(f,editing||{title:'',body:'',sku:'',source:'',size:700,overlap:100,enabled:true});f.elements.confirmed.checked=false;$('#kb-file').value='';$('#kb-split-preview').innerHTML='';$('#kb-document-title').textContent=editing?'编辑资料':'新建文本资料';$('#kb-document-dialog').showModal();}
   if(b.hasAttribute('data-kb-preview')){const f=$('#kb-document-form');try{const values=Object.fromEntries(new FormData(f));if(!values.body?.trim())throw Error('当前没有可预览的文字。上传文件会在保存时提取正文，并在资料详情显示解析结果。');const split=await post('preview',values);$('#kb-split-preview').innerHTML=chunksHTML(split.chunks);f.querySelector('.form-error').textContent='';}catch(err){f.querySelector('.form-error').textContent=err.message;}}
   if(b.dataset.kbChunks){
    returnRoute=location.hash==='#knowledge/recall'||location.hash.startsWith('#overview/goal/')?location.hash:'#knowledge';
    location.hash='#knowledge/document/'+encodeURIComponent(b.dataset.kbChunks);return;
   }
   if(b.dataset.kbToggle||b.dataset.kbIndex){const doc=data().documents.find(x=>x.id===(b.dataset.kbToggle||b.dataset.kbIndex));b.disabled=true;b.textContent=b.dataset.kbIndex?'正在构建…':'正在保存…';await post('documents/'+doc.id+(b.dataset.kbIndex?'/index':'/toggle'),{revision:doc.revision,enabled:!doc.enabled});lastRecall=null;await refresh();render(true);toast(b.dataset.kbIndex?'向量索引已保存':'文档状态已更新');}
   if(b.hasAttribute('data-kb-goal-test')){const f=$('#kb-goal-form'),g=state.goals.find(x=>x.id===f.dataset.goal),v=new FormData(f);b.disabled=true;b.textContent='检索中…';try{const r=await post('search',{query:g.text,sku:g.scope.sku,baseIds:v.getAll('baseId'),mode:v.get('mode'),topK:Number(v.get('topK'))});if($('#kb-goal-form')?.dataset.goal===g.id)$('#kb-goal-results').innerHTML=results(r);}catch(err){f.querySelector('.form-error').textContent=err.message;}}
  }catch(err){toast(err.message);}finally{if(b.dataset.kbToggle||b.dataset.kbIndex||b.hasAttribute('data-kb-goal-test')){b.disabled=false;b.textContent=oldText;}}
 });
 document.addEventListener('submit',async e=>{
  const f=e.target;if(!['kb-base-form','kb-document-form','kb-search','kb-goal-form','kb-move-form','kb-import-form'].includes(f.id))return;e.preventDefault();const button=e.submitter||f.querySelector('button.primary'),v=Object.fromEntries(new FormData(f)),error=f.querySelector('.form-error');let requestSequence=null;button.disabled=true;error.textContent='';try{
   if(f.id==='kb-base-form'){const b=await save('bases',editingBase?.id,{...v,revision:editingBase?.revision,enabled:v.enabled==='on'});baseId=b.id;lastRecall=null;$('#kb-base-dialog').close();}
   if(f.id==='kb-move-form'){
    if(v.baseId===moving.baseId){$('#kb-move-dialog').close();return;}
    const {title,source,sku,body,size,overlap,enabled,revision}=moving;
    await save('documents',moving.id,{title,source,sku,body,size,overlap,enabled,revision,baseId:v.baseId,confirmed:true});
    lastRecall=null;$('#kb-move-dialog').close();toast('资料分类已更新');
   }
   if(f.id==='kb-import-form'){
    if(batchBusy)return;
    if(!batchFiles.length){batchError='请先选择要导入的资料';error.textContent=batchError;return;}
    const uploadWorkspace=workspaceId();batchError='';batchBusy=true;render(true);
    try{
     for(let i=0;i<batchFiles.length;i++){
      if(batchResults[i]?.saved)continue;
      batchResults[i]={label:'正在读取与解析…'};showBatch();
      try{
       const file=batchFiles[i];validateFile(file);
       const base64=await encodeFile(file);
       if(workspaceId()!==uploadWorkspace)throw Error('工作空间已切换，本文件尚未导入');
       const saved=await save('documents',null,{baseId:v.baseId,title:file.name.slice(0,160),source:v.source?.trim()||'上传文件：'+file.name,body:v.body||'',sku:'',size:700,overlap:100,enabled:v.enabled==='on',confirmed:v.confirmed==='on',media:{name:file.name,base64}},uploadWorkspace);
       batchResults[i]={saved:true,label:knowledgeReadLabel(saved),id:saved.id};
      }catch(err){batchResults[i]={error:true,label:err.message};}
      showBatch();
     }
     lastRecall=null;await refresh();
    }finally{batchBusy=false;if(importView)render(true);}
    const errors=batchResults.filter(result=>result?.error).length;
    button.textContent=errors?'重试失败项':'导入完成';button.disabled=!errors;
    if(!errors&&importView)toast('资料已保存，可查看每份资料的解析状态');
    return;
   }
   if(f.id==='kb-document-form'){
    const file=$('#kb-file').files[0];
    if(file)v.media={name:file.name,base64:await encodeFile(file)};
    const saved=await save('documents',editing?.id,{...v,revision:editing?.revision,size:Number(v.size),overlap:Number(v.overlap),enabled:v.enabled==='on',confirmed:v.confirmed==='on'});$('#kb-document-dialog').close();toast(saved.chunkCount?'资料已保存，可进行关键词召回':'原件已保存，尚无可检索文字');lastRecall=null;}
   if(f.id==='kb-search'){query=v.query;searchSettings={mode:v.mode,topK:Number(v.topK),sku:v.sku};const sequence=++searchSequence;requestSequence=sequence;searching=true;lastRecall=null;recallError='';$('#kb-results').innerHTML='正在检索…';const r=await post('search',{...v,topK:Number(v.topK),baseIds:baseId?[baseId]:data().bases.filter(b=>b.enabled).map(b=>b.id)});if(sequence!==searchSequence)return;lastRecall=r;searching=false;render(true);return;}
   if(f.id==='kb-goal-form'){await act('knowledge',{expectedVersion:Number(f.dataset.version),knowledge:{baseIds:new FormData(f).getAll('baseId'),mode:v.mode,topK:Number(v.topK)}},f.dataset.goal);toast('知识库范围已保存，请重新确认计划');}
   await refresh();if($('#kb-manage-dialog')?.open)showCategories();render(true);
  }catch(err){if(f.id==='kb-search'){if(requestSequence!==searchSequence)return;recallError=err.message;searching=false;lastRecall=null;render(true);}else error.textContent=err.message;}finally{button.disabled=f.id==='kb-import-form'&&batchResults.length>0&&batchResults.every(result=>result?.saved);}
 });
 return {page,goal,setRoute,setTab(tab){if(['documents','recall','sources'].includes(tab))activeTab=tab;},getTab:()=>activeTab};
}
