// The service credential admits the request to this private Site only. The
// application separately authenticates the rendering station, including payload.
const sfB64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const sfMediaPath=(id,digest)=>'sofia/v8/film/'+id+'/'+digest+'.mp4';
async function sfAuthenticate(req,env,path){
 const get=k=>req.headers.get('x-studio-'+k);
 const stamp=get('time'),nonce=get('id'),sig=get('proof'),type=get('kind'),build=get('build');
 if(req.method!=='POST'||!/^\d{13}$/.test(stamp)||Math.abs(Date.now()-Number(stamp))>90000||!sfId(nonce)||!/^[A-Za-z0-9+/]{86}==$/.test(sig)||!['film','read','archive'].includes(type)||!/^[a-z0-9.-]{2,40}$/.test(build))fail('节点请求无效。',403);
 const max=type==='archive'&&sfArchivePart.test(path)?SF_LIBRARY.block:path==='/upload'?24*1024**2:sfFrameRoute.test(path)?2*1024**2:20000;
 if(+req.headers.get('content-length')>max)fail('回传文件超限。',413);
 const blob=await req.arrayBuffer();
 if(blob.byteLength>max)fail('文件过大。',413);
 const digest=await sfHash(blob),job=get('job')||'',lease=get('lease')||'';
 const message=[path,stamp,nonce,type,build,job,lease,digest].join('\n');
 const key=await crypto.subtle.importKey('spki',sfB64(type==='archive'?SF_ARCHIVE_KEY:SF_PINNED_KEY),{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
 if(!await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},key,sfB64(sig),encoding.encode(message)))fail('节点签名不匹配。',403);
 const now=Date.now();
 const seen=await sfQuery(env,'INSERT OR IGNORE INTO sf8_envelopes(id,expires) VALUES(?,?)',nonce,now+200000).run();
 if(!seen.meta.changes)fail('重复请求。');
 if(Math.random()<.08)await sfQuery(env,'DELETE FROM sf8_envelopes WHERE expires<?',now).run();
 let body={};
 if(path!=='/upload'&&!sfFrameRoute.test(path)&&!sfArchivePart.test(path))try{body=JSON.parse(new TextDecoder().decode(blob))}catch{fail('节点消息不是 JSON。',400)}
 return {type,build,job,lease,blob,digest,body,now};
}
async function sfMachine(req,env,url){
 const path=url.pathname.slice(sfNode.length);
 const {type,build,job,lease,blob,digest,body,now}=await sfAuthenticate(req,env,path);
 if(path==='/check')return sfReply({api:2,mode:'sofia',readOnly:sfReadOnly(env),clock:now});
 if(sfReadOnly(env))fail('空间只读。',423);
 if(type==='film'&&path==='/link-test')return sfReply(await sfPairCheck(env,true));
 if(type==='film'&&path==='/link-pump')return sfLinkPump(env);
 if(type==='archive')return sfArchiveAdmin(env,path,{blob,body,digest});
 if(path.startsWith('/archive'))fail('此节点不能操作归档。',403);
 if(path==='/preview'||sfFrameRoute.test(path))return sfFrameSession(env,path,{job,lease,body,type,now,blob,digest});
 if(type==='film'&&path.startsWith('/proof-'))return sfProofTask(env,path,body,now);
 if(path==='/claim'||path==='/ping'||path==='/progress')await sfQuery(env,'INSERT INTO sf8_stations(kind,build,seen) VALUES(?,?,?) ON CONFLICT(kind) DO UPDATE SET build=excluded.build, seen=excluded.seen',type,build,now).run();
 const gpu=type==='film'&&body.gpu&&['/ping','/claim'].includes(path)?await sfUpdateGPU(env,body,now):null;
 if(path==='/ping')return sfReply({ok:true,...(gpu?{quote:gpu}:{})});
 if(path==='/claim'){
  await sfQuery(env,"UPDATE sf8_jobs SET state='failed',issue=CASE json_extract(data,'$.editorial.phase') WHEN 'directing' THEN '已保存定稿，分镜中断，未重复提交。' WHEN 'handoff' THEN '已保存定稿，分镜请求未发出。' WHEN 'revising' THEN '修订中断，已保留前版。' ELSE '请求超时，未自动重试。请核对本次用量。' END, updated=? WHERE kind=? AND state='writing' AND owner<>? AND updated<?",now,type,sfProofOwner,now-380000).run();
  await sfQuery(env,"UPDATE sf8_jobs SET state='failed',issue='节点未能按时完成。已保留原脚本，请检查后重试。',updated=?,lease=NULL WHERE kind=? AND ((state='rendering' AND until<? AND retries>=CASE WHEN kind='read' THEN 2 ELSE 3 END) OR (state IN ('queued','rendering') AND updated<?))",now,type,now,now-86400000).run();
  if(type==='film')await sfExpireGPU(env,now);
  const row=gpu?
    await sfQuery(env,"SELECT * FROM sf8_jobs WHERE kind='film' AND state='queued' AND json_extract(data,'$.production.quote')=? AND json_extract(data,'$.production.expires')>? ORDER BY created LIMIT 1",gpu,now).first():
    await sfQuery(env,"SELECT * FROM sf8_jobs WHERE kind=? AND json_extract(data,'$.production') IS NULL AND (kind='read' OR json_extract(data,'$.commission')=1) AND (state='queued' OR (state='rendering' AND until<? AND retries<3)) ORDER BY created LIMIT 1",type,now).first();
  if(!row)return sfReply({ticket:null});
  const ticket=crypto.randomUUID(),data=JSON.parse(row.data);
  if(gpu){
   const p=data.production;
   if(p.assetDigest&&p.assetDigest!==SF_LIBRARY.digest)fail('场景版本已变，请重新确认。');
   if(p.revision!==data.revision||p.maxCents!==sfBudget(body.gpu)||p.offer.program!==body.gpu.program||!p.attempt)fail('请重新确认费用和版本。');
   p.started=now;
  }
  const until=Math.min(now+180000,gpu?now+data.production.offer.limit*1000:Infinity);
  const ok=await sfQuery(env,"UPDATE sf8_jobs SET state='rendering',updated=?,lease=?,until=?,progress=1,retries=retries+1,data=? WHERE id=? AND data=? AND (state='queued' OR (state='rendering' AND until<?))",now,ticket,until,gpu?JSON.stringify(data):row.data,row.id,row.data,now).run();
  if(!ok.meta.changes)return sfReply({ticket:null});
  return sfReply({ticket:row.id,lease:ticket,...(type==='film'?{board:sfTake(data.board),digest:data.digest,...(gpu?{production:data.production}:{})}:{url:data.url})});
 }
 if(!sfId(job)||!sfId(lease))fail('任务不存在。',404);
 const row=await sfQuery(env,"SELECT * FROM sf8_jobs WHERE id=? AND kind=? AND state='rendering' AND lease=? AND until>?",job,type,lease,now).first();
 if(!row)fail('任务已停止或已交回。');
 const data=JSON.parse(row.data);
 const stop=data.production?data.production.started+data.production.offer.limit*1000:Infinity;
 if(now>=stop)fail('本轮费用许可已过期。');
 if(path==='/progress'){
  const progress=Math.min(99,Math.max(row.progress,Math.floor(Number(body.progress))||1));
  const ok=await sfQuery(env,"UPDATE sf8_jobs SET progress=?,updated=?,until=? WHERE id=? AND state='rendering' AND lease=?",progress,now,Math.min(now+180000,stop),job,lease).run();
  if(!ok.meta.changes)fail('任务已停止。');
  return sfReply({ok:true});
 }
 if(path==='/upload'&&type==='film'){
  const buf=new Uint8Array(blob);
  if(buf.length<12000||String.fromCharCode(...buf.slice(4,8))!=='ftyp')fail('需要 MP4 视频。',422);
  const key=sfMediaPath(job,digest);
  await env.BUCKET.put(key,blob,{httpMetadata:{contentType:'video/mp4'}});
  const read=await env.BUCKET.get(key);
  if(!read||read.size!==buf.length||await sfHash(await read.arrayBuffer())!==digest)fail('原片校验未通过。',502);
  return sfReply({sha256:digest,bytes:buf.length});
 }
 let result=null,issue=null;
 if(path==='/complete'&&type==='film'){
  const {sha256,bytes,frames,fps,width,height,blender,seconds}=body;
  const p=data.production;
  const mismatch=p?(frames!==p.frames||fps!==p.fps||width!==p.width||height!==p.height):(frames!==data.board.frames||fps!==24||![432,486,540,576,648,720,864,1080].includes(width)||width*16!==height*9);
  if(!/^[0-9a-f]{64}$/.test(sha256)||body.digest!==data.digest||mismatch||!/^\d+\.\d+\.\d+$/.test(blender)||!Number.isInteger(seconds)||seconds<1)fail('视频和本次分镜未匹配。',422);
  const key=sfMediaPath(job,sha256),obj=await env.BUCKET.get(key);
  if(!obj||obj.size!==bytes||await sfHash(await obj.arrayBuffer())!==sha256)fail('找不到本次已保存的原片。',422);
  result=sfProduced({sha256,bytes,frames,fps,width,height,blender,seconds,build,verified:true},data,body);
 }else if(path==='/complete'&&type==='read')result=sfCleanPage(body,data.url);
 else if(path==='/error'){
  if(type==='read'&&data.link&&row.retries<2&&/^(?:http5\d\d|reach_timeout|offline)$/.test(body.code)){
   const retry=await sfQuery(env,"UPDATE sf8_jobs SET state='queued',updated=?,progress=0,lease=NULL,until=NULL,issue=NULL WHERE id=? AND state='rendering' AND lease=? AND until>?",now,job,lease,now).run();
   if(!retry.meta.changes)fail('任务已停止。');
   return sfReply({saved:false,retrying:true});
  }
  issue=({login:'页面要求登录或验证，已停止。请使用本人浏览器核对原文。',denied:'网站拒绝自动访问，请在授权浏览器打开原文。',empty:'页面暂无可核实正文，请手动核对原页。',offline:'当前站点暂时无法访问，请核对网址或云端网络许可。',asset:'此镜头暂时没有匹配的三维资产。',render:'三维制作未完成，已保留本次脚本和分镜。'})[String(body.code)]||'执行节点出现问题，已停止。';
  if(type==='read'&&/^http[45]\d{2}$/.test(body.code)){
   const status=String(body.code).slice(4);
   issue='站外浏览器收到 HTTP '+status+'。'+(status[0]==='5'?'目标网站或网关暂时不可用，请稍后再试。':status==='429'?'该网站要求降低访问频率，本次已停止。':'请检查公开网址及访问许可。');
  }
  if(type==='read'&&body.code==='certificate')issue='浏览器未能核验网站证书，已停止连接。';
  if(type==='read'&&body.code==='reach_timeout')issue='等待网页响应超时，请稍后再试。';
  if(typeof issue!=='string')issue='执行节点出现问题，已停止。';
 }else fail('节点动作无效。',404);
 const saved=await sfQuery(env,"UPDATE sf8_jobs SET state=?,updated=?,progress=?,result=?,issue=?,lease=NULL,until=NULL WHERE id=? AND state='rendering' AND lease=? AND until>?",issue?'failed':'ready',Date.now(),issue?row.progress:100,result?JSON.stringify(result):null,issue,job,lease,Date.now()).run();
 if(!saved.meta.changes)fail('任务已停止。');
 return sfReply({saved:!issue,verified:result?.verified||false});
}
async function sfMedia(req,env,owner,name){
 const png=/^([0-9a-f-]+)\/([1-9]|1[0-6])\.png$/.exec(name);
 if(png&&sfId(png[1]))return sfReadStill(req,env,owner,png);
 const match=/^([0-9a-f-]+?)(-preview|-v[1-9]\d?-(?:preview|master))?(-download)?\.mp4$/.exec(name);
 if(!match||!sfId(match[1]))return httpError('找不到原片。',404);
 const row=await sfCurrent(env,owner,match[1])||await sfCurrent(env,sfProofOwner,match[1]);
 if(!row||row.kind!=='film')return httpError('找不到原片。',404);
 const data=JSON.parse(row.data),result=row.state==='ready'&&row.result?JSON.parse(row.result):null;
 const past=/^-v([1-9]\d?)-(preview|master)$/.exec(match[2]||'');
 const archived=past&&data.changes?.find(c=>c.revision===Number(past[1]));
 const meta=past?[archived?.preview,archived?.output].find(r=>r?.stage===past[2]):match[2]==='-preview'?data.preview:result;
 if(!meta||!meta.verified||!/^([0-9a-f]{64})$/.test(meta.sha256))return httpError('找不到原片。',404);
 const key=sfMediaPath(row.id,meta.sha256);
 const headers={'content-type':'video/mp4','cache-control':'private, no-store','accept-ranges':'bytes','x-content-type-options':'nosniff','cross-origin-resource-policy':'same-origin',etag:'"'+meta.sha256+'"'};
 if(match[3])headers['content-disposition']='attachment; filename="sofia-'+row.id+'-'+(meta.stage||'film')+'-v'+(meta.revision||1)+'.mp4"';
 let start=0,end=meta.bytes-1,status=200;
 const range=req.headers.get('range');
 if(range){
  const chunk=/^bytes=(\d*)-(\d*)$/.exec(range);
  if(!chunk||(!chunk[1]&&!chunk[2]))return new Response(null,{status:416,headers:{'content-range':'bytes */'+meta.bytes}});
  if(chunk[1]){
   start=Number(chunk[1]);
   if(chunk[2])end=Math.min(end,Number(chunk[2]));
  }else start=Math.max(0,meta.bytes-Number(chunk[2]));
  if(start>end)return new Response(null,{status:416,headers:{'content-range':'bytes */'+meta.bytes}});
  status=206;headers['content-range']='bytes '+start+'-'+end+'/'+meta.bytes;
 }
 const size=end-start+1;
 headers['content-length']=String(size);
 if(req.method==='HEAD')return new Response(null,{status,headers});
 const file=await env.BUCKET.get(key,{range:{offset:start,length:size}});
 if(!file||file.size!==meta.bytes)return httpError('原片读取失败。',503);
 return new Response(file.body||(await file.arrayBuffer()).slice(start,end+1),{status,headers});
}
