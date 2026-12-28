// Single-use, short-lived, two-direction ciphertext mailboxes.
// This service has no route to the source Site, no content keys, and no account API.
const enc=new TextEncoder();
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
const unhex=v=>Uint8Array.from(v.match(/../g),c=>parseInt(c,16));
const h={'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex,nofollow',
 'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'"};
const response=(code,body=null,type='text/plain; charset=utf-8')=>new Response(body,{status:code,headers:{...h,'Content-Type':type}});
const q=(env,sql,...args)=>env.DB.prepare(sql).bind(...args);
const service='Sofia render relay / v1';
const page=`<!DOCTYPE html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>索菲亚 · 渲染中转</title>
<style>*{box-sizing:border-box}body{color:#152035;font:16px/1.7 system-ui,sans-serif;background:#f5f7fb;margin:0}main{max-width:650px;margin:12vh auto;padding:28px}aside{font-weight:600;display:flex;gap:10px;align-items:center}aside:before{content:'';display:block;width:22px;height:22px;transform:rotate(45deg);border-radius:4px;background:linear-gradient(135deg,#70aaff,#0748c8)}h1{font-size:30px;margin:42px 0 6px}p{color:#485973;margin:0 0 22px}section{margin-top:28px;border:1px solid #dce3ef;background:white;border-radius:14px;padding:25px}strong{color:#1453b6}ol{padding-left:20px}li{margin:8px 0}small{color:#5c687c}</style>
<main><aside>AI 数字员工　/　索菲亚</aside><h1>渲染中转服务</h1><p>通过已授权的私站任务连接算家云。这里不能查看或下载影片。</p>
<section><strong>在视频任务中配对</strong><ol><li>核对分镜和三维资产，选择连接渲染节点。</li><li>在自己实例的 WebShell 执行配对命令，按提示输入一次性配对码。</li><li>回到私站查看进度、预演与成片。</li></ol><small>此页无需登录。请勿在聊天中分享密码或配对码。</small></section></main></html>`;
const names=/^(pack|runner|file(?:[0-9]|1[0-7])|master-go|halt|device|status|preview|master|preview-ok|master-ok)$/;
const privateSend=/^(pack|runner|file\d+|master-go|halt)$/;
const limit=k=>/^file/.test(k)?16777300:/^(preview|master)$/.test(k)?16777248:k==='pack'||k==='runner'?1048576:16384;
async function purge(env,id){
 const list=await env.BUCKET.list({prefix:'sealed/'+id+'/',limit:64});
 if(list.objects.length)await env.BUCKET.delete(list.objects.map(x=>x.key));
}
async function clear(env,id){
 // Revoke first. Remove all ciphertext including partially delivered stage files.
 await q(env,'UPDATE relay_sessions SET stopped=1 WHERE id=?',id).run();
 await purge(env,id);
 await q(env,'DELETE FROM relay_sessions WHERE id=? AND stopped=1',id).run();
}
async function sweep(env,now){
 const rows=await q(env,'SELECT id FROM relay_sessions WHERE expires<=? ORDER BY expires LIMIT 4',now).all();
 for(const r of rows.results)await clear(env,r.id);
}
async function relay(req,env,ctx){
 const url=new URL(req.url),p=url.pathname,now=Math.floor(Date.now()/1000);
 if(url.search||url.protocol!=='https:')return response(400);
 if(req.method==='GET'&&p==='/')return response(200,page,'text/html; charset=utf-8');
 if(req.method==='GET'&&p==='/health'){
  ctx.waitUntil(sweep(env,now));
  return response(200,JSON.stringify({api:1,service,client:BUILD}),'application/json');
 }
 if(req.method==='GET'&&p==='/client.zip'&&CLIENT)return response(200,Uint8Array.from(atob(CLIENT),c=>c.charCodeAt(0)),'application/zip');
 const m=/^\/v1\/([a-z0-9-]+)$/.exec(p);
 if(!m||!['GET','POST','PUT','DELETE'].includes(req.method))return response(404);
 const hdr=req.headers.get('x-render-ticket')||'';
 const auth=/^([a-f0-9]{32})\.(\d{10})\.(site|gpu)\.([a-f0-9]{64})$/.exec(hdr);
 if(!auth||!/^[0-9a-f]{64}$/.test(env.SOFIA_RELAY_AUTH||''))return response(401);
 const [,id,t,role,mac]=auth,until=+t;
 if(until<now||until>now+3600)return response(403);
 const key=await crypto.subtle.importKey('raw',unhex(env.SOFIA_RELAY_AUTH),{name:'HMAC',hash:'SHA-256'},false,['verify']);
 if(!await crypto.subtle.verify('HMAC',key,unhex(mac),enc.encode('sf10|'+id+'|'+t+'|'+role)))return response(403);
 const name=m[1],site=role==='site';
 if(site&&req.method==='POST'&&name==='open'){
  ctx.waitUntil(sweep(env,now));
  const row=await q(env,'INSERT OR IGNORE INTO relay_sessions(id,expires,issued) VALUES(?,?,?)',id,until,now).run();
  return response(row.meta.changes?201:409);
 }
 if(site&&req.method==='POST'&&name==='withdraw'){
  // This update and claim are mutually exclusive. The marker allows a lost
  // response to be retried, without opening a second channel on the same ID.
  const changed=await q(env,'UPDATE relay_sessions SET stopped=2 WHERE id=? AND expires=? AND expires>? AND stopped=0 AND lease IS NULL',id,until,now).run();
  if(!changed.meta.changes){
   const prior=await q(env,'SELECT stopped FROM relay_sessions WHERE id=? AND expires=? AND expires>?',id,until,now).first();
   if(!prior)return response(410);
   if(prior.stopped!==2)return response(409);
  }
  await purge(env,id);
  return response(204);
 }
 const entry=await q(env,'SELECT * FROM relay_sessions WHERE id=? AND expires=? AND stopped=0',id,until).first();
 // A status poll may race with withdrawal or arrive after its response
 // was lost. No worker may claim or read a withdrawn envelope. A signed
 // coordinator poll can safely see an empty status and retry the same CAS.
 if(!entry&&site&&name==='status'&&req.method==='GET'&&until>now){
  const closed=await q(env,'SELECT id FROM relay_sessions WHERE id=? AND expires=? AND stopped=2',id,until).first();
  if(closed)return response(204);
 }
 if(!entry||entry.expires<=now)return response(410);
 if(site&&req.method==='DELETE'&&name==='drop'){await clear(env,id);return response(204)}
 if(!site){
  const nonce=req.headers.get('x-render-lease')||'';
  if(!/^[a-f0-9]{64}$/.test(nonce))return response(403);
  const lease=hex(await crypto.subtle.digest('SHA-256',enc.encode(nonce)));
  if(name==='claim'&&req.method==='POST'){
   if(entry.issued+900<now)return response(410);
   if(entry.lease===lease)return response(200);
   const r=await q(env,'UPDATE relay_sessions SET lease=? WHERE id=? AND stopped=0 AND lease IS NULL AND expires>?',lease,id,now).run();
   return response(r.meta.changes?200:409);
  }
  if(!entry.lease||entry.lease!==lease)return response(403);
 }
 if(!names.test(name))return response(404);
 const write=req.method==='PUT';
 if(!write&&req.method!=='GET'||(write?site:!site)!==privateSend.test(name))return response(403);
 const object='sealed/'+id+'/'+name;
 if(!write){
  const r=await env.BUCKET.get(object);
  if(!r)return response(204);
  if(r.size>limit(name))return response(413);
  return response(200,r.body,'application/octet-stream');
 }
 const bytes=Number(req.headers.get('content-length'));
 if(!Number.isSafeInteger(bytes)||bytes<29||bytes>limit(name)||req.headers.get('content-type')!=='application/octet-stream')return response(413);
 if(entry.updates>420)return response(429);
 const buf=await req.arrayBuffer();
 if(buf.byteLength!==bytes)return response(400);
 const mutable=name==='status';
 const saved=await env.BUCKET.put(object,buf,mutable?{}:{onlyIf:{etagDoesNotMatch:'*'}});
 if(!saved){
  const r=await env.BUCKET.get(object);
  if(!r||r.size!==bytes)return response(409);
  const hash=b=>crypto.subtle.digest('SHA-256',b).then(hex);
  return response(await hash(buf)===await hash(await r.arrayBuffer())?200:409);
 }
 const result=await q(env,'UPDATE relay_sessions SET updates=updates+1 WHERE id=? AND expires>? AND stopped=0',id,now).run();
 if(!result.meta.changes){await env.BUCKET.delete(object);return response(410)}
 return response(201);
}
export default {async fetch(req,env,ctx){try{return await relay(req,env,ctx)}catch{return response(503)}}};
