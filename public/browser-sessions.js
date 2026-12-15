import {createBrowserBookmarks} from './browser-bookmarks.js';
import {createReportComputer} from './report-computer.js';
import {reportIssues} from './report-extension.js';
import {createTaskBrowserPanel} from './task-browser.js';
// A manual view is scoped to this window and workspace. Frames, input and
// control tokens stay out of application state, drafts and task transcripts.
const reports={
 dmp:{name:'达摩盘',use:'热销新品与市场排行',scope:'优先看热销新品，核对上架天数、成交和榜单口径。',task:'从达摩盘读取花洒市场排行，做市场趋势分析'},
 sycm:{name:'生意参谋',use:'市场洞察与搜索需求',scope:'核对可见的市场排名、交易、价格带和搜索指标。',task:'从生意参谋读取花洒搜索词，做关键词需求分析'},
 bi:{name:'边界 BI',use:'竞店上新监控',scope:'对照竞店近期上新的款式、售价和商品链接。',task:'从边界 BI 读取花洒竞店报表，做市场竞争分析'}
};
const sites={
 '1688':{name:'1688',use:'搜索货源、读取报价与商品图'},
 tmall:{name:'天猫',use:'搜索商品、查看买家评价'},
 ...reports
};
const keys=['Enter','Tab','Backspace','Delete','Escape','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'];
const labels={empty:'未保存会话',saved:'会话已保存',busy:'正在执行',waiting:'等待接管',manual:'人工操作中'};
const builtin=id=>Object.hasOwn(sites,id);
const custom=id=>typeof id==='string'&&/^custom-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id);

export function createBrowserSessions({state,api,esc,currentWorkspace,refresh,toast,importBiReport}){
 const workspace=currentWorkspace();
 const workspaceName=()=>state.workspaces?.find(w=>w.id===workspace)?.name||(workspace==='default'?'我的工作空间':'当前工作空间');
 const active=()=>currentWorkspace()===workspace;
 let view=null,checking=null,checkAfter=0,clearing='',failed=false,booting=false;
 const records=new Map(),removed=new Map();
 const fontWarning=()=>state.agentBrowserStatus?.chineseFonts===false?
  '<p role="alert">浏览器中文显示检查未通过，部分文字可能显示为方块。请检查发布包中的 config/fonts 目录并重启工作台。</p>':'';
 const request=(action,fields={},timeout=20000)=>api('browser-sessions',{
  method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...fields}),
  keepalive:action==='cancel',signal:AbortSignal.timeout(timeout)
 });
 const bookmarks=createBrowserBookmarks({state,request,esc,open,toast,update,active});
 const canReport=()=>!!(state.agentBrowser||state.agentBrowserStatus?.reportExtension)&&!state.connectors?.previewOnly;
 const computer=createReportComputer({workspace,workspaceName,request,active,update,toast,canUse:canReport,serverReady:()=>!!state.agentBrowser});
 const canOpen=site=>state.agentBrowser||reports[site]&&canReport();
 const enabled=id=>!removed.has(id);
 const siteInfo=id=>!enabled(id)?null:builtin(id)?records.get(id)?.preset?records.get(id):sites[id]:custom(id)?bookmarks.get(id):null;
 const validId=id=>builtin(id)||custom(id);
 function startup(){
  const {status,message}=state.agentBrowserStatus||{};
  const preview=state.connectors?.previewOnly;
  const pending=status==='starting';
  const title=preview?'静态预览':pending?'正在启动工作台浏览器':status==='failed'?'工作台浏览器启动失败':
   status==='disabled'?'工作台浏览器已停用':'工作台浏览器未启动';
  const hint=preview?'请打开服务端工作台使用浏览器。':message||
   (status==='idle'?'首次启动会在服务器上安装所需组件，无需浏览器扩展。':'请在服务端运行 npm run start:muyaju 后刷新工作台。');
  const canStart=!preview&&['idle','failed','starting'].includes(status);
  const action=canStart?'<button type="button" class="primary" data-browser-boot '+(pending?'disabled':'')+'>'+
   (pending?'正在启动…':status==='failed'?'重试启动':'启动浏览器')+'</button>':'';
  if(!preview&&state.agentBrowserStatus?.reportExtension)return {
   title:title.replace('工作台浏览器','服务器浏览器'),action,
   hint:'三站报表可直接连接 Chrome 插件，无需启动服务器浏览器。'+(status==='idle'?'':hint)};
  return {title,hint,action};
 }
 function bootPanel(){
  const {title,hint,action}=startup();
  return '<div class="browser-boot"><div role="status"><strong>'+esc(title)+'</strong><p>'+esc(hint)+'</p></div>'+action+'</div>';
 }
 async function boot(el){
  if(!active()||state.agentBrowser||booting||!startup().action||state.agentBrowserStatus?.status==='starting')return;
  booting=true;el.disabled=true;
  try{
   const status=await request('boot');
   if(active())toast(status.message||'正在启动工作台浏览器。');
  }catch(error){
   if(active())toast(error.message);
  }finally{
   booting=false;el.disabled=false;
   if(active())void refresh();
  }
 }
 function reportLogin(site){
  if(!canReport())return '';
  const row=records.get(site),name=esc(siteInfo(site)?.name||reports[site].name);
  if(failed||['waiting','manual','busy'].includes(row?.state))
   return '<a class="text-button" href="#ai-config/connectors" data-report-login="'+site+'">'+(failed?'查看状态':labels[row.state])+' →</a>';
  const label=computer.extension(site)?computer.granted(site)?'打开报表':'授权插件':!state.agentBrowser?'连接插件':row?.state==='saved'?'重新登录':'登录';
  return '<button type="button" class="text-button" data-browser-start="'+site+'" data-report-login="'+site+'" aria-label="'+label+name+'">'+label+'</button>';
 }
 function presetRows(){
  const model=(state.agentBrowser||Object.keys(reports).some(computer.extension))&&state.flows?.modelReady;
  const rows=Object.keys(reports).filter(enabled).map(site=>{
   const {name,use,task}=reports[site],item=records.get(site);
   const check=computer.checked(site);
   const prompt=model?task:'用浏览器读取'+name+(site==='bi'?' 报表':'报表');
   return '<div class="browser-report-row" data-browser-catalog-item="'+site+'"><div><strong>'+esc(item?.name||name)+'</strong><small>'+esc(item?.modified?((name!==item.name?name+' · ':'')+(item.description||use)):use)+'</small>'+
    (item?.endpoint?'<span class="site-url" dir="ltr">'+esc(item.endpoint)+'</span>':'')+
    (check?'<small class="report-verified" data-report-checked>已核对'+esc(check.section)+' · '+esc(check.time)+'</small>':'')+'</div>'+
    '<div class="bookmark-actions">'+reportLogin(site)+bookmarks.management(site)+
    (state.agentBrowser||computer.extension(site)?'<button type="button" class="secondary" data-seed="'+esc(prompt)+'" aria-label="'+name+(model?'分析':'读取报表')+'">'+
    (model?'发起分析':'读取报表')+'</button>':'')+'</div></div>';
  }).join('');
  const shops=['tmall','1688'].filter(site=>enabled(site)&&records.get(site)?.preset).map(site=>{
   const row=records.get(site);
   return '<div class="browser-report-row" data-browser-catalog-item="'+site+'"><div><strong>'+esc(row.name)+'</strong><small>'+esc(row.description)+'</small><span class="site-url" dir="ltr">'+esc(row.endpoint)+'</span></div>'+
    '<div class="bookmark-actions">'+bookmarks.management(site)+'</div></div>';
  }).join('');
  return (rows?'<section data-site-group><h3>预设报表</h3><div class="browser-report-tools">'+rows+(model&&Object.keys(reports).every(enabled)?
   '<button type="button" class="text-button" data-site-joint data-seed="结合达摩盘、生意参谋和边界 BI，分析花洒市场趋势、关键词需求和市场竞争">三站联合分析 →</button>':'')+'</div></section>':'')+
   (shops?'<section data-site-group><h3>商品与评价入口</h3>'+shops+'</section>':'');
 }
 function reportTools(){
  if(!bookmarks.available())return '';
  return fontWarning()+computer.panel()+bookmarks.panel()+'<div data-preset-catalog>'+presetRows()+'</div>';
 }
 function cardGroups(){
  function group(title,hint,keys){
   const items=keys.filter(enabled).map(card).join('');
   return items?'<section data-site-group><div class="browser-section-label"><h3>'+title+'</h3><p>'+hint+'</p></div><div class="browser-card-group">'+items+'</div></section>':'';
  }
  return group('分析网站授权','总控按任务安排取数。可在此分别登录并保存会话，授权本空间读取可见报表。',Object.keys(reports))+
   group('商品与评价','公开页面可直接访问，遇到验证时可在任务中接管浏览器。',['1688','tmall']);
 }
 function cards(){
  return '<section class="browser-sessions-list" aria-label="工作台浏览器">'+
   (state.agentBrowser?fontWarning():bootPanel())+computer.panel()+bookmarks.panel()+
   '<div data-browser-card-groups>'+cardGroups()+'</div></section>';
 }
 function button(site,g,n){
  if(!validId(site)||!canOpen(site)||!g||!n)return '';
  if(!enabled(site))return '<a href="#ai-config/connectors">网站已删除，去恢复入口 →</a>';
  return '<button type="button" class="primary" data-browser-start="'+site+'" data-browser-goal="'+esc(g.id)+'" data-browser-node="'+esc(n.id)+'" data-browser-version="'+esc(String(g.version))+'" data-browser-run="'+esc(n.runId||'')+'">接管浏览器</button>';
 }
 function card(site){
  if(!builtin(site))return '';
  const row=records.get(site),name=esc(row?.name||sites[site].name),use=row?.description||sites[site].use;
  const enabled=canOpen(site)&&active(),waiting=row?.state==='waiting',plugin=computer.extension(site);
  const saved=row?.savedAt&&Number.isFinite(Date.parse(row.savedAt));
  const stamp=saved?new Date(row.savedAt).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}):'';
  const status=!enabled?'未启动':failed?'状态暂不可用':plugin&&row?.state==='saved'?'插件已授权':labels[row?.state]||'正在检测';
  const hint=!enabled?use:
   failed?'连接暂时中断，正在重试。':
   waiting?'请在原页面完成登录或验证，再继续任务。':
   row?.state==='manual'?'请在已打开的接管窗口中操作。':
   row?.state==='busy'?'当前空间有任务正在使用此浏览器。':
   plugin?'在当前 Chrome 登录。授权后只读取已配置报表的可见字段。':
   row?.state==='saved'?'上次保存 '+stamp+'。登录是否有效以网站返回为准。':
   (reports[site]?.scope||use+'。登录后，后续任务可复用本空间的会话。');
  const unavailable=clearing===site||row?.state==='busy'||row?.state==='manual';
  const target=waiting&&state.goals?.find(g=>g.id===row.goalId&&(!row.version||g.version===row.version));
  const node=target?.flow?.nodes.find(n=>row.nodeId?n.id===row.nodeId:
   n.status==='needs_input'&&n.capability===(site==='1688'?'sourcing.1688':'browser.investigate'));
  const start=target&&node?button(site,target,node):
   '<button type="button" class="secondary" data-browser-start="'+site+'" '+(unavailable?'disabled':'')+'>'+
   (waiting?'接管浏览器':plugin?computer.granted(site)?'打开报表':'授权插件':!state.agentBrowser?'连接插件':row?.state==='saved'?'重新登录':'打开登录页')+'</button>';
  const clear=saved||row?.state==='saved'?'<button type="button" class="text-button" data-browser-clear="'+site+'" '+(unavailable?'disabled':'')+'>'+(clearing===site?'正在清除':plugin?'撤销网站授权':'清除会话')+'</button>':'';
  const alias=!enabled?'':site==='1688'?'data-search-connection':site==='tmall'?'data-tmall-card="list"':'';
  return '<div class="workspace-search compact browser-session-card" data-browser-card="'+site+'" data-browser-catalog-item="'+site+'" '+alias+'><div><h3>'+name+
   '<span class="badge '+(enabled&&!failed&&row?.state==='saved'?'green':waiting?'needs-attention':'')+'">'+esc(status)+'</span>'+
   (plugin?'<small>Chrome 插件</small>':state.agentBrowser?'<small>agent-browser 已启动</small>':'')+'</h3>'+(row?.endpoint?'<span class="site-url" dir="ltr">'+esc(row.endpoint)+'</span>':'')+'<p>'+esc(hint)+'</p></div>'+
   (bookmarks.available()?'<div class="action-buttons">'+bookmarks.management(site)+clear+(enabled?start:'')+'</div>':'')+'</div>';
 }
 function paint(){
  if(!active())return;
  bookmarks.paint([...records.values()],failed,clearing,[...removed.values()]);
  for(const el of document.querySelectorAll('[data-preset-catalog]'))el.innerHTML=presetRows();
  for(const el of document.querySelectorAll('[data-browser-card-groups]'))el.innerHTML=cardGroups();
  for(const el of document.querySelectorAll('[data-browser-start]'))el.hidden=!enabled(el.dataset.browserStart);
  for(const el of document.querySelectorAll('[data-market-shortcut]'))el.hidden=!enabled(el.dataset.marketShortcut);
  bookmarks.filter();
 }
 const taskBrowser=createTaskBrowserPanel({state,request,esc,active,button,startup,enabled,manual:()=>!!view,
  extension:computer.extension});
 const queryPage=()=>document.querySelector('[data-browser-bookmarks]');
 async function tick(){
  taskBrowser.tick();
  void computer.restore();
  if(active()&&state.agentBrowser&&queryPage())bookmarks.filter();
  if(!active()||!state.agentBrowser){if(view&&(!active()||!view.plugin))close(view);if(!bookmarks.available())return;}
  if(checking||view||clearing||Date.now()<checkAfter||document.hidden)return;
  if(!document.querySelector('[data-browser-card],[data-report-login],[data-browser-bookmarks],[data-browser-start],[data-task-browser]'))return;
  return checkSites();
 }
 async function checkSites(){
  if(checking)return checking;
  checking=readSites();
  try{await checking;}finally{checking=null;}
 }
 async function readSites(){
  const before=JSON.stringify([failed,...records,...removed]);
  try{
   const result=await request('status',{},10000);
   if(!active())return;
   computer.status(result.reportExecution);
   records.clear();removed.clear();
   for(const row of result.removedSites||[])if(builtin(row.site))removed.set(row.site,row);
   for(const row of result.sites)if(builtin(row.site)||row.custom&&custom(row.site))records.set(row.site,row);
   failed=false;
  }catch{failed=true;}
  finally{
   checkAfter=Date.now()+5000;
   if(before!==JSON.stringify([failed,...records,...removed]))paint();
  }
 }
 function update(){
  checkAfter=0;
  void tick();
  void refresh();
 }
 async function clear(site){
  const name=siteInfo(site)?.name;
  const plugin=computer.extension(site);
  if(!name||clearing||view||!active()||!confirm(plugin?'撤销本空间对'+name+'的报表授权？Chrome 中的登录状态保留。':
   '清除本空间保存的'+name+'浏览器会话？下次访问受限页面时需重新登录。'))return;
  clearing=site;paint();
  try{
   await request('clear',{site,configRevision:siteInfo(site)?.configRevision||1});
   if(active())toast(plugin?'已撤销本空间对'+name+'的报表授权。':'已清除本空间的'+name+'会话。');
  }catch(err){if(active())toast(err.message);}
  finally{clearing='';if(active()){paint();update();}}
 }

 function live(v){return active()&&view===v;}
 function session(v,action,extra={}){
  if(!live(v)||!v.sessionId)throw Error('接管窗口已关闭。');
  if(v.local)return computer.manual(v,action,extra);
  return request(action,{site:v.site,sessionId:v.sessionId,...extra},action==='frame'?20000:60000);
 }
 function cancel(v){
  if(!v.sessionId)return;
  if(v.local)void computer.manual(v,'cancel',{}).catch(()=>{});
  const fields={site:v.site,sessionId:v.sessionId};
  v.sessionId=null;
  if(active())return request('cancel',fields).catch(()=>{});
  // The workspace switcher sets the new workspace ID before unloading the
  // current document. A late cancellation still belongs to the original one.
  else void fetch('/api/browser-sessions',{method:'POST',credentials:'same-origin',keepalive:true,
   headers:{'Content-Type':'application/json','X-Workspace-ID':workspace},body:JSON.stringify({action:'cancel',...fields})}).catch(()=>{});
 }
 function clearFrame(v){
  v.image.removeAttribute('src');v.image.hidden=true;v.frame=null;
  v.text.value='';v.pointer=null;v.pendingScroll=null;v.host.textContent='';
  v.progress.textContent='';v.loadingSince=null;v.problem='';v.resource='';v.loginRequired=false;v.region=false;v.dmpPage='';
 }
 function close(v,finished=false){
  if(view!==v)return;
  view=null;
  clearTimeout(v.timer);clearInterval(v.clock);clearTimeout(v.follow);clearTimeout(v.phaseTimer);
  if(!v.plugin)clearFrame(v);
  v.dialog.close();v.dialog.remove();
  const released=!finished&&!v.finishing?cancel(v):null;
  checkAfter=0;
  taskBrowser.tick();
  if(active()&&state.agentBrowser&&queryPage())bookmarks.filter();
  return released;
 }
 function controls(v){
  const blocked=v.acting||!v.sessionId||!!v.receipt;
  for(const el of v.dialog.querySelectorAll('[data-browser-control]'))el.disabled=blocked||!v.frame;
  v.finish.disabled=v.receipt?v.acting:blocked||!v.frame||v.loadingSince!==null||!!v.problem||!!v.loginRequired||!!v.text.value;
  v.login.disabled=v.landing.disabled=blocked;
  if(v.taobao)v.taobao.disabled=blocked;
  if(v.homepage)v.homepage.disabled=blocked;
  v.stop.disabled=v.finishing;
  v.reload.disabled=blocked;
  v.image.setAttribute('aria-busy',String(v.acting));
 }
 function progress(v){
  const waiting=v.loadingSince!==null&&performance.now()-v.loadingSince>=8000;
  const missing=v.resource&&(waiting||v.loginRequired)?'检测到未放行的资源域名 '+v.resource+'。':'';
  const message=v.problem||missing+(waiting?(['dmp','sycm'].includes(v.site)&&v.host.textContent==='login.taobao.com'?
   '若已扫码，可点「返回网站」。未显示二维码可重开登录页。':v.taobao?'报表还在加载。可点「淘宝独立登录」后返回网站。':'若仍在转圈，请点「前往登录页」。'):
   v.loadingSince!==null?'页面加载中…':v.loginRequired?'等待登录或验证，完成后请返回网站。':'');
  const portal=v.dmpPage==='dmpPortal';
  (v.taobao||v.login).classList.toggle('login-alternative',!portal&&!v.region&&!!(waiting||v.problem));
  v.landing.classList.toggle('login-alternative',portal);
  v.progress.classList.toggle('login-warning',!!(waiting||v.problem));
  if(v.switchLocal){
   v.switchLocal.hidden=!(waiting||v.problem);
   v.switchLocal.classList.toggle('primary',!!v.region);
   v.switchLocal.classList.toggle('text-button',!v.region);
  }
  if(v.direct)v.direct.hidden=!v.region;
  if(v.compare){
   const home=v.dmpPage==='dmpHomeSlow';
   v.compare.hidden=!(waiting||v.problem);
   v.compare.href=home?new URL('/',v.reportUrl).href:v.reportUrl;
   v.compare.textContent=home?'在普通浏览器核对首页 ↗':'在普通浏览器核对报表 ↗';
  }
  if(message!==v.progress.textContent)v.progress.textContent=message;
 }
 function schedule(v,delay){
  if(!live(v))return;
  clearTimeout(v.timer);
  if(document.hidden||v.acting||v.pointer||!v.sessionId||v.receipt)return;
  // Capture quickly after a command or redirect, then back off on idle QR
  // screens. An unchanged response keeps the decoded image in place.
  const wait=v.problem?1600:v.failures?Math.min(3000,400*v.failures):
   performance.now()<v.activeUntil?120:v.unchanged>=5?1100:v.unchanged>=2?600:320;
  v.timer=setTimeout(()=>loadFrame(v),delay??wait);
 }
 function showFrame(v,frame){
  if(!frame||!live(v)||document.hidden)return;
  const loading=frame.loading===true;
  if(loading)v.loadingSince??=performance.now();
  else v.loadingSince=null;
  if(frame.unchanged&&v.frame?.id&&frame.frameId===v.frame.id){
   v.unchanged++;
  }else if((loading||frame.problem)&&!frame.image){
   // Never keep controls pointed at the previous page during a navigation.
   if(v.frame){
    clearFrame(v);if(loading)v.loadingSince=performance.now();
   }
   v.placeholder.hidden=false;
   v.placeholder.textContent=frame.problem?'暂时未收到画面。可重开登录页或返回网站。':'正在等待网站返回画面…';
   v.unchanged++;
  }else{
   if(!/^data:image\/(png|jpeg);base64,[a-zA-Z0-9+/]+=*$/.test(frame.image)||
      !Number.isInteger(frame.width)||!Number.isInteger(frame.height)||frame.width<1||frame.height<1||
      typeof frame.host!=='string'||!frame.host)throw Error();
   if(v.host.textContent!==frame.host){
    v.text.value='';v.pendingScroll=null;
    v.activeUntil=performance.now()+1800;
    v.host.textContent=frame.host;
   }
   v.frame={width:frame.width,height:frame.height,id:frame.frameId};
   v.image.src=frame.image;
   v.image.hidden=false;v.placeholder.hidden=true;
   v.unchanged=0;
  }
  v.problem=typeof frame.problem==='string'?frame.problem.slice(0,120):'';
  if(v.site==='dmp')v.dmpPage=frame.condition;
  v.region=v.site==='bi'&&frame.condition==='region';
  if(v.region)v.problem=v.local?
   '本机访问仍受限。若在中国大陆使用 Clash，请将 DOMAIN-SUFFIX,ecbis.cn,DIRECT 放在规则顶部，重载后点「返回网站」。':
   '服务器访问受限。请改用能访问报表的电脑，或直接在新标签页打开并导出报表。';
  v.resource=typeof frame.resource==='string'?frame.resource.slice(0,88):'';
  v.loginRequired=frame.loginRequired===true;
  v.failures=0;
  progress(v);
 }
 async function loadFrame(v,force=false){
  if(!live(v)||!v.sessionId||v.reading||v.acting||v.pointer||document.hidden)return;
  const previous=v.frame;
  const read=v.reading=session(v,'frame',force?{}:{previousFrameId:previous?.id});
  try{
   const frame=await read;
   if(v.reading!==read||v.frame!==previous||!live(v)||v.acting||v.pointer||document.hidden)return;
   showFrame(v,frame);
  }catch{
   if(v.reading!==read||v.frame!==previous||!live(v)||v.acting||v.pointer||document.hidden)return;
   clearFrame(v);v.failures++;
   v.placeholder.hidden=false;
   v.placeholder.textContent=v.failures>=3?'暂时无法读取，请点「刷新画面」或重新打开登录页。':'画面暂时无法读取，正在重试…';
  }finally{
   if(v.reading===read){
    v.reading=null;
    if(live(v)){
     controls(v);
     if(v.failures<3)schedule(v,previous&&!v.frame&&!v.failures?0:undefined);
    }
   }
  }
 }
 async function perform(v,action,input){
  if(!live(v)||v.acting||!v.sessionId||document.hidden||v.receipt&&action!=='finish')return;
  clearTimeout(v.timer);
  v.acting=true;v.finishing=action==='finish';v.error.hidden=true;
  const frameId=v.frame?.id;
  v.inputKind=input?.kind;v.pointer=null;
  if(action==='login'||action==='landing'||action==='taobao'||action==='homepage'){
   clearFrame(v);v.placeholder.hidden=false;v.placeholder.textContent='正在切换页面…';
   v.loadingSince=performance.now();
  }
  if(v.finishing)v.finish.textContent='正在保存…';
  controls(v);
  let response;
  try{
   // Fast sessions serialize commands behind a server-side capture. Do
   // not wait for the previous JPEG to cross the network in either order.
   const read=v.reading;
   v.reading=null;
   if(!v.fastFrames&&read)await read.catch(()=>{});
   if(!live(v)||document.hidden)return;
   const extra=input?{input,frameId,previousFrameId:frameId}:{};
   if(!v.finishing)extra.includeFrame=true;
   response=await session(v,action,extra);
   if(!live(v))return;
   if(action==='finish'){
    close(v,true);
    toast(response.message||(response.resumed?'已交还浏览器，原任务继续执行。':'已保存会话，请以网站实际返回为准。'));
    update();
   }else showFrame(v,response.frame);
  }catch(err){
   if(!live(v))return;
   v.pendingScroll=null;
   v.error.hidden=false;
   if(action==='input'){
    clearFrame(v);v.placeholder.hidden=false;v.placeholder.textContent='正在重新读取网页…';
    v.error.textContent='操作未确认，请核对页面后再试。';
   }else v.error.textContent=err.message||'操作未完成，请重试。';
  }finally{
   v.acting=false;v.finishing=false;
   if(live(v)){
    v.finish.textContent=v.receipt?'重试确认':v.finishLabel;
    controls(v);
    v.activeUntil=performance.now()+1800;
    const scroll=v.pendingScroll;
    v.pendingScroll=null;
    if(scroll?.dy&&v.frame)void perform(v,'input',scroll);
    else schedule(v,response?.frame?undefined:0);
   }
  }
 }

 function wireControls(v){
  const img=v.image;
  const send=input=>{if(v.frame&&!v.acting)void perform(v,'input',input);};
  function point(event){
   const bounds=img.getBoundingClientRect();
   const pixel=(value,length,extent)=>Math.max(0,Math.min(extent-1,Math.floor(value/length*extent)));
   return {x:pixel(event.clientX-bounds.left,bounds.width,v.frame.width),y:pixel(event.clientY-bounds.top,bounds.height,v.frame.height)};
  }
  img.onpointerdown=e=>{
   if(!v.frame||v.acting||!e.isPrimary||e.button!==0)return;
   img.focus({preventScroll:true});
   img.setPointerCapture(e.pointerId);
   v.pointer={id:e.pointerId,point:point(e),x:e.clientX,y:e.clientY};
   clearTimeout(v.timer);
  };
  img.onpointerup=e=>{
   const p=v.pointer;
   if(!v.frame||!p||p.id!==e.pointerId)return;
   v.pointer=null;
   const end=point(e);
   send(Math.hypot(e.clientX-p.x,e.clientY-p.y)>4?
    {kind:'drag',...p.point,toX:end.x,toY:end.y}:{kind:'click',...end});
  };
  img.onlostpointercapture=img.onpointercancel=()=>{v.pointer=null;schedule(v);};
  img.addEventListener('wheel',e=>{
   if(!v.frame||e.ctrlKey||!e.deltaY)return;
   e.preventDefault();
   const dy=Math.sign(e.deltaY)*Math.max(80,Math.min(700,Math.round(Math.abs(e.deltaY)*(e.deltaMode?35:1))));
   const scroll={kind:'scroll',...point(e),dy};
   if(v.acting&&v.inputKind==='scroll'){
    scroll.dy=Math.max(-1200,Math.min(1200,dy+(v.pendingScroll?.dy||0)));
    v.pendingScroll=scroll;
   }else send(scroll);
  },{passive:false});
  img.onkeydown=e=>{
   if(e.ctrlKey||e.altKey||e.metaKey||!keys.includes(e.key)||e.key==='Tab'||e.key==='Escape')return;
   e.preventDefault();send({kind:'key',key:e.key});
  };
  v.dialog.querySelectorAll('[data-remote-key]').forEach(el=>el.onclick=()=>send({kind:'key',key:el.dataset.remoteKey}));
  const submit=()=>{
   const text=v.text.value;v.text.value='';
   if(text)send({kind:'text',text});
   controls(v);
  };
  v.text.oninput=()=>controls(v);
  v.text.onkeydown=e=>{
   if(e.key==='Enter'&&!e.isComposing){e.preventDefault();submit();}
  };
  v.dialog.querySelector('[data-browser-send]').onclick=submit;
  v.dialog.querySelector('[data-browser-zoom]').onclick=e=>{
   const zoom=v.dialog.classList.toggle('zoom-in');
   e.currentTarget.textContent=zoom?'适应窗口':'放大画面';
  };
  v.login.onclick=()=>perform(v,'login');
  if(v.taobao)v.taobao.onclick=()=>perform(v,'taobao');
  if(v.homepage)v.homepage.onclick=()=>perform(v,'homepage');
  v.landing.onclick=()=>perform(v,'landing');
  v.reload.onclick=()=>{clearTimeout(v.timer);v.failures=0;void loadFrame(v,true);};
  v.finish.onclick=()=>perform(v,'finish');
  v.stop.onclick=()=>close(v);
  v.dialog.oncancel=e=>{e.preventDefault();if(!v.finishing)close(v);};
 }
 function biAccess(info){
  try{
   const url=new URL(info.endpoint);
   if(url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&!url.search&&
      /(^|\.)ecbis\.cn$/.test(url.hostname))return {url,importFile:importBiReport};
  }catch{}
 }
 // Compare the workspace's vetted report address in a regular tab. Never
 // copy the active browser URL, which can contain SSO or tracking tokens.
 function dmpReport(info){
  try{
   const url=new URL(info.endpoint);
   if(['https://dmp.taobao.com','https://dmp.alimama.com'].includes(url.origin)&&
      url.protocol==='https:'&&!url.username&&!url.password&&!/[?&=]/.test(url.href))return url.href;
  }catch{}
 }
 // Chrome handles SSO in an ordinary tab. There is no remote frame, text
 // relay or screenshot timer while the operator is using the extension.
 async function openPlugin(site,g,n,info){
  const dialog=document.createElement('dialog');
  dialog.className='report-extension-dialog';
  dialog.setAttribute('aria-labelledby','report-tab-title');
  dialog.innerHTML=`<h2 id="report-tab-title"></h2><p role="status" data-tab-intro></p><p class="site-url" dir="ltr"></p>
   <p data-tab-note>请在同一 Chrome 窗口核对店铺、筛选条件和表格。</p>
   <p data-tab-update hidden>当前插件需手动进入报表。<a href="/cloud-browser.zip" download="chrome-connector-1.12.0.zip">下载支持自动导航的插件 ↓</a></p>
   <p role="alert" hidden></p><footer>
   <button type="button" class="text-button" data-browser-cancel>取消</button>
   <button type="button" class="secondary" data-extension-open disabled>打开报表</button>
   <button type="button" class="primary" data-extension-finish disabled></button></footer>`;
  const find=s=>dialog.querySelector(s);
  const v=view={dialog,site,plugin:true,error:find('[role=alert]')};
  const verify=find('[data-extension-finish]'),again=find('[data-extension-open]'),stop=find('[data-browser-cancel]');
  const label=g?'核对并继续任务':'核对报表';
  find('h2').textContent=info.name+' · Chrome 插件';
  find('.site-url').textContent=info.endpoint;
  const intro=find('[data-tab-intro]');
  intro.textContent='正在打开报表标签页…';
  verify.textContent=label;
  dialog.oncancel=e=>{e.preventDefault();if(!v.finishing)close(v);};
  stop.onclick=()=>close(v);
  const phases={
   opening:'正在检查达摩盘页面…',enter:'正在进入当前店铺的后台…',
   menu:'正在展开市场菜单…',rank:'正在打开市场排行…',
   route:'正在转到已授权的市场排行地址…',table:'正在核对榜单和可见数据…'
  };
  async function progress(run){
   if(!live(v)||!v.acting||v.finishing||run!==v.run)return;
   const {phase}=await session(v,'progress').catch(()=>({}));
   if(!live(v)||!v.acting||v.finishing||run!==v.run)return;
   if(phases[phase])intro.textContent=phases[phase];
   v.phaseTimer=setTimeout(()=>progress(run),850);
  }
  async function submit(action){
   if(!live(v)||v.acting)return;
   clearTimeout(v.follow);
   const automatic=v.local.automatic,run=v.run=(v.run||0)+1;
   v.acting=true;v.error.hidden=true;
   verify.disabled=again.disabled=true;
   try{
    if(action==='open'){
     await session(v,'landing');
     if(!live(v)||!automatic)return;
    }
    let receipt,section;
    if(automatic){
     intro.textContent=phases.opening;
     verify.textContent='正在核对…';
     v.phaseTimer=setTimeout(()=>progress(run),350);
     const result=await session(v,'auto');
     if(!live(v))return;
     if(!result.receipt){
      if(result.condition==='login'){
       intro.textContent='请在达摩盘标签页完成登录或验证，完成后插件会自动继续。';
       v.follow=setTimeout(()=>submit('auto'),2500);
       return;
      }
      throw Error(reportIssues[result.condition]||reportIssues.unavailable);
     }
     receipt=result.receipt;section=result.section;
     intro.textContent=g?'已读到报表，正在继续原任务…':'已读到报表，正在确认…';
    }
    v.finishing=true;stop.disabled=true;
    verify.textContent='正在核对…';
    const answer=await session(v,'finish',{receipt,section});
    if(!live(v))return;
    close(v,true);
    if(automatic)paint();
    toast(answer.message||'已核对报表。');update();
   }catch(err){
    if(!live(v))return;
    intro.textContent='报表尚未核对，请检查 Chrome 中的页面。';
    v.error.textContent=err.message;v.error.hidden=false;
   }finally{
    clearTimeout(v.phaseTimer);
    v.acting=false;v.finishing=false;stop.disabled=verify.disabled=again.disabled=false;verify.textContent=label;
   }
  }
  verify.onclick=()=>submit('check');
  again.onclick=()=>submit('open');
  document.body.append(dialog);dialog.showModal();
  try{
   const task=g&&n?{goalId:g.id,nodeId:n.id,version:g.version,...(n.runId?{runId:n.runId}:{})}:{};
   const lease=await computer.start(v,task);
   v.sessionId=lease.sessionId;
   if(!live(v)){cancel(v);return;}
   v.timer=setTimeout(()=>{if(live(v)&&!v.finishing){close(v);toast('核对时间已到，请重新打开报表。');}},lease.ttlMs||300000);
   if(v.local.automatic){
    const board=lease.reportSelector==='首页'?'市场排行':lease.reportSelector&&lease.reportSelector!=='默认报表'?lease.reportSelector:'热销新品优先';
    find('[data-tab-note]').textContent='目标为'+board+'。使用当前店铺、类目和时间范围。'+
     (g?'读到可核对的表格后自动继续原任务。':'本次只核对报表。需要分析时请发起任务。');
    return submit('auto');
   }
   find('[data-tab-update]').hidden=site!=='dmp'||!lease.reportSelector||!!v.local.peer.dmpNavigation;
   intro.textContent='已打开报表。请在原网站完成登录，表格显示后回到这里核对。';
   verify.disabled=again.disabled=false;
  }catch(err){
   if(!live(v))return;
   find('[data-tab-intro]').textContent='未能打开报表。';
   v.error.textContent=err.message;v.error.hidden=false;
  }
 }
 async function open(site,g,n,entry='login',server=false){
  if(!validId(site)||!active()||view||clearing||!canOpen(site))return;
  // A direct task link can be opened before the workspace site list arrives.
  if(site==='bi'||!siteInfo(site)||reports[site]&&state.agentBrowserStatus?.siteManagement&&!computer.available())await checkSites();
  if(reports[site])await computer.restore();
  if(!active()||view||clearing||!canOpen(site))return;
  const info=siteInfo(site);
  if(!info){toast(failed?'网站列表暂时无法读取，请重试。':'该网站已移除，请检查常用网站。');return;}
  const usePlugin=()=>computer.connectPlugin(site,()=>void open(site,g,n,entry));
  if(reports[site]&&(computer.extension(site)||!state.agentBrowser)){
   if(!computer.granted(site))return usePlugin();
   return openPlugin(site,g,n,info);
  }
  const local=computer.uses(site);
  const bi=site==='bi'&&biAccess(info);
  const reportUrl=site==='dmp'&&dmpReport(info);
  if(site==='bi'&&(failed||!bi||!computer.available())){
   toast('无法核对边界 BI 的入口和执行位置，请刷新工作台后重试。');return;
  }
  const connect=()=>computer.prompt(()=>void open(site,g,n,entry),{
   bi,server:bi&&!local&&computer.hosted()&&!server?()=>void open(site,g,n,entry,true):null
  });
  if(local&&!computer.connected()||bi&&!local&&computer.hosted()&&!server){connect();return;}
  const dialog=document.createElement('dialog');
  dialog.id='browser-session-dialog';dialog.setAttribute('aria-labelledby','browser-session-title');
  const name=esc(info.name);
  const ali=site==='dmp'||site==='sycm';
  const taobao=ali&&(!info.loginUrl||info.loginUrl==='https://login.taobao.com/member/login.jhtml');
  const loginHint=taobao?'请核对淘宝登录域名 login.taobao.com，扫码后等页面返回'+name+'再保存。':
   info.custom?'请先核对网站域名。登录后如未自动跳转，请点「返回网站」，回到'+name+'再保存。':
   '请先核对网站域名。可扫码登录，也可直接在画面上点击、拖动或滚动。'+(reports[site]?'登录后请等页面回到'+name+'再保存。':'');
  dialog.innerHTML=`<header><div><h2 id="browser-session-title">${name} · ${g?'接管浏览器':entry==='landing'?'网站浏览':'独立登录'}${local?' · 本机':bi?' · 服务器':''}${bi?' · '+esc(workspaceName()):''}</h2>
   <p>${local&&computer.headed()?'可在弹出的本机浏览器或下方画面登录。回到报表后在此保存。':loginHint}</p>${local?'':fontWarning()}</div>
   <span data-browser-time></span></header>
   <div class="session-tools"><div><strong data-browser-host dir="ltr"></strong><span data-browser-progress aria-live="polite"></span></div>
    <button type="button" class="text-button" data-browser-login>前往登录页</button>
    ${ali&&!taobao?'<button type="button" class="text-button" data-browser-taobao>淘宝独立登录</button>':''}
    ${site==='dmp'?'<button type="button" class="text-button" data-browser-homepage>达摩盘首页</button>':''}
    <button type="button" class="text-button" data-browser-landing>返回网站</button>
    <button type="button" class="text-button" data-browser-zoom data-browser-control>放大画面</button>
    <button type="button" class="text-button" data-browser-reload>刷新画面</button></div>
   <div class="session-screen"><p role="status">正在打开${name}，请稍候…</p>
    <img data-browser-frame hidden draggable="false" tabindex="0" alt="${name}远程浏览器画面，可点击和拖动"></div>
   <div class="session-keyboard">
    <input type="password" maxlength="128" data-browser-control data-browser-text autocomplete="off" autocorrect="off" spellcheck="false" data-1p-ignore data-lpignore="true" aria-label="向已选中的远程输入框发送文字" placeholder="先点画面中的输入框，再在此输入">
    <button type="button" class="secondary" data-browser-control data-browser-send>发送到网页</button>
    <div>${[['Tab','下一项'],['Backspace','退格'],['Enter','回车']].map(([key,label])=>'<button type="button" class="secondary" data-browser-control data-remote-key="'+key+'">'+label+'</button>').join('')}</div>
   </div>
   <p class="session-error" role="alert" hidden></p>
   <footer><p>${local?'本机助手直接处理输入和登录画面。保存后，本空间可读取授权报表字段与来源。':'请仅在可信环境登录。Codespaces 端口应保持私有。输入经服务转发，保存即授权本空间任务使用此会话读取网页。'}</p>
    ${bi?'<a href="'+esc(bi.url.href)+'" target="_blank" rel="noopener noreferrer" data-bi-check hidden>本机新标签页打开 ↗</a>':''}
    ${reportUrl?'<a target="_blank" rel="noopener noreferrer" data-dmp-check hidden></a>':''}
    ${reports[site]&&computer.available()?'<button type="button" class="text-button" data-switch-extension>改用 Chrome 插件</button>':''}
    ${!local&&reports[site]&&computer.available()?'<button type="button" class="text-button" hidden data-switch-local>改用本机</button>':''}
    <button type="button" class="text-button" data-browser-cancel>取消</button>
    <button type="button" class="primary" data-browser-finish>${g?'保存并继续任务':'保存会话'}</button></footer>`;
  const find=sel=>dialog.querySelector(sel);
  const v=view={dialog,site,image:find('img'),placeholder:find('[role=status]'),host:find('[data-browser-host]'),
   error:find('[role=alert]'),time:find('[data-browser-time]'),text:find('input'),stop:find('[data-browser-cancel]'),
   finish:find('[data-browser-finish]'),reload:find('[data-browser-reload]'),login:find('[data-browser-login]'),taobao:find('[data-browser-taobao]'),landing:find('[data-browser-landing]'),
   progress:find('[data-browser-progress]'),loadingSince:performance.now(),unchanged:0,failures:0,acting:false,finishing:false};
  v.finishLabel=v.finish.textContent;
  v.homepage=find('[data-browser-homepage]');
  v.compare=find('[data-dmp-check]');v.reportUrl=reportUrl;
  v.direct=find('[data-bi-check]');
  const switchPlugin=find('[data-switch-extension]');
  if(switchPlugin)switchPlugin.onclick=async()=>{
   if(v.acting||v.finishing)return;
   await close(v);
   if(active()&&!view)usePlugin();
  };
  v.switchLocal=find('[data-switch-local]');
  if(v.switchLocal)v.switchLocal.onclick=async()=>{
   if(v.acting||v.finishing)return;
   await close(v);
   if(active()&&!view)connect();
  };
  taskBrowser.tick();
  if(active()&&state.agentBrowser&&queryPage())bookmarks.filter();
  wireControls(v);controls(v);
  document.body.append(dialog);dialog.showModal();
  try{
   const task=g&&n?{goalId:g.id,nodeId:n.id,version:g.version,...(n.runId?{runId:n.runId}:{})}:{};
   const start=await computer.start(v,{...task,...(entry==='landing'?{entry}:{}),...(bi&&server&&!local?{reportLocation:'server'}:{})});
   v.sessionId=start.sessionId;
   v.fastFrames=start.fastFrames===true;
   if(!live(v)){cancel(v);return;}
   if(start.embedded)find('header p').textContent='未能启动独立窗口，请在下方本机画面登录，返回报表后保存。';
   // Prefer a relative lease; the operator's wall clock may differ from the server's.
   const ttl=Number.isFinite(start.ttlMs)?start.ttlMs:Date.parse(start.expiresAt)-Date.now();
   const end=performance.now()+(Number.isFinite(ttl)?ttl:300000);
   const countdown=()=>{
    if(!live(v)){close(v);return;}
    progress(v);
    const remaining=Math.ceil((end-performance.now())/1000);
    if(remaining<=0){if(v.finishing)return;close(v);toast('接管时间已到，请重新打开浏览器。');return;}
    v.time.textContent='剩余 '+Math.floor(remaining/60)+':'+String(remaining%60).padStart(2,'0');
   };
   v.clock=setInterval(countdown,1000);countdown();
   if(live(v)){
    v.activeUntil=performance.now()+1800;
    if(start.frame)showFrame(v,start.frame);
    controls(v);
    schedule(v,start.frame?.image?undefined:0);
   }
  }catch(err){
   if(!live(v))return;
   v.placeholder.textContent='浏览器启动失败，请关闭后重试。';
   v.error.textContent=err.message;v.error.hidden=false;
  }
 }
 document.addEventListener('click',event=>{
  const el=event.target.closest('[data-browser-start],[data-browser-clear],[data-browser-boot]');
  if(!el||el.disabled)return;
  if(el.hasAttribute('data-browser-boot')){void boot(el);return;}
  const site=el.dataset.browserStart||el.dataset.browserClear;
  if(!validId(site))return;
  if(el.dataset.browserClear){void clear(site);return;}
  if(!el.dataset.browserGoal){void open(site,null,null,el.dataset.browserEntry);return;}
  const g=state.goals.find(goal=>goal.id===el.dataset.browserGoal);
  const n=g?.flow?.nodes.find(node=>node.id===el.dataset.browserNode);
  if(!g||!n||String(g.version)!==el.dataset.browserVersion||(n.runId||'')!==el.dataset.browserRun){toast('任务已更新，请重新打开。');return;}
  void open(site,g,n);
 });
 document.addEventListener('visibilitychange',()=>{
  if(!view||view.plugin)return;
  if(document.hidden){clearTimeout(view.timer);clearFrame(view);controls(view);}
  else schedule(view,0);
 });
 window.addEventListener('pagehide',()=>{if(view)close(view);});
 window.addEventListener('hashchange',()=>{if(view)close(view);});
 return {card,cards,enabled,bootPanel,reportTools,button,tick,open,panel:taskBrowser.panel};
}
