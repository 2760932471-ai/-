export const knowledgeFileAccept='.txt,.md,.markdown,.pdf,.docx,.xlsx,.csv,.jpg,.jpeg,.png,.webp,.mp4,.webm';
export const knowledgeKinds={all:'全部资料',document:'文档',table:'表格',image:'图片',video:'视频'};
export function knowledgeKind(doc){
 if(doc.media?.kind)return doc.media.kind;
 const mime=doc.media?.mime||'';
 return mime.startsWith('image/')?'image':mime.startsWith('video/')?'video':/csv|spreadsheet/.test(mime)?'table':'document';
}
export function knowledgeReadLabel(doc){
 if(!doc.media)return '正文已保存';
 if(doc.media.readStatus==='partial')return '部分正文已解析';
 if(doc.media.readStatus==='ready')return '正文已解析';
 if(doc.media.readStatus==='original_only')return doc.chunkCount||doc.chunks?.length?'原件已保存 · 按补充说明检索':'仅保存原件 · 未提取正文';
 return knowledgeKind(doc)==='document'?'正文已保存':'原件已保存 · 按说明检索';
}
export function knowledgeFileSize(bytes){return bytes>=1024*1024?(bytes/1024/1024).toFixed(1)+' MB':Math.max(1,Math.round(bytes/1024))+' KB';}
export function renderKnowledgeTable({docs,bases,esc,badge,embedding}){
 const date=v=>v?new Date(v).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}):'—';
 return `<div class="kb-table-scroll"><table class="kb-table"><thead><tr><th scope="col">资料名称</th><th scope="col">类型</th><th scope="col">分类</th><th scope="col">状态</th><th scope="col">最近更新</th><th scope="col">操作</th></tr></thead><tbody>${docs.map(doc=>{
  const kind=knowledgeKind(doc),category=bases.find(base=>base.id===doc.baseId),available=doc.enabled&&category?.enabled;
  const ext=doc.media?.name?.split('.').at(-1)?.toUpperCase()||'TXT';
  return `<tr><td><div class="kb-file-cell"><span class="kb-file-icon is-${kind}" aria-hidden="true">${esc(ext.slice(0,5))}</span><div><button type="button" class="text-button kb-document-link" data-kb-chunks="${doc.id}">${esc(doc.title)}</button><p class="field-hint">${esc(knowledgeReadLabel(doc))}${doc.media?.bytes?' · '+knowledgeFileSize(doc.media.bytes):''}</p></div></div></td><td>${knowledgeKinds[kind]}</td><td>${esc(category?.name||'未分类')}</td><td><span class="kb-status ${available&&doc.chunkCount?'is-ready':''}">${!available?'已停用':doc.chunkCount?'可检索':'待补正文'}</span></td><td><time datetime="${esc(doc.updatedAt||'')}">${esc(date(doc.updatedAt))}</time></td><td><div class="kb-row-actions"><button class="text-button" data-kb-chunks="${doc.id}">查看</button><button class="text-button" data-kb-move="${doc.id}">归类</button><div class="kb-row-menu"><button class="kb-row-menu-trigger" data-kb-menu="${doc.id}" popovertarget="kb-actions-${doc.id}" aria-label="${esc(doc.title)}的更多操作" aria-haspopup="menu">•••</button><div id="kb-actions-${doc.id}" class="kb-row-menu-items" popover="auto" role="menu"><button role="menuitem" data-kb-edit="${doc.id}">编辑资料</button><button role="menuitem" data-kb-toggle="${doc.id}">${doc.enabled?'停用资料':'启用资料'}</button><button role="menuitem" data-kb-index="${doc.id}" ${!embedding.configured||!available||!doc.chunkCount||doc.index.status==='indexing'?'disabled':''}>${doc.index.status==='indexing'?'索引中…':'构建向量索引'}</button><button role="menuitem" data-kb-delete="${doc.id}" class="danger">删除资料</button></div></div></div></td></tr>`;
 }).join('')||'<tr><td colspan="6"><div class="kb-empty"><h3>暂无符合条件的资料</h3><p>调整分类或筛选条件，也可以导入新的资料。</p><button class="text-button" data-kb-import>导入资料</button></div></td></tr>'}</tbody></table></div><footer class="kb-table-footer">共 ${docs.length} 份资料</footer>`;
}

export function renderKnowledgeDocument({doc,category,tab,original,goals,esc,returnRoute}){
 const route='#knowledge/document/'+encodeURIComponent(doc.id),kind=knowledgeKind(doc);
 const originalName=doc.media?.name,format=originalName?.split('.').at(-1)?.toUpperCase();
 const updated=doc.updatedAt?new Date(doc.updatedAt).toLocaleString('zh-CN',{hour12:false}):'';
 const available=doc.enabled&&category?.enabled&&doc.chunks.length>0;
 const fact=(label,value)=>`<div><dt>${label}</dt><dd>${value}</dd></div>`;
 const tabs=[['original','原文'],['chunks','检索片段'],['references','引用记录']];
 let content='';
 if(tab==='chunks'){
  content=`<h2>检索片段 <small>${doc.chunks.length} 段</small></h2>${doc.chunks.map(c=>`<article class="kb-doc-fragment"><h3>切片 ${c.ordinal}</h3><p>${esc(c.text)}</p><small>原文位置 ${c.start}–${c.end} · ${c.text.length} 字符</small></article>`).join('')||'<p class="kb-detail-empty">尚无可检索片段。可以编辑资料，补充文字说明。</p>'}`;
 }else if(tab==='references'){
  const links=[];
  for(const g of goals)for(const node of g.flow?.nodes||[]){
   const references=[...(node.recall?.hits||[]),...(node.investigation?.observations||[])].filter(r=>r.documentId===doc.id);
   if(references.length)links.push(`<article class="kb-doc-fragment"><a class="text-button" href="#overview/goal/${encodeURIComponent(g.id)}/tasks">${esc(g.text)} →</a><p>${esc(node.title||node.name||'执行步骤')} · ${esc([...new Set(references.map(r=>'v'+r.revision))].join('、'))}</p></article>`);
  }
  content=`<h2>引用记录</h2><p class="field-hint">任务流留存的资料检索和证据记录。</p>${links.join('')||'<p class="kb-detail-empty">暂无任务流引用记录。</p>'}`;
 }else{
  let media='';
  if(doc.media&&original?.url){
   if(original.mime.startsWith('video/'))media=`<video class="kb-media-preview" controls preload="metadata" src="${esc(original.url)}"></video>`;
   if(original.mime.startsWith('image/'))media=`<img class="kb-media-preview" alt="${esc(doc.title)}" src="${esc(original.url)}">`;
   media+=`<a class="text-button kb-original-link" href="${esc(original.url)}" download="${esc(originalName)}">下载原件 · ${esc(originalName)}</a>`;
  }else if(doc.media)media=original?.error?`<p class="form-error">${esc(original.error)} <button class="text-button" data-kb-reload>重试读取原件</button></p>`:'<p class="field-hint" role="status">正在读取原件…</p>';
  content=`<h2 class="kb-original-title">${esc(doc.title)}</h2><p class="field-hint">资料版本 · v${doc.revision}</p>${media}${doc.body?`<div class="kb-doc-text">${esc(doc.body)}</div>`:'<p class="kb-detail-empty">尚未提取可读正文，可以查看原件或编辑资料补充说明。</p>'}`;
 }
 return `<section class="kb-studio kb-document-page"><header class="page-heading kb-heading"><div><h1>${esc(doc.title)}</h1><p>查看原文、检索片段与资料关联。</p></div></header>
 <nav class="kb-page-tabs" aria-label="资料内容">${tabs.map(([id,label])=>`<a href="${route}${id==='original'?'':'/'+id}" ${tab===id?'aria-current="page"':''}>${label}</a>`).join('')}</nav>
 <a class="kb-sub-back" href="${esc(returnRoute)}">← 返回${returnRoute==='#knowledge/recall'?'召回测试':returnRoute.startsWith('#overview/')?'任务':'知识库'}</a><div class="kb-detail-columns">
 <section class="kb-detail-paper">${content}</section><aside class="kb-detail-meta"><h2>资料信息</h2><dl>
 ${fact('所属分类',esc(category?.name||'未知分类')+`<br><button class="text-button" data-kb-move="${esc(doc.id)}">调整分类</button>`)}
 ${fact('文件类型',esc([format,knowledgeKinds[kind]].filter(Boolean).join(' ')))}
 ${fact('来源',esc(doc.source))}${doc.sku?fact('对应 SKU',esc(doc.sku)):''}
 ${updated?fact('最近更新',esc(updated)):''}${fact('检索状态',`<span class="kb-search-status ${available?'ready':''}">${!doc.enabled||!category?.enabled?'已停用':available?'可检索':'待补正文'}</span>`)}
 </dl><details class="kb-index-info"><summary>解析与向量索引</summary><p>${esc(knowledgeReadLabel(doc))}${doc.media?.readNote?' · '+esc(doc.media.readNote):''}</p><p>${esc(doc.indexLabel)}${doc.index?.model?' · '+esc(doc.index.model):''}</p>${doc.index?.error?`<p class="form-error">${esc(doc.index.error)}</p>`:''}</details><button class="text-button" data-kb-edit="${esc(doc.id)}">编辑资料</button></aside></div></section>`;
}
