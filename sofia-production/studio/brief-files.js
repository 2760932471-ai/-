// Reuse the native attachment parser against a read-only, in-memory snapshot.
// Never commit its tentative goal or run the generic planning queue. Only the
// visitor-owned video brief keeps the approved files. No object path from JSON.
const sfUploadKey=(owner,sha)=>'sofia/v9/briefs/'+owner+'/'+sha;
async function sfBriefFiles(req,env,user,owner,uploads){
 if(uploads===undefined||Array.isArray(uploads)&&!uploads.length)return [];
 if(!Array.isArray(uploads)||uploads.length>8||uploads.some(x=>typeof x?.name!=='string'||typeof x?.base64!=='string'))
  fail('请检查委托附件。',422);
 const files=await openFiles(env.BUCKET,user,false);
 const scratch=createRuntime(files,vars(env,req));
 const input={text:'整理本次视频委托资料',executionMode:'flow',requestId:crypto.randomUUID(),attachments:uploads};
 const r=await scratch.route(new Request(req.url,{method:'POST',body:JSON.stringify(input),headers:{
  'X-Workspace-Id':'sofia','Content-Type':'application/json',Origin:new URL(req.url).origin
 }}),env,()=>{});
 if(!r.ok)fail('附件未通过工作台检查，请核对格式、大小和名称。',422);
 const {attachments}=await r.json();
 if(attachments?.length!==uploads.length)fail('附件未读取完整。',422);
 const rows=[];
 for(const [i,file] of attachments.entries()){
  const blob=sfB64(uploads[i].base64);
  if(!sfId(file.id)||blob.byteLength!==file.size)fail('附件内容已变化。',422);
  const sha=await sfHash(blob),key=sfUploadKey(owner,sha);
  await env.BUCKET.put(key,blob,{onlyIf:{etagDoesNotMatch:'*'},httpMetadata:{contentType:'application/octet-stream'}});
  const check=await env.BUCKET.get(key);
  if(!check||check.size!==file.size||await sfHash(await check.arrayBuffer())!==sha)fail('未核实附件保存结果，请重试。',503);
  const text=file.kind==='document'?sfWords(file.text,32000):'';
  rows.push({id:file.id,name:file.name,size:file.size,sha,text,kind:file.kind,clipped:!!text&&file.text.length>32000});
 }
 return rows;
}
async function sfReadBriefFile(req,env,owner,id,file){
 const row=sfId(id)&&sfId(file)&&await sfCurrent(env,owner,id);
 const info=row?JSON.parse(row.data):null;
 const stored=info?.intake&&info.uploads?.find(u=>u.id===file);
 if(!stored||!/^[\da-f]{64}$/.test(stored.sha))return httpError('附件不可用。',404);
 const match=await env.BUCKET.get(sfUploadKey(owner,stored.sha));
 if(!match||match.size!==stored.size)return httpError('未找到原附件。',404);
 const raw=await match.arrayBuffer();
 if(await sfHash(raw)!==stored.sha)return httpError('原附件校验失败。',503);
 return new Response(req.method==='HEAD'?null:raw,{headers:{'content-type':'application/octet-stream',
  'content-disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(stored.name).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16)),
  'cross-origin-resource-policy':'same-origin','x-content-type-options':'nosniff','cache-control':'private, no-store'}});
}
