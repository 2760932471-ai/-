import {sourcingSearch} from './sourcing.js';

// Switching a waiting search is explicit. A plugin being installed or a report
// grant being present never changes the account used by a running search.
export function createSupplyBrowser({state,esc,currentWorkspace,act,toast,reconnect}){
 const extension='mbbgfpiakdofbpceibocmbbnenocfdeb',workspace=currentWorkspace();
 const key='supplyBrowser:'+JSON.stringify([location.pathname,workspace]);
 const active=()=>workspace===currentWorkspace()&&!state.connectors?.previewOnly;
 let preferred=false,installed,granted=false,pending,authorizing=false,checking=false,generation=0,next=0,note='';
 try{preferred=localStorage.getItem(key)==='chrome';}catch{}
 function remember(use){
  preferred=use;
  try{if(use)localStorage.setItem(key,'chrome');else localStorage.removeItem(key);}catch{}
 }
 function call(action,fields={}){
  return new Promise((resolve,reject)=>{
   const runtime=globalThis.chrome?.runtime;
   if(!runtime?.sendMessage)return resolve(null);
   const timer=setTimeout(()=>reject(Error('1688 插件未响应，请检查插件并刷新工作台。')),6000);
   try{
    runtime.sendMessage(extension,{op:'workspaceBrowser',action,workspace,native:true,...fields},r=>{
     clearTimeout(timer);
     if(runtime.lastError||!r)return resolve(null);
     if(r.error)return reject(Error(r.error));
     resolve(r.value);
    });
   }catch{clearTimeout(timer);resolve(null);}
  });
 }
 const valid=target=>{
  if(!active())return false;
  if(!target)return /^#ai-config\/(?:connectors|market)(?:\/|$)/.test(location.hash);
  const g=state.goals.find(row=>row.id===target.goalId&&row.version===target.version);
  const n=g?.flow.nodes.find(row=>row.id===target.nodeId),search=g&&sourcingSearch(g);
  return !!g&&!g.paused&&!['completed','review'].includes(g.stage)&&g.id===state.goal&&
   location.hash.split('/').slice(0,3).join('/')==='#overview/goal/'+g.id&&
   n?.status==='needs_input'&&n.runId===target.runId&&n.capability==='sourcing.1688'&&
   search?.query===target.query&&(search.directionId||'')===target.directionId&&target.live();
 };
 const download='<a class="text-button" href="/cloud-browser.zip" download="chrome-connector-1.14.12.zip">下载 Chrome 插件</a>';
 function option(mode='settings'){
  if(!active())return '';
  if(mode==='badge')return '<span data-supply-option="badge" class="badge'+(granted&&preferred?' green':'')+'">'+
   (preferred?granted?'本机 Chrome 已授权':'本机 Chrome 待连接':granted?'本机 Chrome 可用':'按需验证')+'</span>';
  const settings=mode==='settings',task=mode==='task'||mode==='retry';
  const help=!settings?'':granted&&preferred?'新任务用本机 Chrome 搜索 1688 报价。请保留工作台和搜索标签页。':
   '可在本机 Chrome 使用已登录的 1688 账号。';
  const action=task?'switch':preferred&&granted?'revoke':'authorize';
  const label=pending?'等待插件确认':action==='revoke'?'断开 1688 插件':mode==='retry'&&granted?'查看原搜索页':task?'用本机 Chrome 继续':'用本机 Chrome';
  const button='<button type="button" class="text-button" data-supply-action="'+action+'" '+(authorizing?'disabled':'')+'>'+label+'</button>';
  const direct='<a class="text-button" target="_blank" rel="noopener noreferrer" href="https://www.1688.com/">在本机查看 1688 ↗</a>';
  return '<span class="tmall-route" data-supply-option="'+mode+'">'+
   (help||note?'<span role="status">'+esc(note||help)+'</span>':'')+
   (mode==='home'?direct:(installed===false?download:button)+(settings?direct:''))+'</span>';
 }
 function paint(){
  if(!active())return;
  for(const item of document.querySelectorAll('[data-supply-option]'))item.outerHTML=option(item.dataset.supplyOption);
 }
 async function complete(target){
  if(!valid(target))throw Error('原任务或工作空间已变化，未切换浏览器。');
  if(!target){
   remember(true);
   toast('新任务将用本机 Chrome 读取 1688 报价。');
   return;
  }
  const {nodeId,runId,goalId,version,query,directionId}=target;
  await target.close?.();
  if(!valid({...target,live:()=>true}))throw Error('原步骤已变化，未切换浏览器。');
  await act('supplyChrome',{nodeId,runId,expectedVersion:version,query,directionId},goalId);
  reconnect(goalId,true);
  toast('正在用本机 Chrome 读取 1688 报价。如需验证，请在 1688 标签页操作。');
 }
 async function connect(target,revoke=false){
  if(!valid(target)||authorizing)return;
  generation++;authorizing=true;pending=null;note='';paint();
  try{
   const fields=target?{goalId:target.goalId}:{};
   const status=await call('status');
   if(!valid(target))return;
   installed=!!status?.nativeSearch;
   if(!installed)throw Error('请安装或更新 Chrome 插件到 1.14.12，刷新工作台后再试。');
   const result=await call(revoke?'revokeSearch':'connectSearch',fields);
   if(!valid(target))return;
   if(!result)throw Error('没有收到插件确认，当前任务保持原样。');
   granted=!!result.searchGranted;
   if(revoke&&!granted){remember(false);toast('已断开 1688 插件，Chrome 的登录状态保留。');}
   else if(result.confirmationRequired){
    pending={target,fields,until:Date.now()+300000};next=0;note='请在插件确认页核对工作台与空间。';
   }else if(granted)await complete(target);
  }catch(e){note=e.message;toast(note);}
  finally{authorizing=false;paint();}
 }
 function switchTask(g,n,extras={}){
  const search=sourcingSearch(g);
  if(!search||!n?.runId)return;
  if(granted&&g.supplyBrowser==='chrome'&&!extras.close)return reconnect(g.id,true);
  return connect({version:g.version,goalId:g.id,nodeId:n.id,runId:n.runId,query:search.query,
   directionId:search.directionId||'',live:()=>true,...extras});
 }
 async function tick(){
  if(!active()||authorizing||checking||document.hidden||Date.now()<next)return;
  if(!pending&&!preferred&&!document.querySelector('[data-supply-option]'))return;
  // Status polling must neither disable the handoff nor overwrite a more
  // recent consent decision. The user's action always wins a race.
  const stamp=generation;
  checking=true;next=Date.now()+(pending?1100:12000);
  const stateKey=()=>[installed,granted,!!pending,note].join('|');
  const before=stateKey();
  try{
   const request=pending;
   if(request&&(!valid(request.target)||Date.now()>=request.until)){pending=null;note='';return;}
   const status=await call('status',request?{...request.fields,awaitingConsent:true}:{});
   if(stamp!==generation||!active())return;
   if(request&&!valid(request.target)){pending=null;note='';return;}
   installed=!!status?.nativeSearch;granted=installed&&status.searchGranted;
   if(request&&granted){
    pending=null;note='';authorizing=true;
    try{await complete(request.target);}finally{authorizing=false;}
   }else if(request&&!status?.pending){
    pending=null;note='未确认授权，当前任务保持原样。';
   }
  }catch(e){if(stamp===generation)note=e.message;}
  finally{checking=false;if(stamp===generation&&before!==stateKey())paint();}
 }
 document.addEventListener('click',e=>{
  const button=e.target.closest('[data-supply-action]');
  if(!button||!active()||button.closest('#browser-session-dialog'))return;
  if(button.dataset.supplyAction==='switch'){
   const g=state.goals.find(row=>row.id===state.goal);
   const n=g?.flow?.nodes.find(n=>n.capability==='sourcing.1688'&&n.status==='needs_input');
   if(n)void switchTask(g,n);
  }else void connect(null,button.dataset.supplyAction==='revoke');
 });
 const wake=()=>{next=0;void tick();};
 window.addEventListener('storage',e=>{
  if(e.key!==key||!active())return;
  generation++;pending=null;preferred=e.newValue==='chrome';note='';paint();wake();
 });
 window.addEventListener('focus',wake);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)wake();});
 if(preferred)void tick();
 setInterval(tick,1200);
 return {option,search:sourcingSearch,switchTask,preferred:()=>active()&&preferred};
}
