const fallbackFields = {
 goal:'任务目标', assignment:'本步分工', conversation:'任务对话', conversationContext:'固定背景与筛选规则',
 question:'本次问题', scope:'业务范围', facts:'业务资料', proposal:'待核验方案', financials:'经营账单',
 commerce:'逐 SKU 账单', campaign:'活动参数', replenishment:'库存明细', traffic:'推广数据',
 serviceQuestion:'客户问题', observations:'前序交付物', knowledgeRecall:'知识库正文', references:'参考资料与图片链接'
};

// The server owns readiness. A previous revision's successful test is never presented as callable.
export function connectorStatus(row) {
 if (!row.enabled) return {label:'未启用',kind:'muted'};
 if (row.lastTest?.status==='failed' && row.lastTest.revision===row.revision) return {label:'检测失败',kind:'error'};
 if (row.lastTest?.status==='succeeded' && row.lastTest.revision===row.revision) {
  if (!(row.tools||[]).some(tool=>tool.enabled&&tool.readOnly===true&&!tool.blockedReason)) return {label:'未启用工具',kind:'muted'};
  if (row.ready) return {label:'可调用',kind:'success'};
 }
 return {label:'待测试',kind:'pending'};
}

export function filterConnectors(rows,query='',transport='all') {
 const search=query.trim().toLocaleLowerCase();
 return rows.filter(row=>(transport==='all'||row.transport===transport)&&[
  row.name,row.description,...(row.tools||[]).flatMap(tool=>[tool.name,tool.description,tool.id])
 ].join(' ').toLocaleLowerCase().includes(search));
}

function configuration(row) {
 const mcp=row.transport==='mcp',search=row.origin==='search';
 return {
  name:String(row.name||'').trim(),description:String(row.description||'').trim(),transport:row.transport,
  provider:row.provider,endpoint:String(row.endpoint||'').trim(),secretEnv:row.auth==='none'?'':String(row.secretEnv||'').trim(),
  timeoutMs:Number(row.timeoutMs)||30000,enabled:!!row.enabled,readOnly:mcp||search?true:!!row.readOnly,
  ...(!mcp&&!search?{inputFields:[...(row.inputFields||[])].sort(),outputKey:row.outputKey||'result'}:{}),
  ...(search?{toolName:row.toolName||'web_search',queryField:row.queryField||'query',readOnlyConfirmed:!!row.readOnlyConfirmed}:{})
 };
}

export function createConnectorsUI({state,api,esc,toast=()=>{},refresh=async()=>{},render=()=>{},currentWorkspace=()=>globalThis.sessionStorage?.getItem('workspaceId')||'default'}) {
 const $=selector=>document.querySelector(selector);
 const paths={plus:'M12 5v14M5 12h14',close:'M6 6l12 12M18 6 6 18',search:'M10 3a7 7 0 1 0 .01 0M15 15l6 6',arrow:'m9 5 7 7-7 7',mcp:'M10 13a4 4 0 0 0 6 0l4-4a4 4 0 0 0-6-6l-2 2M14 11a4 4 0 0 0-6 0l-4 4a4 4 0 0 0 6 6l2-2',http:'m7 6-5 6 5 6m10-12 5 6-5 6M14 3l-4 18',tools:'m12 3 2.2 6.8 6.8 2.2-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2L12 3z',info:'M12 3a9 9 0 1 0 .01 0M12 11v6M12 7h.01'};
 const icon=name=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]||paths.tools}"/></svg>`;
 const button=(action,text,cls='secondary',attributes='')=>`<button type="button" class="${cls}" data-connector-action="${action}" ${attributes}>${text}</button>`;
 const rows=()=>Array.isArray(state.connectors)?state.connectors:state.connectors?.connectors||[];
 let query='',filter='all',draft=null,original=null,tab='config',feedback=null,error='',busy=false,conflict=false,epoch=0,editorWorkspace='',originFocus=null,mounted=false;
 let testInput='',testQuery='连接测试',testInputError='',initialConfig=null,paused=false;
 const changeTools=row=>(row.tools||[]).map(t=>({name:t.name,enabled:!!t.enabled}));
 const dirtyConfig=()=>!original||JSON.stringify(configuration(draft))!==JSON.stringify(configuration(original));
 const dirtyTools=()=>original?.origin==='connector'&&JSON.stringify(changeTools(draft))!==JSON.stringify(changeTools(original));
 const dirty=()=>draft&&(original?dirtyConfig()||dirtyTools():JSON.stringify(configuration(draft))!==initialConfig);
 const status=row=>{const s=connectorStatus(row);return `<span class="connector-status ${s.kind}"><i aria-hidden="true"></i>${s.label}</span>`;};
 const date=value=>{const d=new Date(value);return value&&!Number.isNaN(d.valueOf())?d.toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}):'尚未检测';};
 function listRows() {
  return filterConnectors(rows(),query,filter).map(row=>`<tr>
   <td>${button('edit',`<span class="connector-method-icon">${icon(row.transport==='mcp'?'mcp':'http')}</span><span class="connector-record-copy"><strong>${esc(row.name)}</strong><small>${esc(row.description||row.endpoint||'尚未配置服务地址')}</small></span>`,'connector-record',`data-connector-id="${esc(row.id)}"`)}</td>
   <td><span class="connector-protocol">${row.transport==='mcp'?'MCP':'HTTP API'}</span></td>
   <td>${button('tools',`${(row.tools||[]).filter(t=>t.enabled&&!t.blockedReason).length} 个工具 ${icon('arrow')}`,'connector-link',`data-connector-id="${esc(row.id)}"`)}</td>
   <td>${status(row)}</td><td class="connector-time">${esc(date(row.lastTest?.at||row.lastTest?.testedAt))}</td>
   <td>${button('edit','配置','connector-link',`data-connector-id="${esc(row.id)}"`)}</td>
  </tr>`).join('')||`<tr><td colspan="6" class="connector-empty">${rows().length?'没有匹配的连接器，请调整名称或接入方式。':'还没有连接器。添加 MCP 服务或 HTTP API 后，总控可按需调用。'}</td></tr>`;
 }
 function page() {
  mount();
  if(draft&&editorWorkspace!==currentWorkspace()){
   paused=false;closeEditor(true);clearDraft();
  }
  if(paused)queueMicrotask(()=>{
   if(!paused||state.view!=='ai-config'||state.configTab!=='connectors')return;
   paused=false;
   if(!draft||(!dirty()&&!busy&&!error)){clearDraft();return;}
   originFocus=$('[data-connector-action="add"]');renderEditor();$('#connector-editor').showModal();
  });
  return `<section class="panel connector-panel" aria-label="连接器目录">
   <div class="connector-lead"><div><h2>连接器</h2><p>接入外部工具，供总控与数字员工按需调用。</p></div>${button('add',`${icon('plus')}添加连接器`,'primary')}</div>
   <div class="connector-toolbar"><label class="connector-search">${icon('search')}<input id="connector-search" type="search" aria-label="搜索连接器或工具" placeholder="搜索连接器或工具" value="${esc(query)}"></label><select id="connector-filter" aria-label="筛选接入方式"><option value="all"${filter==='all'?' selected':''}>全部方式</option><option value="mcp"${filter==='mcp'?' selected':''}>MCP</option><option value="http"${filter==='http'?' selected':''}>HTTP API</option></select><span class="connector-total" aria-live="polite">共 ${filterConnectors(rows(),query,filter).length} 个连接器</span></div>
   ${state.connectors==null?'<p class="connector-empty" role="status">正在读取连接器配置…</p>':`<div class="connector-scroll"><table class="connector-table"><thead><tr><th scope="col">连接名称</th><th scope="col">接入方式</th><th scope="col">工具</th><th scope="col">状态</th><th scope="col">最近检测</th><th scope="col">操作</th></tr></thead><tbody id="connector-rows">${listRows()}</tbody></table></div>`}
   <footer class="connector-list-footer"><span>${icon('tools')}连接通过测试并启用工具后，总控可根据任务需要自动调用。</span><span><a href="#ai-config/stores">店铺授权</a> · <a href="#ai-config/market">浏览器工具</a></span></footer>
  </section>`;
 }
 function updateList() {
  const target=$('#connector-rows');if(target)target.innerHTML=listRows();
  const total=$('.connector-total');if(total)total.textContent=`共 ${filterConnectors(rows(),query,filter).length} 个连接器`;
 }
 function mount() {
  if(mounted)return;mounted=true;
  if(!$('#connector-add-dialog'))document.body.insertAdjacentHTML('beforeend',`<dialog id="connector-add-dialog" class="connector-add-dialog" aria-labelledby="connector-add-title"></dialog><dialog id="connector-editor" class="connector-editor" aria-labelledby="connector-editor-title"></dialog>`);
  $('#connector-add-dialog').addEventListener('close',()=>{if(!$('#connector-editor').open&&originFocus?.isConnected)originFocus.focus();});
  $('#connector-editor').addEventListener('cancel',event=>{event.preventDefault();closeEditor();});
  $('#connector-editor').addEventListener('close',()=>{
   if(paused||$('#connector-editor').open)return;
   clearDraft();if(originFocus?.isConnected)originFocus.focus();
  });
  globalThis.addEventListener?.('hashchange',()=>{
   if(state.view==='ai-config'&&state.configTab==='connectors')return;
   if($('#connector-add-dialog').open)$('#connector-add-dialog').close();
   if(!$('#connector-editor').open)return;
   paused=!!draft&&(dirty()||busy);
   $('#connector-editor').close();
  });
 }
 function clearDraft(){draft=null;original=null;initialConfig=null;busy=false;epoch++;}
 function addDialog() {
  mount();originFocus=document.activeElement;
  $('#connector-add-dialog').innerHTML=`<div class="connector-dialog-heading"><h2 id="connector-add-title">添加连接器</h2>${button('close-add',icon('close'),'connector-icon-button','aria-label="关闭添加连接器"')}</div><div class="connector-add-body"><p>选择服务的接入方式。</p>${[['mcp','MCP 服务','连接 MCP Server，读取并选择它提供的工具。'],['http','HTTP API','连接已有接口或外部工作流，支持 Dify 等服务。']].map(([kind,name,description])=>button('new',`<span class="connector-method-icon">${icon(kind)}</span><span class="connector-method-copy"><strong>${name}</strong><small>${description}</small></span>${icon('arrow')}`,'connector-method-choice',`data-connector-kind="${kind}"`)).join('')}<p class="connector-footnote">网页搜索、商品查询等用途，在接入后的工具列表中查看。</p></div>`;
  $('#connector-add-dialog').showModal();
 }
 function start(row,view='config',transport='mcp') {
  mount();epoch++;editorWorkspace=currentWorkspace();originFocus=document.activeElement;
  original=row?structuredClone(row):null;
  draft=row?structuredClone(row):{name:'',description:'',transport,provider:transport,endpoint:'',secretEnv:'',timeoutMs:30000,enabled:true,readOnly:false,inputFields:['goal','facts'],outputKey:'result',tools:[]};
  draft.auth=!row||draft.secretEnv||draft.transport==='http'?'bearer':'none';
  initialConfig=row?null:JSON.stringify(configuration(draft));
  tab=view;feedback=null;error='';conflict=false;busy=false;testInput='';testQuery='连接测试';testInputError='';
  renderEditor();if(!$('#connector-editor').open)$('#connector-editor').showModal();
 }
 function closeEditor(force=false) {
  if(busy&&!force)return;
  if(!force&&dirty()) {error='还有未保存的修改。请保存后关闭，或放弃修改。';renderEditor();return;}
  $('#connector-editor')?.close();
 }
 const field=(label,control,hint='')=>`<label class="connector-field"><span>${label}</span>${control}${hint?`<small>${hint}</small>`:''}</label>`;
 const input=(key,placeholder='',extra='')=>`<input name="${key}" data-connector-field="${key}" value="${esc(draft[key]??'')}" placeholder="${esc(placeholder)}" ${extra}>`;
 const select=(key,options)=>`<select name="${key}" aria-label="${key==='provider'?'接入模板':key==='auth'?'认证方式':esc(key)}" data-connector-field="${key}">${options.map(([v,label])=>`<option value="${v}"${draft[key]===v?' selected':''}>${label}</option>`).join('')}</select>`;
 function configForm() {
  const mcp=draft.transport==='mcp',search=draft.origin==='search';
  const purpose=field(mcp?'连接用途（选填）':'工具用途',`<textarea name="description" data-connector-field="description" rows="3" maxlength="1000" ${mcp?'':'required'} placeholder="说明何时调用、需要哪些输入、返回什么结果">${esc(draft.description||'')}</textarea>`);
  return `<div class="connector-form">
   ${field('连接名称',input('name',mcp?'例如：团队搜索服务':'例如：报价核验接口','required maxlength="80" autocomplete="off"'))}
   ${!mcp?field('接入模板',select('provider',search?[['tavily','Tavily 搜索（已有连接）'],['mcp','远程 MCP 搜索']]:[['http','通用 HTTP'],['dify','Dify 工作流']])):search?field('接入模板',select('provider',[['mcp','远程 MCP 搜索'],['tavily','Tavily 搜索（已有连接）']])):''}
   ${field(mcp?'MCP 服务地址':'接口地址',input('endpoint',mcp?'https://服务地址/mcp':draft.provider==='dify'?'https://服务地址/v1/workflows/run':'https://服务地址/api',`type="url" required maxlength="2000" autocomplete="off"${search&&draft.provider==='tavily'?' readonly':''}`),mcp?'填写远程 MCP 服务地址，连接后读取它提供的工具。':search&&draft.provider==='tavily'?'Tavily 使用固定的官方搜索地址。':'接入已有服务，将接口描述为总控可调用的工具。')}
   <div class="connector-field-grid">${field('认证方式',select('auth',mcp?[['bearer','Bearer Token'],['none','无需认证']]:[['bearer','Bearer Token']]))}${draft.auth==='bearer'?field('凭证变量名',input('secretEnv',search?'SEARCH_SECRET_PRIMARY':mcp?'CONNECTOR_SECRET_PRIMARY':'EXTERNAL_SECRET_PRIMARY','required maxlength="100" autocomplete="off"')):''}</div>
   ${draft.auth==='bearer'?`<p class="connector-help">${original?.secretEnv&&draft.secretEnv===original.secretEnv?(original.credentialConfigured?'服务器已配置该凭证。':'服务器尚未配置该凭证。'):'凭证保存在服务器，此处只引用变量名称。'}</p>`:''}
   ${mcp?'':purpose}
   <details class="connector-advanced"><summary>${mcp?'高级设置':'请求与返回设置'}</summary><div class="connector-form">
    ${mcp?purpose:''}
    ${field('超时时间（秒）',`<input name="timeoutSeconds" data-connector-field="timeoutSeconds" type="number" min="1" max="120" value="${Number(draft.timeoutMs)/1000}" required>`)}
    ${search?`${mcp?field('搜索工具名称',input('toolName','web_search'))+field('关键词参数名称',input('queryField','query')):''}<label class="connector-check"><input type="checkbox" data-connector-field="readOnlyConfirmed"${draft.readOnlyConfirmed?' checked':''}>已核验搜索接口只读，不执行外部业务操作</label>`:mcp?'<p class="connector-help">远程传输使用 Streamable HTTP。本地 stdio 服务需部署远程网关。测试后可以选择服务声明的只读工具。</p>':`<p class="connector-help">请求方式：POST · JSON</p><fieldset class="connector-input-fields"><legend>允许发送的任务数据</legend>${Object.entries(fallbackFields).map(([key,label])=>`<label class="connector-check"><input type="checkbox" data-connector-input="${key}"${(draft.inputFields||[]).includes(key)?' checked':''}>${label}</label>`).join('')}</fieldset>${draft.provider==='dify'?field('Dify 结果字段名',input('outputKey','result','maxlength="100"')):''}<p class="connector-help">${draft.provider==='dify'?'Dify 开始节点接收 inputs.context 字符串，结束节点在上述字段返回结构化结果。':'通用接口接收 { input, meta }；返回 status、summary、missing 与 artifacts 等结构化字段。'}连接测试会核验响应协议。</p>`}
   </div></details>
   ${!mcp&&!search?`<label class="connector-check connector-readonly-check"><input type="checkbox" data-connector-field="readOnly"${draft.readOnly?' checked':''}>我已核验该接口只读，不发布商品、不退款、不采购、不发送消息。</label>`:''}
  </div>`;
 }
 function toolView() {
  const tools=draft.tools||[];
  return `<div class="connector-tool-heading"><h3>${draft.transport==='mcp'?'服务提供的工具':'接口提供的工具'}</h3><span>${tools.filter(t=>t.enabled&&!t.blockedReason).length} / ${tools.length} 已选择</span></div>
   ${!tools.length?'<p class="connector-empty">先保存并测试连接，再查看服务提供的工具。</p>':''}
   <div class="connector-tools">${tools.map((tool,index)=>`<article class="connector-tool"><div class="connector-tool-line"><input type="checkbox" data-connector-tool="${index}" aria-label="启用 ${esc(tool.name)}"${tool.enabled?' checked':''}${tool.blockedReason||tool.readOnly!==true?' disabled':''}><div class="connector-tool-copy"><strong>${esc(tool.name)}</strong>${tool.id&&tool.id!==tool.name?`<small>${esc(tool.id)}</small>`:''}<p>${esc(tool.description||'服务未提供用途说明')}</p>${tool.blockedReason||tool.readOnly!==true?`<p class="connector-tool-blocker">${esc(tool.blockedReason||'工具未明确声明只读，当前不可自动调度。')}</p>`:''}</div><span class="connector-protocol">${tool.readOnly&&!tool.blockedReason?'只读':'不可启用'}</span></div><details class="connector-tool-schema"><summary>输入与输出</summary><p>输入参数</p><pre>${esc(JSON.stringify(tool.inputSchema||{},null,2))}</pre>${tool.outputSchema?`<p>输出结构</p><pre>${esc(JSON.stringify(tool.outputSchema,null,2))}</pre>`:'<p>服务未声明输出结构，以实际调用结果为准。</p>'}</details></article>`).join('')}</div>
   <p class="connector-help">总控会结合工具用途与参数按需调用。${draft.origin&&draft.origin!=='connector'?'此连接只提供一个工具，工具开关与总控调度开关保持一致。':''}修改工具选择后，需要保存并重新测试。</p>`;
 }
 function testForm() {
  if(draft.transport==='mcp'&&draft.origin!=='search')return '';
  return `<details class="connector-advanced"${testInputError?' open':''}><summary>连接测试数据</summary>${draft.origin==='search'?field('测试关键词',`<input data-connector-test-query value="${esc(testQuery)}" maxlength="200">`):field('测试输入（JSON 对象）',`<textarea class="connector-json" data-connector-test-input rows="5" spellcheck="false" placeholder='{"goal":"核验接口是否返回约定的结构化结果"}'>${esc(testInput)}</textarea>`,'留空仅检测响应协议；验证业务能力时请提供可核验的实际数据。')}${testInputError?`<p class="connector-error">${esc(testInputError)}</p>`:''}</details>`;
 }
 function renderEditor() {
  if(!draft||paused)return;
  const previousScroll=$('#connector-editor .connector-editor-body')?.scrollTop||0;
  const active=document.activeElement,selectField=active?.closest?.('.select-control')?.querySelector('select')?.dataset.connectorField;
  const focusField=selectField||active?.dataset?.connectorField,focusAction=active?.dataset?.connectorAction;
  const isDirty=dirty(),passed=original?.lastTest?.status==='succeeded'&&original.lastTest.revision===original.revision;
  const title=original?'连接器配置':`添加 ${draft.transport==='mcp'?'MCP 服务':'HTTP API'}`;
  const currentTest=!isDirty&&original?.lastTest?.revision===original?.revision?original?.lastTest:null;
  const message=error||feedback?.message||currentTest?.message||'';
  const feedbackKind=error||currentTest?.status==='failed'?'error':feedback?.kind||(currentTest?.status==='succeeded'?'success':'');
  $('#connector-editor').innerHTML=`<div class="connector-dialog-heading"><h2 id="connector-editor-title">${title}</h2>${button('close',icon('close'),'connector-icon-button',`aria-label="关闭连接器配置"${busy?' disabled':''}`)}</div>
   <form id="connector-form" novalidate><fieldset class="connector-editor-fields"${busy?' disabled':''}>
    <div class="connector-editor-body"><div class="connector-identity"><span class="connector-method-icon">${icon(draft.transport==='mcp'?'mcp':'http')}</span><div><h3>${esc(draft.name||(draft.transport==='mcp'?'MCP 服务':'HTTP API'))}</h3><p>${draft.transport==='mcp'?'MCP':'HTTP API'} · ${original?'工作空间连接':'新增连接'}${original?` · v${original.revision}`:''}</p></div></div>
    <nav class="connector-tabs" aria-label="连接器设置">${button('config-tab','连接配置',tab==='config'?'active':'',`aria-pressed="${tab==='config'}"`)}${button('tools-tab',`可用工具${draft.tools?.length?' · '+draft.tools.length:''}`,tab==='tools'?'active':'',`aria-pressed="${tab==='tools'}"`)}</nav>
    <div class="connector-feedback${feedbackKind?' '+feedbackKind:''}" role="${error?'alert':'status'}"${message?'':' hidden'}>${esc(message)}${conflict?button('reload','重新读取最新配置','connector-link'):''}</div>
    ${tab==='config'?configForm():toolView()}${testForm()}
    ${draft.blockers?.length?`<details class="connector-advanced"><summary>当前调用条件</summary><ul class="connector-blockers">${draft.blockers.map(b=>`<li>${esc(typeof b==='string'?b:b.message||b.code)}</li>`).join('')}</ul></details>`:''}
    <div class="connector-call-policy"><div><strong>允许总控调度</strong><p>仅调用已启用且通过当前版本测试的工具。</p></div>${button('toggle-enabled','<span></span>','connector-switch'+(draft.enabled?' on':''),`role="switch" aria-label="允许总控调度" aria-checked="${!!draft.enabled}"`)}</div>
    </div><footer class="connector-editor-footer"><span class="connector-save-state" aria-live="polite">${busy?'正在处理，请稍候…':isDirty&&original?'修改后需保存并重新测试':passed?'当前配置已通过连接测试':'保存后需通过连接测试'}</span><div>${isDirty&&error?button('discard','放弃修改','text-button'):''}${button('test',busy?'处理中…':isDirty||!original?'保存并测试':'测试连接','secondary')}${button('save','保存','primary')}</div></footer>
   </fieldset></form>`;
  queueMicrotask(()=>{
   const body=$('#connector-editor .connector-editor-body');if(body)body.scrollTop=error?0:previousScroll;
   const target=focusField?$(`#connector-editor [data-connector-field="${focusField}"]`):focusAction?$(`#connector-editor [data-connector-action="${focusAction}"]`):null;
   const focusTarget=target?.tagName==='SELECT'?target.closest('.select-control')?.querySelector('.select-trigger'):target;
   if(focusTarget&&!focusTarget.disabled)focusTarget.focus({preventScroll:true});
  });
 }
 function markDirty() {
  feedback=null;error='';conflict=false;
  const label=$('.connector-save-state');if(label)label.textContent='修改后需保存并重新测试';
  const testButton=$('#connector-editor [data-connector-action="test"]');if(testButton)testButton.textContent='保存并测试';
  const result=$('#connector-editor .connector-feedback');if(result){result.textContent='';result.hidden=true;}
 }
 function validate() {
  const value=configuration(draft);
  if(!value.name)throw new Error('请填写连接名称。');
  try{const url=new URL(value.endpoint);if(url.protocol!=='https:'||url.username||url.password)throw new Error();}catch{throw new Error('请填写不含账号密码的完整 HTTPS 服务地址。');}
  if(draft.auth==='bearer'&&!value.secretEnv)throw new Error('请填写服务器凭证变量名。');
  const prefix=draft.origin==='search'?'SEARCH_SECRET_':draft.transport==='mcp'?'CONNECTOR_SECRET_':'EXTERNAL_SECRET_';
  if(value.secretEnv&&!new RegExp('^'+prefix+'[A-Z0-9_]+$').test(value.secretEnv))throw new Error(`凭证变量名须以 ${prefix} 开头，只填写变量名，不填写密钥。`);
  if(!Number.isFinite(Number(draft.timeoutMs))||Number(draft.timeoutMs)<1000||Number(draft.timeoutMs)>120000)throw new Error('超时时间应为 1–120 秒。');
  if(draft.transport==='http'&&!value.description)throw new Error('请填写工具用途，帮助总控判断何时调用。');
  if(draft.transport==='http'&&draft.origin!=='search'&&!value.readOnly)throw new Error('请先核验并确认该 HTTP 接口只读。');
  if(draft.origin==='search'&&!value.readOnlyConfirmed)throw new Error('请先核验并确认搜索接口只读。');
  return value;
 }
 const json=(method,value)=>({method,headers:{'Content-Type':'application/json'},body:JSON.stringify(value)});
 function storeRow(row) {
  const list=rows(),at=list.findIndex(item=>item.id===row.id);
  const next=at<0?[...list,row]:list.map((item,index)=>index===at?row:item);
  state.connectors=Array.isArray(state.connectors)?next:{...state.connectors,connectors:next};
 }
 function acceptRow(row) {
  if(!row?.id||!Number.isFinite(row.revision))throw new Error('服务端未返回有效的连接器配置，请刷新后检查。');
  storeRow(row);original=structuredClone(row);draft=structuredClone(row);draft.auth=draft.secretEnv?'bearer':draft.transport==='mcp'?'none':'bearer';
 }
 async function persist(stillCurrent) {
  const tools=changeTools(draft),toolsChanged=dirtyTools();
  if(dirtyConfig()) {
   const response=await api('connectors'+(original?'/'+encodeURIComponent(original.id):''),json(original?'PUT':'POST',{...validate(),revision:original?.revision}));
   if(!stillCurrent())return false;
   acceptRow(response.connector||response);
   if(toolsChanged)for(const tool of draft.tools||[]){const selected=tools.find(item=>item.name===tool.name);if(selected)tool.enabled=selected.enabled;}
  }
  if(toolsChanged&&draft.tools?.length) {
   const response=await api(`connectors/${encodeURIComponent(draft.id)}/tools`,json('PUT',{revision:original.revision,tools}));
   if(!stillCurrent())return false;
   acceptRow(response.connector||response);
  }
  return true;
 }
 async function save(test=false) {
  if(busy||!draft)return;
  const requestEpoch=epoch,workspace=editorWorkspace,stillCurrent=()=>requestEpoch===epoch&&workspace===currentWorkspace()&&!!draft;
  let parsed;
  try {
   validate();testInputError='';
   if(test&&testInput.trim()) {try{parsed=JSON.parse(testInput);if(!parsed||Array.isArray(parsed)||typeof parsed!=='object')throw new Error();}catch{testInputError='测试输入必须是有效的 JSON 对象。';throw new Error(testInputError);}}
   busy=true;error='';feedback=null;renderEditor();
   if(!await persist(stillCurrent)||!stillCurrent())return;
   if(test) {
    const response=await api(`connectors/${encodeURIComponent(draft.id)}/test`,json('POST',{revision:original.revision,...(parsed?{input:parsed}:{}),...(draft.origin==='search'?{query:testQuery.trim()||'连接测试'}:{})}));
    if(!stillCurrent())return;
    acceptRow(response.connector||response);
    const passed=original.lastTest?.status==='succeeded'&&original.lastTest.revision===original.revision;
    feedback={kind:passed?'success':'error',message:passed?`连接测试通过。${draft.ready?'当前启用的工具可供总控调度。':draft.tools?.some(t=>t.readOnly&&!t.blockedReason)?'请选择需要启用的工具，保存并重新测试后可供总控调用。':'该服务暂未提供可自动调度的只读工具。'}`:(original.lastTest?.message||'连接测试尚未通过，请检查配置。')};
    if(passed)tab='tools';
   }else feedback={message:'配置已保存。当前版本通过连接测试后才可调用。'};
   await refresh();if(!stillCurrent())return;render(true);updateList();
  } catch(err) {
   if(!stillCurrent())return;
   error=err.message||'连接器操作失败，请重试。';conflict=/版本|revision|conflict|409|已被.*修改|配置已变化|配置已更新/i.test(error);
   if(conflict)error+=' 你填写的内容已保留；重新读取将载入最新配置。';
   // A failed network/protocol test must never retain a green current-version status.
   if(test&&original&&!dirty()) {
    try{const response=await api('connectors');if(stillCurrent()){state.connectors=response;const current=rows().find(item=>item.id===original.id);if(current)acceptRow(current);updateList();}}catch{/* Keep the concrete operation failure visible. */}
   }
  } finally {if(stillCurrent()){busy=false;renderEditor();}}
 }
 document.addEventListener('click',async event=>{
  const target=event.target.closest('[data-connector-action]');if(!target||target.disabled)return;
  const action=target.dataset.connectorAction;
  if(busy&&!['close-add'].includes(action))return;
  if(action==='add')return addDialog();
  if(action==='close-add')return $('#connector-add-dialog').close();
  if(action==='new'){const trigger=originFocus;start(null,'config',target.dataset.connectorKind);originFocus=trigger;$('#connector-add-dialog').close();return;}
  if(action==='edit'||action==='tools'){const row=rows().find(item=>item.id===target.dataset.connectorId);if(row)start(row,action==='tools'?'tools':'config');return;}
  if(!draft)return;
  if(action==='close')return closeEditor();
  if(action==='discard')return closeEditor(true);
  if(action==='save'||action==='test')return save(action==='test');
  if(action==='reload') {
   try{const requestEpoch=epoch,response=await api('connectors');if(requestEpoch!==epoch||editorWorkspace!==currentWorkspace())return;state.connectors=response;const row=rows().find(item=>item.id===original?.id);if(!row)throw new Error('该连接器已不存在，请关闭后刷新目录。');acceptRow(row);error='';conflict=false;feedback={message:'已读取最新配置。'};renderEditor();updateList();}catch(err){toast(err.message);}return;
  }
  if(action==='config-tab'||action==='tools-tab'){tab=action==='config-tab'?'config':'tools';renderEditor();return;}
  if(action==='toggle-enabled'){draft.enabled=!draft.enabled;if(draft.origin&&draft.origin!=='connector')for(const tool of draft.tools||[])tool.enabled=draft.enabled;markDirty();renderEditor();}
 });
 document.addEventListener('input',event=>{
  const target=event.target;
  if(target.id==='connector-search'){query=target.value;updateList();return;}
  if(target.hasAttribute('data-connector-test-input')){testInput=target.value;return;}
  if(target.hasAttribute('data-connector-test-query')){testQuery=target.value;return;}
  if(!draft||busy)return;
  const key=target.dataset.connectorField;
  if(!key||target.tagName==='SELECT'||target.type==='checkbox')return;
  if(key==='timeoutSeconds')draft.timeoutMs=Number(target.value)*1000;else draft[key]=target.value;
  markDirty();
 });
 document.addEventListener('change',event=>{
  const target=event.target;
  if(target.id==='connector-filter'){filter=target.value;updateList();return;}
  if(!draft||busy)return;
  const key=target.dataset.connectorField;
  if(key){if(target.type==='checkbox')draft[key]=target.checked;else if(target.tagName==='SELECT')draft[key]=target.value;else return;markDirty();if(key==='provider'&&draft.origin==='search'){draft.transport=draft.provider==='mcp'?'mcp':'http';if(draft.transport==='http'){draft.auth='bearer';draft.endpoint='https://api.tavily.com/search';}}if(['auth','provider'].includes(key))renderEditor();}
  if(target.dataset.connectorTool!==undefined){const tool=draft.tools[Number(target.dataset.connectorTool)];if(tool&&!tool.blockedReason&&tool.readOnly===true){tool.enabled=target.checked;if(draft.origin&&draft.origin!=='connector')draft.enabled=target.checked;markDirty();if(draft.origin&&draft.origin!=='connector')renderEditor();else{const count=$('.connector-tool-heading span');if(count)count.textContent=`${draft.tools.filter(t=>t.enabled&&!t.blockedReason).length} / ${draft.tools.length} 已选择`;}}}
  if(target.dataset.connectorInput){draft.inputFields=target.checked?[...new Set([...(draft.inputFields||[]),target.dataset.connectorInput])]:(draft.inputFields||[]).filter(key=>key!==target.dataset.connectorInput);markDirty();}
 });
 document.addEventListener('submit',event=>{if(event.target.id==='connector-form'){event.preventDefault();save(false);}});
 return {page,mount};
}
