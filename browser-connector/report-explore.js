import {reportEntries,reportLoginUrl,reportSelectors,supervisedReportSelectors} from './report-sites.js';
import {navigationUrl} from './report-navigation.js';

// A genuine store choice must stay distinct from an old, retryable menu ambiguity.
const issueFor=reason=>reason==='ambiguous'?'accountChoice':reason;
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const tabs=ctx=>chrome.tabs.query({windowId:ctx.windowId,url:ctx.origin+'/*'});
const local=(ctx,tab)=>tab&&!tab.incognito&&tab.windowId===ctx.windowId;
const get=id=>chrome.tabs.get(id).catch(()=>null);
const access=(ctx,tab)=>!local(ctx,tab)?'changed':reportLoginUrl(tab.url)?'login':
 navigationUrl(ctx.entry,tab.url)?'':'unapproved';
function pending(ctx,tab){
 if(!local(ctx,tab))return false;
 if(tab.pendingUrl||tab.url==='about:blank'||!tab.url&&tab.status==='loading')return true;
 // A dashboard may shed transient query parameters before committing its
 // final route. Never inject at the intermediate URL, or use it as a source.
 if(tab.status!=='loading'||access(ctx,tab)!=='unapproved')return false;
 try{
  const route=new URL(tab.url);
  route.search='';
  route.hash=route.hash.split('?')[0];
  return !!navigationUrl(ctx.entry,route.href);
 }catch{return false;}
}
function observe(...args){return globalThis.muyajuObserve(...args);}
// A mounted menu or an outer scrollbar can become usable seconds before
// the report. Poll the same projection, never repeat the previous action.
function settleTime(screen,prior,original,ref,shell){
 if(screen.tables.length)return 500;
 const expanded=original&&screen.controls.length>prior.refs.length;
 if(shell||screen.stale&&!expanded)return 5200;
 if(expanded||screen.portal&&screen.controls.length)return 500;
 if(ref||prior?.hadRows||screen.scroll?.report)return 3200;
 if(prior||!screen.controls.length&&!screen.scroll?.up&&!screen.scroll?.down)return 2400;
 return 500;
}
function feedback(...args){return globalThis.muyajuFeedback(...args);}
export async function releaseScreen(ctx,prior,authorize){
 const tab=await get(prior.id);
 if(access(ctx,tab)||tab.pendingUrl)return;
 await authorize();
 await execute(prior.id,prior.doc,feedback,[prior.session,true]);
}
function interact(...args){return globalThis.muyajuInteract(...args);}
async function execute(tabId,documentId,func,args){
 // Chrome validates args before returning a Promise. A login check has no
 // selector, and a click or scroll has only one of the two action fields.
 const parameters=args.map(value=>value===undefined?null:value);
 const [result]=await chrome.scripting.executeScript({
  target:{tabId,documentIds:[documentId]},func,args:parameters,injectImmediately:true
 }).catch(()=>[]);
 return result?.documentId===documentId?result.result:undefined;
}

// The plugin transports one observation or one action. The workbench alone
// decides which current control to use. No URLs, selectors or task text arrive.
export async function explore(ctx,state,cmd,authorize){
 const {op,session,ref,scroll,selector}=cmd;
 const prior=state.explore;
 const acting=op==='interact';
 const scrolling=scroll!==undefined;
 const open=op==='signIn';
 let id,previous,lost=false,grace=0;
 const entry=ctx.entry===reportEntries.dmp?ctx.origin+'/':ctx.entry;
 if(['observe','interact'].includes(op)&&!(ctx.site==='dmp'?supervisedReportSelectors:reportSelectors).includes(selector))return {condition:'changed'};
 if(acting){
  if(!prior||prior.session!==session||prior.selector!==selector||prior.until<=Date.now())return {condition:'changed'};
  // The supervisor monitors progress. Each click or scroll still consumes
  // a live observation exactly once.
  if(scrolling?ref!==undefined||!['up','down'].includes(scroll):!prior.refs.includes(ref))return {condition:'changed'};
  id=prior.id;
  delete state.explore;
  const tab=await get(id);
  const issue=access(ctx,tab);
  if(issue)return {condition:issue};
  if(tab.pendingUrl||navigationUrl(entry,tab.url)!==prior.url)return {condition:'changed'};
  if(ref)previous=new Set((await tabs(ctx)).map(t=>t.id));
  await authorize();
  const result=await execute(id,prior.doc,interact,[ctx.site,ctx.entry,session,ref,scroll]);
  if(result&&result!=='acted')return {condition:issueFor(result)};
  // A navigation can destroy the script context before Chrome delivers
  // the reply. Observe the destination, never replay the click.
  lost=!result;
  if(ref)grace=Date.now()+1600;
 }else{
  await authorize();
  if(op==='signInCheck')id=state.manual;
  else{
   const last=state.manual&&await get(state.manual);
   const reuse=last&&!access(ctx,last)&&!last.pendingUrl;
   if(reuse)id=last.id;
   else id=(await chrome.tabs.create({windowId:ctx.windowId,url:entry,active:true})).id;
   state.manual=id;
   await ctx.mark(id);
   if(open){
    if(reuse)await chrome.tabs.update(id,{active:true});
    return {opened:true,supervised:true};
   }
  }
 }
 if(!Number.isInteger(id))return {condition:'changed'};
 const until=Date.now()+(op==='signInCheck'?9500:15000);
 let stable='',since=0,doc,timeout='loading',recheck=0,child=false;
 while(Date.now()<until){
  await wait(200);
  if(previous){
   const opened=(await tabs(ctx)).filter(t=>local(ctx,t)&&t.openerTabId===prior.id&&!previous.has(t.id));
   if(opened.length>1||opened.length&&id!==prior.id&&id!==opened[0].id)return {condition:'multipleTabs'};
   if(opened.length&&id===prior.id){
    id=opened[0].id;doc=null;stable='';state.manual=id;child=true;
   }
  }
  const tab=await get(id);
  if(pending(ctx,tab)){
   timeout=!tab.pendingUrl&&tab.url!=='about:blank'&&access(ctx,tab)==='unapproved'?'unapproved':'loading';
   doc=null;stable='';continue;
  }
  const issue=access(ctx,tab);
  if(issue)return {condition:issue};
  const original=acting&&id===prior.id&&navigationUrl(ctx.entry,tab.url)===prior.url;
  if(lost&&original){timeout='changed';continue;}
  timeout='loading';
  if(!doc){
   await authorize();
   recheck=Date.now()+2000;
   const live=await get(id);
   if(pending(ctx,live))continue;
   const denied=access(ctx,live);
   if(denied)return {condition:denied};
   if(live.url!==tab.url)continue;
   if(child){await ctx.mark(id);child=false;}
   const [loaded]=await chrome.scripting.executeScript({target:{tabId:id},files:['report-reader.js'],injectImmediately:true}).catch(()=>[]);
   doc=loaded?.documentId;
   if(!doc)continue;
  }else if(Date.now()>=recheck){
   await authorize();
   recheck=Date.now()+2000;
  }
  const projection=await execute(id,doc,observe,[ctx.site,ctx.entry,session,selector]);
  if(!projection){doc=null;stable='';continue;}
  const {loadingRows,tableShell,...screen}=projection;
  if(screen.condition==='unapproved'&&pending(ctx,await get(id))){doc=null;stable='';continue;}
  // A SPA may settle a new filter while a read-only projection is running.
  // Only observations can be retried. A rejected interaction stops above.
  if(screen.condition==='changed'){timeout='changed';stable='';continue;}
  if(screen.condition==='loading'||screen.condition==='ok'&&loadingRows){stable='';continue;}
  if(screen.condition!=='ok')return {condition:issueFor(screen.condition)};
  if(screen.stale)screen.tables=[];
  const key=JSON.stringify([tab.url,screen.url,screen.scopeHash,screen.section,screen.scroll,screen.stale,tableShell,screen.controls.map(row=>row.label),screen.tables]);
  if(key!==stable){stable=key;since=Date.now();continue;}
  // A menu can expand in-place over an unchanged table. Let the model
  // inspect its new controls, but keep the previous rows suppressed.
  if(Date.now()-since<settleTime(screen,acting&&prior,original,ref,tableShell))continue;
  // A new tab can appear asynchronously after the opener has settled.
  if(original&&Date.now()<grace)continue;
  const canScroll=screen.scroll?.up||screen.scroll?.down;
  if(!screen.controls.length&&!canScroll&&screen.stale)continue;
  const live=await get(id);
  if(pending(ctx,live)){doc=null;stable='';continue;}
  const denied=access(ctx,live);
  if(denied)return {condition:denied};
  if(live.url!==tab.url){stable='';continue;}
  if(navigationUrl(ctx.entry,live.url)!==screen.url)return {condition:'changed'};
  await authorize();
  if(op==='signInCheck'){
   if(screen.portal&&!screen.controls.length)return {condition:'portal'};
   return {condition:screen.controls.length||screen.tables.length?'ok':'empty'};
  }
  await execute(id,doc,feedback,[session,false]);
  state.explore={id,doc,session,selector,url:screen.url,refs:screen.controls.map(c=>c.ref),
   hadRows:screen.tables.length>0,until:Date.now()+180000};
  return screen;
 }
 return {condition:timeout};
}
