import {reportEntries,reportLoginUrl,reportSelectors,supervisedReportSelectors} from './report-sites.js';
import {listingApproval,readListedProduct} from './tmall-agent.js';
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
const sleeping=tab=>tab.frozen||tab.discarded||tab.status==='unloaded';
async function wake(ctx,tab,authorize){
 if(access(ctx,tab)||tab.pendingUrl||!sleeping(tab))return tab;
 await authorize();
 const live=await get(tab.id);
 if(access(ctx,live)||live.pendingUrl||live.url!==tab.url)return null;
 if(!sleeping(live))return live;
 return chrome.tabs.update(tab.id,{active:true}).catch(()=>null);
}
const stalled=Symbol('stalled');
async function inject(request,ms){
 const signal=AbortSignal.timeout(ms);
 let abort;
 const expired=new Promise(resolve=>{abort=()=>resolve(stalled);signal.addEventListener('abort',abort,{once:true});});
 try{return await Promise.race([chrome.scripting.executeScript(request).catch(()=>[]),expired]);}finally{signal.removeEventListener('abort',abort);}
}
function observe(...args){if(Date.now()>=args.pop())return {condition:'loading'};return globalThis.muyajuObserve(...args);}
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
function interact(...args){
 if(Date.now()>=args.at(-1))return 'loading';
 return globalThis.muyajuInteract(...args);
}
async function execute(tabId,documentId,func,args,until=Infinity){
 // Chrome validates args before returning a Promise. A login check has no
 // selector, and a click or scroll has only one of the two action fields.
 const parameters=args.map(value=>value===undefined?null:value);
 const budget=Math.min(func===feedback?1200:6000,until-Date.now());
 if(budget<=0)return stalled;
 if(func===interact||func===observe)parameters.push(Date.now()+budget);
 const reply=await inject({target:{tabId,documentIds:[documentId]},func,args:parameters,injectImmediately:true},budget);
 if(reply===stalled)return stalled;
 const [result]=reply;
 return result?.documentId===documentId?result.result:undefined;
}

// A detail can only decorate a single, still visible source row. Retain
// the item ID, listing date and merchant. Never infer a sales period.
export function joinListing(screen,listing,details){
 const partial=details?.titleOnly===true&&!details.sold;
 if(screen.stale||!details?.title||!partial&&!/^\d[\d,.]{0,12}[万千]?\+?$/.test(details.sold||''))return false;
 // On picture-only cards the product ID is first disclosed by the child
 // tab. Its visible shop name must independently match the monitor.
 if((listing.key||details.shop)&&details.shop!==listing.shop)return false;
 if(listing.key&&(!/^[a-p]{24}$/.test(listing.key)||!/^\d{5,22}$/.test(listing.id)))return false;
 const matches=[];
 for(const table of screen.tables){
  const [headers,...rows]=table;
  if(headers.slice(0,6).join('|')!=='店铺名称|商品名称|上新日期|已售|天猫商品ID|上新序号')continue;
  for(const row of rows)if(row[0]===listing.shop&&row[2]===listing.day&&row[5]&&!row[3]&&
    (listing.key?!row[4]&&row[headers.indexOf('上新图标识')]===listing.key:row[4]===listing.id))matches.push({table,row});
 }
 if(matches.length!==1)return false;
 const {table,row}=matches[0];
 if(listing.key&&row[5]!==listing.number)return false;
 row[4]=listing.id;
 const title=row[1];
 row[1]||=details.title;
 row[3]=details.sold||'';
 const append=(name,value)=>{
  if(!value||table[0].length>=12||table[0].includes(name))return;
  table.forEach((cells,i)=>cells.push(!i?name:cells===row?value:''));
 };
 append('数据口径',partial?'天猫商品详情':'天猫商品页已售');
 if(title&&title!==details.title)append('商品标题',details.title);
 append('SKU规格',details.variants);
 append('详情展示价',details.price);
 append('主图说明',details.alt);
 // Put the checked product first if the server projection has to trim rows.
 table.splice(table.indexOf(row),1);
 table.splice(1,0,row);
 return true;
}

// Only an unambiguous, newly opened child of the exact monitor is eligible.
// Never infer an item ID from image filenames or follow a redirect yourself.
async function pictureChild(ctx,prior,before,goal,allowed,authorize){
 const until=Date.now()+3400;
 let child;
 const children=async()=>(await chrome.tabs.query({windowId:ctx.windowId})).filter(t=>
  local(ctx,t)&&t.openerTabId===prior.id&&!before.has(t.id));
 while(Date.now()<until){
  await wait(160);
  const opened=await children();
  if(opened.length>1||child&&opened[0]?.id!==child.id)return;
  if(!opened.length)continue;
  child=opened[0];
  if(child.pendingUrl||child.url==='about:blank'||!child.url&&child.status==='loading')continue;
  if(!child.url)return;
  const url=new URL(child.url),ids=url.searchParams.getAll('id');
  if(url.origin!=='https://detail.tmall.com'||url.pathname!=='/item.htm'||url.username||url.password||
     ids.length!==1||!/^\d{5,22}$/.test(ids[0])||/^1[3-9]\d{9}$/.test(ids[0]))return;
  const details=await readListedProduct(ctx.workbench,goal,allowed,ids[0],authorize,child);
  const after=await children(),opener=await get(prior.id);
  if(after.length!==1||after[0].id!==child.id||after[0].url!==child.url||after[0].pendingUrl||
     access(ctx,opener)||opener.pendingUrl||navigationUrl(ctx.entry,opener.url)!==prior.url)return;
  if(details&&!details.restricted){
   await authorize();
   if(await listingApproval(ctx.workbench,goal,allowed)!==allowed)return;
   if(after[0].active&&prior.wasActive)await chrome.tabs.update(prior.id,{active:true});
   const done=await get(child.id);
   if(local(ctx,done)&&done.openerTabId===prior.id&&!done.active&&!done.pendingUrl&&done.url===child.url)
    await chrome.tabs.remove(child.id).catch(()=>{});
  }
  return {details,id:ids[0]};
 }
}

// Open only the exact, already rechecked BI card in a separate inactive
// task tab. Never lose the monitor's current shop or its two scroll offsets.
async function readBiCard(ctx,card,session,selector,authorize){
 const {href,title}=card;
 if(!title||!navigationUrl(ctx.entry,href))return;
 const route=new URL(href);
 if(!/\/(?:goods|product|item)(?:detail)?\/?$/i.test(route.pathname+route.hash.split('?')[0]))return;
 await authorize();
 const {id}=await chrome.tabs.create({windowId:ctx.windowId,url:href,active:false});
 let doc,last,keep=false;
 try{
  const until=Date.now()+7500;
  while(Date.now()<until){
   await wait(230);
   const tab=await get(id);
   if(!local(ctx,tab))return;
   if(tab.pendingUrl||tab.url==='about:blank')continue;
   if(tab.url!==href||access(ctx,tab))return;
   await authorize();
   if(!doc){
    const scripts=await inject({target:{tabId:id},files:['report-reader.js'],injectImmediately:true},6000);
    if(scripts===stalled)return;
    const [result]=scripts;
    doc=result?.documentId;
    if(!doc)return;
   }
   const page=await execute(id,doc,observe,['bi',ctx.entry,session,selector,false,false]);
   if(page===stalled)return;
   if(!page||page.condition==='loading')continue;
   if(page.condition!=='ok'){keep=true;return;}
   if(page.url!==navigationUrl(ctx.entry,href)||page.stale)return;
   const matches=(page.tables||[]).flatMap(([h,...rows])=>rows.filter(row=>
    row[h.indexOf('商品名称')]===title&&(!row[h.indexOf('店铺名称')]||row[h.indexOf('店铺名称')]===card.shop))
    .map(row=>row[h.indexOf('已售')])).filter(Boolean);
   const value=matches.length===1&&matches[0];
   if(value&&value===last){
    const live=await get(id);
    await authorize();
    if(local(ctx,live)&&!live.pendingUrl&&live.url===href)return value;
    return;
   }
   last=value;
  }
 }finally{
  const tab=await get(id);
  if(!keep&&local(ctx,tab)&&!tab.active&&!tab.pendingUrl&&tab.url===href)await chrome.tabs.remove(id).catch(()=>{});
 }
}

// The monitor may replace a tile while its background tab is loading.
// Revalidate the exact same-site link against the latest isolated refs.
function cardStillVisible(session,card){
 const state=globalThis.muyajuScreen;
 if(state?.session!==session||state.href!==location.href)return false;
 return [...state.refs.values()].filter(item=>item.biLocal&&item.node.isConnected&&
  item.biLocal.shop===card.shop&&item.biLocal.day===card.day&&item.biLocal.title===card.title&&
  item.biLocal.number===card.number&&item.href===card.href&&item.link?.href===card.href).length===1;
}

export function joinBiCard(screen,card,sold){
 if(screen.stale||!card.title||!/^\d[\d,.]{0,12}[万千]?\+?$/.test(sold||''))return false;
 const matches=[];
 for(const [header,...rows] of screen.tables){
  if(header.slice(0,6).join('|')!=='店铺名称|商品名称|上新日期|已售|天猫商品ID|上新序号')continue;
  for(const row of rows)if(row[0]===card.shop&&row[1]===card.title&&row[2]===card.day&&!row[3]&&!row[4])matches.push(row);
 }
 if(matches.length!==1||matches[0][5]!==card.number)return false;
 matches[0][3]=sold;
 return true;
}

// The plugin transports one observation or one action. The workbench alone
// decides which current control to use. No URLs, selectors or task text arrive.
export async function explore(ctx,state,cmd,authorize){
 const {op,session,ref,scroll,selector}=cmd;
 const prior=state.explore;
 const acting=op==='interact';
 const scrolling=scroll!==undefined;
 const open=op==='signIn';
 let id,previous,lost=false,grace=0,listing,details,biCard,biSold;
 const guided=['observe','interact'].includes(op);
 const ranking=guided&&ctx.site==='bi'&&typeof cmd.ranking==='string'&&/^bi:[\u4e00-\u9fff]{2,18}$/.test(cmd.ranking)?cmd.ranking:
  guided&&cmd.ranking&&['sycm','dmp','chanmama'].includes(ctx.site)?
  ctx.site==='sycm'&&ctx.workbench?.priceRange===true&&typeof cmd.ranking==='string'&&
   /^\d{1,4}(?:\.\d\d?)?-\d{1,4}(?:\.\d\d?)?$/.test(cmd.ranking)?cmd.ranking:true:false;
 const goal=ctx.site==='bi'&&['observe','interact'].includes(op)&&cmd.listingGoal;
 const allowed=goal&&await listingApproval(ctx.workbench,goal).catch(()=>null);
 const paused=goal&&state.detailStop?.goal===goal&&state.detailStop.until>Date.now();
 let listingAccess=!!(allowed&&!paused);
 if(acting&&prior?.listingApproval&&(prior.listingApproval!==allowed||prior.listingGoal!==goal))listingAccess=false;
 const entry=ctx.entry===reportEntries.dmp?ctx.origin+'/':ctx.entry;
 if(['observe','interact'].includes(op)&&!(ctx.site==='dmp'?supervisedReportSelectors:reportSelectors).includes(selector))return {condition:'changed'};
 if(acting){
  if(!prior||prior.session!==session||!!prior.ranking!==!!ranking||ranking&&prior.ranking!==ranking||prior.selector!==selector||prior.until<=Date.now())return {condition:'changed'};
  // The supervisor monitors progress. Each click or scroll still consumes
  // a live observation exactly once.
  if(scrolling?ref!==undefined||!['up','down'].includes(scroll):!prior.refs.includes(ref))return {condition:'changed'};
  id=prior.id;
  delete state.explore;
  // A worker may be suspended or authorization may fail after the click.
  // Retire the handle in session storage before any browser side effect.
  await ctx.persist?.();
  const tab=await get(id);
  const issue=access(ctx,tab);
  if(issue)return {condition:issue};
  if(tab.pendingUrl||navigationUrl(entry,tab.url)!==prior.url)return {condition:'changed'};
  // A frozen document can resume much later. Wake it, retire the old
  // reference and let the workbench authorize a fresh observation.
  if(sleeping(tab)){
   await wake(ctx,tab,authorize);
   return {condition:'changed'};
  }
  if(ref)previous=new Set((await tabs(ctx)).map(t=>t.id));
  await authorize();
  const live=await get(id);
  if(access(ctx,live)||live.pendingUrl||sleeping(live)||live.url!==tab.url||Date.now()>=prior.until)return {condition:'changed'};
  const mayOpen=listingAccess&&prior.listingApproval===allowed&&prior.listingGoal===goal&&ranking&&ref&&
   await listingApproval(ctx.workbench,goal,allowed).catch(()=>null)===allowed;
  const before=mayOpen&&new Set((await chrome.tabs.query({windowId:ctx.windowId})).map(t=>t.id));
  const result=await execute(id,prior.doc,interact,[ctx.site,ctx.entry,session,ref,scroll,
   mayOpen?'biListing':ctx.site==='bi'&&!!ranking],prior.until);
  if(result===stalled)return {condition:'loading'};
  if(result==='popup')state.popup={id,doc:prior.doc};
  if(result?.listing||result?.picture){
   if(!listingAccess||prior.listingApproval!==allowed||prior.listingGoal!==goal)return {condition:'changed'};
   if(result.picture){
    if(!mayOpen)return {condition:'changed'};
    const match=await pictureChild(ctx,{...prior,wasActive:live.active},before,goal,allowed,authorize).catch(()=>null);
    listing={...result.picture,id:match?.id};
    details=match?.details;
   }else{
    listing=result.listing;
    details=await readListedProduct(ctx.workbench,goal,allowed,listing.id,authorize).catch(()=>null);
   }
   // One missing product must not stop the rest of this shop or other shops.
   if(details?.restricted)state.detailStop={goal,until:Date.now()+300000};
   previous=null;
  }else if(result?.biLocal&&ctx.site==='bi'&&ranking){
   biCard=result.biLocal;
   biSold=await readBiCard(ctx,biCard,session,selector,authorize).catch(()=>null);
   previous=null;
  }else if(result&&result!=='acted')return {condition:issueFor(result)};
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
 let stable='',since=0,doc,timeout='loading',recheck=0,child=false,maskChecks=0;
 const woken=new Set();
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
  if(!access(ctx,tab)&&!tab.pendingUrl&&sleeping(tab)){
   if(!woken.has(id)){woken.add(id);if(!await wake(ctx,tab,authorize))return {condition:'changed'};}
   doc=null;stable='';continue;
  }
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
   if(live.url!==tab.url||sleeping(live))continue;
   if(child){await ctx.mark(id);child=false;}
   const remaining=until-Date.now();
   if(remaining<=0)break;
   const scripts=await inject({target:{tabId:id},files:['report-reader.js'],injectImmediately:true},Math.min(6000,remaining));
   if(scripts===stalled)return {condition:'loading'};
   doc=scripts[0]?.documentId;
   if(!doc)continue;
  }else if(Date.now()>=recheck){
   await authorize();
   recheck=Date.now()+2000;
  }
  const args=[ctx.site,ctx.entry,session,selector,listingAccess,ranking];
  let projection=await execute(id,doc,observe,args,until);
  // SYCM can mount a mask between changing the filter and drawing its rows.
  // Confirm the block on the same authorized document. Only observe here:
  // an interaction may already have been dispatched, never replay it.
  if(guided&&ctx.site==='sycm'&&projection?.condition==='popup'){
   stable='';
   const limit=Math.min(until,Date.now()+1800);
   while(projection?.condition==='popup'&&maskChecks<4&&Date.now()+200<limit){
    maskChecks++;
    await wait(200);
    await authorize();
    const live=await get(id),denied=access(ctx,live);
    if(denied)return {condition:denied};
    if(live.pendingUrl||live.url!==tab.url||sleeping(live))return {condition:'changed'};
    projection=await execute(id,doc,observe,args,limit);
    if(!projection)return {condition:'changed'};
   }
  }
  if(projection===stalled)return {condition:'loading'};
  if(!projection){doc=null;stable='';continue;}
  const {loadingRows,tableShell,...screen}=projection;
  if(screen.condition==='unapproved'&&pending(ctx,await get(id))){doc=null;stable='';continue;}
  // A SPA may settle a new filter while a read-only projection is running.
  // Only observations can be retried. A rejected interaction stops above.
  if(screen.condition==='changed'){timeout='changed';stable='';continue;}
  if(screen.condition==='loading'||screen.condition==='ok'&&loadingRows){stable='';continue;}
  if(screen.condition!=='ok'){
   if(guided&&screen.condition==='popup')state.popup={id,doc};
   else if(screen.condition!=='popup')delete state.popup;
   return {condition:issueFor(screen.condition)};
  }
  if(screen.stale)screen.tables=[];
  const key=JSON.stringify([tab.url,screen.url,screen.scopeHash,screen.section,screen.scroll,screen.stale,tableShell,screen.controls.map(row=>row.label),screen.tables]);
  if(key!==stable){stable=key;since=Date.now();continue;}
  // A menu can expand in-place over an unchanged table. Let the model
  // inspect its new controls, but keep the previous rows suppressed.
  // A signed-in SYCM landing page may paint a scrollbar several seconds
  // before mounting the market navigation. The BI workbench similarly
  // renders its header before the authorized application cards. Keep
  // observing inside this command's deadline. Never repeat an interaction.
  const landing=op==='observe'&&!screen.tables.length&&(
   ctx.site==='sycm'&&!screen.controls.length&&!screen.scroll?.filter||
   ctx.site==='bi'&&tableShell&&!screen.controls.some(c=>/上新|监控店铺/.test(c.label)));
  const settle=landing?8000:settleTime(screen,acting&&prior,original,ref,tableShell);
  if(Date.now()-since<settle)continue;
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
   const samePopup=state.popup?.id===id&&state.popup.doc===doc;
   delete state.popup;
   return {condition:screen.controls.length||screen.tables.length?'ok':'empty',...(samePopup?{samePopup:true}:{})};
  }
  delete state.popup;
  await execute(id,doc,feedback,[session,false]);
  if(listingAccess&&await listingApproval(ctx.workbench,goal,allowed).catch(()=>null)!==allowed){
   listingAccess=false;
   details=null;
  }
  if(biCard){
   const attached=biSold&&await execute(id,doc,cardStillVisible,[session,biCard])===true&&joinBiCard(screen,biCard,biSold);
   screen.section.unshift(attached?'上新商品站内已售':'上新商品详情未核实');
   screen.controls=screen.controls.filter(c=>c.label!=='近期上新商品（'+biCard.number+'）');
  }
  if(listing||paused||!listingAccess){
   // Each returned handle is new. Keep untouched siblings available for
   // the next interaction, never across a revocation or a login challenge.
   const number=listing?.number||listing&&screen.tables.flatMap(t=>t.slice(1)).find(r=>
    r[0]===listing.shop&&r[2]===listing.day&&r[4]===listing.id)?.[5];
   if(!listingAccess||paused||details?.restricted)
    screen.controls=screen.controls.filter(c=>!c.label.startsWith('上新商品已售（'));
   else if(number)screen.controls=screen.controls.filter(c=>c.label!=='上新商品已售（'+number+'）');
   if(listing||paused){
    const attached=listingAccess&&listing&&joinListing(screen,listing,details);
    screen.section.unshift(attached&&details?.sold?'上新商品已核对已售':details?.restricted?'商品详情受限':'上新商品已售未核实');
   }
  }
  state.explore={id,doc,session,selector,...(ranking?{ranking}:{}),url:screen.url,refs:screen.controls.map(c=>c.ref),
   ...(listingAccess?{listingGoal:goal,listingApproval:allowed}:{}),
   hadRows:screen.tables.length>0,until:Date.now()+180000};
  return screen;
 }
 return {condition:timeout};
}
