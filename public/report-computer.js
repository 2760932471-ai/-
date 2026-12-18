import {pluginConsent,pluginInfo,pluginCommand,pluginCall,siteLabels,reportIssues,reportTitles} from './report-extension.js';
// The page joins two separate connections. Only the one-time code and the
// local key go to loopback. Only the platform's own link goes to its API.
const base='http://127.0.0.1:17361/v1/';
const reports=Object.keys(reportTitles);
export const biExportTask='只用附件中的边界 BI 竞店上新报表做市场竞争分析。列出统计期间、店铺、商品、上新时间、价格和销量，引用文件名和来源行，说明缺失数据及判断依据。';
const offline='本机助手连接已断开，请重新连接。';
const expiredLease=()=>Object.assign(Error(reportIssues.lease),{browserHandoffIssue:'lease'});
const transient=error=>error.retryable||['busy','timeout','pluginMissing'].includes(error.browserHandoffIssue);
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const instructions='无法连接本机助手。请确认助手在这台电脑上运行，使用 Chrome 打开工作台，并允许工作台访问本地网络。';
async function desktop(peer,path,body={},timeout=60000,keepalive=false){
 let response;
 try{
  response=await fetch(base+path,{
   method:'POST',mode:'cors',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',redirect:'error',
   headers:{'Content-Type':'application/json','X-Report-Client':'1',...(peer?{'X-Report-Key':peer.key,'X-Report-Space':peer.space}:{})},
   body:JSON.stringify(body),signal:AbortSignal.timeout(timeout),keepalive
  });
 }catch{throw Object.assign(Error(instructions),{retryable:path==='status'});}
 const data=await response.json();
 if(!response.ok)throw Error(data.error||offline);
 return data;
}

export function createReportComputer({workspace,workspaceName,request,active,update,toast,canUse,serverReady=canUse}){
 const slot='reportComputer:'+workspace;
 let state,peer,restoring,modal,busy=false,unloading=false,stopping=false;
 let retryAfter=0,paused=false;
 const current=p=>peer===p&&active()&&!unloading;
 const uses=site=>reports.includes(site)&&state?.mode==='computer';
 const extension=site=>uses(site)&&!!state.extension;
 const interrupted=site=>extension(site)?'Chrome 插件已断开，请在当前工作空间重新连接。':offline;
 const granted=site=>!!peer?.extension&&peer.sites.some(row=>row.site===site);
 const supervised=site=>granted(site)&&peer.sites.some(row=>row.site===site&&row.supervised);
 const read=()=>{try{return JSON.parse(sessionStorage.getItem(slot));}catch{return null;}};
 const credentials=p=>({key:p.key,space:p.space,link:p.link,extension:p.extension,
  ...(p.extension?{device:p.device,approval:p.approval}:{})});
 function remember(p){
  paused=!p;
  try{
   if(p)sessionStorage.setItem(slot,JSON.stringify(credentials(p)));
   else sessionStorage.removeItem(slot);
  }catch{} // Storage may be disabled. This tab still works until reload.
 }
 function content(){
  if(!state||!canUse())return '';
  const local=state.mode==='computer';
  const connected=local&&state.connected;
  const plugin=!!state.extension;
  const label=connected?peer?plugin?'Chrome 插件已连接':'本机已连接':'其他标签页已连接':
   local?plugin?'Chrome 插件待连接':'本机待连接':serverReady()?'服务器':'未连接';
  const version=plugin&&connected&&/^\d+\.\d+\.\d+$/.test(peer?.pluginVersion)?' v'+peer.pluginVersion:'';
  const [major,minor,patch]=version?peer.pluginVersion.split('.').map(Number):[];
  const oldReader=major===1&&(minor<14||minor===14&&patch<11);
  const hint=plugin?connected&&peer?
    (peer.sites.length?'已授权'+siteLabels(peer.sites)+'。':'请勾选需要的报表网站。')+(peer.sites.some(row=>row.supervised)?peer.sites.some(row=>row.supervised&&!row.monitored)?'请更新并重新加载 Chrome 插件 v1.14.11，以支持生意参谋搜索排行和滚动监控。':'直接发任务，总控会根据页面选择下一步。请保持工作台标签页打开。':'当前仅支持固定报表。请更新插件并在「管理插件授权」中重新授权总控浏览。'):
    connected?'请在已连接的标签页操作。':'请在日常登录报表的 Chrome 中重新连接插件。':
   connected?peer?'所选报表使用这台电脑登录和取数。请保持助手和本标签页打开。':
   '请在连接助手的工作台标签页中登录已启用的报表网站。':local?
   '报表取数已暂停。可连接 Chrome 插件，用日常浏览器访问报表。':
   '使用 Chrome 插件可直接读取日常浏览器中的达摩盘、生意参谋、边界 BI 和已添加的蝉妈妈。';
  return `<div class="report-location">
   <div><strong>报表浏览器</strong><span ${plugin&&peer&&connected?'data-report-extension-connected':''} class="badge ${connected?'green':local?'pending':''}">${label}${version}</span>
    <p>${hint}</p>${oldReader?'<p>达摩盘商品读取、生意参谋首屏和边界 BI 上新监控修复需要 <a href="/cloud-browser.zip" download="chrome-connector-1.14.11.zip">新版插件 1.14.11</a>。覆盖原插件目录，在 Chrome 重新加载并刷新报表页和工作台。</p>':''}</div>
   <div class="report-location-actions">
    <button class="${plugin&&peer?'secondary':'primary'}" type="button" data-report-extension-connect>${plugin&&peer?'管理插件授权':'连接 Chrome 插件'}</button>
    ${plugin&&peer?'<button class="text-button" type="button" data-plugin-revoke>撤销插件授权</button>':''}
    ${connected&&peer?'<button class="text-button" type="button" data-computer-stop>'+(plugin?'断开插件':'断开本机')+'</button>':
      serverReady()?'<button class="secondary" type="button" data-computer-connect>'+(connected?'换到本机':'连接本机')+'</button>':''}
    ${local&&serverReady()?'<button class="text-button" type="button" data-computer-server>切回服务器</button>':''}
   </div></div>`;
 }
 function panel(){return '<div data-computer-panel>'+content()+'</div>';}
 function paint(){
  if(!active())return;
  for(const el of document.querySelectorAll('[data-computer-panel]'))el.innerHTML=content();
 }
 function status(next){
  if(!next||next.revision<state?.revision)return;
  const changed=state?.mode!==next.mode||state.connected!==next.connected||state.revision!==next.revision||state.extension!==next.extension||state.reconnectable!==next.reconnectable;
  state=next;
  if(changed)paint();
  // A status call may be older than the latest join. Recheck the server
  // before replacing a live link or acting on a new passive recovery offer.
  if(!next.connected&&(peer?.extension||changed&&next.reconnectable))void restore(true);
 }
 function leave(p,unloading=false){
  if(!p?.link)return;
  void fetch('/api/browser-sessions',{method:'POST',credentials:'same-origin',keepalive:true,
   headers:{'Content-Type':'application/json','X-Workspace-ID':workspace},
   body:JSON.stringify({action:'computerDisconnect',link:p.link,...(unloading?{unloading:true}:{})})}).catch(()=>{});
 }
 async function relay(p,command){
  if(!current(p)||!['read','scroll','confirm','release','configure'].includes(command.op)&&!(p.extension&&['observe','interact'].includes(command.op)))return;
  let result;
  try{
   const local=p.extension?await pluginCommand(p,command):await desktop(p,'command',command,48000);
   if(command.op==='configure'){result={sites:local.sites};if(p.extension)paint();}
   else if(command.op==='confirm')result={savedAt:local.savedAt,...(local.samePopup===true?{samePopup:true}:{})};
   else if(command.op==='release')result={released:true};
   else if(['observe','interact'].includes(command.op))result={condition:local.condition,tables:local.tables,url:local.url,section:local.section,controls:local.controls,portal:local.portal,scroll:local.scroll,scopeHash:local.scopeHash,...(local.market?{market:local.market}:{}),...(local.biShops?{biShops:local.biShops}:{})};
   else result={condition:local.condition,tables:local.tables,url:local.url,section:local.section};
  }catch(error){
   result={failed:true};
   if(p.extension){
    const condition=error.browserHandoffIssue||'unavailable';
    if(['observe','interact','read','scroll'].includes(command.op))result={condition};
    else result.condition=condition;
   }
  }
  // The server accepts an issued command ID only once. Retry delivery of
  // its result on network errors, never the command on the merchant page.
  const reply=()=>request('computerReply',{link:p.link,id:command.id,result});
  if(current(p))try{await reply();}catch(error){
   if(p.extension&&error.retryable&&current(p))await reply().catch(()=>{});
  }
 }
 async function pump(p){
  let failures=0,recover=false;
  while(current(p)){
   try{
    const next=await request('computerNext',{link:p.link},22000);
    if(!current(p))return;
    if(next.ended){recover=!!p.extension;break;}
    // The next request must be able to deliver a login confirmation for
    // another site while a business page is still rendering.
    if(next.command)void relay(p,next.command);
    else if(p.extension){
     const info=await pluginInfo(p);
     if(info.device!==p.device||info.approval!==p.approval||siteLabels(info.sites)!==siteLabels(p.sites))break;
    }else await desktop(p,'status',{},5000);
    failures=0;
   }catch(error){
    // Re-poll for pending work on this link. Never replay a merchant click.
    if(!p.extension){
     // Chrome may abort an outstanding long poll before dispatching pagehide.
     // Let that event keep the tab's pairing. Only re-poll for NEW work,
     // never retry a command, a form submission or an explicit disconnect.
     if(!error.retryable||++failures>2)break;
     await pause(350*failures);
     continue;
    }
    if(error.browserHandoffIssue==='disconnected'){recover=true;break;}
    if(!transient(error))break;
    failures=Math.min(8,failures+1);
    if(failures>=3&&error.browserHandoffIssue==='pluginMissing'){
     leave(p,true);recover=true;break;
    }
    if(failures===3)await restore(true);
    await pause(350*failures);
   }
  }
  if(current(p)&&!stopping){
   peer=null;
   state={...state,connected:false};
   if(recover){
    // Keep the original grant during temporary network or worker outages.
    // An explicit disconnect must never be sent for an interrupted poll.
    paint();
    await restore(true);
    return;
   }
   remember(null);leave(p);
   paint();toast(p.extension?'Chrome 插件已断开，请重新连接。':offline);update();
  }
 }
 async function joinPeer(p,info,config,resume=false){
  if(!active()||unloading||info.key!==config.plan.key)throw Error('网站已变更，请重新连接。');
  const previous=peer;
  if(p.extension){p.sites=info.sites;p.approval=info.approval;p.device=info.device;p.pluginVersion=info.pluginVersion;}
  const joined=await request('computerJoin',{...(p.extension?{extension:true,approval:info.approval}:{}),device:info.device,key:info.key,sites:info.sites,
   revision:config.revision,...(resume?{resume:true,link:p.link}:{})});
  p.link=joined.link;p.headed=info.headed;
  if(!active()||unloading){leave(p,true);return;}
  peer=p;remember(p);
  if(previous&&!previous.extension)void desktop(previous,'disconnect',{},8000).catch(()=>{});
  const {link,...location}=joined;
  state=location;
  paint();
  void pump(p);
 }
 async function resume(saved,attempt=0){
  const before=peer;
  try{
   const info=await request('computerInfo',{},6000);
   if(!active()||unloading||peer!==before||busy)return;
   const {plan,...location}=info;
   state=location;
   const same=saved&&info.mode==='computer'&&plan.id===saved.space&&!!info.extension===!!saved.extension;
   if(info.connected&&before&&same){paint();return;}
   if(before){peer=null;paint();}
   if(saved&&!same)throw Error();
   if(!saved&&(!info.extension||info.mode!=='computer'||!info.reconnectable||info.connected)){paint();return;}
   if(info.extension){
    // A cloned tab can inherit sessionStorage. Never displace a connected
    // tab. Let a slow pagehide release its link before attempting resume.
    if(info.connected){
     paint();
     if(!attempt){
      await pause(300);
      if(active()&&!unloading&&!peer&&!busy)return resume(saved,attempt+1);
     }
     return;
    }
    if(info.reconnectable===false)throw Error();
    const p={...saved,extension:true,space:plan.id,plan,workspace};
    const grant=await pluginInfo(p);
    if(!active()||unloading||peer||busy)return;
    if(!grant.sites.length||!grant.approval||!grant.device||
       saved?.approval&&grant.approval!==saved.approval||saved?.device&&grant.device!==saved.device)throw Error();
    await joinPeer(p,grant,info,true);
    return;
   }
   if(!saved.key)throw Error();
   let local=await desktop(saved,'status',{},6000);
   if(local.key!==info.plan.key)local=await desktop(saved,'command',{op:'configure',plan:info.plan});
   await joinPeer(saved,local,info,true);
  }catch(error){
   if(!active()||unloading||peer)return;
   if(transient(error)){
    if(attempt>=3)return;
    await pause(500*(attempt+1));
    if(active()&&!unloading&&!peer)return resume(saved,attempt+1);
    return;
   }
   remember(null);paint();
  }
 }
 function restore(force=false){
  if(restoring||busy||modal||paused||!canUse()||!active()||unloading||
     peer&&(!force||!peer.extension)||!force&&Date.now()<retryAfter)return restoring;
  const saved=peer?credentials(peer):read();
  if(!saved&&(!globalThis.chrome?.runtime?.sendMessage||!force&&state&&!state.reconnectable))return;
  retryAfter=Date.now()+5000;
  restoring=resume(saved).finally(()=>{restoring=null;});
  return restoring;
 }
 async function connect(code){
  const config=await request('computerInfo');
  if(!active()||unloading)return;
  const {info,key}=await desktop(null,'pair',{code,plan:config.plan},45000);
  const client={space:config.plan.id,key};
  try{await joinPeer(client,info,config);}
  catch(error){
   void desktop(client,'disconnect').catch(()=>{});
   throw error;
  }
  if(active())update();
 }
 function connectPlugin(site,after){
  if(modal||busy||!active()||!canUse())return;
  modal=pluginConsent({workspace,workspaceName,site,active,request,
   async join(p,info,config){
    await restoring;
    busy=stopping=true;
    try{await joinPeer(p,info,config);}finally{busy=stopping=false;}
   },
   done(ok){
    modal=null;
    if(!ok||!active())return;
    update();
    if(site&&!granted(site)){toast('当前网站未勾选，可在「管理插件授权」中添加。');return;}
    toast(peer?.sites.some(row=>row.supervised)?'总控浏览已授权，可以直接发任务。':'Chrome 插件已连接，当前为固定报表模式。');
    after?.();
   }
  });
 }
 function prompt(after,{bi,server}={}){
  if(modal||busy||!active()||!canUse())return;
  const dialog=modal=document.createElement('dialog');
  dialog.id='report-computer-dialog';
  dialog.setAttribute('aria-labelledby','computer-title');
  dialog.innerHTML=`<form autocomplete="off">
   <header><h2 id="computer-title">${bi?'打开边界 BI':'连接本机浏览器'}</h2>
    <p data-computer-workspace></p></header>
   ${bi?`<section class="bi-direct">
     <strong>直接用这台电脑打开</strong>
     <p>在新标签页登录并导出报表，无需助手。普通浏览器的登录状态仅供你使用。</p>
     <div><a data-bi-direct target="_blank" rel="noopener noreferrer">打开边界 BI ↗</a>
      <button type="button" class="secondary" data-bi-import>用导出表新建任务</button></div>
     <p data-bi-host></p>
     <input type="file" accept=".csv,.xlsx" hidden data-bi-file aria-label="选择边界 BI 导出表">
    </section><h3>让工作台自动取数</h3>`:''}
   <button class="secondary" type="button" data-pair-plugin>改用 Chrome 插件</button>
   <p>配对后，已启用的报表网站使用本机网络。每个空间需分别配对。</p>
   ${bi?`<details class="bi-network"><summary>在大陆使用代理，页面仍显示新加坡</summary>
    <p>本机助手访问边界 BI 时会跳过系统代理。若使用 Clash，请切到规则模式，在自定义规则最上方添加下方规则并重载，再重开边界 BI。</p>
    <div><code>DOMAIN-SUFFIX,ecbis.cn,DIRECT</code><button type="button" class="text-button" data-copy-bi-rule>复制规则</button></div>
    <p>在连接记录里确认 ecbis.cn 使用 DIRECT。全局 VPN 或 TUN 仍可能接管流量，可在允许时暂停后重试。以 BI 页面显示的归属地、账号和报表为准。</p>
   </details>`:''}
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
   <footer>${server?'<button type="button" class="text-button" data-bi-server>仍用服务器登录</button>':''}
    <button type="button" class="text-button" data-computer-close>取消</button>
    <button type="submit" class="primary" data-computer-submit>${bi?'连接本机并登录':'连接本机'}</button></footer>
   </form>`;
  const form=dialog.querySelector('form'),input=form.querySelector('[data-computer-code]'),error=form.querySelector('[role=alert]');
  const submit=form.querySelector('[type=submit]'),close=form.querySelector('[data-computer-close]');
  const label=submit.textContent;
  dialog.querySelector('[data-computer-workspace]').textContent='当前空间「'+workspaceName()+'」。'+(server?
   '云端登录使用服务器 IP，可能被识别为新加坡。':'请在能访问报表的电脑上操作。');
  function hide(){
   input.value='';
   dialog.close();dialog.remove();modal=null;
  }
  close.onclick=hide;
  form.querySelector('[data-pair-plugin]').onclick=()=>{if(!busy){hide();connectPlugin(bi?'bi':undefined,after);}};
  if(bi){
   const link=form.querySelector('[data-bi-direct]'),file=form.querySelector('[data-bi-file]');
   link.href=bi.url.href;
   const copy=form.querySelector('[data-copy-bi-rule]');
   copy.onclick=async()=>{
    try{await navigator.clipboard.writeText(form.querySelector('.bi-network code').textContent);copy.textContent='已复制';}
    catch{copy.textContent='请手动复制';}
   };
   form.querySelector('[data-bi-host]').textContent=bi.url.hostname+' · 支持 CSV、XLSX';
   form.querySelector('[data-bi-import]').onclick=()=>{if(!busy)file.click();};
   file.onchange=()=>{
    if(busy||!active()||!file.files.length)return;
    const selected=file.files[0];
    if(!/\.(csv|xlsx)$/i.test(selected.name)){
     error.hidden=false;error.textContent='请使用 CSV 或 XLSX 格式的导出表。';return;
    }
    hide();bi.importFile(biExportTask,selected);
   };
   if(server)form.querySelector('[data-bi-server]').onclick=()=>{
    if(busy||!active())return;
    hide();server();
   };
  }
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
    if(active())toast(bi?'本机已连接，正在打开边界 BI。':'本机已连接。请在本机分别登录需要的报表网站。');
   }catch(err){
    error.hidden=false;error.textContent=err.message||instructions;input.focus();
   }finally{
    busy=submit.disabled=close.disabled=false;submit.textContent=label;
   }
   if(!modal&&active()&&peer)after?.();
  };
  document.body.append(dialog);dialog.showModal();
  if(!bi)input.focus();
 }
 async function stop(server,revoke=false){
  if(busy||!active()||!state)return;
  if(server&&!confirm('切回服务器后，报表网站将使用服务器的网络和独立会话。确定切换？'))return;
  if(!server&&!peer)return;
  if(revoke&&(!peer?.extension||!confirm('撤销此空间全部报表插件授权并断开连接？Chrome 中的网站登录状态保留。')))return;
  busy=stopping=true;
  const old=peer;
  try{
   if(revoke)await pluginCall(old,'revoke');
   state=server?await request('computerServer',{revision:state.revision}):await request('computerDisconnect',{link:old.link});
   peer=null;
   remember(null);
   if(old&&!old.extension)await desktop(old,'disconnect',{},8000).catch(()=>{});
   paint();update();
  }catch(err){toast(err.message);}
  finally{busy=stopping=false;}
 }
 document.addEventListener('click',event=>{
  const el=event.target.closest('[data-computer-connect],[data-computer-server],[data-computer-stop],[data-report-extension-connect],[data-plugin-revoke]');
  if(!el||el.disabled||!canUse()||!active())return;
  if(el.hasAttribute('data-report-extension-connect'))connectPlugin();
  else if(el.hasAttribute('data-plugin-revoke'))void stop(false,true);
  else if(el.hasAttribute('data-computer-connect'))prompt();
  else void stop(el.hasAttribute('data-computer-server'));
 });
 window.addEventListener('pagehide',()=>{
  unloading=true;
  leave(peer,true);peer=null;
 });
 window.addEventListener('pageshow',()=>{unloading=false;void restore(true);});
 window.addEventListener('online',()=>{void restore(true);});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)void restore(true);});

 async function start(v,options){
  const p=uses(v.site)?peer:null;
  if(uses(v.site)&&!p)throw Error(interrupted(v.site));
  const lease=await request('start',{site:v.site,includeFrame:true,...options,...(p?{link:p.link}:{})},70000);
  if(!lease.computer)return lease;
  try{
   if(!p||!current(p))throw Error(interrupted(v.site));
   if(p.extension){
    if(!v.dialog.isConnected)throw Error('核对窗口已关闭。');
    const {sessionId:id,reportSelector:selector}=lease;
    const opened=await pluginCall(p,'open',{site:v.site,lease:id,selector,supervised:supervised(v.site)});
    v.local={peer:p,id,selector,automatic:true,progress:opened.automatic===true,supervised:opened.supervised===true};
    return lease;
   }
   const local=await desktop(p,'manual',{action:'start',site:v.site,includeFrame:true,lease:lease.sessionId,entry:options.entry},70000);
   v.local={peer:p,id:local.sessionId};
   return {...lease,...local,sessionId:lease.sessionId,ttlMs:Math.min(lease.ttlMs,local.ttlMs)};
  }catch(error){
   if(active())await request('cancel',{site:v.site,sessionId:lease.sessionId}).catch(()=>{});
   throw error;
  }
 }
 async function manual(v,action,extra){
  const {peer:p,id}=v.local;
  // A recovered link cannot finish a receipt issued to the old one. The
  // retry button must start a new lease instead of resending that receipt.
  if(action!=='cancel'&&!current(p))throw p.extension?expiredLease():Error(interrupted(v.site));
  if(p.extension){
   const {site}=v,{selector,automatic}=v.local;
   const params={site,lease:id,selector,supervised:v.local.supervised};
   // Newer plugins clear the manual tab marker too. Older versions
   // accept cancellation only for a DMP navigation check.
   if(action==='cancel')return pluginCommand(p,{site,op:'cancelCheck',lease:id}).catch(()=>{});
   if(action==='landing')return pluginCall(p,'open',params);
   if(automatic&&action==='progress')return pluginCommand(p,{site,op:'progress',lease:id});
   if(automatic&&action==='auto')return pluginCommand(p,{...params,op:'check'});
   if(action!=='finish')throw Error('请直接操作 Chrome 中的报表。');
   const result=automatic&&extra.receipt?extra:await pluginCommand(p,{...params,op:'check'});
   if(!result.receipt)throw Error(reportIssues[result.condition]||reportIssues.unavailable);
   if(!current(p)||v.sessionId!==id||!v.dialog.isConnected)throw expiredLease();
   const answer=await request('finish',{site,sessionId:id,receipt:result.receipt},20000);
   if(automatic&&answer.saved&&current(p)){
    p.checked={site,section:v.local.supervised?'':result.section||'可见表格',time:new Date().toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'})};
   }
   return answer;
  }
  if(!v.receipt){
   const result=await desktop(p,'manual',{action,site:v.site,lease:v.sessionId,sessionId:id,...extra},60000,action==='cancel');
   if(action!=='finish')return result;
   if(!result.saved||!result.receipt)throw Error('本机未确认登录，请检查登录状态。');
   v.receipt=result.receipt;
  }
  if(action==='finish'&&current(p))
   return request('finish',{site:v.site,sessionId:v.sessionId,receipt:v.receipt},60000);
 }
 return {panel,status,restore,prompt,start,manual,uses,extension,granted,supervised,connectPlugin,
  pluginVersion:()=>peer?.extension&&current(peer)&&state?.connected?peer.pluginVersion:undefined,
  checked:site=>granted(site)&&peer.checked?.site===site?peer.checked:null,hosted:()=>!!state?.hosted,
  connected:()=>!!peer,available:()=>!!state,headed:()=>peer?.headed};
}
