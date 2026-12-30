// The deployment on the owner-only Site pins each item at build time.
// This namespace cannot read or update any visitor, job, or model catalog.
// Never enable the handler on an anonymously accessible deployment.
function sfMediaRange(field,n){
 if(!field)return [0,n-1];
 const match=/^bytes=(\d*)-(\d*)$/.exec(field.trim());
 if(!match||!match[1]&&!match[2])return null;
 const lo=match[1]?Number(match[1]):Math.max(0,n-Number(match[2]));
 const hi=match[1]&&match[2]?Math.min(n-1,Number(match[2])):n-1;
 return !Number.isSafeInteger(lo)||!Number.isSafeInteger(hi)||lo>=n||hi<lo?null:[lo,hi];
}
const sfMediaKey=sha=>'sofia/verified-media/v1/'+sha;
async function sfPinnedMedia(req,env,url,items){
 const bad=(message,status)=>new Response(message,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
 const name=url.pathname.slice('/sofia-media/v1/'.length);
 if(url.protocol!=='https:'||env.SOFIA_VIDEO_MODE!=='demo'||env.SOFIA_SITE_TRIALS!=='fayven-v4'||!env.BUCKET||
  !/^[a-z0-9][a-z0-9._-]{0,94}$/.test(name)||!Object.hasOwn(items,name))return bad('未找到文件。',404);
 const {type,bytes,sha,parts,cache}=items[name];
 const method=req.method;
 if(method==='POST'){
  if(req.headers.get('oai-authenticated-user-id')||req.headers.has('Origin')||
     req.headers.get('content-type')!=='application/octet-stream')return bad('只允许部署时核对原件。',403);
  const part=url.search.match(/^\?part=(0|[1-9]\d?)$/);
  if(!part||!parts[Number(part[1])])return bad('无此分段。',404);
  const [size,digest]=parts[Number(part[1])];
  if(Number(req.headers.get('content-length'))!==size||size>5*1024*1024)return bad('分段大小不符。',413);
  const chunk=new Uint8Array(await req.arrayBuffer());
  if(chunk.length!==size||await sfHash(chunk)!==digest)return bad('与发布清单不符。',422);
  const key=sfMediaKey(digest),old=await env.BUCKET.get(key);
  if(!old||old.size!==size||await sfHash(await old.arrayBuffer())!==digest){
   await env.BUCKET.put(key,chunk,{onlyIf:old?{etagMatches:old.etag}:{etagDoesNotMatch:'*'}});
  }
  const checked=await env.BUCKET.get(key);
  if(!checked||checked.size!==size||await sfHash(await checked.arrayBuffer())!==digest)return bad('暂未完成回读。',503);
  return sfReply({bytes:size,sha256:digest});
 }
 if(!['HEAD','GET'].includes(method)||url.search&&url.search!=='?download=1')return bad('仅支持读取。',405);
 const range=req.headers.get('Range'),span=sfMediaRange(range,bytes);
 if(!span)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+bytes}});
 const [a,b]=span,headers=new Headers({'Content-Type':type,'Accept-Ranges':'bytes','Content-Length':String(b-a+1),
  'Content-Disposition':(url.search?'attachment':'inline')+'; filename="'+name+'"','Referrer-Policy':'no-referrer',
  'Cache-Control':cache?'private, max-age=86400, no-transform':'private, no-store, no-transform',
  'Cross-Origin-Resource-Policy':'same-origin','X-Content-Type-Options':'nosniff','ETag':'"'+sha+'"'});
 if(range)headers.set('Content-Range','bytes '+a+'-'+b+'/'+bytes);
 const status=range?206:200;
 let cursor=0;
 const selected=[];
 for(const [length,digest] of parts){
  if(cursor<=b&&cursor+length>a)selected.push({digest,length,left:Math.max(0,a-cursor),right:Math.min(length,b+1-cursor)});
  cursor+=length;
 }
 if(cursor!==bytes||!selected.length)return bad('文件清单异常。',503);
 const fetchPart=async({digest,length,left,right})=>{
  const record=await env.BUCKET.get(sfMediaKey(digest));
  if(!record||record.size!==length)return null;
  const block=await record.arrayBuffer();
  if(await sfHash(block)!==digest)return null;
  return new Uint8Array(block,left,right-left);
 };
 // Delay the success status until the first requested bytes are verified.
 let chunk=await fetchPart(selected.shift());
 if(!chunk)return bad('文件正在核对，请稍后刷新。',503);
 if(method==='HEAD')return new Response(null,{status,headers});
 const body=new ReadableStream({
  async pull(c){
   if(!chunk)chunk=await fetchPart(selected.shift());
   if(!chunk){c.error(Error('媒体分段未通过回读。'));return}
   c.enqueue(chunk);chunk=null;
   if(!selected.length)c.close();
  }
 });
 return new Response(body,{status,headers});
}
