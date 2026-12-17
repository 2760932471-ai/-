const id=new URLSearchParams(location.search).get('request'),status=document.querySelector('#status');
const approve=document.querySelector('#approve'),cancel=document.querySelector('#cancel');
let tmallOrigins,searchOrigin;
function send(op){
 return new Promise((resolve,reject)=>chrome.runtime.sendMessage({op,id},reply=>{
  if(chrome.runtime.lastError||!reply)return reject(Error('连接器未响应，请回到工作台重试。'));
  if(reply.error)return reject(Error(reply.error));resolve(reply.value);
 }));
}
send('searchGrantReview').then(request=>{
 document.querySelector('#scope').textContent=request.scope;
 document.querySelector('#workspace').textContent=request.workspace;
 if(request.searchOrigin){
  searchOrigin=request.searchOrigin;
  document.querySelectorAll('main > p')[1].textContent='插件需要核对当前工作台的空间和任务，只读取任务打开的 1688 搜索结果。请自行在原网站完成登录或验证。此权限不包含天猫和报表网站。';
 }
 if(request.tmallOrigins){
  tmallOrigins=request.tmallOrigins;
  document.querySelector('h1').textContent=document.title='连接天猫消费者洞察';
  const paragraphs=document.querySelectorAll('main > p');
  paragraphs[0].textContent='允许该工作空间的浏览器智能体在任务中打开天猫搜索和商品页，查看候选商品与可见评价。边界 BI 选品可按上新商品编号核对标题、已售和规格，不读取评价区。扩展会核对当前工作台的空间和任务，再将采集结果返回工作台分析。';
  paragraphs[1].textContent='Chrome 会请求访问此工作台及两个天猫站点。请在 Chrome 自行登录天猫。授权会保留，可在工作台的连接器中断开。1688 授权单独管理。';
 }
 approve.disabled=false;cancel.disabled=false;
}).catch(error=>{status.textContent=error.message;});
async function finish(op){
 approve.disabled=true;cancel.disabled=true;
 try{
  if(op==='approveSearch'&&searchOrigin&&!await chrome.permissions.request({origins:[searchOrigin]}))throw Error('请允许扩展核对当前工作台。');
  if(op==='approveSearch'&&tmallOrigins&&!await chrome.permissions.request({origins:tmallOrigins}))throw Error('请允许扩展核对当前工作台并访问天猫搜索页和商品页。');
  await send(op);status.textContent=op==='approveSearch'?'已连接，可以返回工作台。':'已取消连接。';window.close();}
 catch(error){status.textContent=error.message;approve.disabled=false;cancel.disabled=false;}
}
approve.onclick=()=>finish('approveSearch');
cancel.onclick=()=>finish('cancelSearch');
