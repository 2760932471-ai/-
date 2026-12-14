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
 const records=new Map();
 let failed=false,clearing='',removing='',dialog=null;
 const get=id=>active()?records.get(id):undefined;

 function row(item){
  const id=esc(item.site),name=esc(item.name),saved=item.state==='saved';
  const busy=failed||['busy','manual'].includes(item.state)||clearing===item.site||removing===item.site;
  const disabled=busy?' disabled':'';
  const waiting=item.state==='waiting';
  const status=failed?'状态暂不可用':clearing===item.site?'正在清除':removing===item.site?'正在移除':labels[item.state]||'正在检测';
  const stamp=Date.parse(item.savedAt);
  const last=Number.isFinite(stamp)?'<small>上次保存 '+esc(new Date(stamp).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}))+'，登录状态以网站为准</small>':'';
  const login=waiting&&item.goalId?
   '<a class="text-button" href="#overview/goal/'+encodeURIComponent(item.goalId)+'">前往任务接管 →</a>':
   '<button type="button" class="text-button" data-browser-start="'+id+'" data-browser-entry="login"'+disabled+'>'+(saved?'重新登录':'登录')+'</button>';
  return '<div class="bookmark-row" role="group" aria-label="'+name+'" data-bookmark-site="'+id+'">'+
   '<div class="bookmark-info"><div><strong>'+name+'</strong><span class="ability-status '+(saved&&!failed?'good':'')+'">'+status+'</span></div>'+
   '<small>'+esc(item.endpoint)+'</small>'+(item.description?'<small>'+esc(item.description)+'</small>':'')+last+'</div>'+
   '<div class="bookmark-actions">'+login+
   (!waiting?'<button type="button" class="text-button" data-browser-start="'+id+'" data-browser-entry="landing"'+disabled+'>打开网站</button>':'')+
   (saved?'<button type="button" class="secondary" data-seed="'+esc('读取「'+item.name+'」的可见报表')+'"'+disabled+'>读取报表</button>':'')+
   '<details><summary>管理</summary><div>'+
   (item.loginUrl&&item.loginUrl!==item.endpoint?'<small>登录页　'+esc(item.loginUrl)+'</small>':'')+
   (item.domains?.length?'<small>授权域名　'+esc(item.domains.join('、'))+'</small>':'')+
   (saved||item.savedAt?'<button type="button" class="text-button" data-browser-clear="'+id+'"'+(busy||waiting?' disabled':'')+'>清除会话</button>':'')+
   '<button type="button" class="text-button" data-bookmark-remove="'+id+'"'+(busy||waiting?' disabled':'')+'>移除网站</button>'+
   '</div></details></div></div>';
 }

 function list(){
  if(!records.size&&failed)return '<p role="status">暂时无法获取网站列表，正在重试。</p>';
  return [...records.values()].map(row).join('');
 }
 function panel(){
  if(!state.agentBrowser||!active())return '';
  return '<section class="browser-bookmarks" data-browser-bookmarks aria-label="常用网站">'+
   '<div class="bookmark-head"><h3>常用网站</h3><button type="button" class="secondary" data-bookmark-add>＋ 添加网站</button></div>'+
   '<p>登录后回到业务页面，点「保存会话」。本空间的任务可复用登录状态，读取入口页的可见表格。</p>'+
   '<div data-bookmark-list>'+list()+'</div></section>';
 }
 function render(html=list()){
  for(const container of document.querySelectorAll?.('[data-bookmark-list]')||[]){
   const expanded=[...container.querySelectorAll('details[open]')].map(el=>el.closest('[data-bookmark-site]').dataset.bookmarkSite);
   container.innerHTML=html;
   for(const el of container.querySelectorAll('[data-bookmark-site]'))if(expanded.includes(el.dataset.bookmarkSite))el.querySelector('details').open=true;
  }
 }
 function paint(rows,error=false,pending=''){
  if(!active())return;
  const before=list();
  records.clear();
  for(const item of rows)if(item.custom&&item.site?.startsWith('custom-'))records.set(item.site,item);
  failed=error;clearing=pending;
  const html=list();
  if(before!==html)render(html);
 }

 async function remove(id){
  const site=get(id);
  if(!site||removing||!confirm('移除「'+site.name+'」并清除本空间保存的登录会话？'))return;
  removing=id;render();
  try{
   await request('removeSite',{site:id});
   if(!active())return;
   records.delete(id);
   toast('已移除「'+site.name+'」。');
  }catch(error){
   if(active())toast(error.message);
  }finally{
   removing='';
   if(active()){render();update();}
  }
 }

 function add(){
  if(dialog)return;
  const box=dialog=document.createElement('dialog');
  box.className='browser-bookmark-dialog';
  box.setAttribute('aria-labelledby','bookmark-heading');
  box.innerHTML=`<form autocomplete="off">
   <h2 id="bookmark-heading">添加常用网站</h2>
   <p>仅添加可信的 HTTPS 网站。网址中请勿包含账号、密码、查询参数或临时令牌。</p>
   <label>网站名称<input required autofocus name="name" maxlength="60" placeholder="例如　店铺经营看板"></label>
   <label>网站入口<input required type="url" name="endpoint" maxlength="3000" placeholder="https://analytics.example.com/reports"></label>
   <p>填写登录后要读取的业务数据页。多账号请分别命名。</p>
   <label>登录页地址（选填）<input type="url" name="loginUrl" maxlength="3000" placeholder="默认从网站入口登录"></label>
   <label>额外域名（选填）<input name="domains" placeholder="sso.example.com, static.example.com"></label>
   <p>用于登录跳转或加载资源。主机名用逗号或空格分隔，最多 12 个。</p>
   <label>用途（选填）<input name="description" maxlength="240" placeholder="例如　每周核对各品类成交趋势"></label>
   <p role="alert" hidden></p>
   <div class="dialog-footer"><button type="button" class="text-button">取消</button>
    <button type="submit" class="secondary" value="save">仅添加</button>
    <button type="submit" class="primary" value="login">添加并登录</button></div>
   </form>`;
  const form=box.querySelector('form'),error=box.querySelector('[role=alert]');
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
    if(submit)submit.textContent='正在添加…';
    for(const element of form.elements)element.disabled=true;
    const {site}=await request('addSite',fields);
    box.close();
    if(!active())return;
    records.set(site.site,{state:'empty',...site});
    failed=false;render();
    if(submit?.value==='login')void open(site.site,null,null,'login');
    else toast('已添加「'+site.name+'」。登录并保存会话后即可读取报表。');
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
  if(!active()||!state.agentBrowser)return;
  const button=event.target.closest('[data-bookmark-add],[data-bookmark-remove]');
  if(!button||button.disabled)return;
  if(button.hasAttribute('data-bookmark-add'))add();
  else void remove(button.dataset.bookmarkRemove);
 });
 return {panel,paint,get};
}
