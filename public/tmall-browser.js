import {needsTmallBrowser} from './deliberation.js';

// The relay lives in the task tab. A Chrome grant, a live relay and a
// readable Tmall page are separate facts. Never forward login details.
export function createTmallBrowser({state,api,esc,currentWorkspace,act,toast=()=>{}}){
 const extension='mbbgfpiakdofbpceibocmbbnenocfdeb',workspace=currentWorkspace();
 const key='tmallBrowser:'+JSON.stringify([globalThis.location?.pathname,workspace]);
 const active=()=>workspace===currentWorkspace()&&!state.connectors?.previewOnly;
 let preferred=false;
 try{preferred=localStorage.getItem(key)==='chrome';}catch{}
 function remember(on){
  preferred=on;
  try{if(on)localStorage.setItem(key,'chrome');else localStorage.removeItem(key);}catch{}
 }
 function dedicated(){
  const sites=Array.isArray(state.connectors)?state.connectors:state.connectors?.connectors||[];
  return sites.some(s=>{
   try{return s.ready&&s.scope==='website.read'&&new URL(s.endpoint).origin==='https://detail.tmall.com';}
   catch{return false;}
  });
 }
 let extensionVersion='',installed=false,ready=false,checked=false,note='',authorizing=false;
 let client=null,busy=false,nextStatus=0,generation=0,approval,challenge,resuming=false;
 function message(action,fields={}){
  return new Promise(resolve=>{
   const runtime=globalThis.chrome?.runtime;
   if(!runtime?.sendMessage)return resolve(null);
   const timer=setTimeout(()=>resolve(null),action==='call'?24000:5000);
   try{
    runtime.sendMessage(extension,{op:'tmallBrowser',action,workspace,...fields},response=>{
     clearTimeout(timer);resolve(runtime.lastError?null:response||null);
    });
   }catch{clearTimeout(timer);resolve(null);}
  });
 }
 const download='<a class="text-button" href="/cloud-browser.zip" download="chrome-connector-1.14.11.zip">下载 Chrome 插件</a>';
 function option(mode='settings'){
  if(!active()||dedicated())return '';
  const task=mode==='task',on=ready&&(preferred||!state.agentBrowser);
  if(mode==='badge')return '<span data-tmall-option="badge" class="badge'+(on?' green':'')+'">'+
   (on?'本机 Chrome 已授权':preferred?'本机 Chrome 待连接':'按需验证')+'</span>';
  if(task&&checked&&!installed)return '<span data-tmall-option="task" hidden></span>';
  const label=authorizing?'正在连接…':approval?'等待插件确认':task?'用本机 Chrome 继续':
   on?'断开天猫插件':'用本机 Chrome';
  const action=task?'switch':on?'revoke':'authorize';
  const help=task?'':on?'边界 BI 可核对同款商品已售。遇到验证时请在天猫标签页操作。':
   preferred?'本机 Chrome 待连接。已选择本机的任务不会自动改用服务器账号。':
   '边界 BI 查看上新商品已售需要单独授权天猫。可在本机 Chrome 原页完成验证。';
  const button=checked&&!installed?download:
   '<button type="button" class="text-button" data-tmall-action="'+action+'" '+(authorizing?'disabled':'')+'>'+label+'</button>';
  return '<span class="tmall-route" data-tmall-option="'+mode+'">'+
   (note||help?'<span role="status">'+esc(note||help)+'</span>':'')+button+
   (task?'':'<a href="https://www.tmall.com/" class="text-button" target="_blank" rel="noopener noreferrer" title="打开后在 Chrome 插件里点「检查当前页」">本机测试天猫</a>')+'</span>';
 }
 function card(inTask=false){
  if(state.agentBrowser||!active()||dedicated())return '';
  return '<div data-tmall-card="'+(inTask?'task':'list')+'" class="workspace-search'+(inTask?'':' compact')+'">'+
   '<div><h3>天猫评价</h3><p>保持本任务页打开。在本机 Chrome 里完成天猫验证。</p></div>'+option()+'</div>';
 }
 function paint(){
  if(!active())return;
  // Never replace the server session card or the image being dragged.
  for(const el of document.querySelectorAll('[data-tmall-option]'))el.outerHTML=option(el.dataset.tmallOption);
 }
 const current=()=>{
  if(!active()||dedicated())return null;
  const id=globalThis.location?.hash.match(/^#overview\/goal\/([\da-f-]{36})(?:\/|$)/i)?.[1];
  const g=id&&state.goals?.find(row=>row.id===id);
  if(!g||g.mode!=='flow'||g.paused||!g.flow||['completed','review'].includes(g.stage))return null;
  const plan=g.flow.plan,d=plan?.dispatch;
  if(plan?.contract?.decision?.sources==='workspace'||d?.siteId||d?.reportIssue||d?.sources==='files')return null;
  if(plan)return needsTmallBrowser(d)&&g.flow.nodes.some(n=>n.capability==='browser.investigate'&&n.status!=='succeeded')?g:null;
  return /天猫|消费者洞察|评价|评论|tmall/i.test(g.text)?g:null;
 };
 const exchange=(tab,action,params={})=>api('tmall-browser',{method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({...tab,action,visible:!document.hidden,...params}),signal:AbortSignal.timeout(10000)});
 function disconnect(){
  const old=client;client=null;
  if(old&&active())void exchange(old,'disconnect').catch(()=>{});
 }
 async function status(action='status'){
  const n=++generation;
  nextStatus=Date.now()+7000;
  const answer=await message(action,approval?{awaitingConsent:true}:{});
  if(n!==generation||!active())return;
  const before=JSON.stringify([installed,ready,checked,note]);
  extensionVersion=answer?.version||'';checked=true;installed=answer?.installed===true;
  ready=installed&&answer.ready===true;
  note=answer?.error||(!installed?'当前浏览器未连接插件，可安装后刷新工作台。':'');
  if(!ready)disconnect();
  if(before!==JSON.stringify([installed,ready,checked,note]))paint();
  return answer;
 }
 const valid=target=>{
  if(!target)return active();
  const g=current();
  const n=g?.flow.nodes.find(row=>row.id===target.nodeId);
  return g?.id===target.goalId&&g.version===target.version&&n?.status==='needs_input'&&
   n.runId===target.runId&&(!n.browserHandoff||n.browserHandoff==='tmall')&&target.live();
 };
 const peer=goalId=>client??={goalId,clientId:crypto.randomUUID(),version:extensionVersion};
 async function resume(target,confirmed){
  if(resuming)return;
  resuming=true;
  try{return await resumeCurrent(target,confirmed);}finally{resuming=false;}
 }
 async function resumeCurrent(target,confirmed){
  if(!ready||!valid(target))throw Error('原任务状态已变化，请回到任务查看。');
  const pending=challenge;
  if(pending?.goalId===target.goalId&&pending.runId===target.runId&&pending.version===target.version){
   // A missing response, an intermediate redirect and a successful probe are
   // distinct. Only a positive probe can hand this attempt back to the worker.
   if(confirmed!==pending){
    const check=await message('check',{goalId:target.goalId,challenge:pending.id,show:true});
    if(!valid(target)||challenge!==pending)return;
    if(check?.expired||Date.now()>=pending.expires){
     challenge=null;
     return toast('原天猫标签页已关闭或等待已过期。再次点击可重新打开。');
    }
    if(check?.readable!==true){
     const reasons={
      loading:'天猫原页仍在加载，暂不重复搜索。',
      redirect:'天猫原页发生了跳转。请核对网站并回到原商品或搜索结果页。',
      login:'请在原天猫标签页登录，回到商品或搜索结果后再继续。',
      verification:'请在天猫原页完成网站验证，等待商品或搜索结果出现。',
      unreadable:'天猫原页尚未显示可读取的商品或搜索结果，请检查原页。'
     };
     return toast(reasons[check?.reason]||(check?.waiting?'请在天猫原页完成验证。':'暂时无法确认天猫页面状态，请检查原标签页与插件连接后重试。'));
    }
   }
  }
  if(client?.goalId!==target.goalId)disconnect();
  const tab=peer(target.goalId);
  // A poll can carry a command. Always process it even during a handback.
  await poll(tab);
  if(client!==tab||!valid(target))throw Error('任务或插件连接已变化，请回到原任务重试。');
  await target.close?.();
  if(current()?.id!==target.goalId||tab!==client)throw Error('请回到原任务后继续。');
  await act('tmallChrome',{nodeId:target.nodeId,runId:target.runId,expectedVersion:target.version,clientId:tab.clientId},target.goalId);
  if(challenge===pending)challenge=null;
  toast('正在用本机 Chrome 继续原任务。如有滑块，请在天猫标签页操作。');
 }
 async function connect(target,action='authorize'){
  if(!active()||authorizing||resuming||dedicated())return;
  if(!valid(target))return toast('原任务状态已变化，请回到任务查看。');
  approval=null;authorizing=true;paint();
  try{
   const answer=await status(action);
   if(!active()||!valid(target))return;
   if(answer?.confirmationRequired){
    approval={target,expires:Date.now()+300000};
    note='请在插件窗口确认天猫授权。';nextStatus=0;
   }else if(action==='revoke'&&installed&&!ready){
    remember(false);challenge=null;
    toast('已断开天猫插件。Chrome 中的登录状态保留。');
   }else if(ready){
    remember(true);
    if(target)await resume(target);
    else toast('已授权本机 Chrome。天猫要求验证时，请在天猫标签页操作。');
   }else if(note)toast(note);
  }catch(error){note=error.message;toast(note);}
  finally{authorizing=false;paint();}
 }
 function switchTask(g,n,options={}){
  return connect({goalId:g.id,version:g.version,nodeId:n.id,runId:n.runId,live:()=>true,...options});
 }
 async function poll(tab){
  const {request}=await exchange(tab,'poll');
  if(!request||tab!==client||current()?.id!==tab.goalId)return;
  const result=await message('call',{goalId:tab.goalId,tool:request.tool,args:request.args});
  if(tab!==client||current()?.id!==tab.goalId)return;
  const runId=request.args?.sessionId?.match(/^([\da-f-]{36})-(?:search|item-\d+)$/i)?.[1];
  if(runId&&typeof result?.challenge==='string'&&(result.error||result.value?.blocked)){
   challenge={id:result.challenge,goalId:tab.goalId,version:current().version,runId,expires:Date.now()+300000};
  }
  const reply=result?.value?{value:result.value}:{error:result?.error||'扩展未返回结果'};
  await exchange(tab,'reply',{requestId:request.requestId,...reply});
 }
 async function checkChallenge(g){
  const c=challenge;
  if(!c||c.goalId!==g.id||document.hidden||Date.now()<(c.next||0))return;
  if(Date.now()>=c.expires||g.version!==c.version){challenge=null;return;}
  const n=g.flow.nodes.find(row=>row.runId===c.runId&&row.status==='needs_input'&&row.capability==='browser.investigate'&&
   (!row.browserHandoff||row.browserHandoff==='tmall'));
  if(!n)return;
  c.next=Date.now()+2500;
  const answer=await message('check',{goalId:g.id,challenge:c.id});
  if(challenge!==c||answer?.readable!==true||authorizing||resuming)return;
  const target={goalId:g.id,version:g.version,nodeId:n.id,runId:n.runId,live:()=>true};
  if(valid(target))await resume(target,c);
 }
 async function tick(){
  if(busy||authorizing||resuming||!active())return;
  const g=current();
  if(client&&client.goalId!==g?.id)disconnect();
  if(approval&&(!valid(approval.target)||Date.now()>=approval.expires)){approval=null;note='';paint();}
  if(challenge?.goalId!==g?.id)challenge=null;
  const use=g&&(!state.agentBrowser||g.tmallBrowser==='chrome');
  if(!approval&&!use&&!document.querySelector('[data-tmall-option]'))return;
  busy=true;
  try{
   if(Date.now()>=nextStatus){
    const grant=await status();
    if(approval&&grant?.pending===false){
     approval=null;note='已取消授权，原任务保留。';paint();return;
    }
    if(approval){
     nextStatus=Date.now()+1200;
     const pending=approval;
     if(ready&&valid(pending.target)){
      approval=null;remember(true);paint();
      if(pending.target)await resume(pending.target);
      else toast('已授权本机 Chrome 读取天猫评价。');
      return;
     }
     if(!ready&&installed){note='请在插件窗口确认天猫授权。';paint();}
    }
   }
   if(!use||!ready||authorizing||g.id!==current()?.id)return;
   await poll(peer(g.id));
   if(note.startsWith('未能与工作台同步')){note='';paint();}
   if(challenge)await checkChallenge(current()||g);
  }catch(error){
   if(!note){note='未能与工作台同步天猫请求，请保持任务页打开并重试。';paint();}
   if(error?.status===409&&current()?.id===g?.id)toast(error.message);
  }finally{busy=false;}
 }
 document.addEventListener('click',async e=>{
  const button=e.target.closest('[data-tmall-action]');
  if(!button||authorizing||button.dataset.tmallAction==='switch')return;
  if(button.dataset.tmallAction==='continue'){
   const g=current(),n=g?.flow.nodes.find(row=>row.id===button.dataset.tmallNode);
   if(!g||!n||n.runId!==button.dataset.tmallRun||g.id!==button.dataset.tmallGoal)return toast('任务已更新，请重新查看。');
   await switchTask(g,n);
  }else await connect(null,button.dataset.tmallAction);
  void tick();
 });
 window.addEventListener('pagehide',()=>{approval=challenge=null;generation++;disconnect();});
 window.addEventListener('hashchange',()=>{approval=null;void tick();});
 const wake=()=>{nextStatus=0;void tick();};
 window.addEventListener('focus',wake);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)wake();});
 setInterval(tick,1100);
 const waiting=(g,n)=>active()&&challenge?.goalId===g.id&&challenge.version===g.version&&challenge.runId===n.runId&&Date.now()<challenge.expires;
 return {card,tick,option,switchTask,waiting,preferred:()=>active()&&preferred&&!dedicated()};
}
