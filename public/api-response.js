const problem=(message,status,code,retryable=false)=>Object.assign(new Error(message),{status,code,retryable});
function statusMessage(status){
 if(status===401)return '登录已失效，请刷新工作台并重新登录。';
 if(status===403)return '当前请求未获授权，请检查工作台登录或端口访问权限。';
 if(status===404)return '请求的文件或接口不存在，请检查工作空间及服务版本。';
 if(status>=500)return '工作台服务或转发连接暂时不可用，请稍后重新读取（HTTP '+status+'）。';
 return '请求失败（HTTP '+status+'），请稍后重试。';
}
async function jsonBody(response){
 const text=await response.text();let value;
 try{value=JSON.parse(text);}catch{
  if(!response.ok)throw problem(statusMessage(response.status),response.status,'http_error',response.status>=500);
  throw problem(text.trim()?'服务返回的内容不是完整 JSON，请检查工作台连接后重试。':'服务返回了空内容，请检查工作台连接后重试。',response.status,text.trim()?'invalid_json':'empty_response',true);
 }
 if(!response.ok){
  const error=problem(typeof value?.error==='string'?value.error:statusMessage(response.status),response.status,'http_error',response.status>=500);
  if(typeof value?.browserHandoffIssue==='string')error.browserHandoffIssue=value.browserHandoffIssue;
  throw error;
 }
 return value;
}
async function imageBody(response){
 let blob,selectedSkill;
 if(response.ok&&response.headers.get('content-type')?.split(';')[0]==='image/png')blob=await response.blob();
 else{
  // Support an older server while frontend and backend updates roll out.
  const value=await jsonBody(response);
  if(value?.mime!=='image/png'||typeof value.base64!=='string'||!value.base64.length||value.base64.length>28000000||!/^[A-Za-z0-9+/]+={0,2}$/.test(value.base64)){
   throw problem('图片接口没有返回有效的 PNG 文件。',response.status,'invalid_image');
  }
  try{blob=new Blob([Uint8Array.from(atob(value.base64),c=>c.charCodeAt(0))],{type:'image/png'});}catch{throw problem('图片内容不完整，请重新读取原图。',response.status,'invalid_image',true);}
  selectedSkill=value.selectedSkill;
 }
 const start=new Uint8Array(await blob.slice(0,8).arrayBuffer()),end=new Uint8Array(await blob.slice(-12).arrayBuffer());
 if(blob.size<45||![137,80,78,71,13,10,26,10].every((n,i)=>start[i]===n)||![0,0,0,0,73,69,78,68,174,66,96,130].every((n,i)=>end[i]===n)){
  throw problem('收到的 PNG 文件不完整，请重新读取原图。',response.status,'incomplete_image',true);
 }
 return {blob,...(selectedSkill?{selectedSkill}:{})};
}

// No mutation retries here. Only image readers may retry a transient GET.
export async function requestAPI(route,options={},workspace='default',send=globalThis.fetch){
 const {responseType,...init}=options,headers=new Headers(init.headers);
 headers.set('X-Workspace-ID',workspace);
 if(responseType==='image')headers.set('Accept','image/png');
 const controller=new AbortController();
 const timer=responseType==='image'?setTimeout(()=>controller.abort(),30000):null;
 try{
  const response=await send('/api/'+route,{...init,headers,credentials:'same-origin',cache:'no-store',
   ...(responseType==='image'?{signal:init.signal?AbortSignal.any([init.signal,controller.signal]):controller.signal}:{})});
  if(response.redirected)throw problem('请求被转到登录页或其他页面，请刷新工作台并检查登录状态。',response.status,'redirected');
  return await (responseType==='image'?imageBody(response):jsonBody(response));
 }catch(error){
  if(error.code&&error.status!==undefined)throw error;
  throw problem(controller.signal.aborted?'读取图片超时，请重新读取原图。':'连接工作台或读取响应失败，请检查连接后重试。',0,'network_error',true);
 }finally{if(timer)clearTimeout(timer);}
}
