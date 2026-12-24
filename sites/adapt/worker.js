const encoding=new TextEncoder();
function fail(message,status=409,code='SITE_STORAGE'){throw Object.assign(Error(message),{status,code})}
const httpError=(error,status)=>Response.json({error},{status,headers:{'cache-control':'no-store'}});
const conflict='空间有其他操作正在保存，请稍后刷新再试。';
async function openFiles(bucket,user,write){
 if(!bucket)fail('未连接站点文件存储，已停止写入。',503);
 const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',encoding.encode(user)));
 const prefix='workbench/v1/'+Array.from(hash,n=>n.toString(16).padStart(2,'0')).join('')+'/';
 const key=prefix+'files.json',owner=crypto.randomUUID();
 const saved=await bucket.get(key);
 let snapshot;
 try{snapshot=saved?await saved.json():{format:1,entries:{}}}catch{fail('文件索引读取失败，已保留原始数据。',503)}
 if(snapshot?.format!==1||typeof snapshot.entries!=='object'||(saved&&!snapshot.entries?.['/studio/workspaces.json']?.text))fail('工作台存档不完整，已阻止覆盖。',503);
 const entries=new Map(Object.entries(snapshot.entries)),blobs=new Map(),pending=new Map();
 let etag=saved?.etag,locked=!!(snapshot.lease?.until>Date.now()),leased=false,queue=Promise.resolve();
 if(locked&&write)fail(conflict);
 const exists=p=>entries.has(p)||[...entries.keys()].some(k=>k.startsWith(p+'/'));
 const missing=()=>fail('文件不存在。',404,'ENOENT');
 const get=p=>entries.get(p)||missing();
 function stat(p,opts){
  const e=entries.get(p);if(!e&&!exists(p)){if(opts?.throwIfNoEntry===false)return;missing()}
  const dir=!e||!!e.dir;
  return {isDirectory:()=>dir,isFile:()=>!dir,isSymbolicLink:()=>false,size:e?.size||0,mtimeMs:e?.mtime||0,mtime:new Date(e?.mtime||0),mode:dir?0o700:0o600};
 }
 function put(p,x,o){
  if(o?.flag==='wx'&&exists(p))fail('文件已存在',409,'EEXIST');
  if(!p.startsWith('/studio/'))fail('目录不可写。',403);
  const e={mtime:Date.now()};
  if(typeof x==='string'){if(entries.get(p)?.text===x)return;e.text=x;e.size=encoding.encode(x).length}
  else{e.blob=crypto.randomUUID();e.size=x.byteLength;pending.set(e.blob,x);blobs.set(e.blob,x)}
  entries.set(p,e)
 }
 function read(p){
  const e=get(p);if(typeof e.text==='string')return e.text;
  if(e.blob&&blobs.has(e.blob))return blobs.get(e.blob);
  fail('请异步读取原始文件。',409);
 }
 async function load(p){
  const e=get(p);
  if(e.blob&&!blobs.has(e.blob)){
   const object=await bucket.get(prefix+'file/'+e.blob);
   if(!object||object.size!==e.size)fail('原始文件暂不可读。',503);
   blobs.set(e.blob,new Uint8Array(await object.arrayBuffer()));
  }
  return read(p)
 }
 function move(p,q){const e=get(p);if(!q.startsWith('/studio/'))fail('路径无效',400);if(typeof e.text!=='string'||e.text!==entries.get(q)?.text)entries.set(q,e);entries.delete(p)}
 function mkdir(p){if(!exists(p))entries.set(p,{dir:true,mtime:Date.now()})}
 function remove(p,o){if(!o?.force&&!exists(p))missing();if(o?.recursive)for(const k of entries.keys())if(k.startsWith(p+'/'))entries.delete(k);entries.delete(p)}
 const serialize=()=>Object.fromEntries([...entries].sort(([a],[b])=>a<b?-1:a>b?1:0));
 let start=JSON.stringify(serialize());
 async function save(lease){
  if(locked)return;
  const files=serialize(),serialized=JSON.stringify(files);
  if(!lease&&!leased&&serialized===start)return;
  const payload=JSON.stringify({format:1,entries:files,...(lease?{lease:{owner,until:Date.now()+330000}}:{})});
  if(encoding.encode(payload).length>18*1024*1024)fail('空间文件索引过大，请导出资料后清理。',413);
  for(const [id,bytes] of pending){await bucket.put(prefix+'file/'+id,bytes);pending.delete(id)}
  let object;
  try{object=await bucket.put(key,payload,{onlyIf:etag?{etagMatches:etag}:{etagDoesNotMatch:'*'}})}
  catch{fail('站点存储暂不可写，当前操作尚未确认。请稍后刷新。',503)}
  if(!object)fail(conflict);
  etag=object.etag;start=serialized;leased=lease;
 }
 function checkpoint(){
  if(!write)fail('读取时禁止调用外部服务。',403);
  return queue=queue.then(()=>save(true));
 }
 return {stat,load,read,move,mkdir,exists,remove,put,checkpoint,
  async finish(commit){await queue;if(commit||leased)await save(false)}};
}
function vars(env){
 const allowed={AGENT_ALLOWED_HOSTS:'api.openai.com,generativelanguage.googleapis.com'};
 for(const [k,v] of Object.entries(env))if(typeof v==='string'&&/^(?:AGENT_ALLOWED_HOSTS|(?:AGENT|IMAGE|MODEL|CONNECTOR|SEARCH)_SECRET_[A-Z0-9_]{1,60})$/.test(k))allowed[k]=v;
 return allowed
}
function asset(p,method){
 if(p==='/')p='/index.html';
 if(p==='/report-computer.zip')return Response.redirect('https://github.com/2760932471-ai/-/raw/e6d48223451bccfb8d86020790e9a4348e23d471/public/report-computer.zip',302);
 if(!Object.hasOwn(assets,p))return new Response('未找到页面',{status:404});
 const [mime,data]=assets[p];
 const headers={'Content-Type':mime,'Cache-Control':'private, no-cache','X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin'};
 if(mime.startsWith('text/html'))headers['Content-Security-Policy']=p==='/demo/muyaju'?
  "connect-src 'none'; object-src 'none'; base-uri 'none'":
  "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; media-src 'self' blob: data:; font-src 'self' data:; connect-src 'self' blob: data:; frame-src 'self' blob:; object-src 'none'; base-uri 'none'";
 if(method==='HEAD')return new Response(null,{headers});
 const raw=atob(data),bytes=new Uint8Array(raw.length);
 for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
 return new Response(new Response(bytes).body.pipeThrough(new DecompressionStream('gzip')),{headers});
}
export default {
 async fetch(request,env,ctx){
  const url=new URL(request.url);
  if(!url.pathname.startsWith('/api/'))return asset(url.pathname,request.method);
  const user=request.headers.get('oai-authenticated-user-id');
  if(!user)return httpError('请先登录此私有站点。',401);
  const write=request.method!=='GET';
  if(write){
   const origin=request.headers.get('origin'),site=request.headers.get('sec-fetch-site');
   if((origin&&origin!==url.origin)||(site&&site!=='same-origin'))return httpError('请从本站提交修改。',403);
   if(!/^application\/json\b/i.test(request.headers.get('content-type')||'')&&request.body)return httpError('请使用 JSON 提交。',415);
  }
  let files,finishing=false;
  try{
   files=await openFiles(env.BUCKET,user,write);
   const response=await createRuntime(files,vars(env)).route(request);
   finishing=true;await files.finish(response.ok);
   return response;
  }catch(e){
   if(files&&!finishing)try{await files.finish(false)}catch{}
   if(e?.code==='SITE_STORAGE'||e?.status&&e.status<500||e?.status===503&&e.code!=='ERR_INVALID_ARG_TYPE')return httpError(String(e.message).slice(0,380),e.status);
   if(e instanceof TypeError||e instanceof ReferenceError||e instanceof SyntaxError||e instanceof RangeError){
    console.error('工作台请求失败',e.name,e.stack?.split('\n').slice(1,4).join('\n'));
    return httpError('工作台处理失败，已保留存档。请稍后重试。',500);
   }
   return httpError(String(e.message||'请求未完成').slice(0,280),400);
  }
 }
};
