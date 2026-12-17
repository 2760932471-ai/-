// Only site metadata and the last save time belong in the workbench.
// Login credentials and browser storage remain with the session service.
const labels={empty:'未保存会话',saved:'会话已保存',busy:'任务执行中',manual:'人工操作中',waiting:'等待接管'};

function siteFields(form){
 const fields=new FormData(form);
 const name=fields.get('name').trim(),description=fields.get('description').trim();
 if(!name)throw Error('请填写网站名称。');
 const address=key=>{
  const value=fields.get(key).trim();
  if(key==='loginUrl'&&!value)return '';
  let url;
  try{url=new URL(value);}catch{}
  if(!url||url.protocol!=='https:'||url.username||url.password||!url.hostname.includes('.')||
   /[?=;\\\s]/.test(value)||url.hash&&!/^#!?\//.test(url.hash))
   throw Error((key==='loginUrl'?'登录页':'网站入口')+'请使用公开的 HTTPS 固定网址，不能包含账号、查询参数或临时令牌。');
  return value;
 };
 const endpoint=address('endpoint'),loginUrl=address('loginUrl');
 const domains=[...new Set(fields.get('domains').trim().toLowerCase().split(/[\s,，]+/).filter(Boolean))];
 if(domains.length>12||domains.some(host=>!host.includes('.')||/[:\/*?#@]/.test(host)))
  throw Error('最多填写 12 个额外域名，仅填主机名，不含协议、路径或通配符。');
 return {name,endpoint,...(description&&{description}),...(loginUrl&&{loginUrl}),...(domains.length&&{domains})};
}

export function createBrowserBookmarks({state,request,esc,open,toast,update,active}){
 const records=new Map(),removed=new Map();
 let failed=false,clearing='',removing='',dialog=null,query='';
 const available=()=>active()&&(state.agentBrowser||state.agentBrowserStatus?.siteManagement===true);
 const get=id=>active()?records.get(id):undefined;
 const version=item=>({site:item.site,configRevision:item.configRevision||1});
 function management(id){
  const item=get(id);
  if(!item)return '';
  const disabled=failed||['busy','manual'].includes(item.state)||removing===id||clearing===id?' disabled':'';
  const action=(key,text)=>'<button type="button" class="text-button" data-bookmark-'+key+'="'+esc(id)+'"'+disabled+'>'+text+'</button>';
  return action('edit','编辑')+action('remove','删除')+(item.modified?action('restore','恢复默认'):'');
 }

 function row(item){
  const id=esc(item.site),name=esc(item.name),saved=item.state==='saved';
  const busy=failed||['busy','manual'].includes(item.state)||clearing===item.site||removing===item.site;
  const disabled=busy?' disabled':'';
  const waiting=item.state==='waiting';
  const status=failed?'状态暂不可用':clearing===item.site?'正在清除':removing===item.site?'正在移除':labels[item.state]||'正在检测';
  const stamp=Date.parse(item.savedAt);
  const last=Number.isFinite(stamp)?'<small>上次保存 '+esc(new Date(stamp).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}))+'，登录状态以网站为准</small>':'';
  const login=!state.agentBrowser?'':waiting&&item.goalId?
   '<a class="text-button" href="#overview/goal/'+encodeURIComponent(item.goalId)+'">前往任务接管 →</a>':
   '<button type="button" class="text-button" data-browser-start="'+id+'" data-browser-entry="login"'+disabled+'>'+(saved?'重新登录':'登录')+'</button>';
  return '<div class="bookmark-row" role="group" aria-label="'+name+'" data-browser-catalog-item="'+id+'" data-bookmark-site="'+id+'">'+
   '<div class="bookmark-info"><div><strong>'+name+'</strong><span class="ability-status '+(saved&&!failed?'good':'')+'">'+status+'</span></div>'+
   '<small>'+esc(item.endpoint)+'</small>'+(item.description?'<small>'+esc(item.description)+'</small>':'')+last+'</div>'+
   '<div class="bookmark-actions">'+login+
   (state.agentBrowser&&!waiting?'<button type="button" class="text-button" data-browser-start="'+id+'" data-browser-entry="landing"'+disabled+'>打开网站</button>':'')+
   (state.agentBrowser&&saved?'<button type="button" class="secondary" data-seed="'+esc('读取「'+item.name+'」的可见报表')+'"'+disabled+'>读取报表</button>':'')+
   management(item.site)+'<details><summary>详情</summary><div>'+
   (item.loginUrl&&item.loginUrl!==item.endpoint?'<small>登录页　'+esc(item.loginUrl)+'</small>':'')+
   (item.domains?.length?'<small>授权域名　'+esc(item.domains.join('、'))+'</small>':'')+
   (saved||item.savedAt?'<button type="button" class="text-button" data-browser-clear="'+id+'"'+(busy||waiting?' disabled':'')+'>清除会话</button>':'')+
   '</div></details></div></div>';
 }

 function list(){
  if(!records.size&&failed)return '<p role="status">暂时无法获取网站列表，正在重试。</p>';
  const entries=[...removed.values()];
  // Keep a disabled optional source visible and individually actionable.
  // Neither restoring it nor adding it can reuse another site's grant.
  const optional=entries.filter(r=>r.optional||r.site==='chanmama').map(r=>{
   const action=r.optional?'添加':'恢复';
   const hint=r.site==='chanmama'?'商品榜 → 家居建材 → 五金卫浴。查看昨日预估销量及直播、视频、商品卡分布。':'';
   return '<div class="browser-report-row" data-browser-catalog-item="'+esc(r.site)+'"><div><strong>'+esc(r.name)+' · '+(r.optional?'待添加':'已移除')+'</strong>'+
    '<small>'+hint+'添加后需单独授权总控浏览。</small></div><div class="bookmark-actions">'+
    '<button class="secondary" type="button" data-bookmark-restore="'+esc(r.site)+'"'+(removing||failed?' disabled':'')+'>'+action+esc(r.name)+'</button></div></div>';
  }).join('');
  const deleted=entries.filter(r=>!r.optional&&r.site!=='chanmama');
  const gone=deleted.map(r=>'<div class="bookmark-removed"><span>'+esc(r.name)+'</span><button class="text-button" type="button" data-bookmark-restore="'+esc(r.site)+'">恢复网站</button></div>').join('');
  return optional+(gone?'<details class="bookmark-trash"><summary>已删除的预设网站（'+deleted.length+'）</summary>'+gone+'</details>':'')+
   [...records.values()].filter(site=>site.custom).map(row).join('');
 }
 function panel(){
  if(!available())return '';
  return '<section class="browser-bookmarks" data-browser-bookmarks aria-label="常用网站">'+
   '<div class="bookmark-head"><h3>常用网站</h3><button type="button" class="secondary" data-bookmark-add>＋ 添加网站</button></div>'+
   (state.agentBrowserStatus?.reportExtension?'<p>授权插件后可直接发任务。总控会根据页面查找资料，遇到登录或验证时再请你接管。</p>':
    state.agentBrowser?'<p>登录后回到业务页面，点「保存会话」。本空间的任务可复用登录状态，读取入口页的可见表格。</p>':
    '<p>可先添加或管理网址。启动工作台浏览器后，即可登录和读取报表。</p>')+
   '<input type="search" data-bookmark-search aria-label="搜索常用网站" placeholder="搜索网站名称、网址或用途" value="'+esc(query)+'">'+
   '<p hidden data-bookmark-empty role="status">没有匹配的网站，请尝试其他关键词。</p>'+
   '<div data-bookmark-list>'+list()+'</div></section>';
 }
 function render(html=list()){
  for(const container of document.querySelectorAll?.('[data-bookmark-list]')||[]){
   const expanded=[...container.querySelectorAll('details[open]')].map(el=>el.closest('[data-bookmark-site]')?.dataset.bookmarkSite);
   container.innerHTML=html;
   for(const el of container.querySelectorAll('[data-bookmark-site]'))if(expanded.includes(el.dataset.bookmarkSite))el.querySelector('details').open=true;
   if(expanded.includes(undefined)&&container.querySelector('.bookmark-trash'))container.querySelector('.bookmark-trash').open=true;
  }
  filter();
 }
 function filter(){
  const word=query.trim().toLocaleLowerCase();
  let count=0;
  for(const el of document.querySelectorAll?.('[data-browser-catalog-item]')||[]){
   const item=get(el.dataset.browserCatalogItem);
   const text=[item?.name,item?.endpoint,item?.loginUrl,item?.description,el.textContent].join(' ').toLocaleLowerCase();
   el.hidden=!!word&&!text.includes(word);
   if(!el.hidden)count++;
  }
  for(const el of document.querySelectorAll?.('[data-bookmark-empty]')||[])el.hidden=!word||!!count;
  for(const el of document.querySelectorAll?.('[data-site-group]')||[])el.hidden=!el.querySelector('[data-browser-catalog-item]:not([hidden])');
  for(const el of document.querySelectorAll?.('[data-site-joint],[data-site-initial],[data-site-selection]')||[])el.hidden=!!word;
 }
 function paint(rows,error=false,pending='',deleted=[]){
  if(!active())return;
  const before=list();
  records.clear();
  for(const item of rows)if(item.preset||item.custom&&item.site?.startsWith('custom-'))records.set(item.site,item);
  removed.clear();
  for(const item of deleted)removed.set(item.site,item);
  failed=error;clearing=pending;
  const html=list();
  if(before!==html)render(html);
 }

 async function remove(id,restore=false){
  const site=get(id)||removed.get(id);
  if(!site||removing)return;
  const prompt=site.optional?'为本空间添加「'+site.name+'」？添加后需在插件中勾选该网站并授权总控浏览。':restore?'恢复「'+site.name+'」的默认入口？需要重新登录。':
   '删除「'+site.name+'」并清除本空间保存的登录会话？后续任务将无法使用此入口。'+(site.preset?'可稍后恢复默认入口。':'');
  if(!confirm(prompt))return;
  removing=id;render();
  try{
   await request(restore?'restoreSite':'removeSite',version(site));
   if(!active())return;
   if(!restore)records.delete(id);
   toast((site.optional?'已添加':restore?'已恢复':'已删除')+'「'+site.name+'」。'+
    (restore&&site.site==='chanmama'?'请在 Chrome 插件单独勾选蝉妈妈并允许总控浏览，或在工作台浏览器登录。':''));
  }catch(error){
   if(active())toast(error.message);
  }finally{
   removing='';
   if(active()){render();update();}
  }
 }

 function add(item){
  if(dialog)return;
  const box=dialog=document.createElement('dialog');
  box.className='browser-bookmark-dialog';
  box.setAttribute('aria-labelledby','bookmark-heading');
  box.innerHTML=`<form autocomplete="off">
   <h2 id="bookmark-heading">${item?'编辑网站':'添加常用网站'}</h2>
   <p>仅添加可信的 HTTPS 网站。网址中请勿包含账号、密码、查询参数或临时令牌。</p>
   <label>网站名称<input required autofocus name="name" maxlength="60" placeholder="例如　店铺经营看板"></label>
   <label>网站入口<input required type="url" name="endpoint" maxlength="3000" placeholder="https://analytics.example.com/reports"></label>
   <p>${item?.preset?(['tmall','1688'].includes(item.site)?'用于手动打开网站，自动搜索和商品详情仍使用平台的专用页面。':'填入该平台的具体报表页。任务只读取这个入口的可见数据。'):'填写登录后要读取的业务数据页。多账号请分别命名。'}</p>
   <label>登录页地址（选填）<input type="url" name="loginUrl" maxlength="3000" placeholder="默认从网站入口登录"></label>
   <label ${item?.preset?'hidden':''}>额外域名（选填）<input name="domains" placeholder="sso.example.com, static.example.com"></label>
   <p>${item?.preset?'预设网站仅支持原平台域名。如需其他服务，请添加网站。':'用于登录跳转或加载资源。主机名用逗号或空格分隔，最多 12 个。'}</p>
   <label>用途（选填）<input name="description" maxlength="240" placeholder="例如　每周核对各品类成交趋势"></label>
   ${item?'<p>更换入口、登录页或域名会清除该网站的旧会话。只改名称或用途可保留登录。</p>':''}
   <p role="alert" hidden></p>
   <div class="dialog-footer"><button type="button" class="text-button">取消</button>
    <button type="submit" class="${item||!state.agentBrowser?'primary':'secondary'}" value="save">${item?'保存修改':'仅添加'}</button>
    <button type="submit" ${state.agentBrowser?'':'hidden'} class="${item?'secondary':'primary'}" value="login">${item?'保存并登录':'添加并登录'}</button></div>
   </form>`;
  const form=box.querySelector('form'),error=box.querySelector('[role=alert]');
  if(item){
   for(const field of ['name','description','endpoint','loginUrl'])form.elements[field].value=item[field]||'';
   if(item.loginUrl===item.endpoint)form.elements.loginUrl.value='';
   const implicit=[item.endpoint,item.loginUrl].filter(Boolean).map(link=>new URL(link).hostname);
   form.elements.domains.value=(item.domains||[]).filter(host=>!implicit.includes(host)).join(', ');
  }
  let pending=false;
  box.onclose=()=>{box.remove();dialog=null;};
  box.oncancel=event=>{if(pending)event.preventDefault();};
  form.oninput=()=>{error.hidden=true;};
  form.querySelector('[type=button]').onclick=()=>box.close();
  form.onsubmit=async event=>{
   event.preventDefault();
   if(pending||!active())return;
   const submit=event.submitter,label=submit?.textContent;
   error.hidden=true;
   try{
    const fields=siteFields(form);
    pending=true;
    if(submit)submit.textContent='正在保存…';
    for(const element of form.elements)element.disabled=true;
    const {site,sessionCleared}=await request(item?'editSite':'addSite',item?{...version(item),...fields}:fields);
    box.close();
    if(!active())return;
    records.set(site.site,{state:'empty',...site});
    query='';
    for(const input of document.querySelectorAll('[data-bookmark-search]'))input.value='';
    failed=false;render();
    if(submit?.value==='login')void open(site.site,null,null,'login');
    else toast(item?'已更新「'+site.name+'」。'+(sessionCleared?'请重新登录并保存会话。':''):'已添加「'+site.name+'」。登录并保存会话后即可读取报表。');
    update();
   }catch(err){
    if(!active()){box.close();return;}
    error.textContent=err.message;error.hidden=false;
    error.scrollIntoView({block:'nearest'});
   }finally{
    pending=false;
    if(submit)submit.textContent=label;
    for(const element of form.elements)element.disabled=false;
   }
  };
  document.body.append(box);
  box.showModal();
 }
 document.addEventListener('click',event=>{
  if(!available())return;
  const button=event.target.closest('[data-bookmark-add],[data-bookmark-remove],[data-bookmark-edit],[data-bookmark-restore]');
  if(!button||button.disabled)return;
  if(button.hasAttribute('data-bookmark-add'))add();
  else if(button.dataset.bookmarkEdit){const item=get(button.dataset.bookmarkEdit);if(item)add(item);}
  else if(button.dataset.bookmarkRestore)void remove(button.dataset.bookmarkRestore,true);
  else void remove(button.dataset.bookmarkRemove);
 });
 document.addEventListener('input',event=>{
  if(active()&&event.target.matches?.('[data-bookmark-search]')){query=event.target.value;filter();}
 });
 return {available,panel,paint,get,management,filter};
}
