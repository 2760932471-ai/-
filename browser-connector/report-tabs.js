// Chrome's own tabs own the login. Only the exact approved report and the
// preset's visible, read-only SYCM destinations can receive the page reader.
import {reportEntries,reportUrl,reportView,reportSelectors} from './report-sites.js';

const uuid=value=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const busy=new Set();
const invalid=()=>{throw Error('未授权的报表或无效的操作，请重新连接当前工作空间。');};
const conditions=['login','empty','unavailable','loading','permission','region','portal','changed'];

export function reportOrigin(site,endpoint){
 try{
  if(typeof endpoint!=='string'||endpoint.length>3000||/[\s\\?&=\p{Cc}]/u.test(endpoint))return '';
  const u=new URL(endpoint);
  if(u.href!==endpoint||u.protocol!=='https:'||u.port||u.username||u.password||
     u.hash&&!/^#!?\//.test(u.hash)||/[%?&=;\\\p{Cc}]/u.test(decodeURIComponent(u.pathname+u.hash)))return '';
  const host=u.hostname;
  if(site==='dmp'&&['dmp.taobao.com','dmp.alimama.com'].includes(host)||
     site==='sycm'&&host==='sycm.taobao.com'||
     site==='bi'&&host!=='login.ecbis.cn'&&host.length<=253&&/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*ecbis\.cn$/.test(host))return u.origin;
 }catch{}
 return '';
}

function context(grant,site){
 const profile=grant.sites.find(p=>p.site===site);
 const origin=reportOrigin(site,profile?.endpoint);
 if(!origin||!Number.isInteger(grant.windowId)||!Number.isInteger(grant.tabId)||!grant.documentId)invalid();
 const key='reportTab:'+JSON.stringify([grant.scope,grant.workspace,grant.tabId,site]);
 const identity=JSON.stringify([grant.approval,grant.documentId,grant.windowId,profile.endpoint,profile.epoch]);
 return {site,origin,key,identity,windowId:grant.windowId,entry:profile.endpoint};
}
async function locked(ctx,work){
 const {key,identity}=ctx;
 if(busy.has(key))throw Error('正在读取该报表，请稍后重试。');
 busy.add(key);
 try{
  const old=(await chrome.storage.session.get(key))[key];
  const state=old?.identity===identity?old:{identity};
  const result=await work(state);
  // No provider URLs with parameters, page content, table data or credentials.
  await chrome.storage.session.set({[key]:state});
  return result;
 }finally{busy.delete(key);}
}
const usable=(tab,ctx)=>tab&&!tab.incognito&&tab.windowId===ctx.windowId;
const matches=(tab,ctx,entry)=>usable(tab,ctx)&&reportUrl(entry,tab.url)&&(!tab.pendingUrl||reportUrl(entry,tab.pendingUrl));
const get=id=>chrome.tabs.get(id).catch(()=>null);
async function find(ctx,entry,preferred){
 const tabs=await chrome.tabs.query({windowId:ctx.windowId,url:ctx.origin+'/*'});
 const eligible=tabs.filter(t=>matches(t,ctx,entry));
 return eligible.find(t=>t.id===preferred)||eligible.find(t=>t.active)||
  eligible.sort((a,b)=>(b.lastAccessed||0)-(a.lastAccessed||0))[0];
}

export async function openReportTab(grant,site){
 const ctx=context(grant,site);
 return locked(ctx,async state=>{
  const tab=await find(ctx,ctx.entry,state.manual);
  const selected=tab?await chrome.tabs.update(tab.id,{active:true}):
   await chrome.tabs.create({windowId:ctx.windowId,url:ctx.entry,active:true});
  state.manual=selected.id;
  delete state.cursor;
  return {opened:true};
 });
}

function redirected(ctx,tab){
 if(!usable(tab,ctx))return 'changed';
 // A redirect to the ungranted sign-in origin hides the URL in Chrome.
 // Never ask for permission to inspect that document.
 if(!tab.url)return 'login';
 try{
  const url=new URL(tab.url);
  if(ctx.site==='dmp'&&url.origin===ctx.origin&&url.pathname==='/'&&!url.hash)return 'portal';
  if(/^(?:login|havanalogin|passport|qrlogin|captcha|nocaptcha|punish)\./.test(url.hostname)||
    /(?:^|\/)(?:login|signin|captcha|verify)(?:[./?#]|$)/i.test(url.pathname+url.hash))return 'login';
 }catch{}
 return 'changed';
}
async function ready(ctx,entry,id,until){
 const start=Date.now();
 for(;;){
  const tab=await get(id);
  if(!usable(tab,ctx))return 'changed';
  if(!tab.pendingUrl&&tab.status==='complete'&&tab.url!=='about:blank')return matches(tab,ctx,entry)?'':redirected(ctx,tab);
  // Don't wait for every image or tracker if the main document is available.
  if(!tab.pendingUrl&&matches(tab,ctx,entry)&&Date.now()-start>=500)return '';
  if(Date.now()>=until)return 'loading';
  await wait(175);
 }
}

// executeScript runs in the extension's isolated world, scoped to the
// main-frame document identified by the packaged script's injection.
function inspect(site,entry,selector,scroll){
 return globalThis.muyajuReadReport(site,entry,selector,scroll);
}
async function scan(ctx,entry,tabId,selector,scroll,priorDoc,deadline){
 const issue=await ready(ctx,entry,tabId,Math.min(deadline,Date.now()+4500));
 if(issue)return {condition:issue};
 const target={tabId,...(priorDoc?{documentIds:[priorDoc]}:{})};
 const [loaded]=await chrome.scripting.executeScript({target,files:['report-reader.js'],injectImmediately:true})
  .catch(()=>[]);
 const doc=loaded?.documentId;
 if(!doc||priorDoc&&doc!==priorDoc)return {condition:'changed'};
 const limit=Math.min(6500,deadline-Date.now());
 if(limit<=0)return {condition:'loading'};
 let timer;
 try{
  const [reply]=await Promise.race([
   chrome.scripting.executeScript({target:{tabId,documentIds:[doc]},injectImmediately:true,
    func:inspect,args:[ctx.site,entry,selector,scroll||null]}),
   new Promise(resolve=>{timer=setTimeout(()=>resolve([]),limit);})
  ]);
  if(!reply)return {condition:'loading',timedOut:true};
  const current=await get(tabId);
  if(reply.documentId!==doc||current?.pendingUrl||!matches(current,ctx,entry))return {condition:'changed'};
  const page=reply.result;
  if(conditions.includes(page?.condition))return {condition:page.condition};
  if(page?.condition==='next')return {condition:'next',index:page.index};
  if(page?.condition!=='ok'||!reportUrl(entry,page.url)||!Array.isArray(page.tables)||!page.tables.length)return {condition:'unavailable'};
  return {condition:'ok',url:reportUrl(entry,page.url),tables:page.tables,section:page.section,doc};
 }finally{clearTimeout(timer);}
}

async function read(ctx,state,cmd){
 const check=cmd.op==='check',scroll=cmd.op==='scroll';
 const deadline=Date.now()+(check?7300:27000);
 const prior=state.cursor;
 const selector=ctx.entry!==reportEntries[ctx.site]?'首页':
  check?(ctx.site==='sycm'?'默认报表':'首页'):cmd.selector;
 const view=reportView(ctx.site,selector);
 let routes=view?.routes||[];
 let entry=ctx.entry,tabId;
 if(scroll){
  if(!prior||prior.session!==cmd.session||prior.selector!==cmd.selector||
    prior.until<=Date.now()||prior.steps>=12)return {condition:'changed'};
  entry=prior.entry;
  if(entry!==ctx.entry&&!routes.some(route=>route.url===entry))return {condition:'changed'};
  tabId=prior.tabId;
 }else if(check&&state.manual!==undefined)tabId=state.manual;
 if(!check)delete state.cursor;
 for(;;){
  if(tabId===undefined){
   let tab=await find(ctx,entry,entry===ctx.entry?state.manual:undefined);
   if(!tab){
    if(check&&entry===ctx.entry)return {condition:'changed'};
    tab=await chrome.tabs.create({windowId:ctx.windowId,url:entry,active:false});
   }
   tabId=tab.id;
  }
  let page;
  const settle=Math.min(deadline,Date.now()+7500);
  for(;;){
   page=await scan(ctx,entry,tabId,selector,scroll?cmd.scroll:null,scroll?prior.doc:null,deadline);
   // Dashboard SPAs often paint an empty shell before rendering. A scroll
   // may have taken effect already, so never send that action twice.
   if(page.condition!=='loading'||page.timedOut||scroll||Date.now()+350>=settle)break;
   await wait(350);
  }
  if(page.condition==='next'){
   // A page can name only an index into this approved, shrinking list.
   if(scroll||!Number.isInteger(page.index)||!routes[page.index])return {condition:'changed'};
   entry=routes[page.index].url;
   routes=routes.slice(0,page.index);
   tabId=undefined;
   if(Date.now()>=deadline)return {condition:'loading'};
   continue;
  }
  if(check||page.condition!=='ok')return {condition:page.condition};
  state.cursor={session:cmd.session,selector:cmd.selector,tabId,doc:page.doc,entry,
   until:Date.now()+90000,steps:scroll?prior.steps+1:0};
  return {condition:'ok',url:page.url,tables:page.tables,section:view?.tabs?.includes(page.section)?page.section:''};
 }
}

export async function reportTabCommand(grant,command){
 const {op,site,session,selector,scroll}=command;
 if(!['check','read','scroll','release'].includes(op)||op!=='check'&&!uuid(session)||
    ['read','scroll'].includes(op)&&!reportSelectors.includes(selector)||
    op==='scroll'&&!['up','down'].includes(scroll))invalid();
 const ctx=context(grant,site);
 return locked(ctx,async state=>{
  if(op==='release'){
   if(state.cursor?.session===session)delete state.cursor;
   return {released:true};
  }
  try{return await read(ctx,state,command);}
  catch{return {condition:'unavailable'};}
 });
}
