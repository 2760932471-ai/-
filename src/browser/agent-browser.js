import {execFile} from 'node:child_process';
import {createCipheriv,createDecipheriv,randomBytes,randomUUID} from 'node:crypto';
import {existsSync} from 'node:fs';
import {lstat,mkdtemp,readFile,rename,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {isAbsolute,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {createAgent1688} from './agent-1688.js';
import {reportEntries,reportUrl,reportRoute} from './report-sites.js';
import {presetFor,presetLogin,independentLogin,validatePreset} from './site-presets.js';
import {dashboardState,dashboardProblems,reportIds,missingResource,resourceHost} from './report-access.js';
import {createAgentTmall} from './agent-tmall.js';

const exec=promisify(execFile);
export const defaultCLI=fileURLToPath(new URL('../../.agent-browser-tools/node_modules/'+(process.platform==='win32'?
 '@agent-browser/cli-win32-x64-msvc/bin/agent-browser.exe':'.bin/agent-browser'),import.meta.url));
const config=fileURLToPath(new URL('../../config/browser-policy.agent-browser.json',import.meta.url));
const fonts=fileURLToPath(new URL('../../config/fonts/fonts.conf',import.meta.url));
const authHosts=suffix=>['login','passport','sec','aq','captcha','nocaptcha','punish'].map(name=>name+'.'+suffix);
const taobao=[...authHosts('taobao.com'),'havanalogin.taobao.com','login.m.taobao.com','qrlogin.taobao.com','www.taobao.com','security.taobao.com'];
// Distinguish permitted top-level documents from network resources (scripts, images, etc.).
const pages={
 chanmama:['www.chanmama.com'],
 '1688':['s.1688.com','detail.1688.com','www.1688.com',...authHosts('1688.com'),'login.alibaba.com','passport.alibaba.com',...taobao],
 tmall:['list.tmall.com','detail.tmall.com','www.tmall.com',...authHosts('tmall.com'),...taobao],
 sycm:['sycm.taobao.com',...taobao],dmp:['dmp.taobao.com','dmp.alimama.com','login.alimama.com',...taobao],bi:['muyajuweiyu.ecbis.cn']
};
const assets=['*.alicdn.com','*.tbcdn.cn','h5api.m.tmall.com','h5api.m.taobao.com','mtop.taobao.com',
 'fourier.taobao.com','ynuf.alipay.com','nocaptcha.aliyun.com','nocaptcha.alibaba.com',
 'cf.aliyun.com','captcha.aliyun.com','captcha.cn-shanghai.aliyuncs.com','acs.m.taobao.com','g.alicdn.com','*.alipayobjects.com'];
const domains={
 chanmama:pages.chanmama,
 '1688':[...pages['1688'],...assets,'air.1688.com','h5api.m.1688.com','gw.open.1688.com','cbu01.1688.com'],tmall:[...pages.tmall,...assets],
 sycm:[...pages.sycm,...assets,'*.sycm.taobao.com'],bi:['*.ecbis.cn','*.alicdn.com'],
 // DMP bootstraps from Alimama services. This resource list does not
 // authorize a new report URL, credential recipient, or saved origin.
 dmp:[...pages.dmp,...assets,'*.dmp.taobao.com','*.alimama.com']
};
const failed='agent-browser 暂时无法执行，请检查浏览器安装、网络或登录要求。';

// The CLI, daemon and Chromium do not need any of the platform's secrets.
export function browserEnv(){
 return Object.fromEntries(['PATH','HOME','TMPDIR','LANG','XDG_CACHE_HOME','XDG_RUNTIME_DIR','SystemRoot','USERPROFILE',
  'TEMP','TMP','LOCALAPPDATA','APPDATA','ProgramFiles','ProgramFiles(x86)','COMSPEC','PATHEXT','Path','DISPLAY','WAYLAND_DISPLAY','XAUTHORITY',
  'HTTP_PROXY','HTTPS_PROXY','ALL_PROXY','NO_PROXY','http_proxy','https_proxy','all_proxy','no_proxy',
  'SSL_CERT_FILE','SSL_CERT_DIR','NODE_EXTRA_CA_CERTS','AGENT_BROWSER_PROXY']
  .filter(k=>process.env[k]).map(k=>[k,process.env[k]]));
}

function documentUrl(site,value,allowed=pages[site]){
 let u;
 try{u=new URL(value);}catch{}
 if(!u||u.protocol!=='https:'||u.port||u.username||u.password||!allowed.includes(u.hostname))
  throw Error('浏览器已离开允许的网站，请重新打开登录页。');
 return u;
}

// The CLI only writes captures to a file. Prefer RAM and remove the private
// staging directory on every exit path, including when a command times out.
async function temporary(name,action){
 const folder=await mkdtemp(join(existsSync('/dev/shm')?'/dev/shm':tmpdir(),'muyaju-'));
 try{return await action(join(folder,name));}
 finally{await rm(folder,{recursive:true,force:true});}
}

// agent-browser rejects --profile, --restore and state load with --allowed-domains.
// Keep the network boundary and restore only first-party cookies and HTTPS
// localStorage. Never revisit arbitrary origins from a browser state export.
function stateStore(directory,site,allowed){
 const keyPath=join(directory,site+'.key'),path=join(directory,site+'.bin');
 const aad=Buffer.from('workspace-browser-v1:'+site);
 let key,storage=[];
 async function load(){
  try{
   const dir=await lstat(directory);
   if(!dir.isDirectory()||(process.platform!=='win32'&&(dir.mode&0o077)))throw Error();
   try{key=await readFile(keyPath);}
   catch(error){
    if(error.code!=='ENOENT'||existsSync(path))throw error;
    key=randomBytes(32);
    await writeFile(keyPath,key,{flag:'wx',mode:0o600});
   }
   if(key.length!==32)throw Error();
   if(!existsSync(path))return [];
   const blob=await readFile(path);
   const cipher=createDecipheriv('aes-256-gcm',key,blob.subarray(0,12));
   cipher.setAAD(aad);
   cipher.setAuthTag(blob.subarray(12,28));
   const state=JSON.parse(Buffer.concat([cipher.update(blob.subarray(28)),cipher.final()]).toString());
   storage=state.origins;
   return state.cookies;
  }catch{throw Error('浏览器登录资料无法读取，请检查目录权限或清除该站点会话后重新登录。');}
 }
 function validOrigin(row){
  try{return documentUrl(site,row.origin,allowed).origin===row.origin;}catch{return false;}
 }
 function cookieCommand(c){
  if(c.partitionKey||!c.name||c.name.startsWith('-')||c.value.startsWith('--')||!c.path.startsWith('/')||
    c.expires>0&&c.expires<=Date.now()/1000)return null;
  const parent=c.domain.startsWith('.');
  if(!allowed.some(host=>parent?host.endsWith(c.domain):host===c.domain))return null;
  return ['cookies','set',c.name,c.value,...(parent?['--domain',c.domain]:['--url','https://'+c.domain+'/']),
   '--path',c.path,...(c.secure?['--secure']:[]),...(c.httpOnly?['--http-only']:[]),
   ...(c.sameSite?['--same-site',c.sameSite]:[]),...(c.expires>0?['--expires',String(Math.floor(c.expires))]:[])];
 }
 async function restore(command,batch){
  const cookies=(await load()).map(cookieCommand).filter(Boolean);
  if(storage.length)await temporary('origin.js',async file=>{
   // Run before site JavaScript. Only seed an empty origin once in a fresh
   // tab so clearing storage during a normal sign-out remains effective.
   const cases=storage.filter(validOrigin).map(({origin,localStorage})=>
    'case '+JSON.stringify(origin)+':rows='+JSON.stringify(localStorage.map(({name,value})=>[name,value]))+';break;');
   const script='(()=>{if(window!==top||sessionStorage.getItem("__workspaceSeed"))return;'+
    'let rows;switch(location.origin){'+cases.join('')+'default:return;}'+
    'sessionStorage.setItem("__workspaceSeed","1");for(const [name,value] of rows)localStorage.setItem(name,value)})()';
   await writeFile(file,script,{flag:'wx',mode:0o600});
   await command('--init-script',file,'eval','1');
  });
  for(let i=0;i<cookies.length;i+=100)await batch(cookies.slice(i,i+100));
 }
 async function save(command,required){
  try{
   const state=await temporary('state.json',async file=>{
    await command('state','save',file);
    return JSON.parse(await readFile(file,'utf8'));
   });
   const cookies=state.cookies.filter(cookieCommand);
   const origins=new Map(storage.map(row=>[row.origin,row]));
   for(const row of state.origins.filter(validOrigin))origins.set(row.origin,{origin:row.origin,localStorage:row.localStorage});
   storage=[...origins.values()].filter(row=>row.localStorage.length);
   if(!cookies.length&&!storage.length){
    if(required)throw Error();
    return;
   }
   const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
   cipher.setAAD(aad);
   const body=cipher.update(JSON.stringify({cookies,origins:storage}));
   const end=cipher.final();
   const next=path+'.'+randomUUID();
   try{
    await writeFile(next,Buffer.concat([iv,cipher.getAuthTag(),body,end]),{flag:'wx',mode:0o600});
    await rename(next,path);
   }finally{await rm(next,{force:true});}
  }catch{throw Error('浏览器登录状态保存失败，请检查存储空间后重试。');}
 }
 return {restore,save};
}

function pageBlocker(){
 const visible=el=>el.getClientRects().length&&getComputedStyle(el).visibility!=='hidden';
 const text=(document.title+' '+(document.body?.innerText||'').slice(0,6000));
 if(/403 Forbidden|Access Denied|拒绝访问|该网页无法正常运作|ERR_(?:CONNECTION|PROXY|TUNNEL|NAME|TIMED)/i.test(text))return 'network';
 return /^(?:login|havanalogin|passport|qrlogin|captcha|nocaptcha|punish)\./.test(location.hostname)||
  /_+tmd_+\/(?:punish|verify)|\/nocaptcha\//.test(location.pathname)||
  /(?:^|\/)(?:login|signin|captcha|verify)(?:[./?#]|$)/i.test(location.pathname+location.hash)||
  /请先登录|登录后(?:才可|可见|查看)|扫码登录|请完成.{0,8}验证|请拖动滑块|滑动验证|安全验证|please\s+(?:drag\s+the\s+slider|slide)\s+to\s+verify|verify to ensure normal access/i.test(text)||
  [...document.querySelectorAll('input[type=password],iframe[src*="login."],iframe[src*="captcha"],iframe[src*="_tmd_"],#nocaptcha')].some(visible);
}

// Return only a coarse state. Login text, cookies and redirects stay in
// the private browser. Images and interactive pages can be used before load.
function paintStatus(){
 const text=(document.body?.innerText||'').trim().slice(0,600);
 if(/^(?:403 Forbidden|Access Denied|拒绝访问)|ERR_(?:CONNECTION|PROXY|TUNNEL|NAME|TIMED)/i.test(text))return 'network';
 if(text&&!/^(?:加载中|正在加载|请稍候|loading|please wait)[.…\s]*$/i.test(text))return 'ready';
 return [...document.querySelectorAll('input:not([type=hidden]),iframe,canvas,button,img,video,textarea,select')]
  .some(el=>el.getClientRects().length&&getComputedStyle(el).visibility!=='hidden'&&
   (el.tagName!=='IMG'||el.complete&&el.naturalWidth>60))?'ready':'loading';
}

function gesture(op,size){
 const {x,y,toX,toY,dy,key,text,kind}=op||{};
 const point=(x,y)=>Number.isInteger(x)&&Number.isInteger(y)&&x>=0&&y>=0&&x<size.width&&y<size.height;
 const move=(x,y)=>['mouse','move',String(x),String(y)];
 if(kind==='click'&&point(x,y))return [move(x,y),['mouse','down'],['mouse','up']];
 if(kind==='drag'&&point(x,y)&&point(toX,toY)){
  const steps=Array.from({length:12},(_,i)=>move(Math.round(x+(toX-x)*(i+1)/12),Math.round(y+(toY-y)*(i+1)/12)));
  return [move(x,y),['mouse','down'],...steps,['mouse','up']];
 }
 if(kind==='scroll'&&Number.isInteger(dy)&&dy!==0&&Math.abs(dy)<=1200&&(point(x,y)||x===undefined&&y===undefined))
  return [...(x===undefined?[]:[move(x,y)]),['mouse','wheel',String(dy)]];
 if(kind==='key'&&['Enter','Tab','Backspace','Delete','Escape','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(key))
  return [['press',key]];
 if(kind==='text'&&typeof text==='string'&&text.length>0&&text.length<=128&&!/[\u0000-\u001f\u007f]/.test(text))
  return [['keyboard','inserttext','--',text]];
 throw Error('浏览器操作无效。');
}

// Classify only the startup probe. Neither provider output nor local paths
// should appear in health responses or browser task history.
function probeFailure(error){
 const detail=[error?.code,error?.stdout,error?.stderr].join(' ');
 if(/ENOENT|executable doesn't exist|browser not found/i.test(detail))return '未找到浏览器程序。请检查配置的 agent-browser 和 Chromium 路径。';
 if(/ENOSPC|no space left/i.test(detail))return '浏览器无法写入临时文件。请清理磁盘空间后重试。';
 if(/EACCES|permission denied|operation not permitted/i.test(detail))return '浏览器执行权限不足。请检查安装目录权限和容器进程限制。';
 if(/shared libraries|cannot open shared object/i.test(detail))return 'Chromium 缺少系统运行库，请补齐浏览器依赖后重试。';
 if(error?.killed||/timed? ?out|timeout/i.test(detail))return '浏览器启动超时。请检查可用内存与 CPU 后重试。';
 return '浏览器空白页检查未通过。请核对 Chromium 的运行环境或配置的浏览器路径。';
}

export function agentSessions({bin=process.env.AGENT_BROWSER_BIN||defaultCLI,localReports=false,dmpDirect=false,
 executable=process.env.AGENT_BROWSER_EXECUTABLE_PATH||['/usr/bin/chromium','/usr/bin/google-chrome'].find(path=>existsSync(path)),run=exec}={}){
 let active=0;
 const queue=[],privateDirs=new Set();
 return async function openSession(site,{directory,bookmark,resolverRules,preset=presetFor(site),headed=false}={}){
  if(bookmark?!directory||!resolverRules||site!==bookmark.site||!/^custom-[a-f0-9-]{36}$/.test(site):!Object.hasOwn(domains,site))
   throw Error('浏览器未配置该网站');
  if(!bookmark){
   if(site!==preset.site)throw Error('网站配置不匹配。');
   validatePreset(preset);
  }
  const home=bookmark?.endpoint||preset.endpoint;
  // The default DMP report is a hash route. Establish the local sign-in on
  // the portal first, without asking SSO to preserve a report fragment.
  // The report reader and "返回网站" always retain the configured target.
  const signInTarget=localReports&&site==='dmp'&&home===reportEntries.dmp?new URL('/',home).href:home;
  const loginPage=bookmark?.loginUrl||presetLogin({...preset,endpoint:signInTarget});
  const allowReport=url=>url===home||home===reportEntries[site]&&reportRoute(site,url);
  const configured=[new URL(home).hostname,new URL(loginPage).hostname];
  const allowed=bookmark?.domains||[...new Set([...(site==='bi'?[]:pages[site]),...configured])];
  const allowedDomains=bookmark?.domains||[...new Set([...domains[site],...configured])];
  const checkUrl=value=>documentUrl(site,value,allowed);
  const report=!!bookmark||Object.hasOwn(reportEntries,site);
  const dashboard=reportIds.includes(site);
  const shop=site==='tmall'?'天猫':site==='1688'?'1688':'';
  const stateRead=dashboard?'('+dashboardState+')('+JSON.stringify(site)+')':'('+paintStatus+')()';
  const inspect=dashboard?'('+stateRead+'!=="ready")':'('+pageBlocker+')()';
  const hint=site==='dmp'||site==='sycm';
  const dimensions='innerWidth,innerHeight,performance.timeOrigin,';
  const screenRead=hint?'(()=>{const state='+stateRead+';let host;try{'+
   'if((state==="loading"||state==="login")&&performance.now()>6000)host=('+missingResource+')('+
   JSON.stringify(allowedDomains)+','+resourceHost+');}catch{}return ['+dimensions+'state,host,performance.now()>=8000]})()':
   '['+dimensions+stateRead+(shop?',null,false,'+inspect:'')+']';
  // provision.js already checks the installed version. Avoid a separate
  // update request on the first command of each private browser process.
  const env={...browserEnv(),AGENT_BROWSER_NO_VERSION_CHECK:'1'};
  // Hosted Linux images may only have Latin fonts. The screenshots are
  // rendered in this process, not in the operator's local browser.
  if(process.platform==='linux')env.FONTCONFIG_FILE=fonts;
  // Only the service creates these rules, after resolving and checking all
  // permitted addresses. A proxy doing its own DNS lookup would bypass them.
  // Let Chrome resolve the OS network settings for local DMP, for both
  // sign-in and reads. Never inherit CLI/shell proxy overrides locally.
  const localDashboard=localReports&&dashboard;
  const direct=localDashboard&&(site!=='dmp'||dmpDirect);
  if(bookmark||localDashboard)for(const key of Object.keys(env))if(/proxy/i.test(key))delete env[key];
  const persistent=directory!==undefined;
  const scope=persistent&&isAbsolute(directory)&&join(directory,site);
  if(persistent){
   if(!scope||privateDirs.has(scope)||privateDirs.size>=5)throw Object.assign(Error('浏览器忙，请稍后重试'),{code:'BROWSER_BUSY'});
   privateDirs.add(scope);
  }else if(active>=2){
   if(queue.length>=12)throw Error('浏览器忙，请稍后重试');
   await new Promise(resolve=>queue.push(resolve));
  }else active++;
  const store=persistent?stateStore(directory,site,allowed):null;
  // Never reuse a daemon by client token. A logical login survives daemon
  // replacement through its workspace/site store, not a guessable session ID.
  const flags=['--config',config,'--session','muyaju-'+randomUUID(),'--json','--idle-timeout',persistent?'10m':'180s',
   '--allowed-domains',allowedDomains.join(','),'--screenshot-format','jpeg','--screenshot-quality','76',
   ...(bookmark?['--args','--no-proxy-server,--disable-quic,--host-resolver-rules='+resolverRules]:
     direct?['--args','--no-proxy-server']:[]),
   ...(headed&&dashboard?['--headed']:[]),
   ...(executable?['--executable-path',executable]:[])];
  let closed=false,started=false,visited=false,prepared=false,screen,navigating,taskPage,pressed;
  async function request(args,commands,timeout=30000){
   if(closed)throw Error('浏览器会话已结束');
   started=true;
   try{
    const proc=run(bin,[...flags,...args],{env,timeout:args[0]==='close'?6000:timeout,maxBuffer:512*1024,windowsHide:true});
    if(commands){
     // In particular, no login text or cookie values in argv or event logs.
     proc.child.stdin.on('error',()=>{});
     proc.child.stdin.end(JSON.stringify(commands));
    }
    const reply=JSON.parse((await proc).stdout);
    if(commands){
     if(reply.length===commands.length&&reply.every(row=>row.success))return reply.map(row=>row.result);
    }else if(reply.success===true)return reply.data;
    throw {stdout:reply.error};
   }catch(error){
    throw Object.assign(Error(failed),{probeFailure:probeFailure(error)});
   }
  }
  const command=(...args)=>request(args);
  const batch=(commands,timeout)=>request(['batch','--bail','--omit-command'],commands,timeout);
  async function navigate(url,fast=false){
   if(!prepared&&store)await store.restore(command,batch);
   // A slow login redirect can interrupt open() while leaving a usable
   // challenge on screen. The final URL is checked again before saving.
   prepared=true;screen=null;visited=true;
   navigating=null;
   if(!fast)return command('open',url);
   // "open" waits for the load event, including every slow tracker and
   // image. Only permit checked task and site URLs. Do not show the previous
   // document or let it receive input while a new navigation is pending.
   checkUrl(url);
   const source='(()=>{const t=performance.timeOrigin,target='+JSON.stringify(url)+';'+
    'if(location.href===target)location.reload();else location.replace(target);return t})()';
   const prior=await request(['eval',source],null,12000);
   navigating={documentId:prior.result,url};
  }
  async function blocked({forRead=false}={}){
   const value=await command('eval',dashboard?stateRead:inspect);
   const u=checkUrl(value.origin);
   if(dashboard){
    // The table reader waits for a SPA to settle. An interactive save
    // cannot use that exemption and requires a fully loaded business page.
    const ready=value.result==='ready'||forRead&&value.result==='loading';
    return !!navigating||!ready||u.origin!==new URL(home).origin;
   }
   if(typeof value.result!=='boolean')throw Error('网站访问受限，请检查浏览器网络。');
   return !!navigating||value.result||report&&u.origin!==new URL(home).origin;
  }
  async function save(required=true){
   if(!store||!visited){
    if(required)throw Error('请先完成浏览器登录。');
    return;
   }
   // On automatic cleanup a failed navigation must preserve both the last
   // good session and the original read error. Manual saves fail explicitly.
   if(await blocked().catch(error=>{if(required)throw error;return true;})){
    if(required)throw Error('请先完成网页登录或验证。');
    return;
   }
   await store.save(command,required);
  }
  async function capture(entry){
   return temporary('screen.jpg',async file=>{
    const [before,,after]=await batch([
     ['eval',entry?inspect:'performance.timeOrigin'],['screenshot',file],
     ['eval',entry?'[innerWidth,innerHeight,'+inspect+']':screenRead]
    ],entry?3500:4500);
    const url=before.origin;
    const [width,height,identity,status,dependency,stalled,challenge]=after.result;
    if(!entry){
     screen=null;
     if(after.origin!==url||before.result!==identity||navigating&&navigating.documentId===identity&&url!==navigating.url)
      return {loading:true};
     navigating=null;
     if(status==='network'||!url||/^(?:about|chrome-error):/.test(url))
      return {loading:true,problem:shop?'暂时无法访问'+shop+'，请检查网络后重新打开'+shop+'。':'执行浏览器无法访问该页面，请检查执行设备的网络或重新打开登录页。'};
     try{checkUrl(url);}catch{
      if(shop)return {loading:true,problem:shop+'跳转到了未授权的地址，已暂停显示和输入。请重新打开'+shop+'或用本机 Chrome 继续。'};
      return {loading:true,problem:'网页跳转到了未授权的域名。请核对登录地址与允许访问的域名。'};
     }
    }
    const current=checkUrl(url);
    if(after.origin!==url)throw Error('页面正在切换，请刷新画面。');
    if(entry){
     const target=checkUrl(entry);
     if(before.result!==false||identity!==false||target.origin!==current.origin||
        (report?!allowReport(entry)||!reportUrl(entry,current.href):target.pathname!==current.pathname))return null;
     // A redirected login, another item, or a different query is never a
     // preview of the task. Tracking parameters added by the site are OK.
     for(const key of ['q','keywords','id']){
      if(target.searchParams.has(key)&&(current.searchParams.getAll(key).length!==1||
       current.searchParams.get(key)!==target.searchParams.get(key)))return null;
     }
    }
    if(![width,height].every(n=>Number.isInteger(n)&&n>0&&n<=4096))throw Error(failed);
    const data=await readFile(file);
    if(data.length>2*1024*1024||data[0]!==255||data[1]!==216)throw Error(failed);
    if(!entry)screen={width,height,url,documentId:identity};
    const condition=site==='dmp'&&status==='loading'&&stalled===true&&current.origin===new URL(home).origin?
     (current.pathname==='/'&&!current.hash?'dmpHomeSlow':'dmpReportSlow'):
     dashboard&&Object.hasOwn(dashboardProblems,status)?status:
     dashboard&&status==='ready'&&current.origin!==new URL(home).origin?'returnToReport':'';
    const missing=hint&&['loading','login'].includes(status)&&typeof dependency==='string'&&resourceHost.test(dependency);
    return {image:'data:image/jpeg;base64,'+data.toString('base64'),width,height,host:current.hostname,
     ...(entry?{}:{documentId:identity,loading:status==='loading',
      ...(dashboard&&status==='login'||shop&&challenge===true?{loginRequired:true}:{}),
      ...(missing?{resource:dependency}:{}),
      ...(condition?{problem:(missing?'检测到列表外资源 '+dependency+'。':'')+dashboardProblems[condition],condition}:{})})};
   });
  }
  // Remote takeover relays only the operator's own pointer events. No page
  // element, distance or motion is chosen by the driver. Pin the document
  // for the entire press, even while the live preview is changing.
  async function releasePointer(){
   if(!pressed)return;
   pressed=null;
   await request(['mouse','up'],null,3500);
  }
  async function pointer(phase,points){
   if(phase==='cancel')return releasePointer();
   const start=phase==='start';
   const anchor=start?screen:pressed;
   if(!anchor||!screen||start&&pressed||!['start','move','end'].includes(phase)||
      screen.url!==anchor.url||screen.documentId!==anchor.documentId||
      screen.width!==anchor.width||screen.height!==anchor.height||
      !Array.isArray(points)||!points.length||points.length>24)throw Error('拖动已中断，请重新查看页面。');
   const moves=points.map(({x,y})=>{
    if(!Number.isInteger(x)||!Number.isInteger(y)||x<0||x>=anchor.width||y<0||y>=anchor.height)throw Error('坐标无效。');
    return ['mouse','move',String(x),String(y)];
   });
   const current=await request(['eval','[performance.timeOrigin,innerWidth,innerHeight]'],null,3500);
   if(checkUrl(current.origin).href!==anchor.url||current.result[0]!==anchor.documentId||
      current.result[1]!==anchor.width||current.result[2]!==anchor.height)throw Error('网页已切换，拖动已中断。');
   if(start){
    moves.splice(1,0,['mouse','down']);
    pressed=anchor;
   }
   if(phase==='end')moves.push(['mouse','up']);
   await batch(moves,3500);
   if(phase==='end')pressed=null;
  }
  return {
   ...(shop?{pointer}:{}),
   async open(url,{interactive=false}={}){
    const u=checkUrl(url);
    if(report?!allowReport(url):!pages[site].slice(0,2).includes(u.hostname))throw Error('浏览器入口无效');
    if(shop)taskPage=url;
    await navigate(url,!!shop&&interactive);
   },
   login:()=>navigate(loginPage),landing:()=>navigate(taskPage||home),save,
   interactive(action){
    if(action==='taobao'&&(site==='sycm'||site==='dmp'))return navigate(independentLogin(signInTarget),true);
    if(action==='homepage'&&site==='dmp')return navigate(new URL('/',home).href,true);
    if(!['login','landing'].includes(action))throw Error('浏览器入口无效');
    return navigate(action==='login'?loginPage:taskPage||home,true);
   },
   blocked,
   // The read-only viewer cannot acquire keyboard or mouse focus. The CLI
   // checks both sides of the capture, including login overlays in the same
   // document. No viewer request can navigate or trigger a capture itself.
   preview:entry=>bookmark?null:capture(entry),
   frame:()=>capture(),
   async input(op){
    if(!screen)throw Error('请先刷新浏览器画面。');
    const commands=gesture(op,screen);
    const current=await command('eval','performance.timeOrigin');
    if(checkUrl(current.origin).href!==screen.url||current.result!==screen.documentId)throw Error('页面已切换，请刷新画面。');
    if(op.kind==='text'){
     // Third-party frames can load CDN assets but may not receive typed secrets.
     // Only inspect focus and origin. Never read form fields back into Node.
     const field=await command('eval',`(()=>{
      const el=document.activeElement;
      if(el?.matches('input,textarea,[contenteditable=true]'))return location.origin;
      if(el?.matches('iframe[src]'))return new URL(el.src).origin;
      return null;
     })()`);
     if(field.origin!==screen.url||!field.result)throw Error('请在当前画面选择输入框。');
     checkUrl(field.result);
    }
    await batch(commands);
   },
   // Only fixed, bundled readers call this. Never expose eval as an HTTP operation.
   async evaluate(expression){
    return (await command('eval','-b',Buffer.from(expression).toString('base64'))).result;
   },
   async scroll(direction){
    if(direction!=='down'&&direction!=='up')throw Error('滚动方向无效');
    await command('scroll',direction,'650');
   },
   async close({discard=false}={}){
    if(closed)return;
    try{
     await releasePointer().catch(()=>{});
     if(!discard)await save(false);
    }finally{
     const stopping=started&&command('close');
     closed=true;
     if(stopping)await stopping.catch(()=>{});
     if(persistent)privateDirs.delete(scope);
     else if(queue.length)queue.shift()();else active--;
    }
   }
  };
 };
}

// Run once on the blank probe, never on a page holding account data.
// A successful font lookup alone does not tell us whether the fallback can
// draw Han characters. Missing glyphs all rasterize as the same square.
export function browserHasChineseGlyphs(){
 const canvas=document.createElement('canvas');
 canvas.width=canvas.height=40;
 const context=canvas.getContext('2d',{willReadFrequently:true});
 if(!context)return false;
 context.font='28px "Microsoft YaHei", Arial, sans-serif';
 const shapes=new Set();
 for(const char of '登录验证天猫商品'){
  context.clearRect(0,0,40,40);
  context.fillText(char,1,31);
  const pixels=context.getImageData(0,0,40,40).data;
  let hash=0;
  for(let i=3;i<pixels.length;i+=4)hash=(Math.imul(hash,31)+pixels[i])|0;
  if(!hash||shapes.has(hash))return false;
  shapes.add(hash);
 }
 return true;
}

export async function startAgentBrowser(options={}){
 const openSession=agentSessions(options);
 const probe=await openSession('tmall');
 let chineseFonts=false;
 try{
  if(await probe.evaluate('1+1')!==2)throw Error();
  chineseFonts=await probe.evaluate('('+browserHasChineseGlyphs+')()').catch(()=>false)===true;
 }catch(error){
  if(error?.probeFailure)options.onFailure?.(error.probeFailure);
  return null;
 }finally{await probe.close();}
 console.log('agent-browser 已启动并通过空白页检查。'+(chineseFonts?'中文字体检查通过。':'中文显示检查失败，请检查 config/fonts 和系统中文字体。'));
 return {openSession,chineseFonts,supply:createAgent1688({openSession}),tmall:()=>createAgentTmall({openSession})};
}
