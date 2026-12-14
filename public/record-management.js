// Deleting only ever submits a route, a stable ID and the version that the
// operator saw. The recycle bin fetches summaries, never archived payloads.
export function createRecordUI({state,api,esc,refresh,toast,go,currentWorkspace,switchWorkspace}){
 const descriptions={
  employees:'删除后总控不会再调度该员工。已交付的成果和执行记录会保留。',
  models:'删除后不会再选择该模型。恢复后需重新测试连接。',
  'images/models':'保留原有图片。后续出图将使用其他可用配置，恢复后需重新测试连接。',
  connectors:'该连接器及其工具将停止调度。恢复后需重新测试连接。',
  materials:'这条素材会从可用资料中移除。同步来源再次传回时可生成新记录。',
  sources:'该来源将停止同步。如有资料仍在引用它，请先处理相关资料。',
  'integrations/stores':'不影响平台店铺和已经发生的操作。恢复连接后需重新测试。',
  'flows/templates':'新任务将不再使用此任务流。已创建的任务保留自己的步骤。',
  methods:'删除该分析技能的全部版本，已有任务的取证和报告保留。',
  library:'总控将停止复用这项收录的方法。',
  workspaces:'将整个工作空间移至空间回收站，保留设置和文件，停止任务调度。'
 };
 function bin(kind=''){
  return `<button type="button" class="text-button record-bin-link" data-record-bin="${esc(kind)}">${kind==='workspaces'?'空间回收站':'回收站'}</button>`;
 }
 function filter(title){
  return '<div class="record-filter"><input type="search" data-record-filter aria-label="'+esc(title)+'" placeholder="'+esc(title)+'"><span role="status" hidden>没有匹配的记录。</span></div>';
 }
 document.addEventListener('input',event=>{
  const input=event.target;
  if(!input.hasAttribute?.('data-record-filter'))return;
  const query=input.value.trim().toLowerCase();
  const cards=[...input.parentElement.nextElementSibling.querySelectorAll(':scope > article')];
  for(const card of cards)card.hidden=!!query&&!card.textContent.toLowerCase().includes(query);
  input.nextElementSibling.hidden=!query||!cards.length||cards.some(c=>!c.hidden);
 });
 const data=(kind,row)=>`data-record-kind="${esc(kind)}" data-record-id="${esc(row.id)}" data-record-revision="${esc(String(row.revision??row.version??1))}"${row.updatedAt?' data-record-time="'+esc(row.updatedAt)+'"':''}`;
 function remove(kind,row){
  if(!row?.id||row.id==='default'&&kind==='workspaces')return '';
  const name=row.name||row.title||row.model||row.shopName||'当前记录';
  return `<button type="button" class="text-button record-remove" data-record-remove="${esc(name)}" ${data(kind,row)} aria-label="删除 ${esc(name)}">删除</button>`;
 }
 function task(row){
  return `<button type="button" class="text-button record-task" data-record-task="${esc(row.id)}" aria-label="编辑名称或删除任务 ${esc(row.displayTitle||row.text)}" title="编辑名称或删除任务">•••</button>`;
 }
 function dialog(title,content){
  const el=document.createElement('dialog');
  el.className='record-dialog';
  el.setAttribute('aria-label',title);
  el.innerHTML=`<header><h2>${esc(title)}</h2><button type="button" class="icon-btn" aria-label="关闭" data-close>×</button></header>${content}<p role="alert" hidden></p>`;
  for(const close of el.querySelectorAll('[data-close]'))close.onclick=()=>el.close();
  el.onclose=()=>el.remove();
  el.oncancel=e=>{if(el.dataset.busy)e.preventDefault();};
  document.body.append(el);el.showModal();
  return el;
 }
 const send=(method,route,body={})=>api(route,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 async function submit(el,fn){
  if(el.dataset.busy)return;
  const buttons=[...el.querySelectorAll('button:not(:disabled)')],warning=el.querySelector('[role=alert]');
  el.dataset.busy='true';warning.hidden=true;
  for(const button of buttons)button.disabled=true;
  try{await fn();}
  catch(err){warning.textContent=err.message;warning.hidden=false;warning.scrollIntoView({block:'nearest'});}
  finally{delete el.dataset.busy;for(const button of buttons)button.disabled=false;}
 }
 async function changed(kind,id){
  const closeRoute=kind==='employees'&&state.employeeId===id?'employees':kind==='flows/templates'&&state.flowTemplateId===id?'flows':
   ['methods','library'].includes(kind)&&state.skillDetail===id?'ai-config/skills':kind==='goals'&&state.goal===id?'overview/home':'';
  if(closeRoute)go(closeRoute);
  await refresh();
 }
 function confirmRemove(kind,id,name,body,previous){
  const workspace=kind==='workspaces';
  const msg=descriptions[kind]||'本任务及其附件、证据链和交付物一起移入回收站。恢复后可继续查看，未完成的任务需手动继续。';
  const el=dialog('确认删除',`<p class="record-name">${esc(name)}</p><p>${esc(msg)}${workspace?'':'可在本空间的回收站恢复。'}</p>
    <footer><button class="secondary" type="button" data-close>取消</button><button type="button" class="primary record-confirm" data-confirm-remove>移到回收站</button></footer>`);
  el.querySelector('[data-confirm-remove]').onclick=()=>submit(el,async()=>{
   await send('DELETE',kind+'/'+encodeURIComponent(id),body);
   if(workspace&&id===currentWorkspace()){
    el.close();previous?.close();
    return switchWorkspace('default');
   }
   await changed(kind,id);
   el.close();previous?.close();
   toast('已移到回收站。');
  });
 }
 function editTitle(id){
  const g=state.goals.find(row=>row.id===id);
  if(!g)return;
  const name=g.displayTitle||g.text;
  const el=dialog('管理任务',`<form><label>任务名称<input name="name" autofocus required maxlength="160" value="${esc(name.slice(0,160))}"></label>
   <p>修改名称不会重跑任务。调整执行要求请在任务讨论中告诉总控。</p>
   <details><summary>原始任务要求</summary><p>${esc(g.text)}</p></details>
   <footer><button class="text-button record-remove" type="button" data-delete-goal>删除任务</button><button type="button" class="secondary" data-close>取消</button><button class="primary" type="submit">保存名称</button></footer></form>`);
  const form=el.querySelector('form'),version={revision:g.version,titleRevision:g.titleRevision||0};
  form.onsubmit=event=>{
   event.preventDefault();
   void submit(el,async()=>{
    await send('PUT','goals/'+id+'/title',{...version,name:form.elements.name.value});
    await refresh();el.close();toast('已修改任务名称。');
   });
  };
  el.querySelector('[data-delete-goal]').onclick=()=>confirmRemove('goals',id,name,{...version,updatedAt:g.updatedAt},el);
 }
 function recycle(kind){
  const spaces=kind==='workspaces';
  const el=dialog(spaces?'空间回收站':'工作空间回收站',`<p>${spaces?'恢复后可在空间列表中重新打开。':'只显示当前工作空间删除的记录。恢复连接配置后请重新测试。'}</p>
   <input type="search" placeholder="搜索名称或类型" aria-label="搜索回收站"><div class="record-list" aria-live="polite">正在读取…</div>`);
  const box=el.querySelector('.record-list'),input=el.querySelector('input');
  let rows=[];
  function draw(){
   const query=input.value.trim().toLowerCase();
   const visible=rows.filter(r=>[r.name,r.type].join(' ').toLowerCase().includes(query));
   box.innerHTML=visible.map(r=>`<div><div><strong>${esc(r.name)}</strong><small>${esc(r.type||'空间')} · ${esc(new Date(r.deletedAt).toLocaleString('zh-CN'))}</small></div><button type="button" class="secondary" data-recover="${esc(spaces?r.id:r.token)}">恢复</button></div>`).join('')||
    '<p>'+(rows.length?'没有找到匹配的记录。':'回收站是空的。')+'</p>';
  }
  input.oninput=draw;
  box.onclick=e=>{
   const key=e.target.closest('[data-recover]')?.dataset.recover;
   const row=rows.find(r=>(spaces?r.id:r.token)===key);
   if(!key||!row)return;
   void submit(el,async()=>{
    const result=await send('POST',(spaces?'workspaces/':'recycle/')+key+'/restore',spaces?{revision:row.revision}:{});
    rows=rows.filter(item=>item!==row);
    await refresh();
    draw();
    toast('已恢复「'+row.name+'」。'+(result.paused?'请手动继续任务。':''));
   });
  };
  void submit(el,async()=>{
   rows=await api(spaces?'workspaces/recycle':'recycle');
   draw();
  });
 }
 document.addEventListener('click',event=>{
  const b=event.target.closest('[data-record-remove],[data-record-bin],[data-record-task]');
  if(!b||b.disabled)return;
  const d=b.dataset;
  if(d.recordTask)editTitle(d.recordTask);
  else if(b.hasAttribute('data-record-bin'))recycle(d.recordBin);
  else if(d.recordRemove){
   const revision=d.recordKind==='library'?d.recordRevision:Number(d.recordRevision);
   confirmRemove(d.recordKind,d.recordId,d.recordRemove,{revision,updatedAt:d.recordTime});
  }
 });
 return {bin,task,remove,filter};
}
