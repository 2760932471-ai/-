// This is an explicit, revocable grant to open searches only. Do not
// persist a general platform pairing or enable access to unrelated tabs.
const forgetSearch=document.querySelector('#forget-search');
const popupStatus=document.querySelector('#status');
if(chrome.storage.local){
 chrome.storage.local.get('searchGrant').then(({searchGrant})=>{
  if(!searchGrant)return;
  forgetSearch.hidden=false;
  popupStatus.textContent='已授权 '+searchGrant.scope+' · 工作空间 '+searchGrant.workspace+'。';
 });
}
document.querySelector('#allow-search').onclick=async()=>{
 try{
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
  const [probe]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:()=>({
   workspace:document.querySelector('[data-cloud-workspace]')?.dataset.cloudWorkspace,
   secure:isSecureContext,scope:location.origin+location.pathname,route:location.hash
  })});
  const {scope,workspace,secure,route}=probe.result;
  const page=new URL(scope);
  if(!secure||!workspace||!/^#(?:ai-config\/(?:connectors|market)(?:\/|$)|overview\/goal\/[a-zA-Z0-9_-]{1,80}(?:\/|$))/.test(route))throw Error('请在工作台打开「AI 基础能力配置 → 连接器」，再点此按钮。');
  if(!(page.protocol==='https:'&&(page.hostname.endsWith('.app.github.dev')||
    page.hostname==='2760932471-ai.github.io'&&page.pathname.startsWith('/-/'))||
    page.protocol==='http:'&&['127.0.0.1','localhost'].includes(page.hostname)))
   throw Error('此地址支持当前标签页配对，请选择「连接商品工作台」。');
  if(tab.incognito)throw Error('无痕窗口请使用当前标签页配对。');
  await chrome.storage.local.set({searchGrant:{scope,workspace}});
  forgetSearch.hidden=false;
  await chrome.scripting.executeScript({target:{tabId:tab.id,documentIds:[probe.documentId]},func:()=>document.dispatchEvent(new Event('commerce-cloud-ready'))});
  popupStatus.textContent='已允许此工作空间自动打开 1688。搜索方向确定后即可继续。';
 }catch(e){popupStatus.textContent=e.message;}
};
forgetSearch.onclick=async()=>{
 await chrome.storage.local.remove('searchGrant');
 forgetSearch.hidden=true;
 popupStatus.textContent='已撤销自动打开授权。当前标签页的商品工作台连接可在工作台中单独断开。';
};

document.querySelector('#pair').onclick=async()=>{
 const status=document.querySelector('#status');
 try{
  const granted=await chrome.permissions.request({origins:['https://*.meituan.com/*','https://*.goofish.com/*','https://detail.1688.com/*']});
  if(!granted)throw Error('请允许连接器访问支持的平台页面，再连接工作空间。');
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
  const [probe]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:()=>({
   workspace:document.querySelector('[data-cloud-workspace]')?.dataset.cloudWorkspace,
   secure:isSecureContext,scope:location.origin+location.pathname
  })});
  if(!probe.result.secure)throw Error('请通过 HTTPS 或 localhost 打开工作台后配对。');
  if(!probe.result.workspace)throw Error('请切换到 1688 选品任务页，或云电脑浏览器页面，再点击扩展配对。');
  await chrome.storage.session.set({pair:{tabId:tab.id,doc:probe.documentId,workspace:probe.result.workspace,scope:probe.result.scope}});
  await chrome.scripting.executeScript({target:{tabId:tab.id,documentIds:[probe.documentId]},files:['bridge.js']});
  status.textContent='已连接。工作台会自动识别同一窗口中的平台页面。';
 }catch(e){status.textContent=e.message;}
};

document.querySelector('#pair-cdp').onclick=async()=>{
 const status=document.querySelector('#status');
 try{
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
  const [probe]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:()=>({
   workspace:document.querySelector('[data-cloud-workspace]')?.dataset.cloudWorkspace,
   entryUrl:document.querySelector('[data-cdp-entry]')?.dataset.cdpEntry,
   scope:location.origin+location.pathname,secure:isSecureContext
  })});
  if(!probe?.result?.workspace||!probe.result.secure||!probe.result.entryUrl)throw Error('请打开有浏览器预览步骤的工作台任务页，再连接。');
  const url=new URL(probe.result.entryUrl);
  if(url.protocol!=='https:'&&!(url.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(url.hostname)))throw Error('CDP 入口需使用 HTTPS 页面地址，本机测试页可使用 HTTP。');
  if(url.username||url.password||url.search)throw Error('CDP 页面地址不能包含账号、密码或查询参数。');
  if(url.hash&&!/^#!?\/(?:[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*\/?)?$/.test(url.hash))throw Error('页面片段仅支持 #/ 或 #!/ 开头的静态路径，不能包含查询参数。');
  await chrome.storage.session.set({cdpPair:{tabId:tab.id,windowId:tab.windowId,doc:probe.documentId,workspace:probe.result.workspace,scope:probe.result.scope,entryUrl:url.href}});
  document.querySelector('#unbind-cdp').hidden=false;
  await chrome.scripting.executeScript({target:{tabId:tab.id,documentIds:[probe.documentId]},files:['bridge.js']});
  status.textContent='工作台已连接。请转到 '+url.host+' 的预览页，在此窗口授权。';
 }catch(error){status.textContent=error.message;}
};

const unbindCdp=document.querySelector('#unbind-cdp');
chrome.storage.session.get('cdpPair').then(({cdpPair})=>{unbindCdp.hidden=!cdpPair;});
unbindCdp.onclick=async()=>{
 await chrome.storage.session.remove('cdpPair');
 unbindCdp.hidden=true;
 document.querySelector('#status').textContent='CDP 连接已解除。';
};

document.querySelector('#authorize-cdp').onclick=async()=>{
 const status=document.querySelector('#status');
 try{
  const {cdpPair}=await chrome.storage.session.get('cdpPair');
  if(!cdpPair)throw Error('请先回到预览任务页连接 CDP 工作台。');
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
  if(tab.windowId!==cdpPair.windowId||tab.url!==cdpPair.entryUrl||tab.id===cdpPair.tabId)throw Error('请在相同窗口打开已登记的 CDP 预览页面，再授权。');
  const [probe]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:()=>location.href});
  if(probe.result!==cdpPair.entryUrl)throw Error('页面已经跳转，请先完成登录。');
  await chrome.storage.session.set({cdpPair:{...cdpPair,target:{id:tab.id,doc:probe.documentId}}});
  status.textContent='当前 CDP 页面已授权。回到工作台即可预览人群。';
 }catch(error){status.textContent=error.message;}
};
