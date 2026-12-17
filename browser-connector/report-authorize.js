const id=new URLSearchParams(location.search).get('request');
const approve=document.querySelector('#approve'),cancel=document.querySelector('#cancel');
const status=document.querySelector('#status'),sites=document.querySelector('#sites');
const send=(action,selected)=>new Promise((resolve,reject)=>{
 chrome.runtime.sendMessage({op:'reportApproval',id,action,sites:selected,priceRange:action==='approve'&&document.querySelector('#priceRange')?.checked===true,supervised:action==='approve'&&document.querySelector('#supervised')?.checked===true},reply=>{
  if(chrome.runtime.lastError||!reply)return reject(Error('扩展未响应，请回到工作台重试。'));
  if(reply.error)return reject(Error(reply.error));
  resolve(reply.value);
 });
});
send('review').then(request=>{
 document.querySelector('#scope').textContent=request.scope;
 document.querySelector('#workspace').textContent=request.workspaceName?
  request.workspaceName+'（'+request.workspace+'）':request.workspace;
 const rows=request.sites.map(row=>{
  const label=document.createElement('label'),box=document.createElement('input');
  box.type='checkbox';box.checked=row.selected;box.dataset.reportSite=row.site;
  const info=document.createElement('span'),name=document.createElement('strong'),url=document.createElement('small');
  name.textContent=row.name;url.textContent=row.endpoint;url.dir='ltr';
  info.append(name,url);label.append(box,info);sites.append(label);
  return {...row,box};
 });
 const chosen=()=>rows.filter(row=>row.box.checked);
 function controls(busy=false){
  const enabled=chosen().some(row=>row.site==='sycm')&&document.querySelector('#supervised').checked;
  document.querySelector('#priceOption').hidden=!enabled;
  if(!enabled)document.querySelector('#priceRange').checked=false;
  sites.disabled=cancel.disabled=busy;
  approve.disabled=busy||!chosen().length;
 }
 async function finish(connect){
  const selected=chosen();
  controls(true);status.textContent='';
  try{
   if(connect){
    // Request only the selected exact hosts, inside the user's click event.
    const origins=[request.origin,...selected.map(row=>row.origin)];
    if(!await chrome.permissions.request({origins}))throw Error('Chrome 未授权访问，请核对网站后重试。');
   }
   await send(connect?'approve':'cancel',selected.map(row=>row.site));
   status.textContent=connect?'已连接，请返回工作台。':'已取消连接。';
   window.close();
  }catch(error){status.textContent=error.message;controls();}
 }
 sites.onchange=document.querySelector('#supervised').onchange=()=>controls();
 approve.onclick=()=>finish(true);
 cancel.onclick=()=>finish(false);
 controls();
}).catch(error=>{status.textContent=error.message;});
