import {dmpLocation,reportLoginUrl} from './report-sites.js';

const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const usable=(tab,ctx)=>tab&&tab.windowId===ctx.windowId&&!tab.incognito;
const get=id=>chrome.tabs.get(id).catch(()=>null);
const peers=ctx=>chrome.tabs.query({windowId:ctx.windowId,url:ctx.origin+'/*'});
function inspectDmp(action){
 return globalThis.muyajuDmpStep(action);
}
async function loadStep(tabId){
 const [item]=await chrome.scripting.executeScript({target:{tabId},files:['report-reader.js'],injectImmediately:true}).catch(()=>[]);
 return item?.documentId;
}
async function step(tabId,documentId,action){
 const [item]=await chrome.scripting.executeScript({target:{tabId,documentIds:[documentId]},func:inspectDmp,
  args:[action],injectImmediately:true}).catch(()=>[]);
 return item?.documentId===documentId?item.result:undefined;
}

// Follow a single initiated transition, never a different merchant tab which
// merely happens to have opened during the operation. A popup can load its
// destination after the click event and outlive the opener.
export async function routeToMarket(ctx,start,deadline,authorize,report,signal){
 let id=start,doc,lastUrl,popup,lastAction='',acted=0,first=Date.now(),stable=first;
 const used=new Set();
 const result=condition=>({id,condition});
 const expired=()=>Date.now()>=deadline||signal?.aborted;
 for(let attempt=0;!expired();attempt++){
  if(attempt)await pause(275);
  if(expired())break;
  if(popup){
   const children=(await peers(ctx)).filter(tab=>usable(tab,ctx)&&tab.openerTabId===popup.from&&
    !popup.old.has(tab.id)&&(dmpLocation(ctx.entry,tab.url)||tab.url&&reportLoginUrl(tab.url)));
   if(children.length>1)return result('ambiguous');
   if(children.length===1){
    id=children[0].id;
    popup=null;doc=null;lastUrl=null;
   }
  }
  const tab=await get(id);
  const now=Date.now();
  if(!usable(tab,ctx)){
   if(popup&&now-acted<1300)continue;
   return result('changed');
  }
  if(tab.pendingUrl||tab.url==='about:blank')continue;
  if(!tab.url){
   if(tab.status==='loading'&&now-first<3000)continue;
   return result('login');
  }
  if(reportLoginUrl(tab.url))return result('login');
  const where=dmpLocation(ctx.entry,tab.url);
  if(!where)return result('changed');
  if(lastUrl!==tab.url){
   stable=now;lastUrl=tab.url;doc=null;
  }
  if(tab.status==='loading'&&now-stable<400)continue;
  doc||=await loadStep(id);
  if(!doc)continue;
  const next=await step(id,doc,'observe');
  if(!next){doc=null;continue;}
  if(['login','permission','region','unavailable','ambiguous','unapproved','changed','popup'].includes(next))return result(next);
  if(next==='report')return result('report');
  if(next==='loading')continue;
  const kind=next.split('-')[0];
  // Wait for the signed-in shop card to hydrate before using the header
  // shortcut. It often appears earlier than the shop-specific button.
  if(next==='enter-1'&&now-stable<1900)continue;
  if(/^enter-[01]$|^rank-[012]$|^menu-[0-3]$/.test(next)&&!used.has(kind)&&
     !(kind==='menu'&&used.has('rank'))&&!(kind==='enter'&&used.has('rank'))){
   if(kind==='menu'&&now-stable<550)continue;
   const old=new Set((await peers(ctx)).map(t=>t.id));
   await authorize();
   const current=await get(id);
   if(!usable(current,ctx)||current.url!==tab.url||current.pendingUrl||expired())return result('changed');
   used.add(kind);
   lastAction=kind;acted=Date.now();popup={from:id,old};
   report(kind);
   const performed=await step(id,doc,next);
   // A same-tab navigation may destroy the context before the response.
   // Treat that as a possible click and never repeat it.
   if(performed&&performed!=='clicked')return result(['login','popup'].includes(performed)?performed:'changed');
   doc=null;
   continue;
  }
  // Some backends have no visible market menu until a report is open.
  // Reapply the configured deep link once, only on a known landing page.
  if(now-stable<1600||acted&&now-acted<2200)continue;
  if(used.has('route'))return result('portal');
  if(where==='portal'&&!lastAction){
   if(now-stable<4500)continue;
   return result('portal');
  }
  if(where==='report'&&used.has('enter')&&now-acted<3200)continue;
  await authorize();
  const current=await get(id);
  if(!usable(current,ctx)||current.url!==tab.url||current.pendingUrl||expired())return result('changed');
  used.add('route');lastAction='route';acted=Date.now();
  report('route');
  await chrome.tabs.update(id,{url:ctx.entry});
  popup=null;doc=null;lastUrl=null;
 }
 return result('loading');
}
