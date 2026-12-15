// The workbench tab relays only review tasks for its own current workspace.
// A site grant and successful collection are different states.
export function createTmallBrowser({state,api,esc,currentWorkspace}){
 const extension='mbbgfpiakdofbpceibocmbbnenocfdeb';
 const workspace=currentWorkspace();
 let extensionVersion='',installed=false,ready=false,checked=false,note='',authorizing=false;
 let client=null,busy=false,nextStatus=0,generation=0;
 function message(action,fields={}){
  return new Promise(resolve=>{
   const runtime=globalThis.chrome?.runtime;
   if(!runtime?.sendMessage)return resolve(null);
   const timer=setTimeout(()=>resolve(null),action==='call'?24000:4000);
   try{
    runtime.sendMessage(extension,{op:'tmallBrowser',action,workspace,...fields},response=>{
     clearTimeout(timer);resolve(runtime.lastError?null:response||null);
    });
   }catch{clearTimeout(timer);resolve(null);}
  });
 }
 function card(inTask=false){
  if(state.agentBrowser)return '';
  const stateText=ready?'Chrome 已授权':!checked?'检测中':'待连接';
  const text=ready?'保留任务页，智能体会在本机 Chrome 搜索商品、打开评价并读取可见样本。':
   '连接当前空间后，智能体可打开天猫搜索和商品评价页。请用已登录天猫的 Chrome。';
  const button=installed?'<button type="button" class="'+(ready?'text-button':'secondary')+'" data-tmall-action="'+(ready?'revoke':'authorize')+'" '+(authorizing?'disabled':'')+'>'+(ready?'断开天猫':'授权天猫评价')+'</button>':
   checked?'<a class="secondary" href="/cloud-browser.zip" download="chrome-connector-1.13.3.zip">下载连接器 v1.13.3</a>':'';
  const hint=note||(!installed&&checked?'已装旧版可覆盖原目录，在 chrome://extensions 重新加载后刷新工作台。':'');
  return '<div data-tmall-card="'+(inTask?'task':'list')+'" class="workspace-search'+(inTask?'':' compact')+'"><div><h3>天猫评价 <span class="badge '+(ready?'green':'')+'">'+stateText+'</span></h3><p>'+text+'</p>'+
    (hint?'<p role="status">'+esc(hint)+'</p>':'')+'</div><div class="action-buttons">'+button+'</div></div>';
 }
 function paint(){
  if(state.agentBrowser)return;
  for(const el of document.querySelectorAll('[data-tmall-card]'))el.outerHTML=card(el.dataset.tmallCard==='task');
 }
 const activeGoal=()=>{
  if(workspace!==currentWorkspace())return null;
  const id=location.hash.match(/^#overview\/goal\/([\da-f-]{36})(?:\/|$)/i)?.[1];
  const g=id&&state.goals.find(row=>row.id===id);
  if(!g||g.mode!=='flow'||g.paused||g.stage==='completed'||g.stage==='review')return null;
  if(g.flow.plan){
   const dispatch=g.flow.plan.dispatch;
   return dispatch?.requiresTmall&&g.flow.nodes.some(n=>n.capability==='browser.investigate'&&n.status!=='succeeded')?id:null;
  }
  return /天猫|消费者洞察|评价|评论|tmall/i.test(g.text)?id:null;
 };
 const exchange=(tab,action,params={})=>api('tmall-browser',{method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({...tab,action,visible:!document.hidden,...params}),signal:AbortSignal.timeout(10000)});
 function disconnect(){
  const old=client;client=null;
  if(old&&workspace===currentWorkspace())void exchange(old,'disconnect').catch(()=>{});
 }
 async function status(action='status'){
  const n=++generation;
  authorizing=action!=='status';
  if(authorizing)paint();
  nextStatus=Date.now()+7000;
  const answer=await message(action);
  if(n!==generation||currentWorkspace()!==workspace)return;
  const before=JSON.stringify([installed,ready,checked,note]);
  authorizing=false;
  extensionVersion=answer?.version||'';checked=true;installed=answer?.installed===true;
  ready=installed&&answer.ready===true;
  note=answer?.error||(answer?.confirmationRequired?'请在扩展确认页核对空间并同意访问天猫。':'');
  if(!ready)disconnect();
  if(action!=='status'||before!==JSON.stringify([installed,ready,checked,note]))paint();
  if(answer?.confirmationRequired)nextStatus=0;
 }
 async function tick(){
  if(state.agentBrowser){if(client)disconnect();return;}
  if(busy||authorizing||workspace!==currentWorkspace())return;
  const goalId=activeGoal();
  if(client&&client.goalId!==goalId)disconnect();
  if(!goalId&&!document.querySelector('[data-tmall-card]'))return;
  busy=true;
  try{
   if(Date.now()>=nextStatus)await status();
   if(state.agentBrowser||!ready||!goalId||goalId!==activeGoal())return;
   const tab=client??={goalId,clientId:crypto.randomUUID(),version:extensionVersion};
   const {request}=await exchange(tab,'poll');
   if(note.startsWith('未能与工作台同步')){note='';paint();}
   if(state.agentBrowser||!request||tab!==client||goalId!==activeGoal())return;
   const result=await message('call',{goalId,tool:request.tool,args:request.args});
   if(tab!==client||goalId!==activeGoal())return;
   const reply=result?.value?{value:result.value}:{error:result?.error||'扩展未返回结果'};
   await exchange(tab,'reply',{requestId:request.requestId,...reply});
  }catch{
   if(!note){note='未能与工作台同步天猫请求，请检查服务连接并保持任务页打开。';paint();}
  }finally{busy=false;}
 }
 document.addEventListener('click',async e=>{
  const button=e.target.closest('[data-tmall-action]');
  if(state.agentBrowser||!button||authorizing)return;
  await status(button.dataset.tmallAction);
  void tick();
 });
 window.addEventListener('pagehide',disconnect);
 window.addEventListener('hashchange',tick);
 window.addEventListener('focus',()=>{nextStatus=0;void tick();});
 setInterval(tick,1100);
 return {card,tick};
}
