// Only the installed Chrome extension can handle these messages. Each request
// is rechecked against its workbench tab, workspace and approved endpoints.
const id='mbbgfpiakdofbpceibocmbbnenocfdeb';
const missing='未检测到新版报表插件。请在当前 Chrome 中安装或更新到 v1.14.12，再点「重新检测」。';
export const reportTitles={dmp:'达摩盘',sycm:'生意参谋',bi:'边界 BI',chanmama:'蝉妈妈'};
export const siteLabels=sites=>sites.map(row=>reportTitles[row.site]).filter(Boolean).join('、');
export const reportIssues={
 login:'请在 Chrome 标签页完成登录或验证。',
 portal:'当前是达摩盘首页，暂未识别到可操作的入口。请确认当前店铺和可用菜单。',
 grant:'本空间尚未授权此网站或授权已变更，请在插件中勾选该网站。',
 pluginPermission:'Chrome 没有授予插件所需的网站访问权限。请重新连接并允许访问。',
 workspace:'工作台标签页或工作空间已切换，请从原工作空间重新连接。',
 disconnected:'报表插件与本工作台的连接已断开，请在当前空间重新连接。',
 pluginMissing:missing,
 busy:'插件正在处理该网站，请稍后重试。',
 timeout:'等待插件回复超时，请确认网页加载完成后重试。',
 lease:'本次接管已结束，请重新打开网站。',
 ambiguous:'旧版插件或固定报表模式无法区分入口，请更新插件并授权总控浏览。',
 popup:'报表控件受遮挡，请在原 Chrome 标签页核对浮层或弹窗。',
 accountChoice:'无法确定唯一的店铺或账号。请在 Chrome 里确认当前店铺后重试。',
 multipleTabs:'同一次操作打开了多个标签页。请保留任务所需的页面后重试。',
 unapproved:'页面地址未通过只读报表校验，已停止读取。请先核对插件版本、网站域名和报表路径。',
 changed:'页面地址已变化或标签页已关闭。请重试。若入口已更新，请在常用网站编辑网址。',
 loading:'报表仍在加载。请确认表格已显示后再重试。',
 permission:'当前账号没有访问权限，请在 Chrome 核对店铺和报表权限。',
 region:'网站限制当前网络访问。请在符合网站要求的网络下打开，或使用授权导出表。',
 empty:'未找到可核对的表格。请检查报表地址、筛选条件与表头。只有图表时可改用授权导出表。',
 unavailable:'暂时无法读取。请检查插件的网站访问权限，再重试。'
};
const pluginIssue={
 report_grant:'grant',report_permission:'pluginPermission',report_workspace:'workspace',
 report_busy:'busy',report_lease:'lease',report_request:'grant',report_unavailable:'unavailable'
};
function pluginProblem(issue,message){
 return Object.assign(Error(message||reportIssues[issue]),{browserHandoffIssue:issue});
}
export function pluginCall(p,action,fields={},timeout=6000){
 return new Promise((resolve,reject)=>{
  const runtime=globalThis.chrome?.runtime;
  if(!runtime?.sendMessage)return reject(pluginProblem('pluginMissing'));
  const timer=setTimeout(()=>reject(pluginProblem('timeout')),timeout);
  const {workspace,plan,approval}=p;
  const sites=plan.sites.map(({site,endpoint,epoch})=>({site,endpoint,epoch}));
  try{
   runtime.sendMessage(id,{op:'reportBrowser',action,workspace,plan:{id:plan.id,sites},approval,...fields},reply=>{
    clearTimeout(timer);
    if(runtime.lastError||!reply?.installed)return reject(pluginProblem('pluginMissing'));
    if(!reply.value){
     if(reply.code==='report_request'&&sites.some(row=>row.site==='chanmama')&&['status','authorize'].includes(action))
      return reject(pluginProblem('pluginMissing'));
     const issue=Object.hasOwn(pluginIssue,reply.code)?pluginIssue[reply.code]:'unavailable';
     if(!reply.code&&p.sites?.some(row=>row.supervised)){
      return reject(pluginProblem('pluginMissing','请更新 Chrome 插件到 v1.14.12，重新加载插件后刷新工作台。'));
     }
     return reject(pluginProblem(issue,reply.error));
    }
    resolve(reply.value);
   });
  }catch{clearTimeout(timer);reject(pluginProblem('pluginMissing'));}
 });
}
export async function pluginInfo(p,pending){
 const result=await pluginCall(p,'status',{pending});
 if(!Array.isArray(result.sites))throw Error(missing);
 return {...result,key:p.plan.key};
}
export async function pluginCommand(p,command){
 if(command.op==='configure'){
  if(command.plan.id!==p.plan.id)throw Error('工作空间已切换，请重新连接插件。');
  p.plan=command.plan;
  p.checked=null;
  const info=await pluginInfo(p);
  p.sites=info.sites;
  return info;
 }
 return pluginCall(p,'command',{site:command.site,command},command.op==='check'?(command.site==='dmp'?30000:15000):command.op==='progress'?3500:38000);
}

// Consent is displayed by the extension, outside the workbench. Wait for the
// exact approval nonce; an older grant must not complete a new request.
export function pluginConsent({workspace,workspaceName,site,request,join,active,done}){
 const dialog=document.createElement('dialog');
 dialog.className='report-extension-dialog';
 dialog.setAttribute('aria-labelledby','plugin-title');
 dialog.innerHTML=`<h2 id="plugin-title">连接 Chrome 插件</h2>
  <p>在平时登录商家网站的 Chrome 里操作。授权后，总控可以查看所选网站的菜单和业务表格，选择只读入口。登录信息留在 Chrome。</p>
  <p role="status"></p>
  <div data-plugin-setup hidden><ol><li><a href="/cloud-browser.zip" download="chrome-connector-1.14.12.zip">下载插件 v1.14.12 ↓</a> 并解压。</li>
  <li>打开 <code>chrome://extensions</code>，开启开发者模式，选择「加载已解压的扩展程序」。已有旧版可覆盖原文件夹并重新加载。</li>
  <li>选择包含 manifest.json 的目录，回到这里重新检测。</li></ol></div>
  <footer><button type="button" class="secondary" data-dismiss>取消</button><button type="button" class="primary" data-retry hidden>重新检测</button></footer>`;
 const notice=dialog.querySelector('[role=status]'),setup=dialog.querySelector('[data-plugin-setup]');
 const retry=dialog.querySelector('[data-retry]'),cancel=dialog.querySelector('[data-dismiss]');
 function close(success){
  if(!dialog.open)return;
  dialog.close();dialog.remove();done(success);
 }
 async function begin(){
  retry.hidden=setup.hidden=true;
  notice.textContent='正在检测 Chrome 插件…';
  try{
   const config=await request('computerInfo');
   if(!dialog.open||!active())return close(false);
   const p={extension:true,workspace,plan:config.plan,space:config.plan.id};
   const {approval}=await pluginCall(p,'authorize',{site,workspaceName:workspaceName()});
   if(!approval)throw Error(missing);
   notice.textContent='请在插件确认页勾选需要的网站并允许访问。授权完成后会自动连接。';
   const until=Date.now()+300000;
   while(dialog.open&&active()&&Date.now()<until){
    await new Promise(resolve=>setTimeout(resolve,700));
    if(!dialog.open||!active())return close(false);
    const info=await pluginInfo(p,approval);
    if(!dialog.open||!active())return close(false);
    if(info.approval===approval&&info.sites.length){
     cancel.disabled=true;
     notice.textContent='正在连接所选报表…';
     await join(p,info,config);
     close(true);return;
    }
    if(info.pending===false)throw Error('授权已取消。需要连接时可重新检测。');
   }
   if(!active())return close(false);
   throw Error('授权请求已过期，请重新检测。');
  }catch(error){
   cancel.disabled=false;notice.textContent=error.message;
   retry.hidden=false;setup.hidden=error.message!==missing;
  }
 }
 retry.onclick=begin;
 cancel.onclick=()=>close(false);
 dialog.oncancel=e=>{e.preventDefault();if(!cancel.disabled)close(false);};
 document.body.append(dialog);dialog.showModal();void begin();
 return dialog;
}
