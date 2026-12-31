// Private R1 bytes are part of the versioned source. The immutable object-store
// mirror serves selected members from their stored byte ranges, never a caller key.
const sfArchivePart=/^\/archive\/(0|[1-9]\d?)$/;
const sfArchiveCheck=/^\/archive-check\/(0|[1-9]\d?)$/;
const sfArchiveKey=entry=>'sofia/archive/v4r1/'+entry.sha256;
const sfArchiveSeal=()=>sfArchiveKey({sha256:SF_LIBRARY.digest})+'.ready';
async function sfArchiveReady(env){
 const marker=await env.BUCKET.get(sfArchiveSeal());
 if(!marker)return false;
 const {size,digest}=await marker.json();
 return size===SF_LIBRARY.size&&digest===SF_LIBRARY.digest;
}
async function sfArchiveAdmin(env,path,{blob,body,digest}){
 const {blocks,digest:release,size}=SF_LIBRARY;
 const put=sfArchivePart.exec(path),check=sfArchiveCheck.exec(path);
 if(put||check){
  const part=blocks[Number((put||check)[1])];
  if(!part)fail('分块不在当前版本中。',404);
  const key=sfArchiveKey(part);
  if(put){
   if(blob.byteLength!==part.bytes||digest!==part.sha256)fail('归档数据与发布清单不一致。',422);
   await env.BUCKET.put(key,blob,{onlyIf:{etagDoesNotMatch:'*'},httpMetadata:{contentType:'application/octet-stream'}});
  }
  const file=await env.BUCKET.get(key);
  if(!file||file.size!==part.bytes)fail('归档分块缺失。',404);
  const bytes=await file.arrayBuffer();
  if(await sfHash(bytes)!==part.sha256)fail('归档回读校验未通过。',503);
  if(check)return new Response(bytes,{headers:{'content-type':'application/octet-stream','cache-control':'private, no-store','x-content-type-options':'nosniff'}});
  return sfReply({ok:true,size:part.bytes,sha256:part.sha256});
 }
 if(path==='/archive-seal'){
  if(body?.digest!==release)fail('版本不匹配。',422);
  for(const part of blocks){
   const obj=env.BUCKET.head?await env.BUCKET.head(sfArchiveKey(part)):await env.BUCKET.get(sfArchiveKey(part));
   if(!obj||obj.size!==part.bytes)fail('归档尚未传完。',409);
  }
  await env.BUCKET.put(sfArchiveSeal(),JSON.stringify({size,digest:release}));
 }
 if(path==='/archive-status'||path==='/archive-seal')return sfReply({size,digest:release,parts:blocks.length,online:await sfArchiveReady(env)});
 if(path==='/archive-download'&&body?.digest===release)
  return sfArchiveFile(new Request('https://archive.invalid/library'),env,SF_LIBRARY.zip);
 fail('没有这个归档操作。',404);
}
async function sfArchiveIndex(env,owner){
 const {rows,spaces,version,size,digest,zip}=SF_LIBRARY;
 if(!await sfArchiveReady(env))return httpError('整库正在核对，请稍后再打开。',503);
 const catalogue=sfCatalogue();
 let made,unavailable=false;
 try{made=await sfModels(env,owner)}catch{unavailable=true}
 return sfReply({version,rows:rows.map((r,i)=>({...r,casting:catalogue[i]})),spaces,size,digest,zip,online:true,supplement:sfSupplementIndex(),readOnly:sfReadOnly(env),...(unavailable?{madeUnavailable:true}:{made})});
}
async function sfArchiveFile(req,env,name){
 const {media,blocks,block,zip,digest,size}=SF_LIBRARY;
 const entry=name===zip?{offset:0,bytes:size,sha256:digest}:Object.hasOwn(media,name)?media[name]:null;
 if(!entry||!name||!/^[\w.\/-]+$/.test(name))return httpError('此文件未列入归档。',404);
 if(!await sfArchiveReady(env))return httpError('归档未完成，暂时无法下载。',503);
 const suffix=name.slice(name.lastIndexOf('.')+1);
 const mime=({glb:'model/gltf-binary',jpg:'image/jpeg',png:'image/png',csv:'text/csv; charset=utf-8',txt:'text/plain; charset=utf-8',zip:'application/zip',blend:'application/octet-stream'})[suffix];
 if(!mime)return httpError('没有此格式。',404);
 const headers={'content-type':mime,'cache-control':'private, no-store','cross-origin-resource-policy':'same-origin','x-content-type-options':'nosniff','accept-ranges':'bytes',etag:'"'+entry.sha256+'"'};
 if(!['jpg','png','txt'].includes(suffix))headers['content-disposition']='attachment; filename="'+name.split('/').pop()+'"';
 let start=0,end=entry.bytes-1,status=200;
 const range=req.headers.get('range');
 if(range&&(!req.headers.has('if-range')||req.headers.get('if-range')===headers.etag)){
  const m=/^bytes=(\d{0,15})-(\d{0,15})$/.exec(range);
  if(m&&m[1]){start=+m[1];if(m[2])end=Math.min(+m[2],end)}
  else if(m&&m[2])start=Math.max(entry.bytes-Number(m[2]),0);
  else start=entry.bytes;
  if(start>end)return new Response(null,{status:416,headers:{...headers,'content-range':'bytes */'+entry.bytes}});
  status=206;headers['content-range']='bytes '+start+'-'+end+'/'+entry.bytes;
 }
 headers['content-length']=String(end-start+1);
 if(req.method==='HEAD')return new Response(null,{status,headers});
 let at=start+entry.offset;
 const limit=end+entry.offset+1;
 const stream=new ReadableStream({
  async pull(ctrl){
   if(at>=limit){ctrl.close();return}
   const i=Math.floor(at/block),slice=blocks[i],offset=at-i*block,length=Math.min(limit-at,slice.bytes-offset);
   const object=await env.BUCKET.get(sfArchiveKey(slice),{range:{offset,length}});
   if(!object||object.size!==slice.bytes)throw Error('缺少已归档文件');
   const bytes=await object.arrayBuffer();
   if(bytes.byteLength!==length&&bytes.byteLength!==slice.bytes)throw Error('分段大小错误');
   ctrl.enqueue(bytes.byteLength===length?new Uint8Array(bytes):new Uint8Array(bytes,offset,length));
   at+=length;
   if(at===limit)ctrl.close();
  }
 });
 return new Response(stream,{status,headers});
}

// F1 is a separate, read-only supplement. Never replace or repack R1.
function sfSupplementIndex(){
 const {zip,version,rows,digest,bytes}=SF_KITCHEN;
 return {zip,version,rows,digest,bytes};
}
async function sfSupplementFile(req,name){
 const {zip,rows,bytes,digest,offsets,pieces,off,last}=SF_KITCHEN;
 const photo=rows.find(r=>r.photo==='preview/'+name);
 if(name!==zip&&!photo)return httpError('该文件未登记。',404);
 const size=photo?offsets[photo.photo].size:bytes,sha=photo?photo.picture:digest;
 const headers={'Content-Length':String(size),'Cache-Control':'private, no-store','ETag':'"'+sha+'"',
   'Content-Type':photo?'image/jpeg':'application/zip',
   'Content-Disposition':(photo?'inline':'attachment')+'; filename="'+name+'"',
   'X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'};
 if(req.method==='HEAD')return new Response(null,{headers});
 let data;
 if(photo){
  const begin=offsets[photo.photo].at-off;
  data=sfB64(last).slice(begin,begin+size);
 }else{
  data=new Uint8Array(bytes);
  let at=0;
  for(let i=0;i<rows.length;i++){
   const head=sfB64(pieces[i]),model=await sfFitBytes(rows[i].source);
   data.set(head,at);at+=head.length;
   data.set(model,at);at+=model.length;
  }
  if(at!==off)fail('补件包长度不符，请核对归档。',503);
  data.set(sfB64(last),off);
 }
 if(data.length!==size||await sfHash(data)!==sha)fail('补件文件校验失败，未下载。',503);
 return new Response(data,{headers});
}
