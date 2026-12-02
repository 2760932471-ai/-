const languages={python:{label:'Python',file:'main.py'},javascript:{label:'JavaScript',file:'main.js'}};
const sourceLimit=64*1024;

export function createEmployeeCode({esc,api,refresh,render,navigate,toast,categories}){
 let editor=null;

 function makeEditor(employee,department){
  return {id:employee?.id||null,roleId:employee?.roleId||'custom',name:employee?.name||'',instructions:employee?.instructions||'',
   department:department||employee?.department||'other',language:employee?.codeLanguage||'python',
   sources:{python:'',javascript:''},revision:employee?.revision,loading:false,loadError:'',error:'',busy:false};
 }
 function start({name,instructions,department}){
  if(!editor||editor.id)editor=makeEditor(null,department);
  editor.name=name;editor.instructions=instructions;
 }
 function clear(){editor=null;}

 async function load(employee,draft){
  draft.loading=true;
  try{
   const source=await api('employees/'+encodeURIComponent(employee.id)+'/code');
   if(source.revision!==employee.revision)throw Error('岗位版本已更新，请重新读取草稿。');
   draft.language=source.codeLanguage;
   draft.sources[draft.language]=source.codeSource;
   draft.revision=source.revision;
  }catch(error){draft.loadError=error.message;}
  finally{draft.loading=false;if(editor===draft)render(true);}
 }

 function summary(employee,back){
  const language=languages[employee.codeLanguage]?.label||'—';
  return `<div class="staff-view staff-detail"><header class="emp-head"><div><h1>${esc(employee.name)}</h1><p>查看岗位职责与代码实现。</p></div></header>
   <div class="staff-create-body"><a class="staff-page-back" href="#${back}">← 返回数字员工</a><section class="staff-overview-card">
   <div class="staff-overview-heading"><h2>代码实现</h2><span class="staff-status warning">源码草稿</span></div>
   <dl class="staff-resources"><div><dt>岗位职责</dt><dd>${esc(employee.instructions||'尚未填写')}</dd></div><div><dt>所属岗位</dt><dd>${esc(categories.find(c=>c.id===employee.department)?.label||'其他岗位')}</dd></div>
   <div><dt>源码</dt><dd>${language} · v${esc(employee.revision)}</dd></div><div><dt>运行状态</dt><dd>未接入执行器</dd></div></dl>
   <footer class="staff-overview-footer"><a class="primary staff-code-edit" href="#employees/${encodeURIComponent(employee.id)}/source">编辑源码</a></footer>
   </section></div></div>`;
 }

 function page(employee,back,connectedAgents=''){
  if(!editor||editor.id!==(employee?.id||null)){
   editor=makeEditor(employee);
   if(employee)load(employee,editor);
  }
  const d=editor,language=languages[d.language];
  let content;
  if(d.loading)content='<p role="status">正在读取源码…</p>';
  else if(d.loadError)content=`<p role="alert">${esc(d.loadError)}</p><button class="secondary" data-code-reload>重新读取</button>`;
  else content=`<form id="employee-code-form">${employee?'':`<fieldset class="staff-create-method"><legend>创建方式</legend><label><input type="radio" name="code-create-method" value="brief">描述岗位</label><label><input type="radio" name="code-create-method" value="code" checked>代码构建</label></fieldset>`}<label>岗位名称<input name="name" maxlength="80" required value="${esc(d.name)}" placeholder="例如，报价数据核验员"></label>
   <label>岗位职责<textarea name="instructions" rows="3" maxlength="4000" placeholder="这个岗位负责什么">${esc(d.instructions)}</textarea></label>
   <section class="staff-code-editor" aria-label="源码编辑器"><header><label for="employee-code-source">执行代码 · <span id="employee-code-file">${language.file}</span></label>
   <select name="language" aria-label="代码语言">${Object.entries(languages).map(([key,val])=>`<option value="${key}" ${key===d.language?'selected':''}>${val.label}</option>`).join('')}</select></header>
   <textarea id="employee-code-source" name="source" spellcheck="false" autocapitalize="off" autocomplete="off" required placeholder="在此输入或粘贴源码" rows="10">
${esc(d.sources[d.language])}</textarea>
   <small>未接入执行器 · 保存源码后可继续编辑</small></section>
   <label>所属岗位<select name="department">${categories.map(c=>`<option value="${c.id}" ${c.id===d.department?'selected':''}>${esc(c.label)}</option>`).join('')}</select></label>
   ${connectedAgents}
   <p class="form-error" id="employee-code-error" role="alert" ${d.error?'':'hidden'}>${esc(d.error)}</p>
   <footer class="staff-overview-footer"><small>${employee?'当前版本 v'+esc(d.revision):'每份源码最多 64 KiB'}</small><button class="primary" type="submit" ${d.busy?'disabled':''}>${d.busy?'正在保存…':'保存源码草稿'}</button></footer></form>`;
  return `<div class="staff-view staff-create-page"><header class="emp-head"><div><h1>${employee?'编辑代码员工':'代码构建员工'}</h1><p>编写岗位的代码实现，保存为工作空间中的源码草稿。</p></div></header>
    <div class="staff-create-body"><a class="staff-page-back" href="#${employee?'employees/'+encodeURIComponent(employee.id):back}">← ${employee?'返回员工详情':'返回数字员工'}</a>
    <section class="staff-overview-card">${content}</section></div></div>`;
 }
 function update(event){
  const input=event.target,form=input.closest?.('#employee-code-form');
  if(!editor||!form)return;
  if(input.name==='code-create-method'&&input.value==='brief'){
   if(event.type==='change')navigate('employees/new');
   return;
  }
  if(input.name==='source')editor.sources[editor.language]=input.value;
  else if(input.name==='language'){
   if(!Object.hasOwn(languages,input.value)||editor.language===input.value)return;
   editor.language=input.value;
   form.elements.source.value=editor.sources[input.value];
   form.querySelector('#employee-code-file').textContent=languages[input.value].file;
  }else if(['name','instructions','department'].includes(input.name))editor[input.name]=input.value;
  editor.error='';form.querySelector('#employee-code-error').hidden=true;
 }
 document.addEventListener('input',update);
 document.addEventListener('change',update);
 document.addEventListener('click',async event=>{
  const button=event.target.closest?.('[data-code-reload]');if(!button)return;
  const d=editor;button.disabled=true;await refresh();if(editor===d){clear();render(true);}
 });
 document.addEventListener('submit',async event=>{
  const form=event.target;if(form.id!=='employee-code-form'||!editor)return;
  event.preventDefault();const d=editor;if(d.busy)return;
  const codeSource=d.sources[d.language];
  d.busy=true;form.inert=true;
  try{
   if(!d.name.trim()||!codeSource.trim())throw Error('请填写岗位名称和源码。');
   if(new TextEncoder().encode(codeSource).length>sourceLimit)throw Error('源码超过 64 KiB，请缩短后再保存。');
   const result=await api('employees'+(d.id?'/'+encodeURIComponent(d.id):''),{method:d.id?'PUT':'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({revision:d.revision,mode:'code',roleId:d.roleId,name:d.name.trim(),instructions:d.instructions,department:d.department,codeLanguage:d.language,codeSource})});
   await refresh();if(editor===d){clear();navigate('employees/'+encodeURIComponent(result.id));toast('源码草稿已保存');}
  }catch(error){d.error=error.message;}
  finally{d.busy=false;form.inert=false;if(editor===d)render(true);}
 });
 return {start,clear,page,summary};
}
