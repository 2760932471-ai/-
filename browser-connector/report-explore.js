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
function observe(...args){return globalThis.muyajuObserve(...args);}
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
 const open=op==='signIn';
 let id,previous;
 const entry=ctx.entry===reportEntries.dmp?ctx.origin+'/':ctx.entry;
 if(['observe','interact'].includes(op)&&!(ctx.site==='dmp'?supervisedReportSelectors:reportSelectors).includes(selector))return {condition:'changed'};
 if(acting){
  if(!prior||prior.session!==session||prior.selector!==selector||prior.steps>=12||prior.until<Date.now()||
     (scroll?ref!==undefined||!['up','down'].includes(scroll):!prior.refs.includes(ref)))return {condition:'changed'};
  id=prior.id;
  delete state.explore;
  const tab=await get(id);
  const issue=access(ctx,tab);
  if(issue)return {condition:issue};
  if(tab.pendingUrl||navigationUrl(entry,tab.url)!==prior.url)return {condition:'changed'};
  previous=new Set((await tabs(ctx)).map(t=>t.id));
  await authorize();
  const result=await execute(id,prior.doc,interact,[ctx.site,ctx.entry,session,ref,scroll]);
  if(result&&result!=='acted')return {condition:issueFor(result)};
  // A real navigation can destroy the old execution context. Never retry
  // the click, even if the result was lost.
  await wait(430);
  if(!result&&tab.url===(await get(id))?.url)return {condition:'changed'};
 }else{
  await authorize();
  if(op==='signInCheck')id=state.manual;
  else{
   const last=state.manual&&await get(state.manual);
   const reuse=last&&!access(ctx,last)&&!last.pendingUrl;
   if(reuse)id=last.id;
   else id=(await chrome.tabs.create({windowId:ctx.windowId,url:entry,active:true})).id;
   state.manual=id;
   if(open){
    if(reuse)await chrome.tabs.update(id,{active:true});
    return {opened:true,supervised:true};
   }
  }
 }
 if(!Number.isInteger(id))return {condition:'changed'};
 const until=Date.now()+9500;
 let stable='',since=0,doc;
 while(Date.now()<until){
  await wait(200);
  if(previous){
   const opened=(await tabs(ctx)).filter(t=>local(ctx,t)&&t.openerTabId===id&&!previous.has(t.id));
   if(opened.length>1)return {condition:'multipleTabs'};
   if(opened.length===1){id=opened[0].id;previous=null;doc=null;state.manual=id;}
  }
  const tab=await get(id);
  if(tab&&(tab.pendingUrl||tab.url==='about:blank'||!tab.url&&tab.status==='loading'))continue;
  const issue=access(ctx,tab);
  if(issue)return {condition:issue};
  if(!doc){
   await authorize();
   const [loaded]=await chrome.scripting.executeScript({target:{tabId:id},files:['report-reader.js'],injectImmediately:true}).catch(()=>[]);
   doc=loaded?.documentId;
   if(!doc)continue;
  }
  const screen=await execute(id,doc,observe,[ctx.site,ctx.entry,session,selector]);
  if(!screen){doc=null;stable='';continue;}
  if(screen.condition==='loading'){stable='';continue;}
  if(screen.condition!=='ok')return {condition:issueFor(screen.condition)};
  const key=JSON.stringify([screen.url,screen.section,screen.scroll,screen.controls.map(row=>row.label),screen.tables]);
  if(key!==stable){stable=key;since=Date.now();continue;}
  // A menu can expand in-place over an unchanged table. Let the model
  // inspect its new controls, but keep the previous rows suppressed.
  if(Date.now()-since<(screen.stale?1800:500))continue;
  const canScroll=screen.scroll?.up||screen.scroll?.down;
  if(!screen.controls.length&&!canScroll){
   if(screen.stale||!screen.tables.length&&Date.now()-since<2400)continue;
  }
  const live=await get(id);
  if(access(ctx,live)||live.pendingUrl||navigationUrl(ctx.entry,live.url)!==screen.url)return {condition:'changed'};
  await authorize();
  if(op==='signInCheck'){
   if(screen.portal&&!screen.controls.length)return {condition:'portal'};
   return {condition:screen.controls.length||screen.tables.length?'ok':'empty'};
  }
  await execute(id,doc,feedback,[session,false]);
  state.explore={id,doc,session,selector,url:screen.url,refs:screen.controls.map(c=>c.ref),
   steps:acting?prior.steps+1:0,until:Date.now()+180000};
  return screen;
 }
 return {condition:'loading'};
}
