// The workbench is the task owner. The paired desktop owns the actual browser.
// Only bounded, read-only report operations travel down the queue. An operator's
// gestures, login screen, session material and local pairing secret never do.
import {randomUUID,createHash} from 'node:crypto';
import {join} from 'node:path';
import {existsSync,lstatSync,mkdirSync,readFileSync,writeFileSync,renameSync} from 'node:fs';
import {reportIds} from './report-access.js';
import {reportSelector} from './report-sites.js';

const fail=(message,code='COMPUTER_LINK')=>{throw Object.assign(Error(message),{status:409,code});};
const desktopOffline='本机浏览器未连接。请在执行电脑启动助手并连接本空间，再继续任务。';
const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value);
const asDate=v=>typeof v==='string'&&v.length<=30&&Number.isFinite(Date.parse(v))?new Date(v).toISOString():undefined;
export const computerActions=['computerInfo','computerJoin','computerNext','computerReply','computerDisconnect','computerServer'];

// Only these fixed descriptions may leave the relay. The extension or an
// interrupted tab can return arbitrary data, including account information.
export const pluginIssues=Object.freeze({
 disconnected:'Chrome 插件连接已断开。请在当前工作空间重新连接插件。',
 grant:'尚未授权。请在 Chrome 插件中勾选该网站。',
 workspace:'工作台标签页或空间已切换。请回到原工作空间重新连接插件。',
 pluginPermission:'Chrome 插件缺少访问权限。请允许插件访问工作台和所选网站。',
 pluginMissing:'未检测到 Chrome 插件。请启用或重新加载插件并刷新工作台。',
 busy:'插件正在处理该网站的其他请求，请稍后重试。',
 timeout:'等待 Chrome 插件响应超时，请保持工作台和网站标签页打开后重试。',
 lease:'本次接管已过期，请重新接管浏览器。',
 login:'请在 Chrome 完成网站登录或验证。',
 portal:'进入后台后仍停在首页，请确认店铺及市场排行入口。',
 ambiguous:'旧版插件或固定报表模式无法区分入口，请更新插件并授权总控浏览。',
 popup:'网页弹窗挡住了报表，请在原 Chrome 标签页核对并处理。',
 accountChoice:'有多个店铺或账号入口，无法确认唯一的授权店铺。请在 Chrome 中确认店铺。',
 multipleTabs:'操作同时打开了多个网站标签页，无法确认任务对应的页面。请保留本次任务所需的标签页。',
 unapproved:'页面地址未通过只读报表校验，已停止读取。请核对插件版本、网站域名和报表路径。',
 changed:'报表标签页已关闭或地址已变化，请重新打开。',
 loading:'报表还在加载，请等表格显示后再试。',
 region:'当前网络受网站地区限制，请使用网站允许的网络或授权导出表。',
 permission:'当前账号无权查看此报表，请核对店铺与权限。',
 empty:'未找到可核对的表格，请检查筛选条件、表头和入口。',
 unavailable:'暂时无法读取，请检查插件权限和报表地址。'
});
function issueCode(condition){
 return typeof condition==='string'&&Object.hasOwn(pluginIssues,condition)?condition:'unavailable';
}
export function pluginFailure(condition){
 const browserHandoffIssue=issueCode(condition);
 return Object.assign(Error(pluginIssues[browserHandoffIssue]),{status:409,code:'COMPUTER_LINK',browserHandoffIssue});
}

export function reportLink({base,profiles,revisions=()=>({}),clock=Date.now,pollMs=10000,timeoutMs=50000,hosted=false}){
 const file=join(base,'report-location.json');
 const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
 function load(){
  if(!existsSync(file))return {mode:'server',id:randomUUID(),revision:1,epochs:{}};
  try{
   if(!lstatSync(base).isDirectory()||!lstatSync(file).isFile())throw Error();
   const info=JSON.parse(readFileSync(file,'utf8'));
   if(!uuid(info.id)||!['computer','server'].includes(info.mode)||!Number.isSafeInteger(info.revision)||
     !info.epochs||!Object.entries(info.epochs).every(([key,v])=>reportIds.includes(key)&&uuid(v))||
     info.reconnectable!==undefined&&typeof info.reconnectable!=='boolean'||
     info.approvalHash!==undefined&&(typeof info.approvalHash!=='string'||!/^[a-f0-9]{64}$/.test(info.approvalHash))||
     info.mode==='computer'&&!uuid(info.device))throw Error();
   if(info.previousServer&&(!Object.entries(info.previousServer).every(([key,v])=>
     reportIds.includes(key)&&Number.isSafeInteger(v)&&v>0&&v<info.revision)||info.mode!=='computer'))throw Error();
   return info;
  }catch{fail('报表执行位置无法读取，请检查本空间浏览器目录。');}
 }
 let config=load(),link=null,updating=false;
 const offline=()=>config.extension?pluginIssues.disconnected:desktopOffline;
 // A location change must supersede even a login saved in this same millisecond.
 function move(mode,device,extension=false,approvalHash){
  const prior=revisions();
  const revision=Math.max(clock(),Math.max(config.revision,...Object.values(prior))+1);
  if(!Number.isSafeInteger(revision))fail('报表授权版本无效，请检查本空间浏览器目录。');
  persist({mode,device,revision,extension,approvalHash,reconnectable:extension||undefined,previousServer:mode==='computer'&&
   (config.mode==='server'||extension!==!!config.extension)?prior:undefined});
 }
 function persist(change){
  const next={...config,...change};
  try{
   mkdirSync(base,{recursive:true,mode:0o700});
   if(!lstatSync(base).isDirectory())throw Error();
   const tmp=join(base,randomUUID()+'.tmp');
   writeFileSync(tmp,JSON.stringify(next),{flag:'wx',mode:0o600});
   renameSync(tmp,file);
   config=next;
  }catch{fail('无法保存报表执行位置，请检查当前工作空间目录。');}
 }
 function plan(){
  const sites=profiles().filter(p=>reportIds.includes(p.site)).map(({site,endpoint,loginUrl})=>
   ({site,endpoint,loginUrl,epoch:config.epochs[site]||'first'})).sort((a,b)=>a.site.localeCompare(b.site));
  return {id:config.id,sites,key:hash([config.id,sites])};
 }
 function offlineLink(){
  const old=link;
  link=null;
  if(!old)return;
  old.waiter?.({ended:true});
  for(const row of old.requests.values())row.end(null);
 }
 function active(){
  if(link&&clock()-link.seen>30000)offlineLink();
  return link;
 }
 function check(owner,token){
  if(!active()||link.owner!==owner||token!==link.token){
   if(config.extension)throw pluginFailure(link?'workspace':'disconnected');
   fail(offline());
  }
  return link;
 }
 function state(){
  const connected=!!active();
  return {mode:config.mode,connected,hosted,revision:config.revision,
   ...(config.extension?{extension:true,reconnectable:config.mode==='computer'&&!connected&&config.reconnectable!==false}:{})};
 }
 function savedAt(site){return active()?.saved.get(site);}
 function markSaved(site,value){
  const stamp=asDate(value);
  if(!stamp||!link)fail('本机没有返回已保存的登录状态，请重试。');
  link.saved.set(site,stamp);
 }
 function receiveStatus(connection,sites){
  if(link!==connection||!Array.isArray(sites))fail(offline());
  connection.grants=new Set(sites.map(row=>row?.site).filter(site=>reportIds.includes(site)));
  connection.supervised=new Set(sites.filter(row=>config.extension&&row?.supervised===true).map(row=>row.site));
  connection.extended=new Set(sites.filter(row=>connection.supervised.has(row?.site)&&row.monitored===true).map(row=>row.site));
  connection.saved.clear();
  for(const row of sites)if(reportIds.includes(row?.site)&&asDate(row.savedAt))markSaved(row.site,row.savedAt);
 }
 function send(command,timeout=timeoutMs){
  const target=active();
  if(!target||target.requests.size>=10){
   if(config.extension)throw pluginFailure(target?'busy':'disconnected');
   fail(offline());
  }
  return new Promise((resolve,reject)=>{
   const id=randomUUID();
   const timer=setTimeout(()=>end(null,'timeout'),timeout);
   timer.unref?.();
   function end(result,issue){
    clearTimeout(timer);
    target.requests.delete(id);
    if(!result||typeof result!=='object'||Array.isArray(result)||result.failed){
     if(target.extension)reject(pluginFailure(link!==target?'disconnected':issue||result?.condition));
     else reject(Object.assign(Error(desktopOffline),{code:'COMPUTER_LINK'}));
    }else resolve(result);
   }
   target.requests.set(id,{command:{id,...command},end,issued:false});
   dispatch(target);
  });
 }
 function dispatch(target){
  if(!target.waiter)return;
  const pending=[...target.requests.values()].find(r=>!r.issued);
  if(pending){
   pending.issued=true;
   target.waiter({command:pending.command});
  }
 }
 // Check before releasing a held dashboard, then again after that async
 // cleanup. Resuming a tab must never displace a different live link.
 function validateJoin(msg,owner){
  if(updating||!uuid(msg.device)||msg.key!==plan().key||msg.revision!==config.revision||!Array.isArray(msg.sites))fail('网站或执行位置已更改，请重新连接。');
  const extension=msg.extension===true;
  const switching=config.mode!=='computer'||config.device!==msg.device||extension!==!!config.extension;
  if(msg.resume&&switching)fail('执行位置已改变，请重新连接。');
  if(extension&&msg.approval!==undefined&&!uuid(msg.approval))fail('插件授权无效，请重新连接。');
  const approvalHash=extension&&msg.approval?hash(msg.approval):undefined;
  if(msg.resume&&extension){
   if(config.reconnectable===false)fail('Chrome 插件已手动断开，请重新连接。');
   if(config.approvalHash&&approvalHash!==config.approvalHash)fail('Chrome 插件授权已更改，请重新连接。');
  }
  const current=active();
  if(current&&msg.resume&&current.token!==msg.link)fail('已在其他标签页连接。请回到该标签页。');
  if(current&&current.owner!==owner)fail('另一位操作人已连接本机浏览器，请先断开原连接。');
  return {extension,switching,approvalHash};
 }
 async function exchange(msg,owner){
  if(msg.action==='computerInfo'){
   if(!existsSync(file))persist({});
   return {plan:plan(),...state()};
  }
  if(msg.action==='computerServer'){
   if(msg.revision!==config.revision||updating)fail('执行位置已改变，请刷新后重试。');
   move('server');
   offlineLink();
   return state();
  }
  if(msg.action==='computerJoin'){
   const {extension,switching,approvalHash}=validateJoin(msg,owner);
   if(switching)move('computer',msg.device,extension,approvalHash);
   // Older pairings have no approval fingerprint. Pin the first one the
   // plugin supplies, without changing the report revision on a reconnect.
   else if(extension&&(config.reconnectable!==true||approvalHash&&approvalHash!==config.approvalHash)){
    persist({reconnectable:true,approvalHash:approvalHash??config.approvalHash});
   }
   offlineLink();
   link={owner,extension,token:randomUUID(),seen:clock(),saved:new Map(),requests:new Map()};
   receiveStatus(link,msg.sites);
   return {...state(),link:link.token};
  }
  const target=check(owner,msg.link);
  if(msg.action==='computerDisconnect'){
   if(target.extension&&msg.unloading!==true)persist({reconnectable:false});
   offlineLink();
   return state();
  }
  if(msg.action==='computerReply'){
   const row=target.requests.get(msg.id);
   if(!row?.issued)fail('本机取数请求已结束。');
   target.seen=clock();
   row.end(msg.result);
   return {ok:true};
  }
  if(msg.action!=='computerNext')fail('本机浏览器操作无效。');
  target.seen=clock();
  target.waiter?.({});
  return new Promise(resolve=>{
   const timer=setTimeout(()=>done({}),pollMs);
   timer.unref?.();
   function done(value){
    clearTimeout(timer);
    if(target.waiter===done)target.waiter=null;
    resolve(value);
   }
   target.waiter=done;
   dispatch(target);
  });
 }
 async function changed(site){
  if(!reportIds.includes(site))return;
  if(!existsSync(file)&&!link)return;
  const old=active();
  old?.saved.delete(site);
  try{
   persist({epochs:{...config.epochs,[site]:randomUUID()}});
   if(!old)return;
   updating=true;
   const status=await send({op:'configure',plan:plan()},10000);
   receiveStatus(old,status.sites);
  }catch(error){
   if(link===old)offlineLink();
   if(error.code!=='COMPUTER_LINK'||!old)throw error;
  }finally{updating=false;}
 }
 function driver(site){
  const connection=active(),session=randomUUID();
  let started=false,authorized=!!connection?.saved.has(site);
  const bound=()=>connection&&active()===connection&&config.mode==='computer';
  function requireAccess(){
   if(!bound()){
    if(connection?.extension)throw pluginFailure('disconnected');
    fail(offline());
   }
   if(!authorized){
    if(connection.extension)throw pluginFailure(connection.grants.has(site)?'login':'grant');
    fail(offline());
   }
  }
  return {
   computer:true,
   async open(){},
   async blocked(){return !bound()||!authorized;},
   async localSnapshot({goal,scroll,supervised,ref,reobserve,listingGoal,ranking}){
    requireAccess();
    if(supervised&&!connection.supervised.has(site))throw pluginFailure('grant');
    // A fresh observation is never an instruction to repeat the last action.
    if(reobserve&&(!started||!supervised||ref!=null||scroll!=null||!connection.extended.has(site)||
       !connection.saved.has(site)||!connection.grants.has(site)))throw pluginFailure('grant');
    const op=supervised?(started&&!reobserve?'interact':'observe'):scroll?'scroll':'read';
    started=true;
    const response=await send({op,site,session,selector:reportSelector(site,goal,supervised),
     ...(connection.extension&&supervised&&ranking?{ranking}:{}),
     ...(connection.extension&&site==='bi'&&supervised&&listingGoal?{listingGoal}:{}),...(ref?{ref}:{}),...(scroll?{scroll}:{})});
    requireAccess();
    if(response.condition==='login'){
     authorized=false;
     connection.saved.delete(site);
    }
    if(connection.extension&&response.condition!=='ok'){
     return {condition:'handoff',extensionIssue:issueCode(response.condition)};
    }
    return response;
   },
   async close(){
    if(started&&bound())await send({op:'release',site,session},4000).catch(()=>{});
   }
  };
 }
 return {state,savedAt,changed,exchange,check,validateJoin,driver,close:offlineLink,
  supervised:site=>!!active()?.supervised?.has(site),
  monitored:site=>!!active()?.extended?.has(site),
  granted:site=>!!active()&&(!config.extension||link.grants.has(site)),
  uses:site=>reportIds.includes(site)&&config.mode==='computer',
  serverTransition(owner,token){
   check(owner,token);
   if(config.previousServer)return {previous:config.previousServer,revision:config.revision};
  },
  async confirm(site,owner,token,receipt,lease){
   const target=check(owner,token);
   if(!uuid(receipt)){
    if(target.extension)throw pluginFailure('lease');
    fail('请先在本机浏览器保存登录。');
   }
   const reply=await send({op:'confirm',site,receipt,lease},10000);
   if(link!==target||!asDate(reply.savedAt)){
    if(target.extension)throw pluginFailure(link!==target?'disconnected':'lease');
    fail('本机登录尚未确认。');
   }
   markSaved(site,reply.savedAt);
  }};
}
