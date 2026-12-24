import {selectionOwnerId,selectionOwnerName} from './employee-categories.js';
import {createStockNotices} from './stock-notices.js';
import {createVoucherUI} from './vouchers.js';
import {createCloudBrowser} from './cloud-browser.js';
import {createStoreUI} from './store-operations.js';
export function createSetupUI({browserCards,state,api,esc,badge,toast,refresh,render,switchWorkspace,currentWorkspace}){
 const $=s=>document.querySelector(s),post=(route,input={},method='POST')=>api(route,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});
 const platforms={taobao:'淘宝 / 天猫',douyin:'抖店','1688':'1688',xianyu:'闲鱼',meituan:'美团',shopify:'Shopify',other:'其他平台'};
 const data=()=>state.integrations||{search:{revision:0,provider:'tavily',endpoint:'https://api.tavily.com/search',secretEnv:'SEARCH_SECRET_PRIMARY'},stores:[],history:[]};
 const storeUI=createStoreUI({state,api,esc,badge,toast,render});
 let editingStore=null,editingWorkspace=null;
 const results=r=>r?`<div class="search-results"><p class="field-hint">${esc(r.query)} · ${r.results.length} 条网页线索 · ${r.site?'限定 1688 站点':'网络搜索'} · 摘要未经商品核验</p>${r.results.map(x=>`<article class="panel"><a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.title)} ↗</a><p>${esc(x.snippet)}</p><small>${esc(x.url)}</small></article>`).join('')||'<p>没有匹配网页，请调整搜索词。</p>'}</div>`:'';
 function searchPage(){const c=data().search;return `<div class="section-title"><div><h2>搜索服务连接</h2><p class="field-hint">在这里配置工作空间的搜索服务。直接搜索或读取公开网页，可打开 <a href="#ai-config/skills">Skill</a>。</p></div>${badge(c.ready?'已测试，可自动调用':'待连接',c.ready)}</div><div class="note">搜索服务与模型分开配置。1688 站点搜索返回公开页面线索，不包含登录后采购数据，也不等于 1688 官方接口授权。密钥仅放在服务器，免安装预览不会联网搜索。</div><details class="setup-config" ${c.ready?'':'open'}><summary>搜索连接配置</summary><form id="search-config-form"><input type="hidden" name="revision" value="${c.revision}"><div class="data-fields"><label>服务类型<select name="provider"><option value="tavily" ${c.provider==='tavily'?'selected':''}>Tavily Web Search</option><option value="mcp" ${c.provider==='mcp'?'selected':''}>远程 MCP 搜索工具</option></select></label><label>密钥环境变量名称<input name="secretEnv" value="${esc(c.secretEnv||'')}" placeholder="SEARCH_SECRET_PRIMARY"></label></div><div class="search-mcp-fields" ${c.provider==='mcp'?'':'hidden'}><label>MCP HTTPS 地址<input name="endpoint" value="${esc(c.endpoint||'')}" placeholder="https://search.example.com/mcp"></label><div class="data-fields"><label>只读工具名称<input name="toolName" value="${esc(c.toolName||'web_search')}"></label><label>搜索词参数<select name="queryField"><option value="query">query</option><option value="q" ${c.queryField==='q'?'selected':''}>q</option></select></label></div><p class="field-hint">支持远程 Streamable HTTP（JSON / SSE），工具结果需包含 title、url、content / snippet。当前不启动本机 stdio MCP。</p></div><label class="confirm-check"><input name="enabled" type="checkbox" ${c.enabled?'checked':''}>启用，总控可在需要时自动查找</label><label class="confirm-check"><input name="readOnlyConfirmed" type="checkbox" required ${c.readOnlyConfirmed?'checked':''}>此连接仅用于只读搜索，不执行远程写入</label><p class="form-error" role="alert"></p><button class="primary">保存搜索连接</button><p class="field-hint">服务器需在 AGENT_ALLOWED_HOSTS 中授权服务域名。Tavily 使用 api.tavily.com；ChatGPT 订阅不会自动支付搜索服务用量。</p></form></details><form id="search-query-form" class="panel setup-query"><h3>测试与搜索</h3><div class="data-fields"><label>搜索内容<input name="query" required maxlength="600" placeholder="如：淋浴头 供应商"></label><label>范围<select name="site"><option value="">公开网络</option><option value="1688.com">1688 站点</option></select></label></div><p class="form-error" role="alert"></p><button class="primary" ${c.enabled?'':'disabled'}>${c.ready?'开始搜索':'测试连接并搜索'}</button></form>${results(data().history[0])}`;}
 function storesPage(){const manage=storeUI.view();if(manage)return manage;return `<div class="section-title"><div><h2>店铺连接</h2><p class="field-hint">接入你的店铺，读取商品，执行已有商品的上下架。</p></div>${state.recordsUI?.bin()||''}<button class="primary" data-store-new>＋ 添加店铺</button></div><div class="source-flow"><span>01 连接应用授权</span><span>02 核对店铺身份</span><span>03 读取并确认商品</span><span>04 提交与回查</span></div><div class="note">淘宝 / 天猫、抖店支持官方接口直连。应用凭证和已授权的 access token 放在服务器环境变量中；读权限检查通过后，每次上下架仍需人工确认，写权限由平台校验。</div>${state.recordsUI?.filter('搜索店铺名称、平台或编号')||''}<div class="employee-grid">${data().stores.map(s=>`<article class="panel"><div class="artifact-top"><h3>${esc(s.name)}</h3>${badge(!s.enabled?'已停用':s.connection?.status==='succeeded'?'店铺身份已核验':s.connection?.status==='failed'?'授权检查失败':s.connection?.status==='expired'?'授权已过期':'待授权',s.enabled&&s.connection?.status==='succeeded')}</div><p>${platforms[s.platform]} · ${esc(s.shopId||'未填写店铺 ID')}</p><a class="store-url" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">查看店铺 ↗</a><p class="field-hint">${s.driver==='official'?'官方接口直连 · '+(s.writesEnabled?'确认后可提交上下架':'仅读取商品'):'授权网关 · 按返回权限开放'}</p><p class="field-hint">${s.credentialConfigured?'服务器已配置凭证变量':'服务器凭证尚未配置；免安装预览不调用店铺'}</p><div class="action-buttons"><button class="secondary" data-store-edit="${s.id}">编辑连接</button>${state.recordsUI?.remove('integrations/stores',s)||''}<button class="text-button" data-store-test="${s.id}" ${s.enabled&&s.shopId&&(s.driver==='official'||s.endpoint)?'':'disabled'}>检查授权</button>${s.driver==='official'?`<button class="primary" data-store-manage="${s.id}">管理商品</button>`:''}</div></article>`).join('')||'<div class="panel empty-state"><h3>连接第一家店铺</h3><p>你已有应用和店铺授权，可以直接绑定服务器凭证。</p><p class="field-hint">只填店铺网址不会获得商品读写权限。</p></div>'}</div>`;}
 function mount(){if($('#workspace-dialog'))return;document.body.insertAdjacentHTML('beforeend',`<dialog id="workspace-dialog" aria-labelledby="workspace-title">
 <div class="dialog-head"><h2 id="workspace-title">工作空间</h2><button type="button" class="icon-btn" data-setup-close="workspace-dialog" aria-label="关闭">×</button></div>
 <div id="workspace-picker"><input id="workspace-search" type="search" placeholder="搜索空间" aria-label="搜索空间"><div id="workspace-list" aria-label="可用工作空间"></div><button type="button" class="primary" data-workspace-new>＋ 创建空间</button>${state.recordsUI?.bin('workspaces')||''}</div>
 <form id="workspace-form" hidden><label for="workspace-name-input">空间名称</label><input id="workspace-name-input" name="name" required maxlength="60" placeholder="例如，售后运营组">
 <label class="workspace-role"><input type="checkbox" name="bindSelection"><span>绑定${esc(selectionOwnerName)}<small id="workspace-binding-info"></small></span></label>
 <p class="form-error" role="alert"></p><button class="primary" id="workspace-save">创建空间</button></form>
 </dialog><dialog id="store-dialog" aria-labelledby="store-title"><form id="store-form"><div class="dialog-head"><h2 id="store-title">店铺连接</h2><button type="button" class="icon-btn" data-setup-close="store-dialog" aria-label="关闭">×</button></div><fieldset class="store-platforms"><legend>选择店铺平台</legend>${['taobao','douyin','1688','shopify','xianyu','meituan','other'].map(id=>[id,platforms[id]]).map(([id,n])=>`<label class="platform-card"><input type="radio" name="platform" value="${id}" ${id==='taobao'?'checked':''}><span><strong>${n}</strong><small>${['taobao','douyin'].includes(id)?'官方直连 · 商品上下架':'登记与网关身份检查'}</small></span></label>`).join('')}</fieldset><div class="data-fields"><label>店铺名称<input name="name" required maxlength="80" placeholder="例如：品牌旗舰店"></label><label>店铺 ID<input name="shopId" maxlength="120" required placeholder="开放平台返回的店铺 ID"></label></div><label>店铺公开地址<input name="url" type="url" required placeholder="https://你的店铺地址"></label><div class="note" id="shop-platform-hint"></div><fieldset class="store-drivers"><legend>连接方式</legend><label class="confirm-check"><input type="radio" name="driver" value="official" checked>官方接口直连</label><label class="confirm-check"><input type="radio" name="driver" value="gateway">已有服务商网关（仅读身份）</label></fieldset><div id="store-official-fields"><div class="note">将应用凭证与已授权的 access token 配置在服务器环境变量中。这里只填写变量名称，不填写密钥本身。</div><label>App Key / 应用 ID 变量<input name="appKeyEnv" placeholder="STORE_APP_KEY_PRIMARY"></label><label>App Secret 变量<input name="appSecretEnv" placeholder="STORE_APP_SECRET_PRIMARY"></label><label>店铺 Access Token 变量<input name="accessTokenEnv" placeholder="STORE_ACCESS_TOKEN_PRIMARY"></label><label class="confirm-check"><input type="checkbox" name="writesEnabled">允许人工确认后提交商品上下架</label><p class="field-hint" id="store-domain-hint"></p></div><div id="store-gateway-fields" hidden><label>授权网关地址<input name="endpoint" type="url" placeholder="https://gateway.example.com/shop"></label><label>服务器密钥变量<input name="secretEnv" placeholder="STORE_SECRET_PRIMARY"></label><p class="field-hint">网关需支持 connection_status 核对身份；发布新商品另需 listing.create 权限。</p><label class="confirm-check"><input type="checkbox" name="listingEnabled">允许确认后发布新商品</label></div><label class="confirm-check"><input type="checkbox" name="enabled" checked>启用此店铺</label><p class="form-error" role="alert"></p><div class="dialog-footer"><span>保存后检查授权，再进入商品管理</span><button class="primary">保存店铺</button></div></form></dialog>`);}
 function workspaceRows(){
  const id=currentWorkspace();
  const search=$('#workspace-search'),query=search.value.trim().toLowerCase();
  search.oninput=workspaceRows;
  $('#workspace-list').innerHTML=(state.workspaces||[]).filter(w=>w.name.toLowerCase().includes(query)).map(w=>{
   const here=w.id===id;
   return `<div class="workspace-row"><button type="button" class="workspace-choice" data-workspace-switch="${esc(w.id)}" ${here?'aria-current="true"':''}><span>${esc(w.name)}</span>${w.id==='sofia'?'<small>素材创作</small>':''}${w.employeeBindings?.includes(selectionOwnerId)?'<small>选品专属</small>':''}${here?'<small>当前空间</small>':''}</button><button type="button" class="text-button" data-workspace-rename="${esc(w.id)}" aria-label="设置 ${esc(w.name)}">设置</button>${state.recordsUI?.remove('workspaces',w)||''}</div>`;
  }).join('')||'<p class="field-hint">没有匹配的空间。</p>';
 }
 function showWorkspacePicker(){
  const dialog=$('#workspace-dialog');
  editingWorkspace=null;
  $('#workspace-search').value='';
  workspaceRows();
  $('#workspace-title').textContent='工作空间';
  $('#workspace-picker').hidden=false;
  $('#workspace-form').hidden=true;
  if(!dialog.open)dialog.showModal();
  ($('#workspace-list [aria-current]')||dialog.querySelector('[data-workspace-new]')).focus();
 }
 function showWorkspaceForm(workspace=null){
  editingWorkspace=workspace;
  const form=$('#workspace-form');
  form.reset();
  form.elements.name.value=workspace?.name||'';
  const box=form.elements.bindSelection;
  const bound=state.workspaces?.find(w=>w.employeeBindings?.includes(selectionOwnerId));
  box.disabled=!!bound&&workspace?.id!==bound.id;
  box.checked=!!bound&&workspace?.id===bound.id;
  $('#workspace-binding-info').textContent=box.disabled?'已绑定「'+bound.name+'」。如需调整，请先在原空间解除绑定。':
   '仅本空间可用。总控会按任务判断是否交办。分析技能和产品策划可在其他空间独立使用。';
  let touched=false;
  box.onchange=()=>{touched=true;};
  form.elements.name.oninput=()=>{if(!workspace&&!box.disabled&&!touched)box.checked=/^慕雅居(?:工作空间|工作台)?$/.test(form.elements.name.value.trim());};
  form.querySelector('.form-error').textContent='';
  $('#workspace-title').textContent=workspace?'空间设置':'创建空间';
  $('#workspace-save').textContent=workspace?'保存设置':'创建空间';
  $('#workspace-picker').hidden=true;
  form.hidden=false;
  form.elements.name.focus();
 }
 const stockNotices=createStockNotices({state,api,post,esc,toast,currentWorkspace,refresh});
 function update(){stockNotices.update();
  const studio=currentWorkspace()==='sofia'&&state.workspaces?.some(w=>w.id==='sofia');
  document.querySelectorAll('[data-sofia-studio]').forEach(button=>button.hidden=!studio);
  if(location.hash==='#studio-switch'&&state.workspaces?.length){
   history.replaceState(null,'','#overview/home');mount();showWorkspacePicker();
  }
  if($('#workspace-dialog')?.open&&!$('#workspace-picker').hidden&&document.activeElement?.id!=='workspace-search')workspaceRows();const w=state.workspaces?.find(w=>w.id===currentWorkspace());document.querySelectorAll('[data-workspace-name]').forEach(el=>el.textContent=w?.name||'我的工作空间');}
 function platformHint(){const f=$('#store-form'),p=f.elements.platform.value,official=['taobao','douyin'].includes(p);f.querySelector('[name=driver][value=official]').disabled=!official;if(!official)f.elements.driver.value='gateway';const direct=f.elements.driver.value==='official';$('#store-official-fields').hidden=!direct;$('#store-gateway-fields').hidden=direct;$('#store-domain-hint').textContent='服务器 AGENT_ALLOWED_HOSTS 与网络策略需允许：'+(p==='taobao'?'eco.taobao.com':'openapi-fxg.jinritemai.com');$('#shop-platform-hint').textContent=p==='taobao'?'淘宝 / 天猫：使用淘宝开放平台已授权的应用凭证。店铺 ID 须与平台回查身份一致。':p==='douyin'?'抖店：使用抖店开放平台已授权的应用凭证。需开通商品读取、上架与下架接口权限。':'使用已授权的服务商网关，跨平台铺货需在身份检查中取得 listing.create 权限。';}
 document.addEventListener('change',e=>{if(e.target.matches('#search-config-form [name=provider]'))$('.search-mcp-fields').hidden=e.target.value!=='mcp';if(e.target.matches('#store-form [name=platform], #store-form [name=driver]'))platformHint();});
 document.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;try{
  if(b.hasAttribute('data-sofia-studio')&&currentWorkspace()==='sofia'){location.assign('/sofia.html');return;}
  if(b.hasAttribute('data-workspaces')){mount();showWorkspacePicker();}
  if(b.dataset.setupClose)$('#'+b.dataset.setupClose).close();
  if(b.dataset.workspaceSwitch){if(b.dataset.workspaceSwitch===currentWorkspace())$('#workspace-dialog').close();else await switchWorkspace(b.dataset.workspaceSwitch);}
  if(b.dataset.workspaceRename){const workspace=state.workspaces.find(w=>w.id===b.dataset.workspaceRename);if(workspace)showWorkspaceForm(workspace);}
  if(b.hasAttribute('data-workspace-new'))showWorkspaceForm();
  if(b.hasAttribute('data-store-new')||b.dataset.storeEdit){mount();editingStore=data().stores.find(s=>s.id===b.dataset.storeEdit)||null;const f=$('#store-form');f.reset();f.querySelector('.form-error').textContent='';if(editingStore)f.elements.driver.value=editingStore.driver||'gateway';if(editingStore)for(const [k,v]of Object.entries(editingStore)){const el=f.elements[k];if(el){if(el.type==='checkbox')el.checked=v;else el.value=v;}}platformHint();$('#store-dialog').showModal();}
  if(b.dataset.storeTest){b.disabled=true;b.textContent='检查中…';try{await post('integrations/stores/'+b.dataset.storeTest+'/test');toast('店铺身份检查通过。商品写权限会在平台提交时校验');}finally{await refresh();render(true);}}
 }catch(err){toast(err.message);b.disabled=false;}});
 document.addEventListener('submit',async e=>{const f=e.target;if(!['workspace-form','store-form','search-config-form','search-query-form'].includes(f.id))return;e.preventDefault();const b=e.submitter,error=f.querySelector('.form-error'),v=Object.fromEntries(new FormData(f));b.disabled=true;error.textContent='';try{
  if(f.id==='workspace-form'){
   const editing=editingWorkspace;
   const input={name:v.name.trim(),revision:editing?.revision,employeeBindings:v.bindSelection?[selectionOwnerId]:[]};
   if(editing){
    await post('workspaces/'+editing.id,input,'PUT');
    await refresh();update();showWorkspacePicker();toast('工作空间设置已保存');
   }else{
    let created;
    try{created=await post('workspaces',input);}
    catch(err){
     if(err.status!==404)throw err;
     // A proxy can lose the response after a successful write. Never repeat the POST.
     const rows=await api('workspaces').catch(()=>null);
     if(!rows)throw new Error('创建请求返回 404，无法核对空间列表。请刷新工作台，检查服务和端口连接。');
     state.workspaces=rows;
     if(rows.some(w=>w.name===input.name)){
      showWorkspacePicker();toast('已有同名空间，请在空间设置核对岗位绑定。');return;
     }
     throw new Error('创建请求返回 404，列表中未找到该空间。'+(input.name==='慕雅居'&&v.bindSelection?'请停止原服务，更新 main 后执行 npm start -- --init-muyaju。':'请检查工作台服务和端口连接。'));
    }
    await switchWorkspace(created.id);return;
   }
  }
  if(f.id==='store-form'){await post('integrations/stores'+(editingStore?'/'+editingStore.id:''),{...v,revision:editingStore?.revision,enabled:v.enabled==='on',listingEnabled:v.listingEnabled==='on',writesEnabled:v.writesEnabled==='on'},editingStore?'PUT':'POST');$('#store-dialog').close();await refresh();render(true);toast('连接配置已保存，请检查授权后管理商品');}
  if(f.id==='search-config-form'){await post('integrations/search',{...v,revision:Number(v.revision),enabled:v.enabled==='on',readOnlyConfirmed:v.readOnlyConfirmed==='on'},'PUT');await refresh();render(true);toast('已保存，请用下方测试验证连接');}
  if(f.id==='search-query-form'){b.textContent='搜索中…';await post('integrations/search/'+(data().search.ready?'query':'test'),v);await refresh();render(true);}
 }catch(err){error.textContent=err.message;}finally{b.disabled=false;if(f.id==='search-query-form'&&b.isConnected)b.textContent=data().search.ready?'开始搜索':'测试连接并搜索';}});
 let selection=null,searchSeq=0;
 const listingStatus={draft:'待确认',submitting:'正在提交',unknown:'结果待核对，请查看店铺后台',published:'平台已返回发布回执'};
 const vouchers=createVoucherUI({api,post,esc,render,toast,state,currentWorkspace});
 const browser=createCloudBrowser({esc,render,currentWorkspace,post,refresh,serverBrowser:()=>state.agentBrowser});
 const requestedMethod=new URLSearchParams(location.search).get('method');
 let marketMethod=['api','vouchers'].includes(requestedMethod)?requestedMethod:'browser';
 document.addEventListener('click',e=>{const b=e.target.closest('[data-market-method]');if(b){marketMethod=b.dataset.marketMethod;render(true);}});
 function marketPage(){
  const choices=state.agentBrowser?[['browser','工作台浏览器'],['api','授权接口'],['vouchers','静态券库'],['legacy','本机扩展工具']]:
    [['browser','云电脑浏览器'],['api','授权接口'],['vouchers','静态券库']];
  const methods=`<div class="workforce-tabs" role="group" aria-label="平台连接方式">${choices.map(([id,name])=>`<button data-market-method="${id}" class="${marketMethod===id?'active':''}" aria-pressed="${marketMethod===id}">${name}</button>`).join('')}</div>`;
  if(marketMethod==='vouchers')return methods+vouchers.page();
  if(marketMethod==='browser'&&state.agentBrowser)return methods+browserCards();
  if(marketMethod==='browser'||marketMethod==='legacy')return methods+browser.page();
  const sources=(state.sources?.sources||[]).filter(s=>s.kind==='supplier'&&s.enabled&&s.mode==='http'&&s.offerPlatform);
  const stores=data().stores.filter(s=>s.driver==='gateway'&&s.enabled&&s.shopId&&s.endpoint);
  const selected=selection;
  const options=(list,id)=>list.map(x=>`<option value="${esc(x.id)}" ${id===x.id?'selected':''}>${esc(x.name)}</option>`).join('');
  return methods+`<section class="section-title"><div><h2>跨平台选品与铺货</h2><p>从授权货源选商品，核对价格和履约条件后发布到销售店铺。</p></div></section>
  <div class="action-buttons"><button class="secondary" data-view="ai-config/sources">配置选品来源</button><button class="secondary" data-view="ai-config/stores">连接销售店铺</button></div>
  <form id="market-search" class="panel"><div class="data-fields"><label>选品来源<select name="sourceId" required>${options(sources,selected?.sourceId)||'<option value="">请先配置支持选品的供应商网关</option>'}</select></label><label>销售店铺<select name="storeId" required>${options(stores,selected?.storeId)||'<option value="">请先接入目标店铺网关</option>'}</select></label></div><label>搜索商品<input name="query" required maxlength="160" placeholder="商品名称或关键词" value="${esc(selected?.query||'')}"></label><button class="primary" ${sources.length&&stores.length?'':'disabled'}>查找候选商品</button><p class="field-hint">例如从美团联盟选品，铺货到闲鱼。联盟仅授予推广权的商品会显示原因。</p></form>
  <section id="market-results">${selected?selected.items.map((x,i)=>`<form class="panel" data-market-offer="${i}"><h3>${esc(x.title)}</h3><p>来源报价 ¥${(x.priceFen/100).toFixed(2)} · ${esc(x.blocker||x.fulfillment)}</p>${x.blocker?'':`<p>${esc(x.terms)}</p><label>销售价（元）<input type="number" name="price" min="0.01" step="0.01" required></label><button class="secondary">准备发布草稿</button>`}</form>`).join('')||'<p>没有匹配商品。</p>':''}</section>
  <h3>发布记录</h3>${(data().listings||[]).map(l=>`<article class="panel"><strong>${esc(l.offer.title)}</strong><p>${esc(l.sourceName)} → ${esc(l.storeName)} · 售价 ¥${(l.priceFen/100).toFixed(2)} · ${esc(listingStatus[l.status])}</p><p>${esc(l.offer.fulfillment)} · ${esc(l.offer.terms)}</p>${l.status==='draft'?`<button class="primary" data-market-publish="${esc(l.id)}" data-revision="${l.revision}">确认发布到${esc(l.storeName)}</button>`:l.listingId?'商品编号 '+esc(l.listingId):''}</article>`).join('')||'<p class="field-hint">选定可转售的商品后，草稿会保存在此工作空间。</p>'}`;
 }
 document.addEventListener('change',e=>{
  if(e.target.closest('#market-search')&&e.target.tagName==='SELECT'){searchSeq++;selection=null;$('#market-results')?.replaceChildren();}
 });
 document.addEventListener('submit',async e=>{
  const f=e.target;if(f.id!=='market-search'&&!f.hasAttribute('data-market-offer'))return;
  e.preventDefault();const b=e.submitter;b.disabled=true;
  try{
   if(f.id==='market-search'){
    const fields=Object.fromEntries(new FormData(f)),seq=++searchSeq;selection=null;$('#market-results')?.replaceChildren();
    const result=await post('integrations/market/search',fields);
    if(seq!==searchSeq)return;selection={...fields,items:result.items};
   }else{
    const offer=selection?.items[Number(f.dataset.marketOffer)];if(!offer)throw new Error('请重新搜索商品');
    await post('integrations/market/prepare',{sourceId:selection.sourceId,storeId:selection.storeId,offerId:offer.id,priceFen:Math.round(Number(f.elements.price.value)*100)});
    await refresh();toast('草稿已保存，请核对目标店铺、售价和条款');
   }
   render(true);
  }catch(error){toast(error.message);}finally{b.disabled=false;}
 });
 document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-market-publish]');if(!b)return;b.disabled=true;
  try{const row=await post('integrations/market/publish',{id:b.dataset.marketPublish,revision:Number(b.dataset.revision),confirmed:true});toast(listingStatus[row.status]);await refresh();render(true);}
  catch(error){toast(error.message);}finally{b.disabled=false;}
 });
 return {searchConnection:browser.searchConnection,readQuotes:browser.readQuotes,previewCdp:browser.previewCdp,cdpReady:browser.cdpReady,searchPage,storesPage,marketPage,update};
}
