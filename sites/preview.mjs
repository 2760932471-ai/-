// Local preview only. Never included in the deployed Worker archive.
import http from 'node:http';
import worker from './dist/server/index.js';
class PreviewStore{
 docs=new Map();
 async get(key){
  const row=this.docs.get(key);if(!row)return null;
  const {etag,bytes}=row;
  return {etag,size:bytes.length,json:async()=>JSON.parse(bytes.toString()),arrayBuffer:async()=>Uint8Array.from(bytes).buffer};
 }
 async put(key,val,{onlyIf:c}={}){
  const prev=this.docs.get(key)?.etag;
  if((c?.etagMatches&&prev!==c.etagMatches)||(c?.etagDoesNotMatch==='*'&&prev))return null;
  const etag=crypto.randomUUID();this.docs.set(key,{bytes:Buffer.from(val),etag});return {etag};
 }
}
const env={BUCKET:new PreviewStore()};
http.createServer(async(req,res)=>{
 try{
  const bytes=[];for await(const b of req)bytes.push(b);
  const origin=req.headers.origin||'http://'+req.headers.host;
  const headers=new Headers(req.headers);headers.set('oai-authenticated-user-id','preview-operator');
  const web=await worker.fetch(new Request(origin+req.url,{method:req.method,headers,body:bytes.length?Buffer.concat(bytes):undefined}),env,{});
  res.writeHead(web.status,Object.fromEntries(web.headers));res.end(Buffer.from(await web.arrayBuffer()));
 }catch{res.writeHead(500);res.end('请检查本地预览')}
}).listen(Number(process.env.PORT)||4173,'0.0.0.0');
