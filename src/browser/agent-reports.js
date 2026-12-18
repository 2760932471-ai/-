import {marketFilters} from './dmp-filters.js';
import {navigationUrl,navigationLabel} from './report-navigation.js';
import {randomUUID} from 'node:crypto';
import {validateToolArguments,validateToolOutput} from '../connectors-mcp.js';
import {browserTools} from './protocol.js';
import {allReportSites as reports,reportUrl,reportView} from './report-sites.js';
import {readReport,reportTables} from './report-page.js';
import {pluginIssues,temporaryReportIssue} from './report-issues.js';

const toolsFor=report=>browserTools.map(tool=>({
 id:report.id+'-'+tool.name,toolName:tool.name,name:tool.name,description:tool.name==='workbench_browser_action'?'在最新页面按编号点击已授权的只读导航项或滚动查看。':tool.description,
 connectorId:report.id,type:'connector',inputSchema:tool.inputSchema,outputSchema:tool.outputSchema,
 revision:1,version:1,blockers:[],readOnly:true
}));
const token=/^[a-zA-Z0-9_:-]{1,200}$/;
const fixedEntry=(entry,href)=>entry===href?entry:'';

export function createAgentReports({openSession,enabled,supervised=()=>false,monitored=()=>false,revision=()=>1,loginRequired=()=>false,customSites=()=>[],preset=()=>null}){
 let session,busy=false;
 // Whitelist the public fields. Login addresses and the SSO allowlist belong
 // to the driver and must not reach the task, planner or evidence record.
 function directory(){
  const configured=reports.map(row=>{
   const selected=preset(row.site);
   if(!selected)return row;
   const {name,description,endpoint}=selected;
   return {...row,name,description,endpoint};
  });
  return configured.concat(customSites().map(({site,name,description,endpoint})=>
   ({site,id:'agent-browser-'+site,custom:true,name,description,endpoint})));
 }
 function current({site,endpoint},listed=false){
  if(!enabled(site)||!listed&&!directory().some(r=>r.site===site&&r.endpoint===endpoint))return null;
  const value=revision(site);
  return Number.isSafeInteger(value)&&value>0?value:null;
 }
 function sites(){
  return directory().flatMap(row=>{
   const {site,...r}=row,version=current(row,true);
   return version?[{...r,...(supervised(site)?{supervised:true,monitored:monitored(site)}:{}),executorId:r.id,ready:true,loginRequired:loginRequired(site),scope:'website.read',revision:version,executorRevision:version,blockers:[]}]:[];
  });
 }
 function owner(id){
  if(session&&id===session.report.id+'-workbench_browser_release')return session.report;
  return directory().find(r=>browserTools.some(t=>id===r.id+'-'+t.name));
 }
 const owns=id=>!!owner(id);
 function definitions(){
  return structuredClone(sites().flatMap(r=>toolsFor(r).map(t=>({...t,revision:r.revision}))));
 }
 async function close(){
  const driver=session?.driver;
  session=null;
  if(driver)await driver.close();
 }
 async function invoke(toolId,input,options={}){
  const report=owner(toolId);
  const tool=report&&toolsFor(report).find(t=>t.id===toolId);
  if(!tool)throw Error('报表浏览器工具无效。');
  // Internal execution options are outside model arguments and page data.
  const optionalGap=code=>options.optionalReport===true&&options.supervised===true&&
   session?.supervised&&monitored(report.site)&&temporaryReportIssue(code);
  const args=validateToolArguments(input,tool.inputSchema);
  if(!token.test(args.sessionId)||busy)throw Error('报表浏览器任务标识无效或正在读取。');
  const snapshot=tool.toolName==='workbench_browser_snapshot',release=tool.toolName==='workbench_browser_release';
  if(snapshot){
   if(session||args.reviewMode||args.entryUrl!==report.endpoint)throw Error('仅支持指定的报表入口。');
  }else if(session?.id!==args.sessionId||session.report.id!==report.id)throw Error('报表浏览器会话不匹配。');
  else if(!release&&(session.snapshotId!==args.snapshotId||!token.test(args.commandId)||
    session.commands.has(args.commandId)||!session.supervised&&session.commands.size>=12||
    !(args.action==='scroll'&&args.ref===undefined&&['up','down'].includes(args.value))&&
    !(session.supervised&&args.action==='click'&&args.value===undefined&&session.refs.has(args.ref))))
    throw Error('只允许按最新报表快照滚动页面。已授权总控时可点击当前导航项。');
  const output=value=>({status:'succeeded',structuredContent:validateToolOutput(value,tool.outputSchema)});
  busy=true;
  try{
   // Always release an existing matching session, even if access was revoked.
   if(release){await close();return output({released:true});}
   const version=current(report);
   if(!version||options.revision!==undefined&&options.revision!==version||session&&(session.version!==version||session.report.endpoint!==report.endpoint))throw Error();
   if(snapshot){
    const guided=options.supervised===true&&supervised(report.site);
    session={id:args.sessionId,report,version,supervised:guided,refs:new Set(),driver:await openSession(report.site),commands:new Set(),
     // A workspace-specific report is already the operator's chosen page.
     // Never leave it for a built-in menu or tab.
     view:guided||reports.some(r=>r.site===report.site&&r.endpoint===report.endpoint)?reportView(report.site,options.reportGoal,guided):undefined,
     entry:report.endpoint,section:'',reportGoal:options.reportGoal,
     ranking:guided&&options.ranking&&(options.ranking===true||
      report.site==='bi'&&typeof options.ranking==='string'&&/^bi:[\u4e00-\u9fff]{2,18}$/.test(options.ranking)||report.site==='sycm'&&
      typeof options.ranking==='string'&&navigationLabel('价格带 · '+options.ranking))?options.ranking:undefined,
     listingGoal:guided&&report.site==='bi'&&token.test(options.listingGoal||'')?options.listingGoal:undefined};
    if(current(report)!==version)throw Error();
    await session.driver.open(report.endpoint);
   }
   const {driver}=session;
   let blocked='',tables=[],controls=[],url=session.entry,extensionIssue,scroll,scopeHash,reportRecovery,reportUnavailable,market,section,biShops;
   if(session.supervised&&(!supervised(report.site)||!driver.localSnapshot))throw Error();
   // A guest may only reach an interactive handoff. The operator must save
   // this workspace's login before a dashboard can be read or sent to a model.
   if(driver.localSnapshot&&!await driver.blocked()&&!loginRequired(report.site)){
    // Only opaque handles to the latest visible navigation items cross the link.
    // As for a server-side read, recheck the report, route and columns here.
    let page=await driver.localSnapshot({goal:session.reportGoal,ranking:session.ranking,listingGoal:session.listingGoal,scroll:snapshot?null:args.value,...(session.supervised?{supervised:true,ref:args.ref}:{})});
    if(current(report)!==version)throw Error();
    if(!snapshot)session.commands.add(args.commandId);
    // A menu can be remounted while the model is deciding. Chrome may
    // already have acted. Discard all handles and ask for a new projection
    // on the same authorized link, without repeating any click or scroll.
    const transient=p=>p.condition==='handoff'&&['changed','loading'].includes(p.extensionIssue);
    // Older readers can report a successful, completely empty first
    // screen before SYCM mounts the market menu. Re-observe once on the
    // same authorized session. This never replays a click or scroll.
    const blankEntry=snapshot&&session.ranking&&report.site==='sycm'&&page.condition==='ok'&&
     navigationUrl(report.endpoint,page.url)&&Array.isArray(page.controls)&&!page.controls.length&&
     Array.isArray(page.tables)&&!page.tables.length&&!page.scroll?.up&&!page.scroll?.down;
    if(session.supervised&&monitored(report.site)&&typeof options.beforeObserve==='function'&&(transient(page)||blankEntry)){
     reportRecovery=blankEntry?'loading':page.extensionIssue;
     session.refs.clear();
     if(await driver.blocked())throw Error();
     await options.beforeObserve(reportRecovery);
     if(!supervised(report.site)||!monitored(report.site)||loginRequired(report.site)||current(report)!==version)throw Error();
     page=await driver.localSnapshot({goal:session.reportGoal,ranking:session.ranking,listingGoal:session.listingGoal,supervised:true,reobserve:true});
     if(current(report)!==version||!monitored(report.site))throw Error();
     if(transient(page)&&!loginRequired(report.site)&&!await driver.blocked()){
      reportUnavailable=page.extensionIssue;
      blocked=reportUnavailable==='loading'?'重新读取后报表仍在加载，尚未确认数据。':'重新读取后页面仍在变化，尚未确认数据。';
     }
    }
    if(page.condition==='handoff'&&typeof page.extensionIssue==='string'&&Object.hasOwn(pluginIssues,page.extensionIssue)){
     extensionIssue=page.extensionIssue;
    }else if(page.condition==='ok'&&session.supervised){
     url=navigationUrl(report.endpoint,page.url);
     if(typeof page.scopeHash==='string'&&/^[a-f0-9]{64}$/.test(page.scopeHash))scopeHash=page.scopeHash;
     if(report.site==='bi'&&Array.isArray(page.biShops)&&page.biShops.length<=60&&
      page.biShops.every(s=>Number.isSafeInteger(s?.index)&&s.index>0&&s.index<=9999&&typeof s.key==='string'&&/^[a-p]{24}$/.test(s.key))&&
      new Set(page.biShops.map(s=>s.index)).size===page.biShops.length)
       biShops=page.biShops.map(({index,key})=>({index,key}));
     if(!url||!supervised(report.site)||loginRequired(report.site)||!Array.isArray(page.controls)||page.controls.length>60)throw Error();
     if(page.scroll!==undefined){
      const {up,down,position}=page.scroll;
      if(typeof up!=='boolean'||typeof down!=='boolean'||!Number.isInteger(position)||position<0||position>10000000)throw Error();
      const {contentHash,contentRows}=page.scroll;
      const digest=typeof contentHash==='string'&&/^[0-9a-f]{64}$/.test(contentHash)&&Number.isSafeInteger(contentRows)&&contentRows>0;
      const filter=!page.scroll.report&&(report.site==='dmp'&&['category','period'].includes(page.scroll.filter)||
       report.site==='sycm'&&page.scroll.filter==='category')?page.scroll.filter:null;
      scroll={up,down,position,...(filter?{filter}:{}),...(digest?{contentHash,contentRows}:{}),...(page.scroll.report===true?{report:true}:{}),...(page.scroll.more===true?{more:true}:{}),...(page.scroll.truncated===true?{truncated:true}:{})};
     }
     session.refs.clear();
     for(const {ref,label} of page.controls){
      if(!navigationLabel(label)||typeof ref!=='string'||!/^[a-f0-9-]{36}$/.test(ref)||session.refs.has(ref))throw Error();
      session.refs.add(ref);
      controls.push({ref,label,actions:['click']});
     }
     section=!page.portal&&Array.isArray(page.section)?page.section.filter(navigationLabel).slice(0,12):[];
     // Keep pagination in section for navigation and receipts, not the
     // table's identity. The same filtered report can span many pages.
     const titles=report.site==='sycm'?section.filter(s=>!/^([第共]\d+页)$/.test(s)):section;
     session.section=page.portal?'网站首页':titles.join(' · ')||'浏览中';
     if(report.site==='dmp'&&!page.portal){
      market=marketFilters(page.market);
      if(market)session.section=[session.section,market.category,market.subject,market.period].filter(Boolean).join(' · ');
     }
     // Only a business table can support a claim. An explicit board
     // requires the right column or verified active tab even in guided mode.
     if(!page.portal)tables=reportTables(page.tables,session.view,report.site==='bi',false);
     if(!controls.length&&!tables.length&&!scroll?.up&&!scroll?.down)blocked='未找到可核对的可见报表或可用的导航项，请检查页面和权限。';
    }else if(page.condition==='ok'){
     const view=session.view;
     const route=snapshot?view?.routes?.find(r=>reportUrl(r.url,page.url)):undefined;
     const entry=route?.url||session.entry;
     url=reportUrl(entry,page.url);
     if(!url||loginRequired(report.site))throw Error();
     session.entry=entry;
     session.section=view?.tabs?.includes(page.section)?page.section:route?.labels[0]||session.section;
     tables=reportTables(page.tables,view,report.site==='bi',false);
     if(!tables.length)blocked='本机没有返回可核对的报表列，请检查入口和表头。';
    }else if(page.condition!=='login'){
     blocked=page.condition==='empty'?'本机未找到可核对的可见报表，请检查当前账号与入口。':'本机报表暂时无法访问，请核对本机网络、账号与页面。';
    }
   }else if(!await driver.blocked()&&!loginRequired(report.site)){
    if(!snapshot){
     session.commands.add(args.commandId);
     await driver.scroll(args.value);
    }
    const allowListings=report.site==='bi',canonical=report.custom?fixedEntry:reportUrl;
    for(;;){
     const {entry,view}=session;
     const page=await driver.evaluate('('+readReport+')('+JSON.stringify(entry)+','+reportTables+','+canonical+','+JSON.stringify(view||null)+','+allowListings+','+!!report.custom+')');
     if(await driver.blocked())break;
     if(current(report)!==version||loginRequired(report.site))throw Error();
     url=page?.url===undefined?entry:canonical(entry,page.url);
     if(!url||page?.changed)throw Error();
     if(page?.next!==undefined){
      const index=page.next,route=view?.routes?.[index];
      if(!snapshot||!Number.isInteger(index)||!route)throw Error();
      // Only an index into the trusted list is accepted. Consume the route
      // and any less specific destinations, so menu traversal is bounded.
      view.routes=view.routes.slice(0,index);
      session.section=route.labels[0];
      session.entry=route.url;
      await driver.open(route.url);
      if(await driver.blocked())break;
      continue;
     }
     if(page?.tab){
      if(!view?.tabs.includes(page.tab))throw Error();
      session.section=page.tab;
     }
     if(page?.tables)tables=reportTables(page.tables,view,allowListings,report.custom);
     if(!tables.length)blocked='未找到可核对的可见报表。请检查当前账号、入口或补充报表。';
     break;
    }
   }
   if(current(report)!==version)throw Error();
   if(!blocked&&!tables.length&&!controls.length&&!scroll?.up&&!scroll?.down){
    blocked=report.name+' '+(extensionIssue?pluginIssues[extensionIssue]:'需要登录或验证，请接管浏览器后继续。');
    if(!optionalGap(extensionIssue))await driver.handoff(blocked,extensionIssue);
    extensionIssue??='login';
   }
   const text=tables.map(rows=>rows.map(row=>row.join('\t')).join('\n')).join('\n\n');
   session.snapshotId=randomUUID();
   const result=output({sessionId:args.sessionId,snapshotId:session.snapshotId,observedAt:new Date().toISOString(),
    url,title:(report.name+' · '+(session.section||'可见报表')).slice(0,160),blocked,text,tables,controls,...(section?.length?{section}:{}),...(market?{market}:{}),...(scopeHash?{scopeHash}:{}),...(biShops?{biShops}:{}),...(scroll?{scroll}:{})});
   if(blocked)await close();
   // Local metadata only, never taken from an untrusted plugin payload.
   if(extensionIssue)result.reportIssue=extensionIssue;
   return reportRecovery?{...result,reportRecovery,reportUnavailable}:result;
  }catch(error){
   // Some login redirects interrupt the initial navigation before the snapshot.
   let reportIssue='unavailable',reason=report.name+' 入口或会话不可用，请检查当前空间的浏览器登录状态和报表页面。';
   if(!release&&session&&error?.code==='COMPUTER_LINK'&&typeof error.browserHandoffIssue==='string'&&Object.hasOwn(pluginIssues,error.browserHandoffIssue)){
    reason=report.name+' '+pluginIssues[error.browserHandoffIssue];
    reportIssue=error.browserHandoffIssue;
    if(!optionalGap(reportIssue))await session.driver.handoff(reason,reportIssue);
   }else if(error?.code==='COMPUTER_LINK'){
    reportIssue='disconnected';reason=report.name+' 本机浏览器连接中断，请连接后重试。';
   }else if(error?.code==='BROWSER_BUSY'){
    reportIssue='busy';reason=report.name+' 浏览器正在使用中，请完成当前操作后重试。';
   }else if(!release&&session&&session.version===current(report)){
    try{
     if(await session.driver.blocked()){
      reportIssue='login';
      reason=report.name+' 需要登录或验证，请接管浏览器后继续。';
      await session.driver.handoff(reason);
     }
    }catch{}
   }
   await close().catch(()=>{});
   throw Object.assign(Error(reason),{reportIssue});
  }finally{busy=false;}
 }
 return {sites,definitions,owns,invoke,close};
}
