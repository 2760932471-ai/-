const id=new URLSearchParams(location.search).get('request'),status=document.querySelector('#status');
const approve=document.querySelector('#approve'),cancel=document.querySelector('#cancel');
function send(op){
 return new Promise((resolve,reject)=>chrome.runtime.sendMessage({op,id},reply=>{
  if(chrome.runtime.lastError||!reply)return reject(Error('连接器未响应，请回到工作台重试。'));
  if(reply.error)return reject(Error(reply.error));resolve(reply.value);
 }));
}
send('searchGrantReview').then(request=>{
 document.querySelector('#scope').textContent=request.scope;
 document.querySelector('#workspace').textContent=request.workspace;
 approve.disabled=false;cancel.disabled=false;
}).catch(error=>{status.textContent=error.message;});
async function finish(op){
 approve.disabled=true;cancel.disabled=true;
 try{await send(op);status.textContent=op==='approveSearch'?'已连接，可以返回工作台。':'已取消连接。';window.close();}
 catch(error){status.textContent=error.message;approve.disabled=false;cancel.disabled=false;}
}
approve.onclick=()=>finish('approveSearch');
cancel.onclick=()=>finish('cancelSearch');
