// Read tables only from an approved entry or a preset SYCM destination.
// DMP landing pages have their own navigation-only state checks.
import {routeToMarket} from './dmp-route.js';
import {explore,releaseScreen} from './report-explore.js';
import {reportError} from './report-errors.js';
import {markReportTab,reportGroupResult} from './report-groups.js';
import {reportEntries,reportUrl,reportView,reportSelectors,dmpLocation,reportLoginUrl} from './report-sites.js';
import {navigationUrl} from './report-navigation.js';

const uuid=value=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const busy=new Set();
const invalid=()=>{throw reportError('report_request');};
const conditions=['login','empty','unavailable','loading','permission','region','portal','changed','ambiguous','unapproved','popup'];

export function reportOrigin(site,endpoint){
 try{
  if(typeof endpoint!=='string'||endpoint.length>3000||/[\s\\?&=\p{Cc}]/u.test(endpoint))return '';
  const u=new URL(endpoint);
  if(u.href!==endpoint||u.protocol!=='https:'||u.port||u.username||u.password||
     u.hash&&!/^#!?\//.test(u.hash)||/[%?&=;\\\p{Cc}]/u.test(decodeURIComponent(u.pathname+u.hash)))return '';
  const host=u.hostname;
  if(site==='dmp'&&['dmp.taobao.com','dmp.alimama.com'].includes(host)||
     site==='sycm'&&host==='sycm.taobao.com'||
     site==='chanmama'&&navigationUrl(reportEntries.chanmama,endpoint)===endpoint||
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
 return {site,origin,key,identity,windowId:grant.windowId,entry:profile.endpoint,workbench:grant};
}
async function locked(ctx,work){
 const {key,identity}=ctx;
 if(busy.has(key))throw reportError('report_busy');
 busy.add(key);
 try{
  const old=(await chrome.storage.session.get(key))[key];
  const state=old?.identity===identity?old:{identity};
  // No provider URLs with parameters, page content, table data or credentials.
  ctx.persist=()=>chrome.storage.session.set({[key]:state});
  const result=await work(state);
  await ctx.persist();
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

export async function openReportTab(grant,site,lease){
 const ctx=context(grant,site);
 return locked(ctx,async state=>{
  let tab=await find(ctx,ctx.entry,state.manual);
  if(!tab&&ctx.entry===reportEntries.dmp&&state.manual){
   const last=await get(state.manual);
   if(usable(last,ctx)&&!last.pendingUrl&&dmpLocation(ctx.entry,last.url))tab=last;
  }
  const selected=tab?await chrome.tabs.update(tab.id,{active:true}):
   await chrome.tabs.create({windowId:ctx.windowId,url:ctx.entry,active:true});
  state.manual=selected.id;
  delete state.cursor;
  if(uuid(lease))await markReportTab(grant,{site,op:'signIn',session:lease},selected.id);
  return {opened:true};
 });
}

function redirected(ctx,tab){
 if(!usable(tab,ctx))return 'changed';
 if(reportLoginUrl(tab.url))return 'login';
 return dmpLocation(ctx.entry,tab.url)?'portal':'changed';
}
async function ready(ctx,entry,id,until,signal){
 const start=Date.now();
 for(;;){
  if(signal?.aborted)return 'changed';
  const tab=await get(id);
  if(!usable(tab,ctx))return 'changed';
  if(!tab.pendingUrl&&tab.status==='complete'&&tab.url!=='about:blank')return matches(tab,ctx,entry)?'':redirected(ctx,tab);
  // Don't wait for every image or tracker if the main document is available.
  if(!tab.pendingUrl&&Date.now()-start>=500){
   if(matches(tab,ctx,entry))return '';
   if(dmpLocation(entry,tab.url))return 'portal';
  }
  if(Date.now()>=until)return 'loading';
  await wait(175);
 }
}

// executeScript runs in the extension's isolated world, scoped to the
// main-frame document identified by the packaged script's injection.
async function inspect(site,entry,selector,scroll,token){
 if(!token)return globalThis.muyajuReadReport(site,entry,selector,scroll);
 // A delayed dashboard can display the desired control after cancellation.
 // The abort flag stays inside this single document's isolated world.
 const key='muyajuCheck_'+token;
 try{
  return await globalThis.muyajuReadReport(site,entry,selector,scroll,()=>globalThis[key]===true);
 }finally{delete globalThis[key];}
}
function stopInspect(token){
 globalThis['muyajuCheck_'+token]=true;
}
async function scan(ctx,entry,tabId,selector,scroll,priorDoc,deadline,authorize,signal){
 const issue=await ready(ctx,entry,tabId,Math.min(deadline,Date.now()+4500),signal);
 if(issue)return {condition:issue};
 if(entry===reportEntries.dmp&&!scroll)await authorize();
 const target={tabId,...(priorDoc?{documentIds:[priorDoc]}:{})};
 const [loaded]=await chrome.scripting.executeScript({target,files:['report-reader.js'],injectImmediately:true})
  .catch(()=>[]);
 const doc=loaded?.documentId;
 if(signal?.aborted||!doc||priorDoc&&doc!==priorDoc)return {condition:'changed'};
 const limit=Math.min(6500,deadline-Date.now());
 if(limit<=0)return {condition:'loading'};
 const args=[ctx.site,entry,selector,scroll||null];
 const token=signal?crypto.randomUUID():null;
 const abort=()=>{
  if(token)void chrome.scripting.executeScript({target:{tabId,documentIds:[doc]},
   func:stopInspect,args:[token],injectImmediately:true}).catch(()=>{});
 };
 if(token)args.push(token);
 signal?.addEventListener('abort',abort,{once:true});
 let timer;
 try{
  const [reply]=await Promise.race([
   chrome.scripting.executeScript({target:{tabId,documentIds:[doc]},injectImmediately:true,
    func:inspect,args}).catch(()=>[null]),
   new Promise(resolve=>{timer=setTimeout(()=>resolve([]),limit);})
  ]);
  if(reply===null){
   const live=await get(tabId);
   if(entry===reportEntries.dmp&&!scroll&&usable(live,ctx)&&dmpLocation(entry,live.url)&&!matches(live,ctx,entry))
    return {condition:'portal'};
   return {condition:'unavailable'};
  }
  if(!reply){abort();return {condition:'loading',timedOut:true};}
  const current=await get(tabId);
  if(reply.documentId!==doc||current?.pendingUrl||!matches(current,ctx,entry))return {condition:'changed'};
  const page=reply.result;
  if(conditions.includes(page?.condition))return {condition:page.condition};
  if(page?.condition==='next')return {condition:'next',index:page.index};
  if(page?.condition!=='ok'||!reportUrl(entry,page.url)||!Array.isArray(page.tables)||!page.tables.length)return {condition:'unavailable'};
  return {condition:'ok',url:reportUrl(entry,page.url),tables:page.tables,section:page.section,doc};
 }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
}

async function read(ctx,state,cmd,{authorize=async()=>{},report=()=>{},signal}){
 const check=cmd.op==='check',scroll=cmd.op==='scroll';
 const dmp=ctx.entry===reportEntries.dmp&&!scroll;
 const deadline=Date.now()+(check?(dmp?22000:7300):27000);
 const prior=state.cursor;
 const selector=ctx.entry!==reportEntries[ctx.site]?'首页':
  check?(dmp&&reportSelectors.includes(cmd.selector)?cmd.selector:ctx.site==='sycm'?'默认报表':'首页'):cmd.selector;
 const view=reportView(ctx.site,selector);
 let routes=view?.routes||[];
 let entry=ctx.entry,tabId,navigated=false;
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
   if(!tab&&dmp&&state.manual){
    const last=await get(state.manual);
    if(usable(last,ctx)&&dmpLocation(entry,last.url)&&!last.pendingUrl)tab=last;
   }
   if(!tab){
    if(check&&entry===ctx.entry)return {condition:'changed'};
    tab=await chrome.tabs.create({windowId:ctx.windowId,url:entry,active:false});
   }
   tabId=tab.id;
   await ctx.mark(tabId);
  }
  let page;
  let settle=Math.min(deadline,Date.now()+7500);
  for(;;){
   page=await scan(ctx,entry,tabId,selector,scroll?cmd.scroll:null,scroll?prior.doc:null,deadline,authorize,signal);
   if(signal?.aborted)return {condition:'changed'};
   if(dmp&&!navigated&&['portal','changed'].includes(page.condition)){
    const live=await get(tabId);
    if(!usable(live,ctx)||!dmpLocation(entry,live.url)&&!dmpLocation(entry,live.pendingUrl))break;
    // A changed document is never evidence. Allow only the known portal
    // redirect, not a reload or tab switch during a data capture.
    if(page.condition==='changed'&&dmpLocation(entry,live.url)==='report'&&!live.pendingUrl)break;
    navigated=true;
    const route=await routeToMarket(ctx,tabId,Math.min(deadline-1000,Date.now()+14500),authorize,report,signal);
    if(route.id!==tabId)await ctx.mark(route.id);
    tabId=route.id;
    state.manual=tabId;
    if(route.condition!=='report')return {condition:route.condition};
    report('table');
    settle=Math.min(deadline,Date.now()+7500);
    continue;
   }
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
  if(page.condition!=='ok')return {condition:page.condition};
  if(check){
   const section=dmp&&view?.tabs?.includes(page.section)?page.section:'';
   return {condition:'ok',...(section?{section}:{})};
  }
  state.cursor={session:cmd.session,selector:cmd.selector,tabId,doc:page.doc,entry,
   until:Date.now()+90000,steps:scroll?prior.steps+1:0};
  return {condition:'ok',url:page.url,tables:page.tables,section:view?.tabs?.includes(page.section)?page.section:''};
 }
}

export async function reportTabCommand(grant,command,options={}){
 const {op,site,session,selector,scroll}=command;
 const exploring=['observe','interact','signIn','signInCheck'].includes(op);
 if((exploring?grant.supervised!==true:!['check','read','scroll','release'].includes(op))||op!=='check'&&!uuid(session)||
    ['read','scroll'].includes(op)&&!reportSelectors.includes(selector)||
    op==='scroll'&&!['up','down'].includes(scroll))invalid();
 const ctx=context(grant,site);
 ctx.mark=id=>markReportTab(grant,command,id);
 return locked(ctx,async state=>{
  if(op==='release'){
   if(state.cursor?.session===session)delete state.cursor;
   if(state.explore?.session===session){
    await releaseScreen(ctx,state.explore,options.authorize).catch(()=>{});
    delete state.explore;
   }
   await reportGroupResult(grant,command);
   return {released:true};
  }
  let result;
  try{
   result=exploring?await explore(ctx,state,command,options.authorize):await read(ctx,state,command,options);
  }catch(error){
   await reportGroupResult(grant,command,'unavailable');
   if(exploring)throw error;
   return {condition:'unavailable'};
  }
  if(result.condition)await reportGroupResult(grant,command,result.condition);
  return result;
 });
}
