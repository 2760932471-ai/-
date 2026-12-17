import {readTmallPage} from './tmall-page.js';

// A Tmall grant is independent of the 1688 connection. Only the current
// workbench host needs access for a live workspace and SPA route check.
export function tmallOrigins(scope){
 const url=new URL(scope);
 return ['https://list.tmall.com/*','https://detail.tmall.com/*',url.protocol+'//'+url.hostname+'/*'];
}
const grantKey=({scope,workspace})=>'tmallGrant:'+JSON.stringify([scope,workspace]);
const validId=id=>typeof id==='string'&&/^[a-zA-Z0-9_:-]{1,200}$/.test(id);
const ready=async grant=>{
 const key=grantKey(grant);
 const approval=(await chrome.storage.local.get(key))[key];
 // Older installations stored a boolean. A new approval must never
 // reactivate the previous grant's pending tabs or snapshots.
 if((approval!==true&&!validId(approval))||(grant.approval&&grant.approval!==approval))return false;
 grant.approval=approval;
 return chrome.permissions.contains({origins:tmallOrigins(grant.scope)});
};
function currentWorkBench(){
 return {scope:location.origin+location.pathname,hash:location.hash,workspace:sessionStorage.getItem('workspaceId')||'default'};
}
async function verifyWorkbench(grant,goalId){
 const {tabId,documentId}=grant;
 const [check]=await chrome.scripting.executeScript({target:{tabId,documentIds:[documentId]},func:currentWorkBench})
  .catch(()=>[]);
 const page=check?.result;
 if(!page||page.scope!==grant.scope||page.workspace!==grant.workspace)
  throw Error('当前工作台或工作空间已切换，请刷新后再连接天猫。');
 if(goalId!==undefined){
  if(!validId(goalId)||page.hash.split('/').slice(0,3).join('/')!=='#overview/goal/'+goalId)
   throw Error('当前工作台页面与天猫采集任务不一致，请回到原任务。');
 }else if(!/^#(?:ai-config\/connectors|overview\/goal\/[a-zA-Z0-9_-]+)(?:\/|$)/.test(page.hash)){
  throw Error('请从当前工作空间的连接器或任务页连接天猫。');
 }
}
// BI and Tmall approvals are independent. Keep the same approval ID from
// observation to action and recheck the foreground goal before each read.
export async function listingApproval(workbench,goalId,approval){
 const {scope,workspace,tabId,documentId}=workbench;
 const grant={scope,workspace,tabId,documentId,approval};
 if(!validId(goalId)||!await ready(grant))return;
 await verifyWorkbench(grant,goalId);
 return grant.approval;
}

export async function approveTmall(request){
 if(!await chrome.permissions.contains({origins:tmallOrigins(request.scope)}))throw Error('尚未允许访问工作台和天猫。');
 await verifyWorkbench(request);
 await chrome.storage.local.set({[grantKey(request)]:crypto.randomUUID()});
}

// Only a canonical public product URL or a public search word is an entry.
// Redirect tracking parameters are discarded; switching item or query stops the run.
function targetUrl(value,mode){
 try{
  const u=new URL(value);
  if(u.username||u.password)return null;
  if(mode==='tmall'&&u.origin==='https://detail.tmall.com'&&u.pathname==='/item.htm'){
   const ids=u.searchParams.getAll('id');
   if(ids.length===1&&/^\d{1,22}$/.test(ids[0]))return u.origin+u.pathname+'?id='+ids[0];
  }
  if(mode==='tmall_search'&&u.origin==='https://list.tmall.com'&&u.pathname==='/search_product.htm'){
   const terms=u.searchParams.getAll('q'),term=terms[0]?.trim();
   if(terms.length===1&&term.length>=2&&term.length<=36&&/^[\p{L}\p{N} ·-]+$/u.test(term)&&
     !/\d{8}|手机号|收件人|用户名|微信|密码|地址|订单号|^([去在]?[搜查找看]*)?(?:天猫|评论|评价|商品|消费者洞察|选品|产品|买家|链接|同款)+$/i.test(term))
    return u.origin+u.pathname+'?'+new URLSearchParams({q:term});
  }
 }catch{}
 return null;
}
// A BI lookup is one observation, with no evaluation, login or purchase
// action. Only IDs from a revalidated BI control reach this function.
export async function readListedProduct(workbench,goalId,approval,id,authorize,opened){
 if(!approval||typeof id!=='string'||!/^\d{5,22}$/.test(id)||/^1[3-9]\d{9}$/.test(id))return;
 const entryUrl='https://detail.tmall.com/item.htm?id='+id;
 async function valid(){
  await authorize();
  return await listingApproval(workbench,goalId,approval)===approval;
 }
 if(!await valid())return;
 const created=opened||await chrome.tabs.create({windowId:workbench.windowId,url:entryUrl,active:false});
 const tabId=created.id,session={tabId,mode:'tmall',entryUrl};
 if(opened)session.operatorTab=true; // The opener owns cleanup of this particular child.
 try{
  const started=Date.now(),deadline=started+7500;
  let lastKey='',documentId;
  while(Date.now()<deadline){
   await new Promise(resolve=>setTimeout(resolve,230));
   const tab=await chrome.tabs.get(tabId);
   if(tab.incognito||tab.windowId!==workbench.windowId||opened&&tab.openerTabId!==opened.openerTabId)return;
   if(tab.pendingUrl||tab.url==='about:blank'||!tab.url&&tab.status==='loading')continue;
   if(targetUrl(tab.url,'tmall')!==entryUrl){session.keep=true;return {restricted:true};}
   if(!await valid())return;
   const [snap]=await chrome.scripting.executeScript({target:{tabId,...(documentId?{documentIds:[documentId]}:{})},
    func:readTmallPage,args:[{entryUrl,listing:true}],injectImmediately:true});
   if(!snap?.documentId||documentId&&snap.documentId!==documentId)return;
   documentId=snap.documentId;
   const data=snap.result;
   if(data?.restricted){session.keep=true;return {restricted:true};}
   if(data?.error||data?.mismatch)return;
   // Wait for asynchronous price and sales badges. A stable title is
   // still useful when the merchant never publishes its sold count.
   const settled=tab.status==='complete'&&Date.now()-started>=2500;
   const key=(!opened||data?.shop||settled)&&(data?.sold||data?.titleOnly&&settled)&&
    data?.title&&JSON.stringify(data);
   if(key&&key===lastKey){
    const current=await chrome.tabs.get(tabId);
    if(!current.pendingUrl&&!current.incognito&&current.windowId===workbench.windowId&&
       (!opened||current.openerTabId===opened.openerTabId)&&targetUrl(current.url,'tmall')===entryUrl&&await valid())return data;
    return;
   }
   lastKey=key;
  }
 }finally{await closeOwnedTab(session);}
}

async function waitForTab(id){
 for(let i=0;i<40;i++){
  const tab=await chrome.tabs.get(id);
  if(tab.status==='complete'&&!tab.pendingUrl&&tab.url!=='about:blank')return tab;
  await new Promise(resolve=>setTimeout(resolve,200));
 }
 return chrome.tabs.get(id);
}
async function closeOwnedTab(session){
 // Leave login challenges, manually navigated pages and active tabs for the operator.
 if(session.keep||session.operatorTab)return;
 const tab=await chrome.tabs.get(session.tabId).catch(()=>null);
 if(tab&&!tab.active&&!tab.pendingUrl&&targetUrl(tab.url,session.mode)===session.entryUrl)
  await chrome.tabs.remove(tab.id).catch(()=>{});
}
// Only the workbench document that handed off the challenge can resume it.
// Retain an already verified product while the same task rechecks search
// results or a different product. Never persist a page, cookie or login URL.
async function handoffs(grant,key){
 const storageKey=key+':verify';
 const records=(await chrome.storage.session.get(storageKey))[storageKey]||[];
 return (Array.isArray(records)?records:[records]).filter(record=>
  record.documentId===grant.documentId&&record.expires>Date.now()&&
  (record.approval??true)===grant.approval);
}
async function storePending(grant,key,pending,remove=false){
 const storageKey=key+':verify';
 const records=(await handoffs(grant,key)).filter(r=>r.entryUrl!==pending.entryUrl);
 if(!remove)records.push(pending);
 if(records.length)await chrome.storage.session.set({[storageKey]:records});
 else await chrome.storage.session.remove(storageKey);
}
async function handoff(grant,key,session,tab){
 if(tab.windowId!==grant.windowId)return;
 const pending={id:crypto.randomUUID(),tabId:tab.id,mode:session.mode,entryUrl:session.entryUrl,
  documentId:grant.documentId,approval:grant.approval,expires:Date.now()+300000};
 session.keep=true;
 await chrome.storage.session.set({[key]:session});
 await storePending(grant,key,pending);
 const owner=await chrome.tabs.get(grant.tabId).catch(()=>null);
 if(owner?.active&&owner.windowId===tab.windowId&&targetUrl(tab.url,session.mode)===session.entryUrl)
  await chrome.tabs.update(tab.id,{active:true}).catch(()=>{});
 return pending.id;
}
async function pendingTab(grant,key,pending){
 const tab=await chrome.tabs.get(pending.tabId).catch(()=>null);
 if(pending.expires<=Date.now()||tab?.windowId!==grant.windowId){
  await storePending(grant,key,pending,true);
  return;
 }
 return tab;
}
function tabIssue(tab,pending){
 if(tab.status!=='complete'||tab.pendingUrl||tab.url==='about:blank')return 'loading';
 if(targetUrl(tab.url,pending.mode)!==pending.entryUrl)return 'redirect';
}
async function checkHandoff(cmd,grant,key){
 const manual=cmd.show===true;
 const expired=manual?{readable:false,expired:true}:{readable:false};
 const pending=(await handoffs(grant,key)).find(p=>p.id===cmd.challenge);
 if(!pending||pending.checked&&!manual)return expired;
 const tab=await pendingTab(grant,key,pending);
 if(!tab)return expired;
 let reason=tabIssue(tab,pending);
 if(!reason){
  const [scan]=await chrome.scripting.executeScript({target:{tabId:pending.tabId},func:readTmallPage,
   args:[{entryUrl:pending.entryUrl,probe:'status'}]}).catch(()=>[]);
  if(scan?.result?.readable!==true)reason=['login','verification'].includes(scan?.result?.reason)?scan.result.reason:'unreadable';
 }
 await verifyWorkbench(grant,cmd.goalId);
 if(!await ready(grant))return expired;
 const current=await pendingTab(grant,key,pending);
 if(!current)return expired;
 reason=tabIssue(current,pending)||reason;
 if(reason){
  if(pending.checked)await storePending(grant,key,{...pending,checked:false});
  if(!manual)return {readable:false};
  // A manual request can focus only this exact tab in its original window.
  // A login redirect is never a reason to inspect or navigate its document.
  await chrome.tabs.update(pending.tabId,{active:true}).catch(()=>{});
  return {readable:false,waiting:true,reason};
 }
 await storePending(grant,key,{...pending,checked:true});
 return {readable:true};
}
const busy=new Set();
async function runTool({tool,args,goalId},grant,key){
 const id=args?.sessionId;
 if(!validId(id))throw Error('天猫采集会话无效。');
 let session=(await chrome.storage.session.get(key))[key];
 if(session&&(session.ownerDocumentId!==grant.documentId||session.approval!==grant.approval))session=null;
 if(session&&session.touched<Date.now()-900000){
  await closeOwnedTab(session);
  await chrome.storage.session.remove(key);
  session=null;
 }
 if(tool==='workbench_browser_release'){
  if(session?.id!==id)return {value:{released:false}};
  await closeOwnedTab(session);
  await chrome.storage.session.remove(key);
  return {value:{released:true}};
 }
 const action=tool==='workbench_browser_action';
 if(action){
  if(!session||session.id!==id||!session.snapshotId||session.snapshotId!==args.snapshotId||session.keep)
   throw Error('天猫页面已变化，请重新读取。');
  if(session.mode!=='tmall'||!validId(args.commandId)||session.commands.includes(args.commandId)||session.commands.length>=20||
    !(args.action==='click'&&/^r\d{1,2}$/.test(args.ref)||args.action==='scroll'&&['up','down'].includes(args.value)))
   throw Error('仅可查看该商品的评价区域，不能执行其他操作。');
  session.commands.push(args.commandId);
 }else{
  if(tool!=='workbench_browser_snapshot'||!args.entryUrl||targetUrl(args.entryUrl,args.reviewMode)!==args.entryUrl)
   throw Error('仅可打开指定的天猫搜索词或商品详情链接。');
  if(session&&session.id===id&&session.entryUrl!==args.entryUrl)throw Error('同一次天猫采集不能切换商品或搜索条件。');
  if(!session||session.id!==id){
   if(session)await closeOwnedTab(session);
   const pending=(await handoffs(grant,key)).find(p=>p.checked&&p.entryUrl===args.entryUrl&&p.mode===args.reviewMode);
   const reuse=pending&&await pendingTab(grant,key,pending);
   const tabId=reuse?pending.tabId:(await chrome.tabs.create({url:args.entryUrl,windowId:grant.windowId,active:false})).id;
   session={id,tabId,entryUrl:args.entryUrl,mode:args.reviewMode,commands:[],operatorTab:!!reuse,
    ownerDocumentId:grant.documentId,approval:grant.approval};
  }
 }
 // Persist across Manifest V3 worker restarts but never store customer text.
 const oldSnapshot=session.snapshotId;
 session.snapshotId=null;
 session.touched=Date.now();
 await chrome.storage.session.set({[key]:session});
 const tab=await waitForTab(session.tabId);
 const snapshotId=crypto.randomUUID(),isSearch=session.mode==='tmall_search';
 await verifyWorkbench(grant,goalId);
 if(!await ready(grant))throw Error('天猫授权已断开。');
 if(tab.windowId!==grant.windowId)throw Error('天猫标签页已移至其他窗口，请回到原窗口重试。');
 const interrupted=async current=>{
  const error=tabIssue(current,session)==='loading'?'天猫页面加载超时，请检查原标签页的网络状态。':'天猫已跳转或商品不一致，请在原标签页完成登录或验证后重试。';
  return {error,challenge:await handoff(grant,key,session,current)};
 };
 if(tabIssue(tab,session))return interrupted(tab);
 const target={tabId:tab.id,...(session.documentId?{documentIds:[session.documentId]}:{})};
 const [scan]=await chrome.scripting.executeScript({target,func:readTmallPage,args:[{
  entryUrl:session.entryUrl,nextId:snapshotId,...(action?{snapshotId:oldSnapshot,action:args.action,ref:args.ref,value:args.value}:{})
 }]}).catch(()=>[]);
 const result=scan?.result;
 if(!result||result.error){
  // Authentication sometimes redirects between tabs.get and executeScript.
  // Do not retry an action on the new document, even if it has the same URL.
  const current=await chrome.tabs.get(session.tabId).catch(()=>null);
  if(current?.windowId===grant.windowId&&tabIssue(current,session)){
   await verifyWorkbench(grant,goalId);
   if(await ready(grant))return interrupted(current);
  }
  throw Error(result?.error||'未能读取指定天猫页面，请检查原标签页是否发生变化。');
 }
 session.documentId=scan.documentId;
 session.snapshotId=snapshotId;
 session.keep=!!result.blocked;
 await chrome.storage.session.set({[key]:session});
 await verifyWorkbench(grant,goalId);
 if(!await ready(grant))throw Error('天猫授权已断开。');
 const value={sessionId:id,snapshotId,url:session.entryUrl,title:isSearch?'天猫商品搜索':'天猫商品评价',
  text:result.text,blocked:result.blocked,controls:result.controls,tables:result.tables,observedAt:new Date().toISOString()};
 if(result.blocked)return {value,challenge:await handoff(grant,key,session,tab)};
 if(session.operatorTab&&!action)await storePending(grant,key,session,true);
 return {value};
}
export async function tmallCommand(cmd,sender,page,requestConnection){
 if(sender.frameId!==0||sender.tab.incognito||!sender.documentId||typeof cmd.workspace!=='string'||
    !/^[a-zA-Z0-9_-]{1,100}$/.test(cmd.workspace))throw Error('请从工作台主窗口连接天猫。');
 const grant={scope:page.origin+page.pathname,workspace:cmd.workspace,tabId:sender.tab.id,windowId:sender.tab.windowId,documentId:sender.documentId};
 const meta={installed:true,version:chrome.runtime.getManifest().version};
 if(cmd.action==='revoke'){
  await chrome.storage.local.remove(grantKey(grant));
  const {searchGrantRequests={}}=await chrome.storage.session.get('searchGrantRequests');
  for(const [id,item] of Object.entries(searchGrantRequests)){
   if(item.tmall&&grantKey(item)===grantKey(grant))delete searchGrantRequests[id];
  }
  await chrome.storage.session.set({searchGrantRequests});
  return {...meta,ready:false};
 }
 const connected=await ready(grant);
 if(cmd.action==='status'){
  if(!connected&&cmd.awaitingConsent){
   const {searchGrantRequests={}}=await chrome.storage.session.get('searchGrantRequests');
   const request=Object.values(searchGrantRequests).find(r=>r.tmall&&r.tabId===grant.tabId&&
    r.documentId===grant.documentId&&grantKey(r)===grantKey(grant)&&r.expires>Date.now());
   const tab=request?.reviewTab&&await chrome.tabs.get(request.reviewTab).catch(()=>null);
   return {...meta,ready:false,pending:!!request&&(!request.reviewTab||tab?.url===request.url)};
  }
  return {...meta,ready:connected};
 }
 if(cmd.action==='authorize')return {...meta,ready:connected,...(connected?{}:await requestConnection(grant))};
 if(!['call','check'].includes(cmd.action)||!connected)throw Error('请先在本工作空间连接天猫。');
 if(!validId(cmd.goalId))throw Error('请从任务页发起天猫采集。');
 await verifyWorkbench(grant,cmd.goalId);
 const key='tmallSession:'+JSON.stringify([grant.scope,grant.workspace,grant.tabId,cmd.goalId]);
 if(busy.has(key))throw Error('正在读取天猫页面，请稍后重试。');
 busy.add(key);
 try{
  if(cmd.action==='check')return await checkHandoff(cmd,grant,key);
  return await runTool(cmd,grant,key);
 }finally{busy.delete(key);}
}
