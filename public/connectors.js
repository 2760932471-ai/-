import {cdpFieldLabels,cdpOperatorLabels} from './cdp-conditions.js';

const transportLabels={mcp:'MCP',http:'HTTP API',browser:'浏览器'};
const website=row=>row?.transport==='browser'&&row.scope==='website.read';
const resultSelectors=[
 ['previewButton','预览按钮','#preview-audience'],
 ['resultVersion','本次预览编号或完成时间','#preview-revision'],
 ['appliedRows','已生效的全部条件行','.applied-condition'],
 ['count','预览人数','#preview-count'],
 ['logic','条件组合（多条件时填写）','#condition-logic'],
 ['dataUpdatedAt','数据更新时间（选填）','#data-updated-at']
];

const fallbackFields = {
 goal:'任务目标', assignment:'本步分工', conversation:'任务对话', conversationContext:'固定背景与筛选规则',
 question:'本次问题', scope:'业务范围', facts:'业务资料', proposal:'待核验方案', financials:'经营账单',
 commerce:'逐 SKU 账单', campaign:'活动参数', replenishment:'库存明细', traffic:'推广数据',
 serviceQuestion:'客户问题', observations:'前序交付物', knowledgeRecall:'知识库正文', references:'参考资料与图片链接'
};

// The server owns readiness. A previous revision's successful test is never presented as callable.
export function connectorStatus(row) {
 if (!row.enabled) return {label:'未启用',kind:'muted'};
 if (website(row)) return row.ready?{label:'可调用',kind:'success'}:!row.executorId?{label:'待关联浏览器',kind:'pending'}:row.lastTest?.status==='failed'?{label:'检测失败',kind:'error'}:{label:'待检测',kind:'pending'};
 if (row.transport==='browser') return {label:'配置已启用',kind:'success'};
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
 if(website(row))return {name:String(row.name||'').trim(),description:String(row.description||'').trim(),endpoint:String(row.endpoint||'').trim(),provider:'browser',transport:'browser',scope:'website.read',enabled:!!row.enabled,executorId:row.executorId||''};
 if(row.transport==='browser')return {name:String(row.name||'').trim(),endpoint:String(row.endpoint||'').trim(),provider:'browser',transport:'browser',enabled:!!row.enabled,sessionRef:'paired-browser',scope:'audience.preview',mapping:row.mapping||{fields:[]}};
 const mcp=row.transport==='mcp',search=row.origin==='search';
 return {
  name:String(row.name||'').trim(),description:String(row.description||'').trim(),transport:row.transport,
  provider:row.provider,endpoint:String(row.endpoint||'').trim(),secretEnv:row.auth==='none'?'':String(row.secretEnv||'').trim(),
  timeoutMs:Number(row.timeoutMs)||30000,enabled:!!row.enabled,readOnly:mcp||search?true:!!row.readOnly,
  ...(!mcp&&!search?{inputFields:[...(row.inputFields||[])].sort(),outputKey:row.outputKey||'result'}:{}),
  ...(search?{toolName:row.toolName||'web_search',queryField:row.queryField||'query',readOnlyConfirmed:!!row.readOnlyConfirmed}:{})
 };
}

export function createConnectorsUI({searchConnection=()=>'',state,api,esc,toast=()=>{},refresh=async()=>{},render=()=>{},currentWorkspace=()=>globalThis.sessionStorage?.getItem('workspaceId')||'default'}) {
 const $=selector=>document.querySelector(selector);
 const paths={browser:'M3 4h18v16H3zM3 9h18',plus:'M12 5v14M5 12h14',close:'M6 6l12 12M18 6 6 18',search:'M10 3a7 7 0 1 0 .01 0M15 15l6 6',arrow:'m9 5 7 7-7 7',mcp:'M10 13a4 4 0 0 0 6 0l4-4a4 4 0 0 0-6-6l-2 2M14 11a4 4 0 0 0-6 0l-4 4a4 4 0 0 0 6 6l2-2',http:'m7 6-5 6 5 6m10-12 5 6-5 6M14 3l-4 18',tools:'m12 3 2.2 6.8 6.8 2.2-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2L12 3z',info:'M12 3a9 9 0 1 0 .01 0M12 11v6M12 7h.01'};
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
   <td>${button('edit',`<span class="connector-method-icon">${icon(row.transport)}</span><span class="connector-record-copy"><strong>${esc(row.name)}</strong><small>${esc(row.description||row.endpoint||'尚未配置服务地址')}</small></span>`,'connector-record',`data-connector-id="${esc(row.id)}"`)}</td>
   <td><span class="connector-protocol">${transportLabels[row.transport]}</span></td>
   <td>${website(row)?'网页观察与查询':row.transport==='browser'?'预览 CDP 人群':button('tools',`${(row.tools||[]).filter(t=>t.enabled&&!t.blockedReason).length} 个工具 ${icon('arrow')}`,'connector-link',`data-connector-id="${esc(row.id)}"`)}</td>
   <td>${status(row)}</td><td class="connector-time">${row.transport==='browser'&&!website(row)?'—':esc(date(row.lastTest?.at||row.lastTest?.testedAt))}</td>
   <td><div class="record-connector-actions">${button('edit','配置','connector-link',`data-connector-id="${esc(row.id)}"`)}${state.recordsUI?.remove('connectors',row)||''}</div></td>
  </tr>`).join('')||`<tr><td colspan="6" class="connector-empty">${rows().length?'没有匹配的连接器，请调整名称或接入方式。':'还没有添加其他连接器。'}</td></tr>`;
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
   <div class="connector-lead"><div><h2>连接器</h2><p>接入外部工具，供总控与数字员工按需调用。</p></div>${state.recordsUI?.bin()||''}${button('add',`${icon('plus')}添加连接器`,'primary')}</div>
   ${searchConnection()}
   <div class="connector-toolbar"><label class="connector-search">${icon('search')}<input id="connector-search" type="search" aria-label="搜索连接器或工具" placeholder="搜索连接器或工具" value="${esc(query)}"></label><select id="connector-filter" aria-label="筛选接入方式"><option value="all"${filter==='all'?' selected':''}>全部方式</option><option value="mcp"${filter==='mcp'?' selected':''}>MCP</option><option value="http"${filter==='http'?' selected':''}>HTTP API</option><option value="browser"${filter==='browser'?' selected':''}>浏览器</option></select><span class="connector-total" aria-live="polite">其他连接器 ${filterConnectors(rows(),query,filter).length} 个</span></div>
   ${state.connectors==null?'<p class="connector-empty" role="status">正在读取连接器配置…</p>':`<div class="connector-scroll"><table class="connector-table"><thead><tr><th scope="col">连接名称</th><th scope="col">接入方式</th><th scope="col">工具</th><th scope="col">状态</th><th scope="col">最近检测</th><th scope="col">操作</th></tr></thead><tbody id="connector-rows">${listRows()}</tbody></table></div>`}
   <footer class="connector-list-footer"><span>${icon('tools')}通过测试的工具和网站可供总控调用。浏览器任务使用网站关联的执行浏览器。</span><span><a href="#ai-config/stores">店铺授权</a> · <a href="#ai-config/market" data-market-method="browser">浏览器工具</a></span></footer>
  </section>`;
 }
 function updateList() {
  const target=$('#connector-rows');if(target)target.innerHTML=listRows();
  const total=$('.connector-total');if(total)total.textContent=`其他连接器 ${filterConnectors(rows(),query,filter).length} 个`;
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
  $('#connector-add-dialog').innerHTML=`<div class="connector-dialog-heading"><h2 id="connector-add-title">添加连接器</h2>${button('close-add',icon('close'),'connector-icon-button','aria-label="关闭添加连接器"')}</div><div class="connector-add-body"><p>选择服务的接入方式。</p>${[['mcp','MCP 服务','连接 MCP Server，读取并选择它提供的工具。'],['http','HTTP API','连接已有接口或外部工作流，支持 Dify 等服务。'],['browser','浏览器','关联专用浏览器，读取其他业务网站。达摩盘、生意参谋和边界 BI 已内置，可在连接器页直接登录。']].map(([kind,name,description])=>button('new',`<span class="connector-method-icon">${icon(kind)}</span><span class="connector-method-copy"><strong>${name}</strong><small>${description}</small></span>${icon('arrow')}`,'connector-method-choice',`data-connector-kind="${kind}"`)).join('')}<p class="connector-footnote">网页搜索、商品查询等用途，在接入后的工具列表中查看。</p></div>`;
  $('#connector-add-dialog').showModal();
 }
 function start(row,view='config',transport='mcp') {
  mount();epoch++;editorWorkspace=currentWorkspace();originFocus=document.activeElement;
  original=row?structuredClone(row):null;
  draft=row?structuredClone(row):{name:'',description:'',transport,provider:transport,endpoint:'',secretEnv:'',timeoutMs:30000,enabled:true,readOnly:false,inputFields:['goal','facts'],outputKey:'result',tools:[]};
  if(draft.transport==='browser'){
   if(!row){draft.scope='website.read';draft.executorId='';}
   if(!website(draft))draft.mapping??={fields:[]};
  }
  draft.auth=!row||draft.secretEnv||draft.transport==='http'?'bearer':'none';
  initialConfig=row?null:JSON.stringify(configuration(draft));
  tab=view;feedback=null;error='';conflict=false;busy=false;testInput='';testQuery=website(draft)?'':'连接测试';testInputError='';
  renderEditor();if(!$('#connector-editor').open)$('#connector-editor').showModal();
 }
 function closeEditor(force=false) {
  if(busy&&!force)return;
  if(!force&&dirty()) {error='还有未保存的修改。请保存后关闭，或放弃修改。';renderEditor();return;}
  $('#connector-editor')?.close();
 }
 const field=(label,control,hint='')=>`<label class="connector-field"><span>${label}</span>${control}${hint?`<small>${hint}</small>`:''}</label>`;
 const input=(key,placeholder='',extra='')=>`<input name="${key}" data-connector-field="${key}" value="${esc(draft[key]??'')}" placeholder="${esc(placeholder)}" ${extra}>`;
 const select=(key,options)=>`<select name="${key}" aria-label="${key==='provider'?'接入模板':key==='auth'?'认证方式':key==='executorId'?'执行浏览器':esc(key)}" data-connector-field="${key}">${options.map(([v,label])=>`<option value="${esc(v)}"${draft[key]===v?' selected':''}>${esc(label)}</option>`).join('')}</select>`;
 function tmallSite(){
  if(!website(draft))return '';
  try{return ({'https://detail.tmall.com':'detail','https://list.tmall.com':'list'})[new URL(draft.endpoint).origin]||'';}catch{return '';}
 }
 function browserForm(){
  if(website(draft)){
   const nodes=rows().filter(row=>row.transport==='mcp'&&['workbench_browser_snapshot','workbench_browser_action','workbench_browser_release'].every(name=>row.tools?.some(t=>t.name===name)));
   const options=[['','暂不关联，先保存网站'],...nodes.map(row=>[row.id,row.name+(row.ready?'':'（待启用或测试）')])];
   if(draft.executorId&&!nodes.some(row=>row.id===draft.executorId))options.push([draft.executorId,'原执行浏览器暂不可用，请重新选择']);
   const tmall=tmallSite();
   return `<div class="connector-form">
    ${!original?'<div class="connector-help">快速填写　'+button('tmall-detail','天猫商品评价','connector-link')+'　'+button('tmall-list','天猫搜索','connector-link')+'</div>':''}
    ${field('网站名称',input('name','例如：供应商库存中心','required maxlength="80"'))}
    ${field('网站入口',input('endpoint','https://网站地址/','type="url" required maxlength="2048" autocomplete="off"'),'填写实际打开的网页地址，保留 #/ 或 #!/ 后的页面路径。')}
    ${field('网站用途（选填）',`<textarea name="description" data-connector-field="description" rows="3" maxlength="1000" placeholder="例如：查看市场排行榜、类目趋势、商品表现。总控会结合用途选择网站。">${esc(draft.description||'')}</textarea>`)}
    ${field('执行浏览器',select('executorId',options),'选择能访问这个网站的浏览器，网站登录状态保留在它所在的电脑上。')}
    ${tmall?field(tmall==='detail'?'检测用商品链接（选填）':'检测用商品关键词（选填）','<input data-connector-test-query autocomplete="off" maxlength="2048" value="'+esc(testQuery)+'" placeholder="'+(tmall==='detail'?'https://detail.tmall.com/item.htm?id=…':'例如 花洒')+'">','仅在本次检测中使用。仅查指定链接可只接商品评价，按关键词找商品还需在同一个执行浏览器上接天猫搜索。'):''}
    <p class="connector-help">${nodes.length?'点击「打开并检测」后，所选执行浏览器会打开网站并读取页面。需要登录时，请在该浏览器完成登录，再重新检测。':'尚未接入执行浏览器。可以先保存网站；接入后回来关联。仅保存网址不会自动操作你当前的浏览器。'}</p>
    <p class="connector-help">总控根据任务安排调查，浏览器执行智能体观察页面并选择查询、筛选或翻页动作。可操作范围由执行浏览器已配置的控件决定。</p>
   </div>`;
  }
  const mapping=draft.mapping;
  const editor=$('#browser-page-mapping');
  const open=editor?editor.open:!original;
  const selector=(key,value,example,index)=>`<input data-mapping-key="${key}"${index===undefined?'':` data-mapping-index="${index}"`} value="${esc(value||'')}" maxlength="${key==='appliedText'?256:512}" placeholder="${esc(example)}" autocomplete="off" spellcheck="false">`;
  const choice=(key,index,value,options)=>`<select data-mapping-index="${index}" data-mapping-key="${key}">${Object.entries(options).map(([code,label])=>`<option value="${code}"${value===code?' selected':''}>${esc(label)}</option>`).join('')}</select>`;
  return `<div class="connector-form">
   ${field('连接名称',input('name','例如：会员 CDP','required maxlength="80"'))}
   ${field('人群预览页面',input('endpoint','https://cdp.example.cn/#/audiences/preview','type="url" required autocomplete="off"'),'支持 HTTPS 页面及 #/、#!/ 开头的静态路由，请保留原地址。授权范围仅限人群预览。')}
   <p class="connector-help">这是已有的人群预览配置。添加其他网站，请新建浏览器连接。</p>
   <p class="connector-help">打开已规划的 CDP 任务，在任务详情页通过浏览器扩展连接工作台。随后在同一窗口打开 CDP 页面，登录账号并通过扩展授权该页面。</p>
   <details class="connector-advanced" id="browser-page-mapping"${open?' open':''}><summary>页面映射设置</summary><div class="connector-form">
   <p class="connector-help">由熟悉 CDP 页面的人员填写 CSS 选择器。预览按钮应仅计算人数。预览编号或完成时间应在每次计算完成后更新。</p>
   <div class="connector-field-grid">${resultSelectors.map(([key,label,example])=>field(label,selector(key,mapping[key],example))).join('')}</div>
   <h3>圈选条件映射</h3>
   ${mapping.fields.map((row,index)=>{
    const attrs=`data-mapping-index="${index}"`;
    const values=row.valuesText??(row.values?JSON.stringify(row.values,null,2):'');
    return `<fieldset class="connector-page-rule"><legend>${esc(cdpFieldLabels[row.field]||'条件字段')}</legend><div class="connector-form">
    <div class="connector-field-grid">${field('条件字段',choice('field',index,row.field,cdpFieldLabels))}${field('运算符',choice('operator',index,row.operator||'eq',row.field==='spendAmount'?cdpOperatorLabels:{eq:'等于'}))}</div>
    ${field('默认输入控件',selector('input',row.input,'#member-tag',index),'每个选项都指定独立控件时可留空。')}
    ${field('实际生效的条件文字',selector('appliedText',row.appliedText,'会员标签等于{value}',index),'按结果区原文填写，用 {value} 代替本次取值。')}
    ${field('选项值映射（选填）',`<textarea class="connector-json" rows="3" autocapitalize="off" spellcheck="false" ${attrs} data-mapping-key="valuesText" placeholder='{"女性":{"control":"F","label":"女性"},"白领":{"control":"office","label":"白领","input":"#occupation"}}'>${esc(values)}</textarea>`,'control 填控件值，label 填生效条件里的文字。选项使用独立控件时，给它添加 input 选择器。')}
    ${button('remove-mapping','移除这条条件','connector-link',attrs)}</div></fieldset>`;
   }).join('')}
   ${button('add-mapping','添加条件映射','secondary')}
   </div></details></div>`;
 }
 function configForm() {
  if(draft.transport==='browser')return browserForm();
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
  if(draft.transport==='browser'||draft.transport==='mcp'&&draft.origin!=='search')return '';
  return `<details class="connector-advanced"${testInputError?' open':''}><summary>连接测试数据</summary>${draft.origin==='search'?field('测试关键词',`<input data-connector-test-query value="${esc(testQuery)}" maxlength="200">`):field('测试输入（JSON 对象）',`<textarea class="connector-json" data-connector-test-input rows="5" spellcheck="false" placeholder='{"goal":"核验接口是否返回约定的结构化结果"}'>${esc(testInput)}</textarea>`,'留空仅检测响应协议；验证业务能力时请提供可核验的实际数据。')}${testInputError?`<p class="connector-error">${esc(testInputError)}</p>`:''}</details>`;
 }
 function renderEditor() {
  if(!draft||paused)return;
  const previousScroll=$('#connector-editor .connector-editor-body')?.scrollTop||0;
  const active=document.activeElement,selectField=active?.closest?.('.select-control')?.querySelector('select')?.dataset.connectorField;
  const focusField=selectField||active?.dataset?.connectorField,focusAction=active?.dataset?.connectorAction;
  const isDirty=dirty(),passed=original?.lastTest?.status==='succeeded'&&original.lastTest.revision===original.revision;
  const browser=draft.transport==='browser',site=website(draft),method=transportLabels[draft.transport];
  const title=original?'连接器配置':`添加 ${draft.transport==='mcp'?'MCP 服务':method}`;
  const currentTest=!isDirty&&original?.lastTest?.revision===original?.revision?original?.lastTest:null;
  const message=error||feedback?.message||currentTest?.message||'';
  const feedbackKind=error||currentTest?.status==='failed'?'error':feedback?.kind||(currentTest?.status==='succeeded'?'success':'');
  $('#connector-editor').innerHTML=`<div class="connector-dialog-heading"><h2 id="connector-editor-title">${title}</h2>${button('close',icon('close'),'connector-icon-button',`aria-label="关闭连接器配置"${busy?' disabled':''}`)}</div>
   <form id="connector-form" novalidate><fieldset class="connector-editor-fields"${busy?' disabled':''}>
    <div class="connector-editor-body"><div class="connector-identity"><span class="connector-method-icon">${icon(draft.transport)}</span><div><h3>${esc(draft.name||method)}</h3><p>${method} · ${original?'工作空间连接':'新增连接'}${original?` · v${original.revision}`:''}</p></div></div>
    ${browser?'':`<nav class="connector-tabs" aria-label="连接器设置">${button('config-tab','连接配置',tab==='config'?'active':'',`aria-pressed="${tab==='config'}"`)}${button('tools-tab',`可用工具${draft.tools?.length?' · '+draft.tools.length:''}`,tab==='tools'?'active':'',`aria-pressed="${tab==='tools'}"`)}</nav>`}
    <div class="connector-feedback${feedbackKind?' '+feedbackKind:''}" role="${error?'alert':'status'}"${message?'':' hidden'}>${esc(message)}${conflict?button('reload','重新读取最新配置','connector-link'):''}</div>
    ${tab==='config'?configForm():toolView()}${testForm()}
    ${draft.blockers?.length?`<details class="connector-advanced"><summary>当前调用条件</summary><ul class="connector-blockers">${draft.blockers.map(b=>`<li>${esc(typeof b==='string'?b:b.message||b.code)}</li>`).join('')}</ul></details>`:''}
    <div class="connector-call-policy"><div><strong>允许总控调度</strong><p>${site?'关联执行浏览器并通过网站检测后，总控可根据任务调用。':browser?'启用后，人群预览任务可使用这个连接。':'仅调用已启用且通过当前版本测试的工具。'}</p></div>${button('toggle-enabled','<span></span>','connector-switch'+(draft.enabled?' on':''),`role="switch" aria-label="允许总控调度" aria-checked="${!!draft.enabled}"`)}</div>
    </div><footer class="connector-editor-footer"><span class="connector-save-state" aria-live="polite">${busy?'正在处理，请稍候…':site?(isDirty?'修改待保存':draft.ready?'网站已通过检测':'网站保存后需关联浏览器并检测'):browser?(isDirty?'修改待保存':'保存后在任务中预览人群'):isDirty&&original?'修改后需保存并重新测试':passed?'当前配置已通过连接测试':'保存后需通过连接测试'}</span><div>${isDirty&&error?button('discard','放弃修改','text-button'):''}${browser&&!site?'':button('test',busy?'处理中…':site?'打开并检测':isDirty||!original?'保存并测试':'测试连接','secondary',site&&!draft.executorId?'disabled':'')}${button('save','保存','primary')}</div></footer>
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
  const label=$('.connector-save-state');if(label)label.textContent=draft.transport==='browser'?'修改待保存':'修改后需保存并重新测试';
  const testButton=$('#connector-editor [data-connector-action="test"]');if(testButton)testButton.textContent=website(draft)?'打开并检测':'保存并测试';
  const result=$('#connector-editor .connector-feedback');if(result){result.textContent='';result.hidden=true;}
 }
 function validate() {
  const value=configuration(draft);
  if(!value.name)throw new Error('请填写连接名称。');
  if(draft.transport==='browser'){
   let url;
   const label=website(draft)?'网站入口':'CDP 页面地址';
   try{url=new URL(value.endpoint);}catch{throw new Error('请填写完整的'+label+'。');}
   const loopback=['localhost','127.0.0.1','[::1]'].includes(url.hostname);
   const staticRoute=!url.hash||/^#!?\/(?:[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*\/?)?$/.test(url.hash);
   if(url.protocol!=='https:'&&!(url.protocol==='http:'&&loopback))throw new Error('请输入 HTTPS 页面地址，本机测试页可使用 HTTP。');
   if(url.username||url.password||url.search)throw new Error(label+'不能包含账号、密码或查询参数。');
   if(!staticRoute)throw new Error('页面片段仅支持 #/ 或 #!/ 开头的静态路径，不能包含查询参数。');
   if(website(draft))return value;
   value.mapping=structuredClone(draft.mapping);
   if(!value.enabled&&!value.mapping.fields.length&&resultSelectors.every(([key])=>!value.mapping[key])){
    value.mapping=null;return value;
   }
   for(const row of value.mapping.fields){
    if(row.valuesText!==undefined){
     const raw=row.valuesText.trim();delete row.valuesText;delete row.values;
     if(raw){try{row.values=JSON.parse(raw);}catch{throw new Error((cdpFieldLabels[row.field]||'条件')+'的选项值映射需要填写 JSON 对象。');}}
    }
    if(!row.input?.trim()){
     const options=Object.values(row.values||{});
     if(!options.length||options.some(option=>typeof option?.input!=='string'||!option.input.trim())){
      throw new Error((cdpFieldLabels[row.field]||'条件')+'需要填写默认输入控件，或为每个选项指定 input。');
     }
     delete row.input;
    }
   }
   return value;
  }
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
  if(draft.transport==='browser'&&!website(draft))draft.mapping??={fields:[]};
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
    const response=await api(`connectors/${encodeURIComponent(draft.id)}/test`,json('POST',{revision:original.revision,...(parsed?{input:parsed}:{}),...(draft.origin==='search'?{query:testQuery.trim()||'连接测试'}:tmallSite()&&testQuery.trim()?{query:testQuery.trim()}:{})}));
    if(!stillCurrent())return;
    acceptRow(response.connector||response);
    const passed=original.lastTest?.status==='succeeded'&&original.lastTest.revision===original.revision;
    feedback={kind:passed?'success':'error',message:passed?`连接测试通过。${draft.ready?'当前启用的工具可供总控调度。':draft.tools?.some(t=>t.readOnly&&!t.blockedReason)?'请选择需要启用的工具，保存并重新测试后可供总控调用。':'该服务暂未提供可自动调度的只读工具。'}`:(original.lastTest?.message||'连接测试尚未通过，请检查配置。')};
    if(website(draft))feedback={kind:passed?'success':'error',message:original.lastTest?.message||'网站检测尚未完成。'};
    else if(passed)tab='tools';
   }else feedback={message:website(draft)?draft.ready?'网站配置已保存，可供总控调用。':'网站已保存。关联执行浏览器并通过检测后，总控才能操作网页。':draft.transport==='browser'?(draft.enabled?'配置已启用。在任务中使用已配对的浏览器预览人群。':'配置已停用。'):'配置已保存。当前版本通过连接测试后才可调用。'};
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
  if(website(draft)&&!original&&['tmall-detail','tmall-list'].includes(action)){
   const detail=action==='tmall-detail';
   Object.assign(draft,{name:detail?'天猫商品评价':'天猫搜索',endpoint:detail?'https://detail.tmall.com/':'https://list.tmall.com/',
    description:detail?'按任务指定的天猫商品链接读取可见使用评价、规格和日期。':'用本次任务指定的公开商品关键词寻找天猫商品链接。'});
   testQuery='';markDirty();renderEditor();return;
  }
  if(draft.transport==='browser'&&action==='add-mapping'){
   const used=new Set(draft.mapping.fields.map(field=>field.field));
   const next=Object.keys(cdpFieldLabels).find(key=>!used.has(key))||'tag';
   draft.mapping.fields.push({field:next,operator:'eq',input:'',appliedText:''});markDirty();renderEditor();return;
  }
  if(draft.transport==='browser'&&action==='remove-mapping'){
   draft.mapping.fields.splice(Number(target.dataset.mappingIndex),1);markDirty();renderEditor();return;
  }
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
  if(target.dataset.mappingKey&&target.tagName!=='SELECT'){
   const row=target.dataset.mappingIndex===undefined?draft.mapping:draft.mapping.fields[Number(target.dataset.mappingIndex)];
   row[target.dataset.mappingKey]=target.value;markDirty();return;
  }
  const key=target.dataset.connectorField;
  if(!key||target.tagName==='SELECT'||target.type==='checkbox')return;
  if(key==='timeoutSeconds')draft.timeoutMs=Number(target.value)*1000;else draft[key]=target.value;
  markDirty();
 });
 document.addEventListener('change',event=>{
  const target=event.target;
  if(target.id==='connector-filter'){filter=target.value;updateList();return;}
  if(!draft||busy)return;
  if(target.dataset.mappingKey&&target.tagName==='SELECT'){
   const row=draft.mapping.fields[Number(target.dataset.mappingIndex)];
   row[target.dataset.mappingKey]=target.value;
   if(target.dataset.mappingKey==='field'&&row.field!=='spendAmount')row.operator='eq';
   markDirty();renderEditor();return;
  }
  const key=target.dataset.connectorField;
  if(key){if(target.type==='checkbox')draft[key]=target.checked;else if(target.tagName==='SELECT')draft[key]=target.value;else return;markDirty();if(key==='provider'&&draft.origin==='search'){draft.transport=draft.provider==='mcp'?'mcp':'http';if(draft.transport==='http'){draft.auth='bearer';draft.endpoint='https://api.tavily.com/search';}}if(['auth','provider','executorId'].includes(key))renderEditor();}
  if(target.dataset.connectorTool!==undefined){const tool=draft.tools[Number(target.dataset.connectorTool)];if(tool&&!tool.blockedReason&&tool.readOnly===true){tool.enabled=target.checked;if(draft.origin&&draft.origin!=='connector')draft.enabled=target.checked;markDirty();if(draft.origin&&draft.origin!=='connector')renderEditor();else{const count=$('.connector-tool-heading span');if(count)count.textContent=`${draft.tools.filter(t=>t.enabled&&!t.blockedReason).length} / ${draft.tools.length} 已选择`;}}}
  if(target.dataset.connectorInput){draft.inputFields=target.checked?[...new Set([...(draft.inputFields||[]),target.dataset.connectorInput])]:(draft.inputFields||[]).filter(key=>key!==target.dataset.connectorInput);markDirty();}
 });
 document.addEventListener('submit',event=>{if(event.target.id==='connector-form'){event.preventDefault();save(false);}});
 return {page,mount};
}
