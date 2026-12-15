// The page joins two separate connections. Only the one-time code and the
// local key go to loopback. Only the platform's own link goes to its API.
const base='http://127.0.0.1:17361/v1/';
const reports=['sycm','dmp','bi'];
const offline='本机助手连接已断开，请重新连接。';
const instructions='无法连接本机助手。请确认助手在这台电脑上运行，使用 Chrome 打开工作台，并允许工作台访问本地网络。';
async function desktop(peer,path,body={},timeout=60000,keepalive=false){
 let response;
 try{
  response=await fetch(base+path,{
   method:'POST',mode:'cors',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',redirect:'error',
   headers:{'Content-Type':'application/json','X-Report-Client':'1',...(peer?{'X-Report-Key':peer.key,'X-Report-Space':peer.space}:{})},
   body:JSON.stringify(body),signal:AbortSignal.timeout(timeout),keepalive
  });
 }catch{throw Error(instructions);}
 const data=await response.json();
 if(!response.ok)throw Error(data.error||offline);
 return data;
}

export function createReportComputer({workspace,request,active,update,toast,canUse}){
 const slot='reportComputer:'+workspace;
 let state,peer,restoring,modal,busy=false,unloading=false,stopping=false;
 const current=p=>peer===p&&active()&&!unloading;
 const uses=site=>reports.includes(site)&&state?.mode==='computer';
 const read=()=>{try{return JSON.parse(sessionStorage.getItem(slot));}catch{return null;}};
 function remember(p){
  try{
   if(p)sessionStorage.setItem(slot,JSON.stringify({key:p.key,space:p.space,link:p.link}));
   else sessionStorage.removeItem(slot);
  }catch{} // Storage may be disabled. This tab still works until reload.
 }
 function content(){
  if(!state||!canUse())return '';
  const local=state.mode==='computer';
  const connected=local&&state.connected;
  const label=connected?peer?'本机已连接':'其他标签页已连接':local?'本机待连接':'服务器';
  const hint=connected?peer?'生意参谋、达摩盘和边界 BI 使用这台电脑登录和取数。请保持助手和本标签页打开。':
   '请在连接助手的工作台标签页中登录这三个报表网站。':local?
   '报表取数已暂停。请在有访问权限的电脑上重新连接，服务端不会自动接手。':
   '生意参谋、达摩盘和边界 BI 使用工作台服务器的网络。若受地区限制，可连接能访问这些网站的电脑。';
  return `<div class="report-location">
   <div><strong>报表浏览器</strong><span class="badge ${connected?'green':local?'pending':''}">${label}</span>
    <p>${hint}</p></div>
   <div class="report-location-actions">
    ${connected&&peer?'<button class="secondary" type="button" data-computer-stop>断开本机</button>':
      '<button class="secondary" type="button" data-computer-connect>'+(connected?'换到本机':'连接本机')+'</button>'}
    ${local?'<button class="text-button" type="button" data-computer-server>切回服务器</button>':''}
   </div></div>`;
 }
 function panel(){return '<div data-computer-panel>'+content()+'</div>';}
 function paint(){
  if(!active())return;
  for(const el of document.querySelectorAll('[data-computer-panel]'))el.innerHTML=content();
 }
 function status(next){
  if(!next||next.revision<state?.revision)return;
  const changed=state?.mode!==next.mode||state.connected!==next.connected||state.revision!==next.revision;
  state=next;
  if(changed)paint();
 }
 function leave(p){
  if(!p?.link)return;
  void fetch('/api/browser-sessions',{method:'POST',credentials:'same-origin',keepalive:true,
   headers:{'Content-Type':'application/json','X-Workspace-ID':workspace},
   body:JSON.stringify({action:'computerDisconnect',link:p.link})}).catch(()=>{});
 }
 async function relay(p,command){
  if(!current(p)||!['read','scroll','confirm','release','configure'].includes(command.op))return;
  let result;
  try{
   const local=await desktop(p,'command',command,48000);
   if(command.op==='configure')result={sites:local.sites};
   else if(command.op==='confirm')result={savedAt:local.savedAt};
   else if(command.op==='release')result={released:true};
   else result={condition:local.condition,tables:local.tables,url:local.url,section:local.section};
  }catch{result={failed:true};}
  if(current(p))await request('computerReply',{link:p.link,id:command.id,result}).catch(()=>{});
 }
 async function pump(p){
  try{
   while(current(p)){
    const next=await request('computerNext',{link:p.link},22000);
    if(!current(p)||next.ended)break;
    // The next request must be able to deliver a login confirmation for
    // another site while a business page is still rendering.
    if(next.command)void relay(p,next.command);
    else await desktop(p,'status',{},5000);
   }
  }catch{/* Keep the server in computer mode. Never switch networks on failure. */}
  if(current(p)&&!stopping){
   peer=null;remember(null);leave(p);
   state={...state,connected:false};
   paint();toast(offline);update();
  }
 }
 async function join(p,info,config,resume=false){
  if(!active()||unloading||info.key!==config.plan.key)throw Error('网站已变更，请重新连接。');
  const joined=await request('computerJoin',{device:info.device,key:info.key,sites:info.sites,
   revision:config.revision,...(resume?{resume:true,link:p.link}:{})});
  p.link=joined.link;p.headed=info.headed;
  if(!active()||unloading){leave(p);return;}
  peer=p;remember(p);
  const {link,...location}=joined;
  state=location;
  paint();
  void pump(p);
 }
 async function resume(saved){
  try{
   const info=await request('computerInfo');
   if(info.mode!=='computer'||info.plan.id!==saved.space||!saved.key)throw Error();
   let local=await desktop(saved,'status',{},6000);
   if(local.key!==info.plan.key)local=await desktop(saved,'command',{op:'configure',plan:info.plan});
   await join(saved,local,info,true);
  }catch{remember(null);}
 }
 function restore(){
  if(restoring||peer||busy||!canUse()||!active()||unloading)return restoring;
  const saved=read();
  if(saved)restoring=resume(saved).finally(()=>{restoring=null;});
  return restoring;
 }
 async function connect(code){
  const config=await request('computerInfo');
  if(!active()||unloading)return;
  const {info,key}=await desktop(null,'pair',{code,plan:config.plan},45000);
  const client={space:config.plan.id,key};
  try{await join(client,info,config);}
  catch(error){
   void desktop(client,'disconnect').catch(()=>{});
   throw error;
  }
  if(active())update();
 }
 function prompt(after){
  if(modal||busy||!active()||!canUse())return;
  const dialog=modal=document.createElement('dialog');
  dialog.id='report-computer-dialog';
  dialog.setAttribute('aria-labelledby','computer-title');
  dialog.innerHTML=`<form autocomplete="off">
   <header><h2 id="computer-title">连接本机浏览器</h2>
    <p>生意参谋、达摩盘和边界 BI 将在此电脑上登录和取数。请使用网站允许的网络。</p></header>
   <ol>
    <li><strong>在这台电脑上启动助手</strong>
     <a href="/report-computer.zip" download="report-computer.zip">下载本机助手 ↓</a>
     <p>解压后，Mac 打开「启动本机浏览器.command」，Windows 打开「启动本机浏览器.cmd」。请保留助手窗口。</p></li>
    <li><label for="computer-code">输入助手显示的一次性连接码</label>
     <input type="password" id="computer-code" data-computer-code required autocomplete="off" spellcheck="false" autocapitalize="off"
      data-1p-ignore data-lpignore="true" maxlength="24" placeholder="12 位连接码，可直接粘贴">
     <p>连接码 15 分钟内有效。如果 Chrome 询问能否访问本地网络，请选「允许」。</p></li>
   </ol>
   <p class="report-privacy">登录画面和会话留在本机。保存后，本空间可读取授权报表的指定字段和来源。任务运行时请保持本标签页打开。</p>
   <p role="alert" hidden></p>
   <footer><button type="button" class="text-button" data-computer-close>取消</button>
    <button type="submit" class="primary" data-computer-submit>连接本机</button></footer>
   </form>`;
  const form=dialog.querySelector('form'),input=form.querySelector('input'),error=form.querySelector('[role=alert]');
  const submit=form.querySelector('[type=submit]'),close=form.querySelector('[data-computer-close]');
  function hide(){
   input.value='';
   dialog.close();dialog.remove();modal=null;
  }
  close.onclick=hide;
  dialog.oncancel=e=>{e.preventDefault();if(!busy)hide();};
  form.onsubmit=async e=>{
   e.preventDefault();
   if(busy)return;
   const code=input.value.replace(/[\s-]/g,'');
   if(!/^[\da-f]{12}$/i.test(code)){
    error.hidden=false;error.textContent='请核对助手窗口内的 12 位连接码。';input.focus();return;
   }
   busy=submit.disabled=close.disabled=true;submit.textContent='连接中…';error.hidden=true;
   input.value='';
   try{
    await restoring;
    await connect(code);hide();
    if(active())toast('本机已连接。请在本机分别登录需要的报表网站。');
   }catch(err){
    error.hidden=false;error.textContent=err.message||instructions;input.focus();
   }finally{
    busy=submit.disabled=close.disabled=false;submit.textContent='连接本机';
   }
   if(!modal&&active()&&peer)after?.();
  };
  document.body.append(dialog);dialog.showModal();
  input.focus();
 }
 async function stop(server){
  if(busy||!active()||!state)return;
  if(server&&!confirm('切回服务器后，这三个网站将使用服务器的网络和独立会话。确定切换？'))return;
  if(!server&&!peer)return;
  busy=stopping=true;
  const old=peer;
  try{
   state=server?await request('computerServer',{revision:state.revision}):await request('computerDisconnect',{link:old.link});
   peer=null;
   remember(null);
   if(old)await desktop(old,'disconnect',{},8000).catch(()=>{});
   paint();update();
  }catch(err){toast(err.message);}
  finally{busy=stopping=false;}
 }
 document.addEventListener('click',event=>{
  const el=event.target.closest('[data-computer-connect],[data-computer-server],[data-computer-stop]');
  if(!el||el.disabled||!canUse()||!active())return;
  if(el.hasAttribute('data-computer-connect'))prompt();
  else void stop(el.hasAttribute('data-computer-server'));
 });
 window.addEventListener('pagehide',()=>{
  unloading=true;
  leave(peer);peer=null;
 });
 window.addEventListener('pageshow',()=>{unloading=false;void restore();});

 async function start(v,options){
  const p=uses(v.site)?peer:null;
  if(uses(v.site)&&!p)throw Error(offline);
  const lease=await request('start',{site:v.site,includeFrame:true,...options,...(p?{link:p.link}:{})},70000);
  if(!lease.computer)return lease;
  try{
   if(!p||!current(p))throw Error(offline);
   const local=await desktop(p,'manual',{action:'start',site:v.site,includeFrame:true,lease:lease.sessionId,entry:options.entry},70000);
   v.local={peer:p,id:local.sessionId};
   return {...lease,...local,sessionId:lease.sessionId,ttlMs:Math.min(lease.ttlMs,local.ttlMs)};
  }catch(error){
   if(active())void request('cancel',{site:v.site,sessionId:lease.sessionId}).catch(()=>{});
   throw error;
  }
 }
 async function manual(v,action,extra){
  const {peer:p,id}=v.local;
  if(action!=='cancel'&&!current(p))throw Error(offline);
  if(!v.receipt){
   const result=await desktop(p,'manual',{action,site:v.site,lease:v.sessionId,sessionId:id,...extra},60000,action==='cancel');
   if(action!=='finish')return result;
   if(!result.saved||!result.receipt)throw Error('本机未确认登录，请检查登录状态。');
   v.receipt=result.receipt;
  }
  if(action==='finish'&&current(p))
   return request('finish',{site:v.site,sessionId:v.sessionId,receipt:v.receipt},60000);
 }
 return {panel,status,restore,prompt,start,manual,uses,
  connected:()=>!!peer,available:()=>!!state,headed:()=>peer?.headed};
}
