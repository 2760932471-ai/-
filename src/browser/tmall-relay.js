import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {browserTools} from './protocol.js';
import {validateToolArguments,validateToolOutput} from '../connectors-mcp.js';
import {cleanReview,tmallProductUrl,tmallSearchUrl} from '../workforce/consumer-evidence.js';

// Only browser.investigate sees these transient tools. Do not persist the tab
// binding in the workspace's connector catalog or make it a general browser.
const revision=1;
const snapshot='workbench_browser_snapshot',release='workbench_browser_release';
export function tmallProtocol(executorId,browser){
 const sites=[
  {id:executorId+'-detail',name:'天猫商品评价',endpoint:'https://detail.tmall.com/',description:'用'+browser+'读取指定商品的可见买家评价'},
  {id:executorId+'-search',name:'天猫搜索',endpoint:'https://list.tmall.com/',description:'用'+browser+'按商品词搜索天猫商品'}
 ].map(site=>({...site,scope:'website.read',ready:true,blockers:[],executorId,revision,executorRevision:revision}));
 const tools=browserTools.map(t=>({
  id:executorId+'-'+t.name,toolName:t.name,name:t.name,description:t.description,
  inputSchema:t.inputSchema,outputSchema:t.outputSchema,type:'connector',
  connectorId:executorId,readOnly:true,blockers:[],revision,version:revision
 }));
 function prepare(toolId,input,options={}){
  const tool=tools.find(t=>t.id===toolId);
  if(!tool||options.revision!==undefined&&options.revision!==revision)throw Error('天猫工具版本无效');
  const args=validateToolArguments(input,tool.inputSchema);
  if(!token.test(args.sessionId))throw Error('天猫会话标识无效');
  if(tool.toolName===snapshot)checkEntry(args);
  if(args.action==='click'&&(args.value===''||args.value==='null'))delete args.value;
  return {tool,args};
 }
 function begin(args){
  return {id:args.sessionId,url:args.entryUrl,search:args.reviewMode==='tmall_search',commands:new Set()};
 }
 return {sites:()=>structuredClone(sites),definitions:()=>structuredClone(tools),owns:toolId=>tools.some(t=>t.id===toolId),
  prepare,begin,checkAction,resultFor};
}
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const token=/^[a-zA-Z0-9_:-]{1,200}$/;
const offline='天猫浏览器已断开，请在授权的 Chrome 中打开本任务后重试。';
const invalid='天猫浏览器返回的页面数据无效，请核对当前商品或搜索词。';

function checkEntry({reviewMode,entryUrl}){
 if(!entryUrl)throw Error('缺少天猫入口');
 if(reviewMode==='tmall'&&tmallProductUrl(entryUrl)===entryUrl)return;
 if(reviewMode==='tmall_search'){
  let term;
  try{term=new URL(entryUrl).searchParams.get('q');}catch{}
  if(tmallSearchUrl(term)===entryUrl)return;
 }
 throw Error('仅允许按指定商品编号或公开关键词查询天猫');
}

function checkAction(session,args){
 const {snapshotId,action,value,ref,commandId}=args;
 if(!session.page||session.page.snapshotId!==snapshotId||session.page.blocked||
   session.search||session.commands.has(commandId)||!token.test(commandId)||session.commands.size>=12)
  throw Error('天猫评价快照或指令已过期，请重新读取');
 if(action==='click'?value!==undefined||!session.page.controls.some(c=>c.ref===ref):
   action!=='scroll'||ref!==undefined||!['up','down'].includes(value))
  throw Error('仅允许滚动评价区或打开已核实的评价控件');
 session.commands.add(commandId);
}

// Never forward raw extension errors, login-page text, author fields or
// arbitrary client-supplied metadata to the model or to the task history.
function issue(reason){
 if(/超时/.test(reason))return '天猫页面加载超时，请检查网络后重试。';
 if(/天猫已跳转|商品不一致/.test(reason))return '天猫已跳转或商品已变化，请核对并返回原天猫页面。';
 if(/未能读取指定天猫页面/.test(reason))return '暂时无法读取天猫页面，请检查原标签页是否加载完成。';
 if(/验证|限制|风控/.test(reason))return '天猫要求验证或限制访问，请在已授权的 Chrome 中处理后重试。';
 if(/登录/.test(reason))return '请在已授权的 Chrome 中登录天猫后重试。';
 if(/授权|权限|扩展/.test(reason))return '请核对当前工作空间的天猫扩展授权。';
 return '天猫浏览器未能读取页面，请检查商品链接、页面加载和登录状态。';
}
function plain(value,size){
 if(/<\/?[a-z!][^>]*>|\b(?:authorization|cookie|token|password)\s*[:=]|\bbearer\s+\S+/i.test(value))throw Error(invalid);
 return cleanReview(value,size);
}
function resultFor(session,tool,value){
 const page=validateToolOutput(value,tool.outputSchema);
 if(tool.toolName===release)return page;
 if(page.sessionId!==session.id||page.url!==session.url||!token.test(page.snapshotId)||
   page.snapshotId===session.page?.snapshotId||!Number.isFinite(Date.parse(page.observedAt)))throw Error(invalid);
 const blocked=page.blocked?issue(page.blocked):'';
 const tables=[],controls=[];
 if(!blocked){
  const labels=session.search?['商品标题','天猫链接']:['评价内容','SKU','日期'];
  if(page.tables.length>1)throw Error(invalid);
  for(const [header,...rows] of page.tables){
   if(!header||header.length!==labels.length||header.some((s,i)=>s!==labels[i]))throw Error(invalid);
   const table=[labels];
   for(const cells of rows){
    if(cells.length!==labels.length)throw Error(invalid);
    if(session.search){
     if(!cells[1]||tmallProductUrl(cells[1])!==cells[1])throw Error(invalid);
     if(table.length<=20)table.push([plain(cells[0],96),cells[1]]);
    }else table.push(cells.map((cell,i)=>plain(cell,[120,72,36][i])));
   }
   if(table.length>1)tables.push(table);
  }
  for(const {ref,label,actions} of page.controls){
   if(session.search||!/^r\d{1,2}$/.test(ref)||controls.some(c=>c.ref===ref)||actions.length!==1||actions[0]!=='click'||
     !/评价|评论|追评|下一页|查看更多|展开更多/.test(label)||/发表|发布|写评价|删除|提交|回复|修改|去评价|有用|点赞|收藏|关注|购买|加购|订单|支付/.test(label))throw Error(invalid);
   controls.push({ref,label:plain(label,100),actions:['click']});
  }
 }
 const result={sessionId:session.id,snapshotId:page.snapshotId,url:session.url,observedAt:new Date(page.observedAt).toISOString(),
  title:session.search?'天猫搜索':'天猫商品评价',text:'',tables,controls,blocked};
 // Keep only what is needed to bind the next command to the last snapshot.
 session.page={snapshotId:page.snapshotId,controls,blocked};
 return result;
}

export function createTmallRelay({clock=Date.now,ttlMs=20000,timeoutMs=60000}={}){
 const protocol=tmallProtocol('chrome-tmall','已授权的 Chrome');
 const clients=new Map(),handoffs=new Map();
 function drop(client,reason=offline){
  clients.delete(client.id);
  if(client.pending){
   clearTimeout(client.pending.timer);
   client.pending.reject(Error(reason));
  }
 }
 function prune(){
  for(const [key,choice] of handoffs)if(clock()>=choice.until)handoffs.delete(key);
  for(const c of clients.values()){
   if(c.pending?clock()>=c.pending.deadline:clock()-c.last>=ttlMs)drop(c);
  }
 }
 function exchange(workspaceId,body){
  const {action,goalId,clientId,version,visible,requestId,value,error}=body||{};
  if(typeof workspaceId!=='string'||!workspaceId||typeof goalId!=='string'||!uuid.test(goalId)||
    typeof clientId!=='string'||!uuid.test(clientId))throw Error('缺少有效的天猫任务或标签页标识');
  prune();
  let client=clients.get(clientId);
  if(client&&(workspaceId!==client.workspaceId||goalId!==client.goalId))throw Error('天猫标签页与当前任务不匹配');
  if(action==='disconnect'){
   if(client)drop(client);
   return {ready:false};
  }
  if(action==='poll'){
   if(typeof version!=='string'||!/^\d+\.\d+\.\d+$/.test(version)||parseInt(version)<1||
     parseInt(version)===1&&Number(version.split('.')[1])<10)throw Error('请将 Chrome 连接器更新到 1.10.0 或更高版本');
   if(!client){
    if(clients.size>=128)throw Error('天猫浏览器连接过多，请关闭不用的标签页');
    client={id:clientId,workspaceId,goalId};
    clients.set(clientId,client);
   }
   client.last=clock();client.visible=visible!==false;
   // Dispatch at most once. A lost response must not cause a second click.
   if(client.pending&&!client.pending.sent){
    client.pending.sent=true;
    return {ready:true,request:structuredClone(client.pending.request)};
   }
   return {ready:true};
  }
  if(action!=='reply')throw Error('未知的天猫浏览器操作');
  const pending=client?.pending;
  if(!pending?.sent||pending.request.requestId!==requestId)throw Error('天猫请求已结束或不属于当前标签页');
  clearTimeout(pending.timer);
  client.pending=null;client.last=clock();
  try{
   if(error)pending.reject(Error(issue(String(error))));
   else pending.resolve({status:'succeeded',structuredContent:resultFor(client.session,pending.tool,value)});
  }catch{pending.reject(Error(invalid));}
  finally{if(pending.tool.toolName===release)client.session=null;}
  return {ready:true};
 }

 function forWorkspace(workspaceId,goalId,{preferChrome=false}={}){
  // The search and each selected product use separate tool sessions. Keep
  // the same authorized tab for all of them, even if another gains focus.
  const key=JSON.stringify([workspaceId,goalId]);
  let selectedClient;
  function available(){
   prune();
   return [...clients.values()].filter(c=>c.workspaceId===workspaceId&&c.goalId===goalId&&(!selectedClient||c.id===selectedClient));
  }
  async function invoke(toolId,input,options={}){
   const {tool,args}=protocol.prepare(toolId,input,options);
   // Pin an explicit handback even if its tab went away between the
   // retry and the first snapshot. Another open tab may use another account.
   prune();
   const choice=preferChrome&&handoffs.get(key);
   if(choice&&!selectedClient)selectedClient=choice.id;
   let peers=available();
   // A new goal can be scheduled before the SPA has opened its task tab.
   // Wait only for the initial join. Never replay an in-flight command or
   // switch browsers after the first snapshot.
   if(preferChrome&&!selectedClient&&tool.toolName===snapshot&&!peers.length){
    const until=Date.now()+Math.min(8000,timeoutMs);
    while(!peers.length&&Date.now()<until){await delay(150);peers=available();}
   }
   let client=peers.find(c=>c.session?.id===args.sessionId);
   if(tool.toolName===snapshot){
    if(client)throw Error('天猫会话已打开');
    client=peers.filter(c=>!c.session).sort((a,b)=>Number(b.visible)-Number(a.visible)||b.last-a.last)[0];
    if(!client)throw Error(peers.length?'天猫浏览器正在读取其他页面，请稍后重试。':offline);
    selectedClient=client.id;
    if(choice&&choice.id===client.id)handoffs.delete(key);
    client.session=protocol.begin(args);
   }else{
    if(!client)throw Error(offline);
    if(client.pending)throw Error('请等待当前天猫读取结束');
    if(tool.toolName!==release)checkAction(client.session,args);
   }
   const request={requestId:randomUUID(),tool:tool.toolName,args};
   return new Promise((resolve,reject)=>{
    const delay=tool.toolName===release?Math.min(8000,timeoutMs):timeoutMs;
    const timer=setTimeout(()=>drop(client,'天猫浏览器响应超时，请保持本任务页打开并重试。'),delay);
    client.pending={request,resolve,reject,timer,tool,deadline:clock()+delay};
   });
  }
  return {sites:()=>preferChrome||available().length?protocol.sites():[],
   definitions:()=>preferChrome||available().length?protocol.definitions():[],
   choose(clientId){
    const peers=available();
    if(!peers.some(c=>c.id===clientId&&!c.session&&!c.pending))throw Error(offline);
    handoffs.set(key,{id:clientId,until:clock()+timeoutMs});
   },
   owns:protocol.owns,invoke};
 }
 return {exchange,forWorkspace};
}
