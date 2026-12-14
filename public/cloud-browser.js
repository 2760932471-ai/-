export function createCloudBrowser({esc,render,currentWorkspace,post,refresh,serverBrowser=()=>false}){
 let connected=false,tabs=[],product=null,message='',source='',target='',pending=false,workspace=currentWorkspace();
 let draft={title:'',price:'',description:'',confirmed:false};
 const receiptKey=()=> 'cloud-published-draft-'+currentWorkspace();
 function fills(){try{return JSON.parse(localStorage.getItem(receiptKey()))||[];}catch{return [];}}
 function saveFills(rows){localStorage.setItem(receiptKey(),JSON.stringify(rows));}
 let setupExpanded=false,detecting=false,pairedDuringCheck=false;
 let direct=false,installed=false,searchGranted=false,extensionVersion='',nextScan=0,sourcePicked=false,targetPicked=false;
 const extension='mbbgfpiakdofbpceibocmbbnenocfdeb';
 function external(action,extra={}){
  return new Promise((resolve,reject)=>{
   if(!globalThis.chrome?.runtime?.sendMessage)return resolve(null);
   const timer=setTimeout(()=>resolve(null),['status','cdpStatus'].includes(action)?1250:action==='cdpPreview'?100000:8000);
   chrome.runtime.sendMessage(extension,{op:'workspaceBrowser',action,workspace:currentWorkspace(),...extra},reply=>{
    clearTimeout(timer);if(chrome.runtime.lastError||!reply)return resolve(null);
    if(reply.error)return reject(Error(reply.error));resolve(reply.value??null);
   });
  });
 }
 const waits=new Map();
 document.addEventListener('commerce-cloud-result',e=>{
  try{const r=JSON.parse(e.detail),wait=waits.get(r.id);if(wait){waits.delete(r.id);r.error?wait.reject(Error(r.error)):wait.resolve(r.value);}}catch{}
 });
 function bridgeCommand(op,extra={}){
  return new Promise((resolve,reject)=>{
   const id=crypto.randomUUID();
   const timer=setTimeout(()=>{waits.delete(id);reject(Error(op==='cdpPreview'?'未收到 CDP 预览回执。请核对浏览器扩展配对和页面授权。':'当前标签页未收到扩展回复。请在此页点击 Chrome 工具栏里的连接器，选择「连接商品工作台」；刚更新过扩展时先刷新此页。'));},op==='cdpPreview'?100000:op==='cdpStatus'?1000:5000);
   waits.set(id,{resolve:v=>{clearTimeout(timer);resolve(v);},reject:e=>{clearTimeout(timer);reject(e);}});
   document.dispatchEvent(new CustomEvent('commerce-cloud-command',{detail:JSON.stringify({op,id,...extra})}));
  });
 }
 function command(op,extra={}){
  if(direct)return external(op,extra).then(value=>{if(value===null)throw Error('连接器未响应，请刷新连接状态。');return value;});
  return bridgeCommand(op,extra);
 }
 async function cdpChannel(endpoint){
  const args={entryUrl:endpoint},directStatus=await external('cdpStatus',args);
  if(directStatus?.installed)return {status:directStatus,invoke:external};
  return {status:await bridgeCommand('cdpStatus',args),invoke:bridgeCommand};
 }
 async function cdpReady(endpoint){
  try{const {status}=await cdpChannel(endpoint);return status?.paired===true&&status.authorized===true;}catch{return false;}
 }
 async function previewCdp(request){
  const workspace=currentWorkspace();
  const args={entryUrl:request.endpoint,mapping:request.mapping,conditions:request.conditions};
  const {status:available,invoke}=await cdpChannel(args.entryUrl);
  if(workspace!==currentWorkspace())throw Error('工作空间已切换。');
  if(available?.installed&&!available.paired)throw Error('请在工作台打开浏览器扩展，选择连接 CDP 工作台。');
  if(available?.paired&&!available.authorized)throw Error('请在当前 Chrome 窗口打开 CDP 入口，并在扩展中授权当前 CDP 页。');
  const receipt=await invoke('cdpPreview',args);
  if(!receipt)throw Error('当前浏览器未返回 CDP 预览，请核对扩展配对与页面授权。');
  return receipt;
 }
 function reset(){setupExpanded=false;sourcePicked=false;targetPicked=false;direct=false;connected=false;tabs=[];product=null;source='';target='';draft={title:'',description:'',price:'',confirmed:false};}
 function candidates(role){
  return tabs.filter(t=>t.role===role&&t.eligible!==false);
 }
 function tabChoice(role,current,label,id){
  const list=candidates(role);if(list.length<2)return '';
  return `<label>${label}<select id="${id}" required><option value="">选择本次使用的页面</option>${list.map(t=>`<option value="${Number(t.id)}" ${String(t.id)===current?'selected':''}>${esc(t.title)}</option>`).join('')}</select></label>`;
 }
 function choose(role,current,picked){
  const list=candidates(role);return picked&&list.some(t=>String(t.id)===current)?current:list.length===1?String(list[0].id):'';
 }
 // A persistent search grant is separate from the current tab's product
 // pairing. On the connector list only request grant status, never tab data.
 let checked=false,searchBusy=false,searchNote='',searchScan=0,scanSerial=0;
 function ensureWorkspace(){
  if(workspace!==currentWorkspace()){
   reset();installed=false;searchGranted=false;extensionVersion='';nextScan=0;message='';workspace=currentWorkspace();
   checked=searchBusy=false;searchNote='';searchScan=0;scanSerial++;
  }
 }
 function searchConnection(compact=true){
  ensureWorkspace();
  if(compact&&!checked&&!searchBusy)queueMicrotask(()=>refreshSearch());
  const modern=installed&&/^(\d+)\.(\d+)\.(\d+)/.test(extensionVersion)&&
   extensionVersion.split('.').reduce((v,n)=>v*1000+Number(n),0)>=1009001;
  const automated=serverBrowser();
  const state=searchGranted?'已连接':automated?'agent-browser 已启动':!checked?'正在检测':installed?'待连接':'未检测到扩展';
  const label=automated?(searchGranted?'公开页由 agent-browser 读取。报价不足时，已授权的本机 Chrome 可继续补充。':'agent-browser 自动搜索并打开商品详情。需要登录时，可授权本机 Chrome 补充报价。'):searchGranted?'在本工作空间发起选品，确定搜索词后自动打开 1688，读取本次报价和商品图。':
   !checked?'正在检查当前 Chrome 的工作空间授权。':modern?'在扩展确认一次，后续任务可复用，无需逐个任务配对。':
   installed?'更新扩展并刷新工作台，或点扩展的「允许自动打开 1688」。':'安装扩展后刷新工作台。自定义域名可在扩展中连接商品工作台。';
  const action=modern?`<button type="button" class="${searchGranted?'text-button':'secondary'}" data-search-connection-action="${searchGranted?'revokeSearch':'connectSearch'}" ${searchBusy&&searchBusy!=='status'?'disabled':''}>${searchGranted?'断开 1688':'连接 1688'}</button>`:
   checked?'<a class="secondary" href="/cloud-browser.zip" download="chrome-connector-1.10.0.zip">下载连接器 v1.10.0</a>':'';
  return `<div class="workspace-search${compact?' compact':''}" data-search-connection data-cloud-workspace="${esc(workspace)}">
   <div><h3>1688 自动选品 <span class="badge ${searchGranted||automated?'green':''}">${state}</span> ${extensionVersion?'<small>v'+esc(extensionVersion)+'</small>':''}</h3>
   <p>${label}</p>${searchNote?'<p role="status">'+esc(searchNote)+'</p>':''}</div>
   <div class="action-buttons">${action}${compact?'<a href="#ai-config/market" data-market-method="browser">安装与设置</a>':''}</div>
  </div>`;
 }
 async function refreshSearch(action='status'){
  ensureWorkspace();
  const card=document.querySelector('[data-search-connection]');
  // A click takes precedence over a background poll. The full browser page
  // has its own status poll, so only the compact card needs a periodic one.
  if(!card||searchBusy&&!(searchBusy==='status'&&action!=='status'))return;
  if(action==='status'&&(document.hidden||Date.now()<searchScan||!card.classList.contains('compact')))return;
  const scope=workspace,serial=++scanSerial;
  const before=JSON.stringify([checked,searchGranted,installed,extensionVersion,searchNote]);
  searchBusy=action;searchScan=Date.now()+10000;
  if(action!=='status')card.querySelector('[data-search-connection-action]')?.setAttribute('disabled','');
  try{
   const result=await external(action);
   if(scope!==currentWorkspace()||serial!==scanSerial)return;
   if(action==='status'){
    checked=true;installed=!!result?.installed;extensionVersion=result?.version||'';
    searchGranted=result?.searchGranted===true;searchNote='';
   }else{
    if(!result)throw Error('扩展未响应，请检查连接器版本并刷新工作台。');
    searchGranted=result.searchGranted===true;
    searchNote=result.confirmationRequired?'请在扩展打开的确认页核对工作台地址和工作空间。':'';
    searchScan=0;
   }
  }catch(e){if(scope===currentWorkspace()&&serial===scanSerial)searchNote=e.message;}
  finally{
   if(serial===scanSerial){
    searchBusy=false;
    if(action!=='status'||before!==JSON.stringify([checked,searchGranted,installed,extensionVersion,searchNote])){
     // Preserve the connector search field, open editor, and any draft.
     if(document.querySelector('.browser-connector [data-search-connection]'))render(true);
     else for(const card of document.querySelectorAll('[data-search-connection]'))card.outerHTML=searchConnection(card.classList.contains('compact'));
    }
   }
  }
 }
 function page(){
  ensureWorkspace();
  const receipts=fills();
  const sources=candidates('source'),targets=candidates('target');
  return `<section class="panel browser-connector" data-cloud-workspace="${esc(workspace)}"><div class="section-title"><div><h2>浏览器连接器</h2><p>连接当前 Chrome 窗口，识别已打开的搜索结果、商品详情和发布表单。</p></div><span class="badge">${connected?'当前浏览器已连接':searchGranted?'1688 已授权':installed?'扩展已安装':'等待连接'}</span></div>
  ${searchConnection(false)}
  <div class="section-title"><h3>当前窗口</h3><button class="text-button" data-cloud="tabs" ${pending?'disabled':''}>刷新连接状态</button></div>
  ${connected?`<p class="field-hint">${[tabs.filter(t=>t.role==='sourcing').length+' 个搜索页',sources.length+' 个商品页',targets.length+' 个发布表单'].join(' · ')}</p>${tabChoice('source',source,'选择要读取的商品','cloud-source')}${source?`<div class="action-buttons"><button class="secondary" data-cloud="read">读取这件商品</button><small>${esc(tabs.find(t=>String(t.id)===source)?.title||'')}</small></div>`:sources.length?'':'<p>打开商品详情页后，这里会显示可读取的商品。</p>'}`:'<p class="field-hint">连接后可直接读取已打开的商品。</p>'}
  <details class="cloud-setup" ${!installed&&!connected||setupExpanded?'open':''}><summary>安装、更新与连接</summary>
  <p>在上方点击「连接 1688」，核对地址和工作空间后允许连接。需要其他平台时再选择「连接商品工作台」。</p>
  <a class="secondary browser-download" href="/cloud-browser.zip" download="cloud-browser.zip">下载 Chrome 扩展 v1.10.0</a>
  <p><strong>更新已有扩展</strong>　解压下载包，把里面的文件复制到上次加载的扩展文件夹，替换同名文件。在 Chrome 地址栏输入 <code>chrome://extensions</code>，找到「电商工作台 · 云电脑连接器」，点击卡片上的重新加载按钮（↻），核对版本为 1.10.0。</p>
  <p><strong>首次安装</strong>　在同一扩展管理页打开「开发者模式」，点击「加载已解压的扩展程序」，选择包含 <code>manifest.json</code> 的文件夹。</p>
  <p>安装或更新后刷新工作台。需要读取其他商品页或填写草稿时，点扩展中的「连接商品工作台」。</p>${connected?'<button class="text-button" data-cloud="disconnect">断开工作空间连接</button>':''}</details>
  <p role="status" class="field-hint">${esc(message)}</p>
  ${receipts.map(saved=>`<form data-cloud-receipt="${esc(saved.id)}" class="panel"><h3>核实闲鱼上架结果</h3><p>货源：${esc(saved.sourceName)}</p><label>最终商品标题<input name="title" required maxlength="200" value="${esc(saved.title)}"></label><label>实际上架售价（元）<input name="price" required type="number" step="0.01" min="0.01" value="${(saved.priceFen/100).toFixed(2)}"></label><label>闲鱼店铺 ID<input name="shopId" required maxlength="160"></label><label>发布成功的商品编号<input name="listingId" required maxlength="160"></label><label class="confirm-check"><input required type="checkbox">已在闲鱼核实该商品正在出售</label><button class="primary">确认已上架，生成备券提醒</button></form>`).join('')}
  ${product?`<form id="cloud-draft"><p>来自 ${esc(product.host)} · ${esc(product.title)} · 来源报价 ${esc(product.price||'未识别')}</p>
  ${!targets.length?'<p>要准备销售草稿，请在同一窗口打开<a href="https://www.goofish.com/" target="_blank" rel="noopener noreferrer">闲鱼发布表单 ↗</a>。</p>':''}
  ${tabChoice('target',target,'选择本次填写的发布页','cloud-target')}
  <label>标题<input name="title" required maxlength="160" value="${esc(draft.title)}"></label><label>描述、履约方式与使用条件<textarea name="description" required maxlength="2000">${esc(draft.description)}</textarea></label>
  <label>闲鱼售价（元）<input type="number" name="price" required step="0.01" min="0.01" max="99999999.99" value="${esc(draft.price)}"></label><label class="confirm-check"><input name="confirmed" type="checkbox" required ${draft.confirmed?'checked':''}>我已核对商品允许在闲鱼转售，并可按上述条件履约</label>
  <button class="primary" ${pending||!target?'disabled':''}>填写到闲鱼，停在发布前</button></form>`:''}</section>`;
 }
 async function act(op,silent=false){
  if(pending)return;pending=true;const startWorkspace=currentWorkspace();
  const serial=scanSerial;
  const snapshot=()=>JSON.stringify([checked,installed,connected,searchGranted,extensionVersion,tabs,message,source,target,searchNote]);
  const beforeConnected=connected,before=snapshot();
  if(op==='tabs'){detecting=true;nextScan=Date.now()+10000;}
  try{
   if(op==='tabs'){
    const status=await external('status');
    if(currentWorkspace()!==startWorkspace||serial!==scanSerial||searchBusy)return;
    checked=true;searchNote='';installed=!!status?.installed;direct=!!status?.paired;
    searchGranted=status?.searchGranted===true;extensionVersion=status?.version||'';
    if(installed&&!direct){reset();message=searchGranted?'':'请按需要在扩展中选择连接方式。';return;}
    const found=await command(op);if(currentWorkspace()!==startWorkspace)return;
    const previousSource=source,previousTarget=target;tabs=found;connected=true;
    source=choose('source',source,sourcePicked);target=choose('target',target,targetPicked);
    if(source!==previousSource){product=null;sourcePicked=false;}
    if(target!==previousTarget){draft.confirmed=false;targetPicked=false;}
    if(!silent||!beforeConnected)message='';
   }
   if(op==='disconnect'){await command(op);reset();searchGranted=false;nextScan=Date.now()+10000;message='已断开工作空间连接。';}
   if(op==='read'){
    const tab=source;product=null;const result=await command(op,{tab:Number(tab)});if(currentWorkspace()!==startWorkspace||source!==tab)return;product=result;draft={title:product.title,description:product.terms,price:'',confirmed:false};message='已读取商品，请核对履约条件与销售价格。';
   }
   if(op==='fill'){const filled={...draft},ref=product;await command(op,{tab:Number(target),draft:filled});
    if(currentWorkspace()!==startWorkspace)return;
    if(/(^|\.)meituan\.com$/.test(ref.host))saveFills([...fills(),{id:crypto.randomUUID(),title:filled.title,priceFen:Math.round(Number(filled.price)*100),sourceName:ref.host+' · '+ref.title}]);
    message='已填入网页的标题、描述和售价。请切换到闲鱼核对类目、图片和其他必填项，发布由你操作。';}
  }catch(e){if(currentWorkspace()!==startWorkspace)return;if(!silent||connected||op!=='tabs')message=e.message;if(op==='tabs')reset();}
  finally{pending=false;detecting=false;if(!silent||before!==snapshot())render(true);if(pairedDuringCheck){pairedDuringCheck=false;if(!connected&&document.querySelector('[data-cloud-workspace]'))act('tabs');}}
 }
 function autoScan(){
  if(pending||searchBusy||document.hidden||Date.now()<nextScan||!document.querySelector('.browser-connector[data-cloud-workspace]'))return;
  if(document.activeElement?.closest('#cloud-draft,[data-cloud-receipt],.select-control')||document.querySelector('.select-trigger[aria-expanded=true]'))return;
  act('tabs',true);
 }
 function checkConnections(){
  searchScan=0;refreshSearch();nextScan=0;autoScan();
 }
 setInterval(()=>{autoScan();refreshSearch();},1100);
 window.addEventListener('focus',checkConnections);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkConnections();});
 document.addEventListener('commerce-cloud-ready',()=>{searchScan=0;refreshSearch();if(!document.querySelector('.browser-connector[data-cloud-workspace]'))return;if(detecting)pairedDuringCheck=true;else act('tabs');});
 document.addEventListener('click',e=>{
  const connect=e.target.closest('[data-search-connection-action]');
  if(connect){refreshSearch(connect.dataset.searchConnectionAction);return;}
  const setup=e.target.closest('.cloud-setup > summary');
  if(setup&&connected){
   // Capture the user's choice synchronously so an automatic tab refresh can restore it.
   setupExpanded=!setup.parentElement.open;
  }
  const button=e.target.closest('[data-cloud]');
  if(button)act(button.dataset.cloud);
 });
 document.addEventListener('change',e=>{
  if(e.target.id==='cloud-source'){source=e.target.value;sourcePicked=!!source;product=null;message='';render(true);}
  if(e.target.id==='cloud-target'){target=e.target.value;targetPicked=!!target;draft.confirmed=false;render(true);}
 });
 document.addEventListener('input',e=>{if(e.target.closest('#cloud-draft')&&Object.hasOwn(draft,e.target.name))draft[e.target.name]=e.target.type==='checkbox'?e.target.checked:e.target.value;});
 document.addEventListener('submit',async e=>{if(e.target.dataset.cloudReceipt){
  e.preventDefault();const button=e.submitter;button.disabled=true;
  try{const id=e.target.dataset.cloudReceipt,saved=fills().find(n=>n.id===id);if(!saved)throw Error('该记录已处理，请刷新');
   const fields=Object.fromEntries(new FormData(e.target));await post('integrations/market/confirmBrowser',{...saved,...fields,priceFen:Math.round(Number(fields.price)*100),confirmed:true});
   saveFills(fills().filter(n=>n.id!==id));message='已登记上架，备券通知已保存';await refresh();render(true);
  }catch(err){message=err.message;render(true);}finally{button.disabled=false;}
 }else if(e.target.id==='cloud-draft'){e.preventDefault();act('fill');}});
 async function readQuotes(){
  const scope=currentWorkspace(),status=await external('status');
  if(status&&!status.paired)throw Error('请在浏览器连接器中连接当前工作空间，然后重新读取。');
  const request=(op,extra)=>status?.paired?external(op,extra):command(op,extra);
  const found=await request('tabs');
  if(!Array.isArray(found))throw Error('浏览器连接器未响应，请检查工作空间连接。');
  const pages=found.filter(t=>t.role==='source'&&t.eligible===true);
  const results=await Promise.allSettled(pages.slice(0,50).map(t=>request('read',{tab:t.id})));
  if(scope!==currentWorkspace())throw Error('工作空间已切换，请重新读取。');
  const quotes=new Map();
  for(const entry of results){
   if(entry.status!=='fulfilled'||!entry.value)continue;
   const row=entry.value,amount=/^\s*[¥￥]?\s*(\d+(?:\.\d{1,2})?)\s*元?\s*$/.exec(row.price);
   if(!amount||Number(amount[1])<=0||!row.url||!row.title)continue;
   quotes.set(row.url,{sku:row.title,price:Number(amount[1]),source:row.url});
  }
  if(!quotes.size)throw Error('尚未读到带明确单价的商品。请在同一窗口打开商品详情，再点「从浏览器读取」。');
  return [...quotes.values()];
 }
 return {page,searchConnection,readQuotes,previewCdp,cdpReady};
}
