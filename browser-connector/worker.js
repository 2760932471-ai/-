import {reportMessage} from './report-worker.js';
import {reportTabRemoved} from './report-groups.js';
import {reportFailure} from './report-errors.js';
import {reportApproval} from './report-grant.js';
import {readOfferCards} from './offer-cards.js';
import {openOfferDetail,downloadSelectedPhoto} from './offer-detail.js';
import {collectSearch,readSearch,rememberSearch} from './collect-1688.js';
import {readProduct,fillDraft} from './pages.js';
import {runCdpPreview} from './cdp-preview.js';
import {tmallCommand,tmallOrigins,approveTmall} from './tmall-agent.js';
const sites=[
 {url:'https://*.meituan.com/*',roles:['source']},
 {url:'https://*.goofish.com/*',roles:['source','target']},
 {url:'https://detail.1688.com/*',roles:['source']},
 {url:'https://s.1688.com/selloffer/offer_search.htm*',roles:['sourcing']}
];
async function siteTabs(site,windowId){
 return chrome.tabs.query({url:site.url,windowId});
}
function matchesPair(pair,cmd,sender,restored){
 if(!pair||pair.tabId!==sender.tab?.id||pair.workspace!==cmd.workspace)return false;
 if(pair.doc===sender.documentId)return true;
 if(!restored||!pair.scope||!sender.url)return false;
 const page=new URL(sender.url);return pair.scope===page.origin+page.pathname;
}
const nativeKey=cmd=>'supply-tab:'+cmd.key;
const supplyLifetime=12*60*60*1000;
async function nativeBinding(cmd,sender){
 const name=nativeKey(cmd),saved=(await chrome.storage.session.get(name))[name];
 if(!saved)return null;
 if(Date.now()-saved.at>=supplyLifetime){await chrome.storage.session.remove(name);return null;}
 const page=new URL(sender.url);
 if(!cmd.native||saved.scope!==page.origin+page.pathname||saved.workspace!==cmd.workspace||
   saved.goalId!==cmd.goalId||saved.query!==cmd.query||saved.windowId!==sender.tab.windowId)
  throw Error('请回到发起 1688 搜索的原任务和工作空间。');
 return saved;
}
async function readPick(cmd,sender){
 if(cmd.native===true)await checkSearchTask(cmd,sender,new URL(sender.url));
 if(typeof cmd.key!=='string'||!/^[a-z0-9-]{32,64}$/i.test(cmd.key)||typeof cmd.query!=='string'||!cmd.query||cmd.query.length>60)throw Error('目标搜索参数无效');
 const binding=await nativeBinding(cmd,sender);
 if(cmd.native&&!binding)return {phase:'unavailable',message:'原搜索页绑定已失效，请重新打开 1688 搜索。'};
 if(cmd.photoSku){
  if(!/^\d{1,24}$/.test(cmd.photoSku))throw Error('商品编号无效');
  try{
   const {rows}=await readSearch(cmd,sender),url='https://detail.1688.com/offer/'+cmd.photoSku+'.html';
   const selected=rows?.find(r=>r.url===url);
   if(!selected)return {sku:cmd.photoSku,reason:'原搜索窗口没有这款商品的记录'};
   let photos=selected.photos||[];
   const tabs=await chrome.tabs.query({windowId:sender.tab.windowId,url:'https://s.1688.com/selloffer/offer_search.htm*'});
   const tab=tabs.find(t=>new URL(t.url).hash==='#pick-'+cmd.key&&new URL(t.url).searchParams.get('keywords')===cmd.query);
   if(tab){
    const [scan]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:readOfferCards,args:[]});
    const card=scan.result?.find(r=>r.url===url);if(card)photos=[card.photo,...(card.photos||[]),...photos];
   }
   // The goal-bound search can authorize only an item actually present in
   // its saved results. Use that item's details even after a workbench reload.
   if(!cmd.cardOnly&&await chrome.permissions.contains({origins:['https://detail.1688.com/*']})){
    const detail=await openOfferDetail(cmd.photoSku,sender.tab.windowId);
    return downloadSelectedPhoto(detail,[selected.photo,...photos]);
   }
   const result=await downloadSelectedPhoto({sku:cmd.photoSku,facts:[],photo:selected.photo},photos);
   if(!result.base64)result.reason='请在扩展中连接当前工作空间并允许读取 1688 商品详情页。';
   return result;
  }catch{return {sku:cmd.photoSku,reason:'原搜索页暂时无法读取商品图'};}
 }
 try{
  const {rows,phase,message}=await readSearch(cmd,sender);
  return {rows:cmd.native&&['login','verify'].includes(phase)?[]:rows,phase,message};
 }
 catch{return {phase:'unavailable',message:'搜索页已变化，请返回原搜索结果，工作台将再次读取。'};}
}
const opening=new Map();
async function openSearch(cmd,sender){
 if(typeof cmd.query!=='string'||!cmd.query.trim()||cmd.query.length>60||/[\u0000-\u001f]/.test(cmd.query)||
    typeof cmd.key!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(cmd.key))throw Error('目标搜索参数无效');
 const url=new URL('https://s.1688.com/selloffer/offer_search.htm');
 url.searchParams.set('keywords',cmd.query);url.searchParams.set('charset','utf8');url.hash='pick-'+cmd.key;
 const windowId=sender.tab.windowId,id=JSON.stringify([windowId,url.href,cmd.native&&cmd.workspace,cmd.native&&cmd.goalId]);
 if(opening.has(id))return opening.get(id);
 const request=(async()=>{
  const focus=cmd.native===true&&cmd.focus===true;
  const saved=cmd.native&&await nativeBinding(cmd,sender);
  // A verification redirect may hide the URL or drop the fragment. Only
  // restore the original tab. Never navigate or inspect a verification page.
  let tab=saved&&await chrome.tabs.get(saved.id).catch(()=>null);
  if(tab&&(tab.windowId!==windowId||tab.incognito))tab=null;
  if(tab?.url){
   const prior=new URL(tab.pendingUrl||tab.url);
   if(prior.origin==='https://s.1688.com'&&prior.pathname===url.pathname){
    if(prior.searchParams.get('keywords')!==cmd.query||prior.hash&&prior.hash!==url.hash)tab=null;
   }else if(prior.protocol!=='https:'||!/(^|\.)(?:1688|taobao)\.com$/.test(prior.hostname))tab=null;
  }
  if(!tab){
   const open=await chrome.tabs.query({windowId,url:'https://s.1688.com/*'});
   tab=open.find(t=>t.url===url.href||t.pendingUrl===url.href);
  }
  if(!tab)tab=await chrome.tabs.create({windowId,url:url.href,active:focus});
  else if(focus)await chrome.tabs.update(tab.id,{active:true});
  if(cmd.native){
   const grant=grantContext(cmd,sender,new URL(sender.url));
   await chrome.storage.session.set({[nativeKey(cmd)]:{...grant,id:tab.id,windowId,query:cmd.query,at:Date.now()}});
  }
  return true;
 })();
 opening.set(id,request);
 try{return await request;}finally{opening.delete(id);}
}
async function grantedWorkspace(cmd,sender,page){
 if(!chrome.storage.local||sender.tab.incognito||sender.frameId!==0||typeof cmd.workspace!=='string'||!cmd.workspace)return false;
 const {searchGrant}=await chrome.storage.local.get('searchGrant');
 return !!searchGrant&&searchGrant.scope===page.origin+page.pathname&&searchGrant.workspace===cmd.workspace&&
  await chrome.permissions.contains({origins:['https://s.1688.com/*',...(cmd.native?[searchWorkbenchOrigin(page)]:[])]});
}
const searchWorkbenchOrigin=page=>page.protocol+'//'+page.hostname+'/*';
// A saved 1688 grant is scoped to a workspace. A live handoff additionally
// pins the workbench document and its SPA route, including during consent.
function currentSearchWorkbench(){
 return {scope:location.origin+location.pathname,route:location.hash,workspace:sessionStorage.getItem('workspaceId')||'default'};
}
async function verifySearchWorkbench({tabId,documentId,scope,workspace,goalId}){
 const [check]=await chrome.scripting.executeScript({target:{tabId,documentIds:[documentId]},func:currentSearchWorkbench}).catch(()=>[]);
 const active=check?.result;
 if(!active||active.scope!==scope||active.workspace!==workspace||
   (goalId?active.route.split('/').slice(0,3).join('/')!=='#overview/goal/'+goalId:!/^#ai-config\/(?:connectors|market)(?:\/|$)/.test(active.route)))
  throw Object.assign(Error('工作空间或任务页已变化，请回到原页再连接 1688。'),{code:'task_mismatch'});
}
// Chrome can retain the initial document URL in MessageSender after a
// same-document navigation. Never use a URL supplied by page JavaScript.
async function checkSearchTask(cmd,sender,page){
 if(!await grantedWorkspace(cmd,sender,page)){
  throw Object.assign(Error('请先在工作台连接当前工作空间。'),{code:'grant_required'});
 }
 const tab=await chrome.tabs.get?.(sender.tab.id);
 const matches=value=>{
  const current=new URL(value);
  return current.origin===page.origin&&current.pathname===page.pathname&&
   current.hash.split('/').slice(0,3).join('/')==='#overview/goal/'+cmd.goalId;
 };
 if(typeof cmd.goalId!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(cmd.goalId)||
    !matches(tab?.url||sender.tab.url||sender.url)||tab?.pendingUrl&&!matches(tab.pendingUrl)){
  throw Object.assign(Error('工作空间已连接，当前标签页与选品任务尚未同步。'),{code:'task_mismatch'});
 }
 if(cmd.native)await verifySearchWorkbench({...grantContext(cmd,sender,page),tabId:sender.tab.id,documentId:sender.documentId});
}
function grantOrigin(page){
 return page.protocol==='https:'&&(page.hostname.endsWith('.app.github.dev')||
  page.hostname==='2760932471-ai.github.io'&&page.pathname.startsWith('/-/'))||
  page.protocol==='http:'&&['127.0.0.1','localhost'].includes(page.hostname);
}
function grantContext(cmd,sender,page){
 if(sender.frameId!==0||sender.tab.incognito||!grantOrigin(page)||typeof cmd.workspace!=='string'||
  !/^[a-zA-Z0-9_-]{1,100}$/.test(cmd.workspace))throw Error('请从当前工作空间连接 1688。');
 if(cmd.native===true&&sender.documentId){
  if(cmd.goalId!==undefined&&(typeof cmd.goalId!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(cmd.goalId)))throw Error('请回到原任务。');
  return {scope:page.origin+page.pathname,workspace:cmd.workspace,native:true,goalId:cmd.goalId};
 }
 if(!/^#ai-config\/(?:connectors|market)(?:\/|$)/.test(page.hash))throw Error('请从当前工作空间连接 1688。');
 return {scope:page.origin+page.pathname,workspace:cmd.workspace};
}
async function requestSearchConnection(cmd,sender,page){
 const grant=grantContext(cmd,sender,page);
 if(await grantedWorkspace(cmd,sender,page)){
  if(grant.native)await verifySearchWorkbench({...grant,tabId:sender.tab.id,documentId:sender.documentId});
  return {searchGranted:true};
 }
 return requestSiteConnection(grant,sender);
}
async function requestSiteConnection(grant,sender,tmall=false){
 const now=Date.now(),{searchGrantRequests={}}=await chrome.storage.session.get('searchGrantRequests');
 const pending=Object.fromEntries(Object.entries(searchGrantRequests).filter(([,r])=>r.expires>now));
 const old=Object.values(pending).find(r=>!!r.tmall===tmall&&!!r.native===!!grant.native&&r.goalId===grant.goalId&&r.tabId===sender.tab.id&&r.documentId===sender.documentId&&r.scope===grant.scope&&r.workspace===grant.workspace);
 if(old?.reviewTab){
  try{
   const tab=await chrome.tabs.get(old.reviewTab);
   if(tab.url===old.url){await chrome.tabs.update(old.reviewTab,{active:true});return {confirmationRequired:true};}
  }catch{} // A closed confirmation page must never prevent a new request.
 }
 if(old)delete pending[old.id];
 const id=crypto.randomUUID();
 const url=chrome.runtime.getURL('authorize.html')+'?request='+id;
 pending[id]={id,url,tmall,...grant,tabId:sender.tab.id,documentId:sender.documentId,expires:now+300000};
 await chrome.storage.session.set({searchGrantRequests:pending});
 // The extension document binds its own tab on the first review. It can
 // load before tabs.create resolves and must not depend on a second write.
 await chrome.tabs.create({windowId:sender.tab.windowId,url,active:true});
 return {confirmationRequired:true};
}
async function reviewSearchConnection(cmd,sender){
 const {searchGrantRequests={}}=await chrome.storage.session.get('searchGrantRequests');
 const request=typeof cmd.id==='string'?searchGrantRequests[cmd.id]:null;
 if(!request||request.id!==cmd.id||request.expires<=Date.now()||!sender.tab?.id||sender.frameId!==0||
  sender.url!==request.url||sender.url!==chrome.runtime.getURL('authorize.html')+'?request='+cmd.id||
  (request.reviewTab&&sender.tab.id!==request.reviewTab))throw Error('连接请求已失效，请回到工作台重新连接。');
 if(cmd.op==='searchGrantReview'){
  request.reviewTab=sender.tab.id;
  await chrome.storage.session.set({searchGrantRequests});
  return {scope:request.scope,workspace:request.workspace,...(request.tmall?{tmallOrigins:tmallOrigins(request.scope)}:{}),
   ...(request.native?{searchOrigin:searchWorkbenchOrigin(new URL(request.scope))}:{})};
 }
 if(sender.tab.id!==request.reviewTab)throw Error('请先核对待连接的工作空间。');
 if(cmd.op==='approveSearch'&&request.tmall)await approveTmall(request);
 else if(cmd.op==='approveSearch'){
  if(!await chrome.permissions.contains({origins:['https://s.1688.com/*']}))throw Error('请在扩展设置中允许访问 1688 搜索页后重试。');
  if(request.native)await verifySearchWorkbench(request);
  await chrome.storage.local.set({searchGrant:{scope:request.scope,workspace:request.workspace}});
 }
 delete searchGrantRequests[cmd.id];
 await chrome.storage.session.set({searchGrantRequests});
 try{await chrome.tabs.update(request.tabId,{active:true});}catch{}
 return {approved:cmd.op==='approveSearch'};
}
async function run(cmd,sender,restored=false){
 if(cmd.op==='reportApproval')return reportApproval(cmd,sender);
 if(['searchGrantReview','approveSearch','cancelSearch'].includes(cmd.op))return reviewSearchConnection(cmd,sender);
 if(cmd.op==='cdpPreview'||cmd.op==='cdpStatus'){
  const {cdpPair}=await chrome.storage.session.get('cdpPair');
  const paired=matchesPair(cdpPair,cmd,sender,restored);
  if(cmd.op==='cdpStatus')return {installed:true,paired,authorized:!!(paired&&cdpPair.target&&cdpPair.entryUrl===cmd.entryUrl)};
  if(!paired)throw Error('请从当前任务页打开扩展，连接 CDP 工作台。');
  return runCdpPreview(cdpPair,cmd,sender);
 }
 const {pair}=await chrome.storage.session.get('pair');
 if(!matchesPair(pair,cmd,sender,restored))throw Error('请从当前工作空间重新连接扩展。');
 if(cmd.op==='pick1688')return readPick(cmd,sender);
 if(cmd.op==='disconnect'){
  await chrome.storage.session.remove('pair');
  if(chrome.storage.local){
   const {searchGrant}=await chrome.storage.local.get('searchGrant');
   if(searchGrant&&searchGrant.scope===pair.scope&&searchGrant.workspace===pair.workspace)await chrome.storage.local.remove('searchGrant');
  }
  return true;
 }
 if(cmd.op==='tabs'){
  const groups=await Promise.all(sites.map(async site=>{
   const tabs=await siteTabs(site,sender.tab.windowId);
   const found=[];
   for(const t of tabs){
    for(const role of site.roles){
     if(role!=='sourcing'){
      try{
       const [probe]=await chrome.scripting.executeScript({target:{tabId:t.id},func:role==='source'?readProduct:fillDraft,args:[role==='source'?true:null]});
       if(probe?.result!==true)continue;
      }catch{continue;}
     }
     found.push({role,id:t.id,title:t.title||new URL(t.url).hostname,eligible:true});
    }
   }
   return found;
  }));
  return groups.flat();
 }
 if(cmd.op==='offerDetail'){
  const windowId=sender.tab.windowId;
  const detail=await openOfferDetail(cmd.sku,windowId);
  if(!cmd.download)return detail;
  const url='https://detail.1688.com/offer/'+cmd.sku+'.html',cardImages=[];
  // A search result can still have the photograph when a detail page is gated.
  const tabs=await chrome.tabs.query({windowId,url:'https://s.1688.com/selloffer/offer_search.htm*'});
  for(const t of tabs.slice(0,8)){
   try{
    const [scan]=await chrome.scripting.executeScript({target:{tabId:t.id},func:readOfferCards,args:[]});
    const row=scan.result?.find(r=>r.url===url);if(row)cardImages.push(row.photo,...(row.photos||[]));
   }catch{}
  }
  return downloadSelectedPhoto(detail,cardImages);
 }
 if(cmd.op==='openSearch')return openSearch(cmd,sender);
 if(!['read','fill'].includes(cmd.op)||!Number.isInteger(cmd.tab))throw Error('无效的浏览器操作。');
 const reading=cmd.op==='read',role=reading?'source':'target';
 const allowed=await Promise.all(sites.filter(site=>site.roles.includes(role)).map(site=>siteTabs(site,sender.tab.windowId)));
 if(!allowed.flat().some(t=>t.id===cmd.tab))throw Error('请选择当前窗口内支持此操作的页面。');
 const d=cmd.draft;
 if(!reading&&(!d||d.confirmed!==true||typeof d.title!=='string'||!d.title.trim()||d.title.length>160||typeof d.description!=='string'||!d.description.trim()||d.description.length>2000||!/^\d{1,8}(\.\d{1,2})?$/.test(d.price)||Number(d.price)<=0))throw Error('请核对转售授权、商品资料和售价。');
 const [r]=await chrome.scripting.executeScript({target:{tabId:cmd.tab},func:reading?readProduct:fillDraft,args:reading?[]:[d]});
 if(!r.result)throw Error('网页未能确认字段，请直接核对目标页面。');
 return r.result;
}
chrome.runtime.onMessage.addListener((cmd,sender,reply)=>{
 run(cmd,sender).then(value=>reply({value}),err=>reply({error:err.message}));return true;
});

chrome.tabs?.onRemoved?.addListener(reportTabRemoved);
chrome.tabs?.onDetached?.addListener(reportTabRemoved);
chrome.tabs?.onUpdated?.addListener((id,change,tab)=>{
 if(!tab.url?.startsWith('https://s.1688.com/'))return;
 if(change.status==='complete')collectSearch(tab).catch(()=>{});
 else if(change.url)rememberSearch(tab).catch(()=>{});
});
chrome.runtime.onMessageExternal?.addListener((cmd,sender,reply)=>{
 if(!sender.tab||!cmd||sender.frameId>0||!sender.url)return;
 const page=new URL(sender.url);
 if(page.origin==='https://2760932471-ai.github.io'&&!page.pathname.startsWith('/-/'))return;
 if(cmd.op==='reportBrowser'){
  if(!grantOrigin(page)||sender.frameId!==0||sender.tab.incognito)return;
  reportMessage(cmd,sender).then(value=>reply({installed:true,value}),error=>reply(reportFailure(error)));
  return true;
 }
 if(cmd.op==='tmallBrowser'){
  if(!grantOrigin(page))return;
  tmallCommand(cmd,sender,page,grant=>requestSiteConnection(grant,sender,true))
   .then(reply,e=>reply({error:e.message}));
  return true;
 }
 if(cmd.op==='workspaceBrowser'){
  (async()=>{
   if(cmd.action==='cdpPreview'||cmd.action==='cdpStatus')return run({...cmd,op:cmd.action},sender,true);
   if(cmd.action==='connectSearch')return requestSearchConnection(cmd,sender,page);
   if(cmd.action==='revokeSearch'){
    const grant=grantContext(cmd,sender,page),{searchGrant}=await chrome.storage.local.get('searchGrant');
    if(grant.native)await verifySearchWorkbench({...grant,tabId:sender.tab.id,documentId:sender.documentId});
    if(searchGrant?.scope===grant.scope&&searchGrant.workspace===grant.workspace)await chrome.storage.local.remove('searchGrant');
    const {searchGrantRequests={}}=await chrome.storage.session.get('searchGrantRequests');
    for(const [id,item] of Object.entries(searchGrantRequests)){
     if(!item.tmall&&item.scope===grant.scope&&item.workspace===grant.workspace)delete searchGrantRequests[id];
    }
    await chrome.storage.session.set({searchGrantRequests});
    return {searchGranted:false};
   }
   const {pair}=await chrome.storage.session.get('pair');
   const paired=matchesPair(pair,cmd,sender,true)&&
    await chrome.permissions.contains({origins:cmd.action==='offerDetail'?['https://detail.1688.com/*']:cmd.action==='openSearch'?['https://s.1688.com/*']:['https://*.meituan.com/*','https://*.goofish.com/*']});
   if(cmd.action==='status'){
    const result={installed:true,paired,version:chrome.runtime.getManifest?.().version,searchGranted:await grantedWorkspace(cmd,sender,page)};
    if(cmd.native){
     result.nativeSearch=true;
     if(cmd.awaitingConsent&&!result.searchGranted){
      const {searchGrantRequests={}}=await chrome.storage.session.get('searchGrantRequests');
      const pending=Object.values(searchGrantRequests).find(r=>r.native&&r.scope===page.origin+page.pathname&&r.workspace===cmd.workspace&&
       r.goalId===cmd.goalId&&r.tabId===sender.tab.id&&r.documentId===sender.documentId&&r.expires>Date.now());
      const review=pending?.reviewTab&&await chrome.tabs.get(pending.reviewTab).catch(()=>null);
      result.pending=!!pending&&(!pending.reviewTab||review?.url===pending.url);
     }
    }
    return result;
   }
   if((!paired||cmd.native)&&cmd.action==='openSearch'){
    await checkSearchTask(cmd,sender,page);
    return openSearch(cmd,sender);
   }
   if(!paired||!['tabs','disconnect','read','fill','openSearch','offerDetail'].includes(cmd.action))throw Error('请先在扩展中连接当前工作空间。');
   // A restored tab may have a new document. The external request already
   // proved its approved tab, exact workbench URL and workspace above.
   return run({...cmd,op:cmd.action},sender,true);
  })().then(value=>reply({value,...(cmd.action==='openSearch'?{version:chrome.runtime.getManifest?.().version}:{})}),
   e=>reply({error:e.message,...(cmd.action==='openSearch'?{code:e.code||'open_failed',requiresGrant:e.code==='grant_required',version:chrome.runtime.getManifest?.().version}:{})}));return true;
 }
 if(cmd.op!=='pick1688')return;
 readPick(cmd,sender).then(reply,error=>reply({phase:'unavailable',message:error.message}));return true;
});
