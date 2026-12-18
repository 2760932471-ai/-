// Trusted server boundary. Each workspace gets its own jar for each site. Only
// the operator can acquire an interactive lease. Tasks never receive that
// lease, browser frames, keystrokes, profile paths or arbitrary browser actions.
import {AsyncLocalStorage} from 'node:async_hooks';
import {createHash,randomUUID} from 'node:crypto';
import {chmodSync,existsSync,lstatSync,mkdirSync,readFileSync,rmSync,statSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {skipSelectionTmall} from '../../public/deliberation.js';
import {createAgentTmall} from './agent-tmall.js';
import {createAgent1688} from './agent-1688.js';
import {safeSearchEntry,sourcingSearch} from '../../public/sourcing.js';
import {createTaskBrowser} from './task-browser.js';
import {createAgentReports} from './agent-reports.js';
import {createBookmarks} from './bookmarks.js';
import {allReportSites,reportEntries,reportSelector} from './report-sites.js';
import {presetFor} from './site-presets.js';
import {reportIds} from './report-access.js';
import {computerActions,pluginFailure,pluginIssues,reportLink} from './report-link.js';

const shopping=site=>site==='1688'||site==='tmall';
const labels={'1688':'1688',tmall:'天猫',...Object.fromEntries(allReportSites.map(r=>[r.site,r.name]))};
const directoryActions=new Set(['status','addSite','editSite','removeSite','restoreSite','clear']);
const bad=(message,status=400,code='INVALID_HANDOFF')=>{throw Object.assign(Error(message),{status,code});};
const busy=()=>bad('此网站正在使用中，请先完成当前接管或稍后重试。',409,'BROWSER_BUSY');
const expired=()=>bad('接管已结束或过期，请重新打开浏览器。',409);
const changed=()=>bad('当前任务或步骤已变化，请回到任务查看最新进度。',409);
const sameStep=(a,b)=>a&&b&&['goalId','version','nodeId','runId'].every(k=>a[k]===b[k]);
const iso=ts=>new Date(ts).toISOString();

function privateFolder(folder){
 mkdirSync(folder,{recursive:true,mode:0o700});
 if(!lstatSync(folder).isDirectory())bad('浏览器会话目录无效。');
 chmodSync(folder,0o700);
}

// Pin the exact run as well as goal version. A retry may have the same node
// ID and goal version. Never resume a new attempt or replay an image request.
export function checkBrowserStep(goal,site,target){
 if(!goal||goal.id!==target.goalId||goal.mode!=='flow'||goal.paused||['completed','review'].includes(goal.stage)||!goal.flow||
    goal.version!==target.version||goal.flow.refreshNodes?.length||goal.flow.plan?.contract?.decision?.sources==='workspace')changed();
 const step=goal.flow.nodes.find(n=>n.id===target.nodeId);
 if(!step||step.status!=='needs_input'||step.failureKind==='budget'||step.imageJobId||!step.runId||
    goal.flow.calls>=goal.flow.policy?.maxCalls||target.runId&&step.runId!==target.runId)changed();
 if(site==='1688'&&step.capability==='sourcing.1688'&&/采购检索的品类|采购检索方向|未获得可验证的采购方向/.test(step.error))changed();
 const dispatch=goal.flow.plan?.dispatch;
 if(site==='tmall'&&skipSelectionTmall(dispatch))changed();
 const allowed=step.browserHandoff?step.browserHandoff===site:
  site==='1688'?(step.capability==='sourcing.1688'||
   /^(image|copy)\./.test(step.capability)&&step.preparation?.candidate&&(step.detailDeadline||step.error?.includes('所选商品的参考图'))):
  site==='tmall'&&step.capability==='browser.investigate'&&dispatch?.requiresTmall&&!dispatch.siteId&&goal.flow.model;
 if(!allowed)changed();
 return {goalId:goal.id,nodeId:step.id,version:goal.version,runId:step.runId};
}

function inputFor(frame,raw){
 if(!frame||!raw||typeof raw.kind!=='string')bad('请先查看浏览器画面。');
 const {kind,x,y,toX,toY,dy,key,text}=raw;
 const point=(a,b)=>Number.isInteger(a)&&Number.isInteger(b)&&a>=0&&b>=0&&a<frame.width&&b<frame.height;
 if(kind==='click'&&point(x,y))return {kind,x,y};
 if(kind==='drag'&&point(x,y)&&point(toX,toY))return {kind,x,y,toX,toY};
 if(kind==='scroll'&&Number.isInteger(dy)&&dy&&Math.abs(dy)<=1200){
  if(point(x,y))return {kind,x,y,dy};
  if(x===undefined&&y===undefined)return {kind,dy};
 }
 if(kind==='key'&&['Enter','Tab','Backspace','Delete','Escape','ArrowDown','ArrowUp','ArrowLeft','ArrowRight'].includes(key))return {kind,key};
 if(kind==='text'&&typeof text==='string'&&text.length&&text.length<=128&&!/[\u0000-\u001f\u007f]/.test(text))return {kind,text};
 bad('不支持此浏览器操作。');
}

export function createBrowserService({openSession,clock=Date.now,ttlMs=300000,maxHeld=2,lookup,runtimeError=()=>null,
 computer=false,fixedReports,desktopWindow=false}){
 const contexts=new AsyncLocalStorage(),workspaces=new Map(),held=new Set();
 let stopping=false;
 function forWorkspace(dir){
  const base=path.resolve(dir,'browser-sessions');
  if(workspaces.has(base))return workspaces.get(base);
  const slots=new Map(),removed=new Map(),viewer=createTaskBrowser(clock);
  const bookmarks=createBookmarks(base,{lookup});
  function register(profile){
   const {site}=profile;
   if(profile.removed){slots.delete(site);removed.set(site,profile);return;}
   removed.delete(site);
   const directory=path.join(base,site);
   const jar=path.join(directory,site+'.bin');
   slots.set(site,{site,directory,jar,current:null,queue:0,profile,bookmark:profile.custom?profile:undefined});
  }
  for(const row of fixedReports||bookmarks.profiles())register(row);
  const link=computer&&reportLink({...computer,clock,base,profiles:()=>[...slots.values()].map(s=>s.profile),
   revisions:()=>Object.fromEntries(reportIds.filter(id=>slots.has(id)).map(id=>[id,revision(id)]))});
  const viaComputer=site=>link&&link.uses(site);
  function extensionMode(){
   const state=link&&link.state();
   return state?.mode==='computer'&&state.extension===true;
  }
  const viaExtension=site=>viaComputer(site)&&extensionMode();
  function availableOffline({action,site,extension}){
   if(directoryActions.has(action))return true;
   if(!link)return false;
   if(action==='computerInfo')return true;
   if(action==='computerJoin')return extension===true;
   if(computerActions.includes(action))return extensionMode();
   return ['start','finish','cancel'].includes(action)&&viaExtension(site);
  }
  const hostedBI=site=>site==='bi'&&link?.state?.().hosted&&!viaComputer(site);
  const isReport=site=>Object.hasOwn(reportEntries,site)||!!slots.get(site)?.bookmark;
  const label=site=>slots.get(site)?.profile.name||labels[site];
  function saved(slot){
   if(viaComputer(slot.site))return link.savedAt(slot.site);
   try{
    if(!lstatSync(base).isDirectory()||!lstatSync(slot.directory).isDirectory()||!lstatSync(slot.jar).isFile())return;
    return iso(statSync(slot.jar).mtimeMs);
   }catch{return;}
  }
  function revision(site){
   const slot=slots.get(site);
   const loc=link&&reportIds.includes(site)?link.state().revision:1;
   const configVersion=Math.max(loc,slot?.profile.configRevision||removed.get(site)?.configRevision||1);
   try{return Math.max(configVersion,Number(readFileSync(path.join(slot.directory,'login.revision'),'utf8')));}
   catch{return configVersion;}
  }
  function reserve(slot,phase,target){
   if(stopping||slot.current)busy();
   let resolve;
   const done=new Promise(r=>{resolve=r;});
   let signal;
   const interrupted=new Promise(r=>{signal=r;});
   const lease={phase,target,done,resolve,signal,interrupted};
   slot.current=lease;
   return lease;
  }
  async function launch(slot,lease){
   if(viaComputer(slot.site)){
    lease.driver=link.driver(slot.site);
    return;
   }
   privateFolder(base);
   privateFolder(slot.directory);
   const bookmark=slot.bookmark;
   const custom=bookmark?{bookmark,resolverRules:await bookmarks.resolve(bookmark)}:{preset:slot.profile};
   const headed=desktopWindow&&lease.phase==='opening'&&!lease.embedded;
   lease.driver=await openSession(slot.site,{directory:slot.directory,...custom,...(headed?{headed:true}:{})});
   if(stopping)busy();
  }
  async function release(slot,lease,discard=true){
   if(slot.current!==lease||lease.phase==='closing')return lease.done;
   clearTimeout(lease.timer);
   clearTimeout(lease.press?.timer);
   lease.phase='closing';
   try{await lease.driver?.close({discard});}
   finally{
    held.delete(lease);
    slot.current=null;
    lease.resolve();
   }
  }
  function expire(slot,lease){
   if(slot.current!==lease||!['manual','waiting'].includes(lease.phase))return;
   if(lease.inFlight){lease.expired=true;return;}
   return release(slot,lease).catch(()=>{});
  }
  function hold(slot,lease,phase){
   if(!held.has(lease)&&held.size>=maxHeld)busy();
   held.add(lease);
   lease.phase=phase;
   lease.signal();
   lease.until=clock()+ttlMs;
   clearTimeout(lease.timer);
   lease.timer=setTimeout(()=>expire(slot,lease),ttlMs);
   lease.timer.unref?.();
  }
  async function automatic(site){
   const slot=slots.get(site),context=contexts.getStore();
   if(!slot)bad('本空间已删除该网站，请在常用网站中恢复。',409);
   if(slot.queue>=12)busy();
   // Parallel candidate reads use the same account one at a time. Never
   // wait for human input in the scheduler or block other workspaces.
   if(slot.current?.phase==='waiting'&&context?.target&&slot.current.target.goalId===context.target.goalId&&
      slot.current.target.nodeId===context.target.nodeId&&!sameStep(slot.current.target,context.target))
    await release(slot,slot.current);
   while(slot.current){
    if(!['automatic','closing'].includes(slot.current.phase))busy();
    slot.queue++;
    const prior=slot.current;
    try{await (prior.phase==='closing'?prior.done:Promise.race([prior.done,prior.interrupted]));}
    finally{slot.queue--;}
   }
   const lease=reserve(slot,'automatic',context?.target);
   // With no server grant, pause before creating a cloud browser. The
   // operator can choose the computer from the very first task handoff.
   const chooseLocation=hostedBI(site)&&!saved(slot);
   try{if(!chooseLocation)await launch(slot,lease);}
   catch(e){await release(slot,lease);throw e;}
   const driver=lease.driver;
   // A new workspace has no report grant. Avoid booting a dashboard only
   // to throw its page away and wait on an unrelated sign-in redirect.
   const deferLogin=chooseLocation||!!context&&isReport(site)&&!saved(slot)&&!!(driver.interactive||driver.computer);
   if(deferLogin)lease.needsLogin=true;
   let closed=false;
   return viewer.track(deferLogin?null:context,site,{
    ...(driver?.computer?{localSnapshot:args=>driver.localSnapshot(args)}:{}),
    preview:slot.bookmark||isReport(site)&&!saved(slot)?undefined:driver.preview?.bind(driver),
    open:url=>deferLogin?undefined:driver.open(url),evaluate:expr=>driver.evaluate(expr),scroll:direction=>driver.scroll(direction),
    blocked:()=>deferLogin||driver.blocked({forRead:true}),
    async handoff(reason,extensionIssue){
     if(!context||context.challenge||closed||stopping)return;
     lease.browserHandoffIssue=handoffIssue(site,extensionIssue);
     if(lease.browserHandoffIssue==='popup')lease.popupRevision=revision(site);
     context.challenge={site,slot,lease};
    },
    async close(){
     if(closed)return;
     closed=true;
     if(context?.challenge?.lease===lease&&held.size<maxHeld&&!stopping){
      hold(slot,lease,'waiting');
      return;
     }
     // Guest state is never promoted to a saved account by a task.
     await release(slot,lease,!saved(slot)||context?.challenge?.lease===lease);
    }
   });
  }
  function handoffIssue(site,issue){
   if(!viaExtension(site))return;
   if(!link.state().connected)return 'disconnected';
   if(!link.granted(site))return 'grant';
   if(!issue)return 'login';
   return typeof issue==='string'&&Object.hasOwn(pluginIssues,issue)?issue:'unavailable';
  }
  function handoffMessage(site,issue){
   const name=label(site);
   if(issue)return name+' '+pluginIssues[issue]+'点「接管浏览器」处理后自动继续。';
   if(hostedBI(site))return '边界 BI 需要登录。请点「接管浏览器」，在能打开报表的电脑上连接 Chrome 插件或本机助手。';
   if(viaComputer(site)&&!link.state().connected)return name+' 已选择本机执行。请先连接本机浏览器，再接管并继续任务。';
   return name+' 需要登录或验证。请点「接管浏览器」，完成后从此步继续。';
  }
  async function run(goal,node,perform){
   const context={visits:{},target:{goalId:goal.id,nodeId:node.id,version:goal.version,runId:node.runId}};
   let result;
   try{
    result=await contexts.run(context,perform);
    const {challenge}=context;
    if(!challenge||result.imageJobId)return result;
    const required=['browser.investigate','sourcing.1688'].includes(node.capability)||
     node.capability==='evidence.collect'&&(isReport(challenge.site)&&!saved(challenge.slot)||
       !result.marketBrief?.rows?.length&&!result.decisionBrief?.rows?.length);
    if(!required&&result.status!=='needs_input')return result;
    const {site,lease}=challenge;
    const browserHandoffIssue=handoffIssue(site,lease.browserHandoffIssue);
    const message=handoffMessage(site,browserHandoffIssue);
    // No control tokens, page data or cookies in the node or audit log.
    result={status:'needs_input',summary:message,missing:[message],failureKind:'missing_input',browserHandoff:site,artifacts:[],
     ...(browserHandoffIssue?{browserHandoffIssue}:{}),
     marketBrief:result.marketBrief,decisionBrief:result.decisionBrief,
     offers:result.offers,offerSource:result.offerSource,sourceAttempts:result.sourceAttempts,preparation:result.preparation};
    return result;
   }finally{
    // Only bounded counts belong to the permanent task record.
    if(result&&Object.keys(context.visits).length)result.browserVisits=context.visits;
    const c=context.challenge;
    if(c&&!result?.browserHandoff&&c.lease.phase==='waiting')await release(c.slot,c.lease).catch(()=>{});
   }
  }

  // A previous frame is reusable only in the same private lease. Keep a
  // digest, never the screenshot, and do not expose the browser's full URL.
  async function picture(lease,previousFrameId){
   const shot=await lease.driver.frame();
   if(lease.expired||clock()>=lease.until||lease.phase!=='manual')expired();
   const {image,width,height,host,documentId,loading,problem,condition,loginRequired,resource}=shot;
   if(!image){
    lease.frame=null;
    return {loading:true,...(problem?{problem}:{})};
   }
   const previous=lease.frame;
   const same=previous&&previous.host===host&&previous.width===width&&previous.height===height&&previous.documentId===documentId;
   const digest=createHash('sha256').update(image).digest('base64');
   const stable=same&&digest===previous.digest;
   const frameId=stable?previous.frameId:randomUUID();
   const prior=same?(stable?previous.prior:previous.frameId):null;
   lease.frame={width,height,host,documentId,digest,frameId,prior,loading,problem,loginRequired};
   const flags={...(loading?{loading:true}:{}),...(problem?{problem}:{}),...(condition?{condition}:{}),
    ...(resource?{resource}:{}),...(loginRequired?{loginRequired:true}:{})};
   if(lease.fast&&previousFrameId===frameId)return {unchanged:true,frameId,...flags};
   return {image,width,height,host,...(lease.fast?{frameId,...flags}:{})};
  }
  async function navigate(driver,action,fast){
   if(action==='taobao'||action==='homepage'){
    if(!driver.interactive)bad('当前驱动不支持独立登录。');
    return driver.interactive(action);
   }
   if(fast&&driver.interactive)return driver.interactive(action);
   return driver[action]();
  }
  async function openManual(slot,lease,entry,taskPage){
   const show=()=>taskPage&&lease.driver.open?lease.driver.open(taskPage,{interactive:lease.fast}):navigate(lease.driver,entry,lease.fast);
   const fresh=!lease.driver;
   try{
    if(fresh)await launch(slot,lease);
    if(lease.needsLogin&&!lease.driver.computer)await show();
   }catch(error){
    // Only a failed *new* desktop window can fall back to a local headless
    // browser. Never change device, replay input, or replace a held task page.
    if(!desktopWindow||!fresh||!lease.needsLogin||!lease.fast||stopping||error.code==='BROWSER_BUSY')throw error;
    await lease.driver?.close({discard:true}).catch(()=>{});
    if(slot.current!==lease||stopping)expired();
    lease.driver=null;
    lease.embedded=true;
    await launch(slot,lease);
    await show();
   }
  }
  // If a redirect interrupts a post-action screenshot the action itself
  // already succeeded. The client will request a frame, never repeat input.
  async function inlinePicture(lease,msg){
   if(!lease.fast||!msg.includeFrame)return {};
   try{return {frame:await picture(lease,msg.previousFrameId)};}
   catch(error){
    if(error.code==='INVALID_HANDOFF')throw error;
    lease.frame=null;
    return {frame:{loading:true}};
   }
  }
  async function cancelPress(lease){
   if(!lease.press)return;
   clearTimeout(lease.press.timer);
   lease.press=null;
   try{await lease.driver.pointer('cancel',[]);}
   catch{lease.expired=true;}
  }
  async function relayPointer(slot,lease,msg){
   const {phase,id,seq,points}=msg.input;
   const frame=lease.frame;
   if(!shopping(slot.site)||!lease.fast||!lease.driver.pointer||typeof id!=='string'||!/^[\da-f-]{36}$/i.test(id))
    bad('拖动请求无效。');
   if(phase==='start'){
    if(lease.press||seq!==0||!frame||!msg.frameId||![frame.frameId,frame.prior].includes(msg.frameId))
     bad('页面已经变化，请重新拖动。',409);
    lease.press={id,seq:0,document:frame.documentId,host:frame.host,width:frame.width,height:frame.height};
   }
   const p=lease.press;
   if(!p||p.id!==id)bad('拖动已经结束，请重新操作。',409);
   clearTimeout(p.timer);
   if(phase==='cancel'){
    await cancelPress(lease);
    return {ok:true};
   }
   try{
    if(seq!==p.seq++||!['start','move','end'].includes(phase)||!frame||
       frame.documentId!==p.document||frame.host!==p.host||frame.width!==p.width||frame.height!==p.height||
       !Array.isArray(points)||!points.length||points.length>24||points.some(pt=>
        !Number.isInteger(pt?.x)||pt.x<0||pt.x>=frame.width||!Number.isInteger(pt.y)||pt.y<0||pt.y>=frame.height))
     bad('拖动已中断，请核对当前画面。',409);
    await lease.driver.pointer(phase,points.map(({x,y})=>({x,y})));
    if(phase==='end')lease.press=null;
    const pixels=await inlinePicture(lease,msg);
    if(lease.press){
     if(!lease.frame||lease.frame.documentId!==p.document||lease.frame.host!==p.host){
      await cancelPress(lease);
      return {ok:true,interrupted:true,...pixels};
     }
     // A lost pointerup or a disconnected client must not leave a button held.
     p.timer=setTimeout(async()=>{
      if(slot.current!==lease||lease.press!==p||lease.inFlight||lease.phase!=='manual')return;
      lease.inFlight=true;
      try{await cancelPress(lease);}
      finally{lease.inFlight=false;if(lease.expired)await expire(slot,lease);}
     },12000);
     p.timer.unref?.();
    }
    return {ok:true,...pixels};
   }catch(error){
    await cancelPress(lease);
    throw error;
   }
  }
  // A gateway can drop a response after Chrome has acquired a lease or
  // confirmed a one-use receipt. Share that exact check, never a task,
  // gesture, login operation on the server, or browser handback.
  const checks=new Map();
  async function exchange(msg,context){
   if(msg?.requestId===undefined||!['start','finish'].includes(msg.action))return perform(msg,context);
   const {site,requestId,action,sessionId,receipt}=msg;
   const {owner}=context;
   if(!owner||stopping||!viaExtension(site)||msg.goalId!==undefined||
      typeof requestId!=='string'||!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(requestId))expired();
   const start=action==='start';
   const allowed=start?['includeFrame']:['sessionId','receipt'];
   if(Object.keys(msg).some(k=>!['action','site','link','requestId',...allowed].includes(k))||
      (start?msg.includeFrame!==true:typeof sessionId!=='string'||typeof receipt!=='string'))expired();
   const slot=slots.get(site);
   const guard=()=>{
    link.check(owner,msg.link);
    if(stopping||!slot||slot!==slots.get(site)||!link.granted(site))throw pluginFailure('grant');
   };
   guard();
   const now=clock();
   for(const [key,item] of checks)if(item.until<=now)checks.delete(key);
   const fingerprint=createHash('sha256').update(JSON.stringify([owner,msg.link,site,action,sessionId,receipt])).digest('hex');
   let item=checks.get(requestId);
   if(item){
    if(item.fingerprint!==fingerprint)expired();
   }else{
    if(!start&&(slot.current?.target||slot.current?.link!==msg.link))expired();
    if(checks.size>=64)busy();
    item={fingerprint,until:now+90000};
    checks.set(requestId,item);
    item.result=perform(msg,context).then(answer=>{
     guard();
     item.revision=revision(site);
     if(!start)item.savedAt=saved(slot);
     return answer;
    }).catch(error=>{
     if(checks.get(requestId)===item)checks.delete(requestId);
     throw error;
    });
   }
   const result=await item.result;
   guard();
   if(item.until<=clock()||item.revision!==revision(site))expired();
   if(!start){
    if(!item.savedAt||item.savedAt!==saved(slot)||!result.saved||result.resumed)expired();
    return result;
   }
   const lease=slot.current;
   if(!lease||lease.expired||lease.phase!=='manual'||lease.sessionId!==result.sessionId||
      lease.owner!==owner||lease.link!==msg.link||lease.until<=clock())expired();
   return {...result,ttlMs:lease.until-clock()};
  }
  async function perform(msg,{owner,getGoal,resume}){
   if(!owner||stopping)bad('工作台不可用。',403);
   if(!msg||typeof msg!=='object'||Array.isArray(msg))bad('浏览器请求无效。');
   const unavailable=runtimeError();
   if(unavailable&&!availableOffline(msg))bad(unavailable,409);
   const {action,site,sessionId}=msg;
   for(const s of slots.values()){
    const l=s.current;
    if(l?.until&&(clock()>=l.until||l.phase==='manual'&&l.driver?.computer&&!link.state().connected))await expire(s,l);
   }
   if(action==='observe')return viewer.read(msg,getGoal(msg.goalId));
   if(link&&computerActions.includes(action)){
    if(action==='computerDisconnect'){
     const result=await link.exchange(msg,owner);
     for(const s of slots.values()){
      const lease=s.current;
      if(lease?.phase==='manual'&&lease.link===msg.link)await expire(s,lease);
     }
     return result;
    }
    if(['computerJoin','computerServer'].includes(action)){
     if(action==='computerJoin')link.validateJoin(msg,owner);
     const dashboards=[...slots.values()].filter(s=>reportIds.includes(s.site));
     if(dashboards.some(s=>s.queue||s.current&&s.current.phase!=='waiting'))busy();
     // A held server login cannot be handed to a newly paired machine.
     for(const s of dashboards){
      viewer.clear(s.site);
      if(s.current)await release(s,s.current);
     }
     if(dashboards.some(s=>s.current||s.queue))busy();
    }
    return link.exchange(msg,owner);
   }
   if(action==='status'){
    return {...(link?{reportExecution:{...link.state(),checkRetry:true}}:{}),sites:[...slots.values()].map(s=>{
     const lease=s.current,savedAt=saved(s);
     const state=!lease?savedAt?'saved':'empty':['manual','waiting'].includes(lease.phase)?lease.phase:'busy';
     const target=state==='waiting'?lease.target:null;
     const browserHandoffIssue=target&&handoffIssue(s.site,lease.browserHandoffIssue);
     const reason=browserHandoffIssue?pluginIssues[browserHandoffIssue]:'等待人工登录或验证';
     const defaults=presetFor(s.site);
     const modified=defaults&&['name','description','endpoint','loginUrl'].some(key=>defaults[key]!==s.profile[key]);
     return {...s.profile,...(modified&&{modified}),state,savedAt,
      ...(target?{goalId:target.goalId,nodeId:target.nodeId,version:target.version,reason}:{}),
      ...(browserHandoffIssue?{browserHandoffIssue}:{})};
    }),removedSites:[...removed.values()].filter(row=>!row.optional).map(row=>({...row,name:presetFor(row.site).name})),
     optionalSites:[...removed.values()].filter(row=>row.optional).map(({site,configRevision})=>({site,name:labels[site],configRevision}))};
   }
   if(action==='addSite'){
    privateFolder(base);
    const row=await bookmarks.add(msg);
    register(row);
    return {site:row};
   }
   const slot=slots.get(site);
   if(!slot&&action==='restoreSite'&&removed.has(site)){
    const {next}=await bookmarks.change(msg,removed.get(site),Math.max(clock(),revision(site)+1));
    register(next);
    if(link)await link.changed(site);
    return {ok:true,site:next};
   }
   if(!slot)bad(removed.has(site)?'本空间已删除该网站，可在常用网站中恢复。':'不支持此网站。');
   let lease=slot.current;
   if(['clear','removeSite','editSite','restoreSite'].includes(action)){
    if(slot.queue||lease&&lease.phase!=='waiting')busy();
    if(lease)await release(slot,lease);
    if(slots.get(site)!==slot||slot.queue)busy();
    const clearing=reserve(slot,'clearing');
    try{
     const {next,reset}=await bookmarks.change(msg,slot.profile,Math.max(clock(),revision(site)+1),()=>{
      if(existsSync(base)){
       privateFolder(base);
       rmSync(slot.directory,{recursive:true,force:true});
      }
     });
     viewer.clear(site);
     if(next)register(next);else slots.delete(site);
     if(link&&reset)await link.changed(site);
     if(action==='removeSite'||action==='clear')return {ok:true};
     return {ok:true,site:{...next,state:saved(slot)?'saved':'empty',savedAt:saved(slot)},sessionCleared:reset};
    }catch(error){
     if(error?.code==='INVALID_BROWSER_SITE')throw error;
     bad('无法更改网站，请确认数据目录权限。');
    }
    finally{await release(slot,clearing);}
   }
   if(action==='start'){
    if(hostedBI(site)&&msg.reportLocation!=='server')bad('请先选择边界 BI 的登录位置。刷新工作台后重试。',409);
    if(viaComputer(site)){
     link.check(owner,msg.link);
     if(viaExtension(site)&&!link.granted(site))throw pluginFailure('grant');
    }else if(msg.link)bad('报表执行位置已改变，请刷新后重试。',409);
    const target=msg.goalId!==undefined?checkBrowserStep(getGoal(msg.goalId),site,msg):null;
    if(lease?.phase==='waiting'){
     const old=lease.target;
     const stale=getGoal(old.goalId)?.flow?.nodes?.find(n=>n.id===old.nodeId);
     if(!stale||stale.runId!==old.runId||!['running','needs_input'].includes(stale.status)){
      await release(slot,lease);
      lease=null;
     }
    }
    if(lease){
     if(lease.phase!=='waiting'||!sameStep(lease.target,target))busy();
     clearTimeout(lease.timer);
     lease.phase='opening';
    }else{
     if(held.size>=maxHeld)busy();
     lease=reserve(slot,'opening',target);
     held.add(lease);
     lease.needsLogin=true;
    }
    lease.fast=msg.includeFrame===true;
    try{
     // Keep a held challenge on its exact document. If the old session expired,
     // recover the approved task search instead of starting on an SSO page.
     const entry=(target?shopping(site):msg.entry==='landing')?'landing':'login';
     const taskPage=site==='1688'&&target&&lease.needsLogin&&lease.fast?
      safeSearchEntry(sourcingSearch(getGoal(target.goalId))?.query):null;
     await openManual(slot,lease,entry,taskPage);
     if(stopping||slot.current!==lease)expired();
    }catch(error){
     await release(slot,lease).catch(()=>{});
     if(['INVALID_HANDOFF','INVALID_BROWSER_SITE','BROWSER_BUSY'].includes(error?.code))throw error;
     bad(shopping(site)?'暂时无法打开'+labels[site]+'，请检查执行设备的网络或用本机 Chrome。':'无法打开登录页，请检查执行设备的网络和浏览器状态后重试。',409);
    }
    viewer.clear(site);
    lease.sessionId=randomUUID();
    lease.owner=owner;
    hold(slot,lease,'manual');
    const response={sessionId:lease.sessionId,expiresAt:iso(lease.until),ttlMs,...(lease.embedded?{embedded:true}:{})};
    if(lease.driver.computer){
     lease.link=msg.link;
     if(viaExtension(site)&&site==='dmp'&&slot.profile.endpoint===reportEntries.dmp){
      const goal=target&&getGoal(target.goalId);
      response.reportSelector=reportSelector(site,goal?.text||'默认报表');
     }
     return {...response,computer:true};
    }
    if(!lease.fast)return response;
    return {...response,fastFrames:true,...(shopping(site)&&lease.driver.pointer?{livePointer:true}:{}),...await inlinePicture(lease,msg)};
   }
   if(!lease||lease.phase!=='manual'||lease.owner!==owner||lease.sessionId!==sessionId||lease.expired){
    if(action==='finish'&&viaExtension(site))throw pluginFailure(link.state().connected?'lease':'disconnected');
    expired();
   }
   if(action==='cancel'&&lease.inFlight){
    lease.expired=true;
    return {ok:true};
   }
   // Allow a single gesture to follow an in-flight screenshot immediately.
   // It need not wait for the old image to travel back to the operator.
   if(lease.fast&&lease.capture&&!lease.waitingInput&&['input','login','taobao','homepage','landing','finish'].includes(action)){
    lease.waitingInput=true;
    try{await lease.capture;}finally{lease.waitingInput=false;}
    if(slot.current!==lease||lease.phase!=='manual'||lease.expired||clock()>=lease.until)expired();
   }
   if(lease.inFlight||lease.waitingInput)busy();
   lease.inFlight=true;
   let frameDone;
   if(action==='frame')lease.capture=new Promise(done=>{frameDone=done;});
   try{
    if(action==='cancel'){
     await release(slot,lease);
     return {ok:true};
    }
    if(lease.target&&!sameStep(lease.target,checkBrowserStep(getGoal(lease.target.goalId),site,lease.target)))changed();
    const driver=lease.driver;
    const extension=viaExtension(site);
    // Only the same live document in the same supervised grant can return
    // from dismissing a popup without creating a new login revision.
    let inspecting=extension&&!lease.target&&link.supervised(site)&&!!saved(slot);
    if(driver.computer){
     if(action!=='finish')bad(extension?'请在 Chrome 标签页完成登录。':'请在本机完成登录操作。',409);
     const same=extension&&lease.target&&lease.browserHandoffIssue==='popup'&&!!saved(slot)&&
      !lease.needsLogin&&lease.popupRevision===revision(site)&&link.monitored(site)&&link.supervised(site);
     const confirmed=await link.confirm(site,owner,lease.link,msg.receipt,lease.sessionId);
     if(same&&confirmed?.samePopup&&lease.popupRevision===revision(site))inspecting=true;
    }else{
     if(action==='input'&&msg.input?.kind==='pointer')return await relayPointer(slot,lease,msg);
     if(lease.press)bad('请先松开鼠标。',409);
     if(action==='frame')return await picture(lease,msg.previousFrameId);
     if(action==='input'){
      if(lease.fast&&(!msg.frameId||![lease.frame?.frameId,lease.frame?.prior].includes(msg.frameId)))
       bad('页面已变化，请刷新画面再操作。',409);
      await driver.input(inputFor(lease.frame,msg.input));
      return {ok:true,...await inlinePicture(lease,msg)};
     }
     if(action==='login'||action==='landing'||action==='taobao'&&['sycm','dmp'].includes(site)||action==='homepage'&&site==='dmp'){
      lease.frame=null;
      await navigate(driver,action,lease.fast);
      return {ok:true,...await inlinePicture(lease,msg)};
     }
     if(action!=='finish')bad('未知的浏览器操作。');
     if(lease.frame?.problem)bad(lease.frame.problem,409);
     if(!lease.frame||lease.frame.loginRequired||lease.frame.loading||await driver.blocked())bad('页面仍在加载、登录或验证中，请完成操作并等待页面跳转。',409);
     if(lease.expired)expired();
     if(await driver.save()===false)bad('未检测到可保存的网站会话，请先登录。',409);
    }
    if(isReport(site)&&!inspecting){
     const next=Math.max(clock(),revision(site)+1);
     privateFolder(base);
     privateFolder(slot.directory);
     writeFileSync(path.join(slot.directory,'login.revision'),String(next),{mode:0o600});
    }
    await release(slot,lease);
    if(!saved(slot))bad(extension?'插件未能确认报表，请检查 Chrome 连接。':'会话没有保存成功，请检查浏览器登录状态。',409);
    const confirmed=extension?link.supervised(site)?'Chrome 网站已连接。':'Chrome 插件已核对报表。':'会话已保存。';
    if(!lease.target)return {saved:true,resumed:false,message:extension?confirmed:confirmed+'网站访问权限将在任务读取时核对。'};
    try{
     await resume(site,lease.target,driver.computer?link.serverTransition(owner,lease.link):undefined);
     return {saved:true,resumed:true,message:confirmed+'原任务将从刚才的步骤继续。'};
    }catch{
     return {saved:true,resumed:false,message:confirmed+'原任务状态发生变化，请回到任务确认进度。'};
    }
   }catch(e){
    if(['INVALID_HANDOFF','BROWSER_BUSY','COMPUTER_LINK'].includes(e?.code))throw e;
    bad('浏览器未完成操作，请检查网站访问、登录状态或重新打开。',409);
   }finally{
    lease.inFlight=false;
    if(frameDone){lease.capture=null;frameDone();}
    if(lease.expired)await expire(slot,lease);
   }
  }
  const supply=createAgent1688({openSession:automatic});
  function reports(extensionOnly=false){
   return createAgentReports({openSession:automatic,supervised:site=>viaExtension(site)&&link.supervised(site),
    monitored:site=>link.monitored(site),customSites:()=>extensionOnly?[]:bookmarks.list(),
    preset:site=>slots.get(site)?.profile,revision,
    enabled:site=>slots.has(site)&&(!extensionOnly||viaExtension(site)),loginRequired:site=>!saved(slots.get(site))});
  }
  async function releaseWaiting(site,target){
    const slot=slots.get(site);
    if(!slot)bad('本空间已删除'+labels[site]+'，请在常用网站中恢复。',409);
    const lease=slot.current;
    if(!sameStep(lease?.target,target))return;
    if(lease.expired||lease.phase==='closing')return lease.done;
    if(lease.phase!=='waiting')busy();
    viewer.clear(site);
    await release(slot,lease);
  }
  const scope={exchange,run,checkBrowserStep,
   // A retry may replace an idle popup wait on this exact step. It cannot
   // take control from an operator or stand in for a sign-in confirmation.
   canRetryPopup(site,target){
    const slot=slots.get(site),lease=slot?.current;
    return !!slot&&viaExtension(site)&&!!saved(slot)&&link.supervised(site)&&link.monitored(site)&&
     (!lease||lease.phase==='waiting'&&sameStep(lease.target,target)&&lease.browserHandoffIssue==='popup'&&
      !lease.needsLogin&&lease.popupRevision===revision(site));
   },
   tmallEnabled:()=>slots.has('tmall'),
   supplyEnabled:()=>slots.has('1688'),
   releaseTmall:target=>releaseWaiting('tmall',target),
   releaseSupply:target=>releaseWaiting('1688',target),
   get supply(){return slots.has('1688')?supply:undefined;},
   tmall:()=>slots.has('tmall')?createAgentTmall({openSession:automatic}):null,
   reports:()=>reports(),
   // No server browser tools, custom bookmarks or shopping sessions are
   // implied by permission to read dashboards in a Chrome tab.
   get extensionBrowser(){
    return extensionMode()?extensionScope:undefined;
   },
   async abandon(goalId){
    for(const slot of slots.values()){
     const lease=slot.current;
     if(lease?.target?.goalId!==goalId)continue;
     viewer.clear(slot.site);
     if(lease.inFlight)lease.expired=true;
     else await release(slot,lease).catch(()=>{});
    }
   },
   async close(){checks.clear();viewer.clear();if(link)link.close();await Promise.allSettled([...slots.values()].map(s=>s.current?release(s,s.current):null));}
  };
  const extensionScope={run,checkBrowserStep,reports:()=>reports(true),abandon:scope.abandon,close:scope.close};
  workspaces.set(base,scope);
  return scope;
 }
 return {forWorkspace,async close(){
  stopping=true;
  await Promise.allSettled([...workspaces.values()].map(scope=>scope.close()));
 }};
}
