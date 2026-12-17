import {currentMainPlan,imagePlanReference} from './selection-design.js';
import {imagePlan,imageRoles} from './image-routing.js';
export function createImagesUI({state,api,esc,toast,refresh,render}){
 const $=s=>document.querySelector(s),post=(r,v,method='POST')=>api(r,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(v)});
 let requestId='',goalId=null,submitting=false,imageView=0;const reading=new Map(),objectURLs=new Map();
 const data=()=>state.images||{config:{revision:0,enabled:false,ready:false},models:[],jobs:[]};
 const labels={queued:'等待生成',running:'正在生成',succeeded:'图片已生成',failed:'生成失败',unknown:'结果未确认'};
 const providers={openai:'OpenAI / Images 兼容服务',gemini:'Google Gemini · 原生生图',codex_local:'Codex 桥接 · ChatGPT 账户'};
 function modelValues(provider='openai',item){
  const chat=state.workforce?.models?.find(m=>m.id===state.flows?.analysisRoute?.id&&m.secretEnv==='MODEL_SECRET_PRIMARY');
  const primaryRoot=/\/chat\/completions\/?$/.test(chat?.endpoint)?chat.endpoint.replace(/\/chat\/completions\/?$/,''):'';
  const preset={
   openai:{endpoint:primaryRoot||'https://api.openai.com/v1',model:imageRoles.delivery.model,secretEnv:'IMAGE_SECRET_PRIMARY'},
   gemini:{endpoint:'https://generativelanguage.googleapis.com/v1beta',model:'gemini-2.5-flash-image',secretEnv:'IMAGE_SECRET_GEMINI'},
   codex_local:{endpoint:'',model:'Codex',secretEnv:''}
  }[provider];
  const {name='',model,endpoint,secretEnv,enabled=true}=item||preset;
  return {provider,name:name===model?'':name,model,endpoint,secretEnv,enabled};
 }
 function modelFields(v){
  const local=v.provider==='codex_local',compatible=v.provider==='openai';
  return `<div class="model-pair"><label>显示名称<input name="name" value="${esc(v.name)}" maxlength="80" placeholder="留空使用模型标识"></label>
   <label>接口类型<select name="provider" id="model-provider">${Object.entries(providers).map(([key,name])=>`<option value="${key}" ${key===v.provider?'selected':''}>${name}</option>`).join('')}</select></label></div>
   ${local?`<details id="image-codex-help"><summary>服务端如何连接 Codex</summary><p>在运行工作台的机器上安装并登录 Codex，再启用桥接。</p><pre>npm run setup:codex
npx --no-install codex login --device-auth
ENABLE_CODEX_LOCAL=1 npm start</pre></details>`:`
   <label>模型标识<input name="model" required maxlength="120" value="${esc(v.model)}" ${compatible?'list="image-model-ids"':''} placeholder="填写服务商提供的图片模型 ID">
    ${compatible?'<datalist id="image-model-ids"><option value="gpt-image-2.6-sunburst"></option><option value="gpt-image-2.6-flare"></option></datalist>':''}
    <small>以服务商提供的标识和实际权限为准。每个模型单独保存。</small></label>
   <label>API 根地址<input name="endpoint" type="url" required value="${esc(v.endpoint)}" ${compatible?'':'readonly'}>
    <small>${compatible?'填写所用服务的 HTTPS 根地址，系统会自动添加 /images/generations 或 /images/edits。':'使用 Google Gemini 官方生图接口。'}</small></label>
   <label>密钥环境变量名<input name="secretEnv" required maxlength="73" pattern="IMAGE_SECRET_[A-Z0-9_]{1,60}" value="${esc(v.secretEnv)}" placeholder="IMAGE_SECRET_PRIMARY">
    <small>只填服务端变量名。请将服务域名加入 AGENT_ALLOWED_HOSTS。${compatible?'未配置 IMAGE_SECRET_PRIMARY 时，仅同一 API 根地址可复用已通过测试的 MODEL_SECRET_PRIMARY。':''}</small></label>`}
   <label class="confirm-check"><input type="checkbox" name="enabled" ${v.enabled?'checked':''}>启用图片模型</label>
   ${data().previewOnly?'<p class="model-help">静态预览仅展示配置，实际生成需要运行工作台后端。</p>':''}`;
 }
 function anyReady(){
  const view=data();
  return view.routes?Object.values(view.routes).some(route=>route.ready):view.config.ready;
 }
 function card(){return `<section class="panel image-intro"><div><span class="eyebrow">IMAGE STUDIO</span><h2>直接生成商品图片</h2><p>描述你想要的画面，生成可预览、下载的 PNG。底图可选，企业知识会按描述自动检索。</p><span class="badge ${anyReady()?'blue':''}">${anyReady()?'图片服务已配置':'图片服务未连接'}</span></div><div class="action-buttons"><button class="primary" data-image-create>生成主图 / 详情图 ↗</button><button class="text-button" data-view="ai-config/models">管理图片模型</button></div></section>${gallery()}`;}
 function gallery(jobs=data().jobs){return jobs.length?`<section class="image-gallery"><div class="section-title"><h3>图片任务与作品</h3><small>已自动保存到当前工作空间</small></div><div class="image-grid">${jobs.slice(0,12).map(j=>`<article class="panel image-job"><div class="artifact-top"><strong>${j.trial?'模型试生成':j.mode==='concept'?'概念图片':'参考商品图生成'}</strong><span class="badge ${j.status==='succeeded'?'blue':''}">${labels[j.status]}</span></div><p>${esc(j.description)}</p><p class="field-hint">${esc([j.model,j.imageRoute?.reason].filter(Boolean).join(' · '))} · ${j.width&&j.height?j.width+' × '+j.height+' px':j.composition?esc(j.composition.ratio):({'1024x1024':'1:1','1024x1536':'2:3','1536x1024':'3:2'}[j.size])} · ${esc(new Date(j.createdAt).toLocaleString('zh-CN'))}</p>${j.referenceTitle?`<p class="field-hint">参考图：${esc(j.referenceTitle)}</p>`:''}<p class="field-hint">${j.trial?'未发送工作空间资料':j.knowledgeSources.length?'引用 '+j.knowledgeSources.map(h=>esc(h.title)+' v'+h.revision).join('、'):'未命中相关企业知识'}</p>${j.error?`<p class="form-error">${esc(j.error)}</p>`:''}${j.status==='succeeded'?`<button class="primary" data-image-view="${j.id}">查看图片与下载</button>`:['failed','unknown'].includes(j.status)?'<p class="field-hint">未自动重试。确认服务端结果和费用后，可新建一次生成。</p>':'<p class="field-hint" role="status">图片生成可能需要几分钟，可离开此页，返回后查看结果。</p>'}</article>`).join('')}</div></section>`:'';}
 function goalAction(g){if(g.production)return '';return /主图|图片|配图|详情图/.test(g.text)?`<button type="button" class="text-button" data-image-create data-image-goal="${g.id}">生成图片 ↗</button>`:'';}
 function chatCard(m,g){
  if(m.uploadedJobs)return m.uploadedJobs.map(id=>{
   const job=data().jobs.find(j=>j.id===id);
   return job?`<small class="field-hint">${job.outputKind==='main'?'主图':'详情图'} · ${labels[job.status]} </small>`:'';
  }).join('');
  if(m.role==='human'||!m.imageRequest)return '';
  const r=m.imageRequest,j=data().jobs.find(j=>j.goalId===g.id&&j.sourceMessageId===r.sourceMessageId),c=imagePlan(data(),{text:g.messages.find(row=>row.id===r.sourceMessageId)?.text});
  const stale=r.goalVersion!==g.version||r.contextRevision!==(g.chatContext?.revision||1);
  const blocked=data().previewOnly?'你正在使用免安装静态预览，没有生图后端。请打开已部署的完整平台；预览页不能调用 Gemini。':!c.ready?c.problem||'请在 AI基础能力配置 → 模型 启用图片模型。':g.paused?'目标已暂停，请先恢复目标。':stale?'目标或上下文已更新，请重新发送画面要求。':'';
  return `<section class="image-chat-card"><div class="artifact-top"><strong>图片任务 · ${r.outputKind==='main'?esc(r.ratio)+' 主图':r.size==='1024x1536'?'2:3 竖图':'1:1 方图'}</strong><span class="badge">${j?labels[j.status]:blocked?'等待连接或处理':'待确认生成'}</span></div>${j?`<p class="field-hint">${esc([j.model,j.imageRoute?.reason].filter(Boolean).join(' · '))}</p><p role="status">${j.error?esc(j.error):j.status==='succeeded'?'图片已生成，已保存到当前目标的交付物。':'图片任务已保存，生成可能需要几分钟，可继续聊天。'}</p>${j.status==='succeeded'?`<button class="primary" data-image-view="${j.id}">查看图片与下载</button>`:['failed','unknown'].includes(j.status)?`<p class="field-hint">没有自动重试，请先核对服务结果与额度。</p><button class="secondary" data-image-create data-image-goal="${g.id}">调整后新建生成</button>`:''}`:`${data().previewOnly?'<a class="text-button" href="https://github.com/2760932471-ai/-/blob/main/docs/完整平台部署与真实生图.md" target="_blank" rel="noopener noreferrer">如何打开可生图的完整平台 ↗</a>':''}<p>${esc(blocked||c.reason+'，使用 '+c.model+' 生成 1 张概念图，将消耗图片服务额度。')}</p><details><summary>查看画面要求</summary><p class="image-chat-description">${esc(r.description)}</p></details><div class="action-buttons">${blocked?'<button class="secondary" data-view="ai-config/models">查看图片模型</button>':`<button class="primary" data-image-chat="${r.sourceMessageId}" data-model="${esc(c.id)}" data-revision="${c.revision}" data-image-goal="${g.id}">确认生成 1 张图片</button>`}<button class="text-button" data-image-create data-image-goal="${g.id}" data-image-description="${esc(r.description)}">修改画面 / 使用参考图</button></div>`}</section>`;
 }
 function thumbnail(id){return `<div class="image-thumbnail" data-image-thumbnail="${esc(id)}"><span>正在读取图片…</span></div>`;}
 function releaseURL(node){const url=objectURLs.get(node);if(url){URL.revokeObjectURL(url);objectURLs.delete(node);}}
 function imageURL(node,result){
  releaseURL(node);
  if(result.blob){const url=URL.createObjectURL(result.blob);objectURLs.set(node,url);return url;}
  // Offline previews and older integrations may still return the JSON form.
  if(result.mime==='image/png'&&typeof result.base64==='string'&&/^[A-Za-z0-9+/]+={0,2}$/.test(result.base64))return 'data:image/png;base64,'+result.base64;
  throw new Error('未读取到有效图片，请重新读取原图。');
 }
 function readImage(id){
  if(reading.has(id))return reading.get(id);
  const promise=(async()=>{
   for(let attempt=0;;attempt++){
    try{return await api('images/jobs/'+encodeURIComponent(id)+'/image',{responseType:'image'});}
    catch(error){if(attempt||!error.retryable)throw error;}
   }
  })().finally(()=>reading.delete(id));
  reading.set(id,promise);return promise;
 }
 function loadError(node,error,retry){
  releaseURL(node);node.dataset.loading='error';
  const holder=document.createElement('div');holder.className='image-load-error';
  const notice=document.createElement('span');notice.setAttribute('role','alert');notice.textContent='图片读取失败：'+error.message;
  const button=document.createElement('button');button.type='button';button.className='text-button';button.dataset.imageRetry='';button.textContent='重新读取原图';
  button.onclick=event=>{event.preventDefault();event.stopPropagation();retry();};
  const hint=document.createElement('small');hint.textContent='只重新读取已保存文件，不会重新生成或扣费。';
  holder.append(notice,button,hint);node.replaceChildren(holder);
 }
 async function loadThumbnail(node){
  node.dataset.loading='loading';node.textContent='正在读取图片…';
  try{
   const result=await readImage(node.dataset.imageThumbnail);if(!node.isConnected)return;
   const img=document.createElement('img');img.alt='已生成的商品图片，发布前需核对实物';
   img.onerror=()=>{if(node.isConnected)loadError(node,new Error('PNG 文件无法显示，请重试或检查原文件。'),()=>loadThumbnail(node));};
   img.src=imageURL(node,result);node.dataset.loading='ready';
   if(node.closest('.chat-log')&&!node.closest('button,a')){
    const zoom=document.createElement('button');
    zoom.type='button';zoom.className='chat-picture';zoom.dataset.imageView=node.dataset.imageThumbnail;
    zoom.setAttribute('aria-label','放大查看商品图和适用说明');
    zoom.append(img);node.replaceChildren(zoom);
   }else node.replaceChildren(img);
  }catch(error){if(node.isConnected)loadError(node,error,()=>loadThumbnail(node));}
 }
 async function hydrate(){
  for(const node of objectURLs.keys())if(!node.isConnected)releaseURL(node);
  await Promise.all([...document.querySelectorAll('[data-image-thumbnail]')].filter(node=>node.getClientRects().length&&!node.dataset.loading).slice(-8).map(loadThumbnail));
 }
 document.addEventListener('toggle',e=>{if(e.target.open&&e.target.querySelector?.('[data-image-thumbnail]'))hydrate();},true);
 function productionCard(g){const p=g.production;if(!p)return '';return `<section class="action-card"><h3>${p.phase==='delivered'?'图片已交付':p.blocked?'自动制作暂时受阻':'正在自动制作图片'}</h3><p>${esc(p.blocked||'系统自动整理资料并生成目标要求的图片，无需再次填写卖点和目标人群。')}</p><div class="action-buttons"><button class="secondary" data-tab="facts">查看自动整理结果</button><button class="primary" data-tab="artifacts">查看图片交付</button>${p.blocked?'<button class="text-button" data-view="ai-config/models">管理图片模型</button><button class="text-button" data-view="ai-config/search">搜索与来源连接</button>':''}</div></section>`;}
 function updateImagePlan(form){
  const c=imagePlan(data(),{text:form.elements.description.value,mode:form.elements.mode.value});
  if(form.dataset.model&&form.dataset.model!==c.id)form.elements.confirmed.checked=false;
  form.dataset.model=c.id||'';
  form.dataset.revision=c.revision;
  $('#image-connection-note').textContent=c.ready?c.reason+' · 将调用 '+c.model:c.problem;
 }
 document.addEventListener('input',e=>{
  if(e.target.form?.id==='image-create-form'&&['description','mode'].includes(e.target.name))updateImagePlan(e.target.form);
 });
 function mount(){if($('#image-create-dialog'))return;document.body.insertAdjacentHTML('beforeend',`<dialog id="image-create-dialog" aria-labelledby="image-create-title"><form id="image-create-form"><div class="dialog-head"><div><span class="eyebrow">IMAGE STUDIO</span><h2 id="image-create-title">生成商品图片</h2></div><button type="button" class="icon-btn" data-image-close="image-create-dialog" aria-label="关闭">×</button></div><div id="image-connection-note" class="note"></div><fieldset class="image-modes"><legend>制作方式</legend><label class="platform-card"><input name="mode" type="radio" value="concept" checked><span><strong>文字生成 · 无需底图</strong><small>创意与构图示意，不代表真实 SKU</small></span></label><label class="platform-card"><input name="mode" type="radio" value="reference"><span><strong>参考商品图生成</strong><small>选用已审核、已授权的素材</small></span></label></fieldset><label id="image-reference-field" hidden>商品参考图<select name="referenceId"></select></label><label>描述商品与画面<textarea name="description" rows="5" required minlength="5" maxlength="2400" placeholder="例如：一款银色手持花洒的主图概念稿，白底，主体居中，柔和侧光；不添加认证、价格和未经确认的功能文字。"></textarea></label><label>画面比例<select name="size"><option value="auto">按主图描述与商品自动选择</option><option value="1024x1024">1:1 · 方图</option><option value="1024x1536">2:3 · 竖图</option><option value="1536x1024">3:2 · 横图</option><option value="3:4">3:4 · 竖图（居中裁切）</option><option value="4:5">4:5 · 竖图（居中裁切）</option><option value="9:16">9:16 · 竖屏（居中裁切）</option><option value="4:3">4:3 · 横图（居中裁切）</option><option value="16:9">16:9 · 横屏（居中裁切）</option></select></label><p class="field-hint">默认检索企业知识并保留引用；相关片段与选定图片会发送给你配置的生图服务。文字生成可以没有底图；用于实际商品销售时，仍需核对外观与实物一致。详情长图可分模块生成。</p><label class="confirm-check"><input type="checkbox" name="confirmed" required>确认通过已配置的图片服务生成 1 张图片，可能消耗该服务额度；结果审核后再使用</label><p class="form-error" role="alert"></p><div class="dialog-footer"><span>生成记录与图片会保存</span><button class="primary">开始生成图片 ↗</button></div></form></dialog><dialog id="image-result-dialog" aria-labelledby="image-result-title"><div class="dialog-head"><h2 id="image-result-title">生成的图片</h2><button class="icon-btn" data-image-close="image-result-dialog" aria-label="关闭">×</button></div><div id="image-result-body"></div></dialog>`);$('#image-create-dialog').addEventListener('cancel',e=>{if(submitting)e.preventDefault();});}
 function skillDetails(skill){
  if(!skill?.name)return '';
  const link=skill.source==='web'&&/^https:\/\//i.test(skill.sourceUrl||'')
   ? ` <a href="${esc(skill.sourceUrl)}" target="_blank" rel="noopener noreferrer">查看技能原文 ↗</a>`:'';
  return `<details><summary>本图采用的技能 · ${esc(skill.name)}</summary><p class="field-hint">${esc(skill.reason||'')}${link}</p></details>`;
 }
 async function openJob(id){
  mount();
  const dialog=$('#image-result-dialog'),body=$('#image-result-body');
  const view=++imageView;releaseURL(body);
  body.textContent='正在读取图片…';
  if(!dialog.open)dialog.showModal();
  dialog.dataset.job=id;
  try{
   const result=await readImage(id);
   if(dialog.dataset.job!==id||view!==imageView||!dialog.open)return;
   const value=imageURL(body,result);
   const job=data().jobs.find(j=>j.id===id);
   const file=state.goals.flatMap(g=>g.artifacts||[]).find(file=>file.imageJobId===id);
   const skill=result.selectedSkill||job?.selectedSkill||file?.selectedSkill;
   const note=job?.imageReport||file?.imageReport;
   const label=file?.selectionExample?.kind==='detail'?'商品详情页图':file?.selectionExample?.kind==='main'?'商品主图':'商品图片';
   body.innerHTML=`<img class="generated-image" src="${value}" alt="生成的商品图片，发布前需核对实物一致性">${note?`<p class="image-use-note">${esc(note)}</p>`:''}${skillDetails(skill)}<p class="field-hint">此图由图片服务生成，未经人工审核，不代表已发布。</p><a class="primary image-download" href="${value}" download="${label}-${id}.png">下载 PNG ↓</a>`;
   body.querySelector('img').onerror=()=>{if(view===imageView&&dialog.open)loadError(body,new Error('PNG 文件无法显示，请重试或检查原文件。'),()=>openJob(id));};
  }catch(e){if(dialog.dataset.job===id&&view===imageView&&dialog.open)loadError(body,e,()=>openJob(id));}
 }
 document.addEventListener('close',event=>{if(event.target.id==='image-result-dialog'){imageView++;const body=$('#image-result-body');releaseURL(body);body.replaceChildren();}},true);
 document.addEventListener('change',e=>{if(e.target.matches('#image-create-form [name=mode]'))$('#image-reference-field').hidden=e.target.value!=='reference';});
 document.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.imageChat){if(submitting)return;submitting=true;b.disabled=true;try{await post('images/jobs',{goalId:b.dataset.imageGoal,sourceMessageId:b.dataset.imageChat,confirmed:true,expectedModelId:b.dataset.model,expectedRevision:Number(b.dataset.revision)});await refresh();render(true);toast('图片任务已提交，结果会回到当前对话');}catch(error){toast(error.message);}finally{submitting=false;b.disabled=false;}return;}if(b.hasAttribute('data-image-create')){mount();goalId=b.dataset.imageGoal||null;const g=state.goals.find(g=>g.id===goalId);requestId=crypto.randomUUID();const f=$('#image-create-form');f.reset();f.elements.description.value=b.dataset.imageDescription||g?.text||'';$('#image-reference-field').hidden=true;f.elements.referenceId.innerHTML='<option value="">选择参考商品图</option>'+(state.sources?.materials||[]).filter(m=>m.type==='image'&&!m.problem).map(m=>`<option value="${m.id}">${esc(m.title)} · ${esc(m.sku||'未绑定 SKU')}</option>`).join('');updateImagePlan(f);f.querySelector('.form-error').textContent='';$('#image-create-dialog').showModal();}
 if(b.dataset.imageView)openJob(b.dataset.imageView);if(b.dataset.imageClose&&!submitting)$('#'+b.dataset.imageClose).close();});
 document.addEventListener('submit',async e=>{const f=e.target;if(f.id!=='image-create-form')return;e.preventDefault();if(submitting)return;submitting=true;const b=e.submitter;b.disabled=true;const v=Object.fromEntries(new FormData(f));f.querySelector('.form-error').textContent='';try{await post('images/jobs',{...v,confirmed:v.confirmed==='on',requestId,goalId,expectedModelId:f.dataset.model,expectedRevision:Number(f.dataset.revision)});$('#image-create-dialog').close();await refresh();render(true);toast('已加入图片队列，可在对应的图片模型下查看进度');}catch(e){f.querySelector('.form-error').textContent=e.message;}finally{submitting=false;b.disabled=false;}});
 document.addEventListener('click',e=>{
  const trigger=e.target.closest('[data-product-upload],[data-designed-main]');if(!trigger)return;
  const id=trigger.dataset.productUpload||trigger.dataset.designedMain,goal=state.goals.find(g=>g.id===id);
  const plan=trigger.dataset.designedMain&&currentMainPlan(goal);
  if(trigger.dataset.designedMain&&(!plan||goal.paused||goal.stage!=='review')){toast('主图策划已变化，请刷新后核对本轮资料。');return;}
  if(data().previewOnly||!plan&&!anyReady()){toast(data().previewOnly?'静态预览不提供实时出图，请打开完整后端。':data().config.problem||'请先到 AI基础能力配置 → 模型 中添加图片模型。');return;}
  const dialog=document.createElement('dialog');
  dialog.setAttribute('aria-label','上传商品图出图');
  if(plan){
   const {brief,design}=plan;
   const lines=[design.headline,design.subtitle,design.packLabel].filter(Boolean);
   const print=design.noText?'无字版':lines.length?lines.map(v=>'「'+esc(v)+'」').join(' '):'根据已确认的商品名称与实物排版';
   dialog.className='planned-main-dialog';
   dialog.setAttribute('aria-label','按策划出图');
   dialog.innerHTML=`<form><div class="dialog-head"><h2>按策划出图</h2><button type="button" class="icon-btn" aria-label="关闭">×</button></div>
    <div class="planned-main-summary"><strong>${esc(brief.productName)} · ${esc(brief.sku)}</strong>
     <p>${esc(brief.channel||'渠道未指定，先作样稿')} · ${esc(design.ratio||'按图位选画幅')}</p><p>${print}</p>
     <details><summary>核对本轮主图方案</summary><p>${esc(plan.main.body)}</p></details></div>
    <label class="planned-photo">
     <input required type="file" name="photo" aria-label="选择同款商品实拍" accept="image/png,image/jpeg,image/webp">
     <img alt="所选实拍预览" hidden>
     <span>选择同款商品实拍</span><output>尚未选择</output>
    </label>
    <small>PNG、JPEG 或 WebP，最大 5 MB。只上传这一款的实拍。</small>
    <label>补充画面要求（选填）<textarea name="brief" maxlength="2000" rows="2" placeholder="例如，浅色背景，突出面盖接缝"></textarea></label>
    <input name="kind" type="hidden" value="main"><p class="field-hint"></p>
    <label class="confirm-check"><input type="checkbox" name="confirmPlan" required>已核对款号、文案与图片授权，同意将参考图和画面要求发给所列服务并承担本次费用。</label>
    <p role="alert" class="form-error"></p>
    <button class="primary" type="submit">生成 1 张主图</button></form>`;
  }else dialog.innerHTML=`<form><div class="dialog-head"><h2>用商品实拍出图</h2><button type="button" class="icon-btn" aria-label="关闭">×</button></div><label>商品参考图<input required type="file" name="photo" accept="image/png,image/jpeg,image/webp"></label><small>PNG、JPEG 或 WebP，最大 5 MB</small><label>画面要求<textarea name="brief" maxlength="2000" rows="2" placeholder="例如：主图用白底，详情图放在洗手台场景中"></textarea></label><fieldset><legend>生成图片</legend><label class="confirm-check"><input type="checkbox" name="kind" value="main" checked>商品主图</label><label class="confirm-check"><input type="checkbox" name="kind" value="detail" checked>详情图</label></fieldset><p class="field-hint">原图会发送至当前图片服务，按所选张数调用。</p><p role="alert" class="form-error"></p><button class="primary" type="submit">生成并发回协作</button></form>`;
  document.body.append(dialog);const form=dialog.querySelector('form');
  if(!plan)form.elements.brief.value=document.querySelector('#chat-input')?.value||'';
  if(plan){
   const preview=form.querySelector('.planned-photo img'),caption=form.querySelector('.planned-photo output');
   let photoURL;
   const release=()=>{
    if(photoURL)URL.revokeObjectURL(photoURL);
    photoURL=null;
    preview.hidden=true;
    preview.removeAttribute('src');
   };
   dialog.addEventListener('close',release,{once:true});
   form.addEventListener('input',event=>{
    if(['photo','brief'].includes(event.target.name))form.elements.confirmPlan.checked=false;
   });
   form.elements.photo.addEventListener('change',()=>{
    release();
    const file=form.elements.photo.files[0];
    caption.textContent=file?.name||'尚未选择';
    if(!file||file.size>5*1024*1024||!['image/png','image/jpeg','image/webp'].includes(file.type))return;
    preview.src=photoURL=URL.createObjectURL(file);
    preview.hidden=false;
   });
  }
  const requestId=crypto.randomUUID();
  let expectedModels;
  function previewRoutes(){
   const description=form.elements.brief.value.trim();
   const lines=[];
   expectedModels={};
   for(const kind of new FormData(form).getAll('kind')){
    const step=waiting.find(n=>n.capability==='image.'+kind&&(!form.elements.productSku?.value||n.preparation.candidate.sku===form.elements.productSku.value));
    const c=imagePlan(data(),{text:description||goal?.text,kind,mode:'reference',plan:description?null:goal?.flow?.plan,edits:description?[]:step?.imageEdits});
    if(plan)form.querySelector('[type=submit]').disabled=!c.ready;
    expectedModels[kind]={id:c.id,revision:c.revision};
    lines.push((kind==='main'?'主图':'详情图')+' · '+(c.ready?c.model+'（'+c.reason+'）':c.problem));
   }
   form.querySelector('.field-hint').textContent=plan?lines.join('。'):[...lines,'原图会发送至所列图片服务，按所选张数调用。'].join('。');
  }
  form.addEventListener('input',previewRoutes);
  const waiting=(goal?.flow?.nodes||[]).filter(n=>n.status==='needs_input'&&!n.imageJobId&&n.preparation?.candidate&&n.error?.includes('参考图'));
  const products=new Map(waiting.map(n=>[n.preparation.candidate.sku,n.preparation.candidate.name]));
  if(!plan&&products.size){
   const label=document.createElement('label'),field=document.createElement('select');
   label.textContent='参考图对应的商品';field.name='productSku';field.required=true;
   if(products.size>1)field.add(new Option('选择图片对应的商品',''));
   for(const [sku,name] of products)field.add(new Option(name+' · '+sku,sku));
   label.append(field);form.elements.photo.closest('label').before(label);
  }
  previewRoutes();
  const workspace=sessionStorage.getItem('workspaceId');
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  dialog.querySelector('[type=button]').onclick=()=>dialog.close();
  let busy=false;
  dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
  form.onsubmit=async e=>{
   e.preventDefault();if(busy)return;
   const file=form.elements.photo.files[0],kinds=new FormData(form).getAll('kind'),error=form.querySelector('[role=alert]');
   if(!file||file.size>5*1024*1024||!kinds.length){error.textContent='请选择 5 MB 以内的商品图和至少一种交付图片';return;}
   busy=true;const controls=[...form.elements];controls.forEach(el=>el.disabled=true);
   try{
    const base64=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=()=>reject(new Error('商品图读取失败'));reader.readAsDataURL(file);});
    if(sessionStorage.getItem('workspaceId')!==workspace)throw new Error('工作空间已变更，请重新打开');
    await post('images/upload',{goalId:id,requestId,description:form.elements.brief.value.trim(),kinds,base64,expectedModels,
     ...(plan?{confirmed:form.elements.confirmPlan.checked,selectionPlan:imagePlanReference(plan)}:{productSku:form.elements.productSku?.value})});
    dialog.close();await refresh();toast('已提交 '+kinds.length+' 张图片，完成后会发回本目标');
   }catch(err){error.textContent=err.message;}finally{busy=false;controls.forEach(el=>el.disabled=false);if(plan)previewRoutes();}
  };
  dialog.showModal();
 });
 return {card,gallery,modelFields,modelValues,goalAction,openJob,chatCard,thumbnail,hydrate,productionCard};
}
