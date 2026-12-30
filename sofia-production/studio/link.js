// The private Worker is the only coordinator. The public relay can validate
// transport tickets but never receives the encryption root or a Site credential.
const sfPairPhases={packing:'校验并打包本次选材',pair:'等待 WebShell 配对',assets:'下载并校验本次选材',benchmark:'4090 实测 24 帧',preview:'动作预演',review:'私站回读预演',master:'正式片渲染',return:'核对原片',complete:'回传完成',failed:'未完成',stopped:'已停止'};
const sfPairIssues={setup:'启动程序核验未通过。请确认客户端版本和网络。',assets:'选材下载或模型摘要核对失败。',benchmark:'基准失败。请核对独占 4090、OptiX、显存和 Blender 5.1.2。',preview:'动作预演中断。请查看节点最后的 Blender 输出。',master:'正式片渲染中断。已回传的预演仍可回看。',time:'达到本次程序时间上限，节点已停止。',encode:'编码或解码核验失败，未收为成片。',return:'回传中断。没有把未核验文件标记为完成。',approve:'等待私站确认预演超时，未自动追加制作。',stopped:'节点已停止。'};
const sfHex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
const sfUnhex=v=>Uint8Array.from(v.match(/../g),x=>parseInt(x,16));
const sfShortCode=b=>btoa(String.fromCharCode(...b)).replaceAll('/','_').replaceAll('+','-').replace(/=+$/,'');
function sfLinkBase(env){
 const base=env.SOFIA_RELAY_ORIGIN||'';
 if(!/^https:\/\/[a-z0-9][a-z0-9.-]*\.chatgpt\.site$/.test(base)||![env.SOFIA_RELAY_AUTH,env.SOFIA_PAIR_VAULT].every(x=>/^[\da-f]{64}$/.test(x||''))||env.SOFIA_RELAY_AUTH===env.SOFIA_PAIR_VAULT)
  fail('尚未启用独立加密中转。',503);
 return base;
}
async function sfLinkHmac(key,content){
 const k=await crypto.subtle.importKey('raw',sfUnhex(key),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 return new Uint8Array(await crypto.subtle.sign('HMAC',k,encoding.encode(content)));
}
async function sfLinks(env,p){
 const base=sfLinkBase(env);
 const session=p.session,t=p.deadline;
 if(!/^[a-f0-9]{32}$/.test(session)||!Number.isSafeInteger(t)||t<=Math.floor(Date.now()/1000))fail('配对已过期，未重新派单。',410);
 const mac=role=>sfLinkHmac(env.SOFIA_RELAY_AUTH,'sf10|'+session+'|'+t+'|'+role);
 const auth=session+'.'+t+'.site.'+sfHex(await mac('site'));
 const secret=await sfLinkHmac(env.SOFIA_PAIR_VAULT,'sf10-sealed|'+session+'|'+t);
 const key=await crypto.subtle.importKey('raw',secret,{name:'AES-GCM'},false,['encrypt','decrypt']);
 async function code(){
  const buf=new Uint8Array(84);buf.set(sfUnhex(session));new DataView(buf.buffer).setUint32(16,t);
  buf.set(await mac('gpu'),20);buf.set(secret,52);
  return sfShortCode(buf);
 }
 const aad=k=>encoding.encode('sf10|'+session+'|'+k);
 async function send(k,method='GET',body,duplicate=false){
  let r;
  try{
   r=await fetch(base+'/v1/'+k,{method,redirect:'error',headers:{'x-render-ticket':auth,'content-type':'application/octet-stream'},body,signal:AbortSignal.timeout(20000)});
  }catch{fail('加密中转未连接。请核对网络，稍后再同步。',503)}
  if(duplicate&&r.status===409)return null;
  if(k==='withdraw'&&r.status===409)fail('设备已领取或派单已停止，未重新派单。请同步进度。',409);
  if(!r.ok)fail('加密中转未完成「'+k+'」请求（HTTP '+r.status+'）。',r.status===410?410:503);
  if(method!=='GET'||r.status===204)return null;
  if(+r.headers.get('content-length')>16777244)fail('回传长度超过允许范围。',422);
  const data=new Uint8Array(await r.arrayBuffer());
  if(data.length<29||data.length>16777244)fail('回传长度不正确。',422);
  try{return new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:data.subarray(0,12),additionalData:aad(k)},key,data.subarray(12)))}
  catch{fail('加密回传校验未通过。',422)}
 }
 async function put(k,v,duplicate=false){
  const raw=v instanceof Uint8Array?v:encoding.encode(JSON.stringify(v));
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const cipher=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(k)},key,raw));
  const body=new Uint8Array(cipher.length+12);
  body.set(iv);body.set(cipher,12);
  return send(k,'PUT',body,duplicate);
 }
 async function read(k){
  const data=await send(k);if(!data)return;
  if(data.byteLength>16384)fail('回执过长。',422);
  try{return JSON.parse(new TextDecoder().decode(data))}catch{fail('节点回执格式异常。',422)}
 }
 return {put,read,raw:send,code,open:()=>send('open','POST'),drop:()=>send('drop','DELETE')};
}
async function sfPairCheck(env,full=false){
 const base=sfLinkBase(env);
 let header;
 try{
  const r=await fetch(base+'/health',{redirect:'error',signal:AbortSignal.timeout(9000)});
  if(r.ok)header=await r.json();
 }catch{}
 if(!header||header.api!==1||header.client!==SF_LINK_BUILD.client)fail('请核对中转网络和启动程序版本。',503);
 if(full){
  const link=await sfLinks(env,{session:sfHex(crypto.getRandomValues(new Uint8Array(16))),deadline:Math.floor(Date.now()/1000)+180});
  await link.open();
  try{await link.put('file0',crypto.getRandomValues(new Uint8Array(1024)))}finally{await link.drop()}
 }
 return {available:true,client:header.client.slice(0,12),station:false};
}
function sfConnectLine(env){
 const base=sfLinkBase(env),check=SF_LINK_BUILD.client;
 if(!/^[a-f0-9]{64}$/.test(check))fail('启动包有误。',503);
 // No credential or token in the command line or terminal history.
 return "cd \"$HOME/sj-tmp/sofia-p9\" && (umask 077; L=$(mktemp ./link-XXXXXX) && curl -fsS --max-time 40 '"+base+"/client.zip' -o \"$L\" && printf '%s  %s\\n' '"+check+"' \"$L\" | sha256sum -c - && python3 -IB \"$L\")";
}
async function sfFitBytes(id){
 const fit=Object.hasOwn(SF_FITTINGS,id)&&SF_FITTINGS[id];
 if(!fit)fail('当前补件未入库。',404);
 const stream=new Response(sfB64(fit.gz)).body.pipeThrough(new DecompressionStream('gzip'));
 const raw=new Uint8Array(await new Response(stream).arrayBuffer());
 if(raw.length!==fit.bytes||await sfHash(raw)!==fit.sha)fail('补件版本不匹配，请核对。',422);
 return raw;
}
async function sfPairFile(env,id,fit,owner,sha){
 if(sfMadeID.test(id)){
  if(fit||!owner||!/^[0-9a-f]{64}$/.test(sha))fail('自建模型版本不符。',422);
  return sfReadModel(env,owner,id,sha);
 }
 const row=SF_LIBRARY.rows.find(r=>r.id===id);
 if(!row)fail('未登记的选材。');
 if(fit){
  if(row.fit?.base!==row.sha||row.fit?.sha!==fit)fail('补件与本镜不匹配。',422);
  return sfFitBytes(id);
 }
 const response=await sfArchiveFile(new Request('https://archive.invalid/selected'),env,row.file);
 if(!response.ok)fail('对应模型缺失，请核对私站归档。');
 const b=new Uint8Array(await response.arrayBuffer());
 if(await sfHash(b)!==row.sha)fail('选中模型与资产库记录不符。',422);
 return b;
}
function sfPairCommand(env,p,link){
 if(p.phase!=='pair'||p.created+895000<Date.now())fail('此配对码已使用或过期。');
 return link.code().then(code=>sfReply({code,command:sfConnectLine(env),expires:p.created+900000}));
}
const sfPairSave=(env,row,state,data,progress,issue=null,result=null)=>sfQuery(env,
 `UPDATE sf8_jobs SET state=?,updated=?,progress=?,data=?,issue=?,result=?,until=?,lease=NULL
 WHERE id=? AND owner=? AND state=? AND data=? AND updated=?`,state,Date.now(),progress,JSON.stringify(data),issue,
 result?JSON.stringify(result):null,state==='rendering'?data.pair.deadline*1000:null,row.id,row.owner,row.state,row.data,row.updated).run();
async function sfPairBegin(req,env,user,owner,row,data,body){
 if(row.kind!=='film'||data.commission||row.state!=='draft'||data.board?.version!==4||!data.plan?.canFilm||data.checks?.length||
    data.digest!==body.digest||data.revision!==body.revision||data.pairGeneration!==body.pairGeneration||data.pair||data.production||data.acceptedAt)
  fail('请先确认最新的分镜、引用和三维选材。',409);
 if(body.confirmed!==true||body.existingOnly!==true||![1200,2100].includes(body.seconds)||body.master!==true||body.autoAfterPreview!==true)
  fail('请明确确认已开设备、20 或 35 分钟程序总时限和预演核验后的正式片。',422);
 const ctx=await sfContext(req,env,user);
 const source=await sfSource(env,owner,ctx,{source:data.source.id,revision:data.source.revision});
 if(!source)fail('来源授权已变化。');
 await sfValidateShoot(data,env,ctx,source,body);
 await sfPairCheck(env);
 const board=sfTake(data.board),boardText=JSON.stringify(board);
 const files=[...new Set(board.shots.flatMap(s=>s.cast.map(c=>c.id)))];
 if(files.length<1||files.length>18||board.shots.length>16||board.shots.length<2||!Number.isSafeInteger(board.frames)||board.frames>2160||board.frames<1)fail('本轮最多 90 秒、16 镜、18 件选材。',422);
 const start=Date.now();
 const p=data.pair={created:start,session:sfHex(crypto.getRandomValues(new Uint8Array(16))),deadline:Math.floor(start/1000)+3300,
  phase:'packing',seconds:body.seconds,master:true,previewId:crypto.randomUUID(),masterId:crypto.randomUUID(),files,stage:'preview',runner:SF_LINK_BUILD.runner};
 sfAudit(data,'authorised','仅用已开 4090，基准、预演和正式片共用 '+(p.seconds/60)+' 分钟。预演通过回读核验后才允许进入正式片。');
 const reserved=await sfPairSave(env,row,'rendering',data,0);
 if(!reserved.meta.changes)fail('此任务已更新，未重复派单。');
 const fresh=await sfCurrent(env,owner,row.id);
 if(fresh.state!=='rendering'||JSON.parse(fresh.data).pair?.session!==p.session)fail('任务已停止。');
 const link=await sfLinks(env,p);
 try{
  await link.open();
  const runner=sfB64(SF_LINK_RUNNER);
  if(await sfHash(runner)!==p.runner)fail('渲染程序版本错误。',422);
  await link.put('runner',runner);
  const versions=new Map(),digests=new Map();
  for(const item of board.shots.flatMap(s=>s.cast)){
   if(versions.has(item.id)&&versions.get(item.id)!==item.fit)fail('相邻镜头的主件版本不一致。',422);
   if(digests.has(item.id)&&digests.get(item.id)!==item.sha)fail('模型文件版本不一致。',422);
   digests.set(item.id,item.sha);
   versions.set(item.id,item.fit);
  }
  for(let i=0;i<files.length;i++)await link.put('file'+i,await sfPairFile(env,files[i],versions.get(files[i]),owner,digests.get(files[i])));
  await link.put('pack',{schema:1,boardText,files,session:p.session,seconds:p.seconds,master:p.master,previewId:p.previewId,
   masterId:p.masterId,runnerProgram:SF_LINK_BUILD.program,digest:data.digest});
  p.phase='pair';
  sfAudit(data,'pair','已加密下发 '+files.length+' 件选中模型，等待设备配对。');
  const saved=await sfPairSave(env,fresh,'rendering',data,0);
  if(!saved.meta.changes)fail('派单状态已更新。');
  return await sfPairCommand(env,p,link);
 }catch(e){
  await link.drop().catch(()=>{});
  delete data.pair;
  sfAudit(data,'packing','打包未完成，未授权 GPU。');
  await sfPairSave(env,fresh,'draft',data,0,'打包中断，请检查中转连接。');
  throw e;
 }
}

// Inspect the returned MP4 itself, independent of the station's JSON. Check
// a single AVC video stream, timing, dimensions, all samples and mdat bounds.
function sfInspectMovie(b,cfg){
 const bad=()=>fail('回传视频与本次分镜的编码、画幅或帧数不一致。',422);
 if(b.length<12000||b.byteLength>16777216)bad();
 const v=new DataView(b.buffer,b.byteOffset,b.byteLength);
 const u=i=>{if(i<0||i+4>b.length)bad();return v.getUint32(i)};
 function children(start,end){
  const boxes={};let i=start;
  for(let n=0;i<end&&n<128;n++){
   const size=u(i),tag=String.fromCharCode(...b.subarray(i+4,i+8));
   if(size<8||size>end-i)bad();
   if(['moov','mdat','trak','mdia','hdlr','mdhd','tkhd','minf','stbl','stsd','stts','stsz','ftyp','mvhd','edts','elst','ctts'].includes(tag)){
    if(boxes[tag])bad();
    boxes[tag]=[i+8,i+size];
   }
   i+=size;
  }
  if(i!==end)bad();return boxes;
 }
 const need=(o,k,len=8)=>{if(!o[k]||o[k][1]-o[k][0]<len)bad();return o[k]};
 const tree=children(0,b.length);if(need(tree,'ftyp')[0]!==8)bad();
 const payload=need(tree,'mdat'),movie=children(...need(tree,'moov')),clock=need(movie,'mvhd',20)[0];
 const scale=u(clock+12),duration=u(clock+16),track=children(...need(movie,'trak'));
 if(b[clock]!==0||!scale||Math.abs(duration*cfg.fps-cfg.frames*scale)>=cfg.fps)bad();
 const tk=need(track,'tkhd',80);
 if(b[tk[0]]!==0||u(tk[0]+20)!==duration||u(tk[1]-8)!==cfg.width*65536||u(tk[1]-4)!==cfg.height*65536)bad();
 const media=children(...need(track,'mdia'));
 if(u(need(media,'hdlr',12)[0]+8)!==0x76696465)bad();
 const md=need(media,'mdhd',20)[0],hz=u(md+12);
 // The decode span can include a tail for reordered AVC frames. Check the
 // presentation cut and every timestamp, not just the padded decode span.
 const tick=hz/cfg.fps,span=cfg.frames*tick;
 if(b[md]!==0||!Number.isSafeInteger(tick)||!tick||u(md+16)<span||u(md+16)>span+4*tick)bad();
 let offset=0;
 if(track.edts){
  const edit=need(children(...track.edts),'elst',20)[0];
  if(u(edit)!==0||u(edit+4)!==1||u(edit+8)!==duration||u(edit+16)!==65536)bad();
  offset=u(edit+12);
  if(offset>4*tick||offset%tick)bad();
 }
 const list=children(...need(children(...need(media,'minf')),'stbl'));
 const sd=need(list,'stsd',16)[0],ts=need(list,'stts',16)[0],sz=need(list,'stsz',12);
 if(u(sd+4)!==1||u(sd+12)!==0x61766331||u(ts+4)!==1||u(ts+8)!==cfg.frames||u(ts+12)*cfg.fps!==hz||u(sz[0]+8)!==cfg.frames)bad();
 if(list.ctts){
  const [start,end]=need(list,'ctts',8),entries=u(start+4),shown=new Set();
  if(u(start)!==0||entries>cfg.frames||end-start!==8+entries*8)bad();
  let i=0;
  for(let k=0;k<entries;k++){
   const count=u(start+8+8*k),shift=u(start+12+8*k);
   if(!count||i+count>cfg.frames||shift%tick)bad();
   for(let n=0;n<count;n++){
    const present=i+++(shift-offset)/tick;
    if(present<0||present>=cfg.frames||shown.has(present))bad();
    shown.add(present);
   }
  }
  if(i!==cfg.frames)bad();
 }else if(offset||u(md+16)!==span)bad();
 let bytes=u(sz[0]+4)*cfg.frames;
 if(!bytes){
  if(sz[1]-sz[0]!==12+cfg.frames*4)bad();
  for(let i=0;i<cfg.frames;i++)bytes+=u(sz[0]+12+4*i);
 }
 if(payload[1]-payload[0]!==bytes)bad();
 return true;
}
function sfVerifiedGPU(g){
 if(!g||!/^(?:NVIDIA )?GeForce RTX 4090$/.test(g.card)||g.backend!=='OPTIX'||g.gpuOnly!==true||
  !Number.isInteger(g.memory)||g.memory<21000||g.memory>26000||!Number.isInteger(g.peakMiB)||g.peakMiB<1||g.peakMiB>g.memory||
  g.program!==SF_LINK_BUILD.program||g.samples!==24||!Number.isSafeInteger(g.probeMs)||g.probeMs<=0||g.probeMs>150000||
  !/^[a-f0-9]{64}$/.test(g.sampleSha)||!/^5\.1\.2\b/.test(g.blender))fail('当前设备或 24 帧基准回执核对失败。',422);
 return {card:g.card,backend:g.backend,samples:24,peakMiB:g.peakMiB,probeMs:g.probeMs,program:g.program,memory:g.memory,sampleSha:g.sampleSha};
}
async function sfLinkReceive(env,row,data,link,stage,meta){
 const p=data.pair,device=p.device;
 const cfg=sfProfile(stage,data.board.frames);
 if(!device||!meta.device||!cfg||stage!==meta.stage||meta.digest!==data.digest||meta.attempt!==p[stage+'Id']||
    meta.device.program!==device.program||meta.device.slot!==p.session||meta.device.gpuOnly!==true||meta.device.backend!==device.backend||
    meta.device.card!==device.card||meta.device.memory!==device.memory||meta.blender!=='5.1.2'||!Number.isInteger(meta.peakMiB)||meta.peakMiB<=0||
    !Number.isSafeInteger(meta.seconds)||meta.seconds<=0||!Number.isSafeInteger(meta.elapsed)||meta.elapsed>p.seconds||
    meta.elapsed<(stage==='master'?data.preview.elapsed:0)+meta.seconds-1||!Number.isInteger(meta.newFrames)||!Number.isInteger(meta.reused)||
    meta.newFrames<=0||meta.reused<0||meta.newFrames+meta.reused!==cfg.frames||meta.decoded!==cfg.frames||
    ['fps','width','height','frames'].some(k=>meta[k]!==cfg[k])||!/^[a-f0-9]{64}$/.test(meta.sha256))
  fail('节点回执不符合本轮授权的设备、时限、片长或帧数。',422);
 const raw=await link.raw(stage);
 if(!raw||raw.length!==meta.bytes||await sfHash(raw)!==meta.sha256)fail('回传文件摘要与节点记录不一致。',422);
 sfInspectMovie(raw,cfg);
 const key=sfMediaPath(row.id,meta.sha256);
 await env.BUCKET.put(key,raw,{httpMetadata:{contentType:'video/mp4'}});
 const read=await env.BUCKET.get(key);
 if(!read||read.size!==raw.length||await sfHash(await read.arrayBuffer())!==meta.sha256)fail('私站原片回读校验失败。',502);
 return {...cfg,verified:true,sha256:meta.sha256,bytes:raw.length,digest:data.digest,blender:meta.blender,
  revision:data.revision,device:device.card,backend:device.backend,attempt:meta.attempt,seconds:meta.seconds,elapsed:meta.elapsed,
  queueSeconds:Math.max(0,Math.round(((p.started||p.created)-p.created)/1000)),
  newFrames:meta.newFrames,reused:meta.reused,peakMiB:meta.peakMiB,build:'relay.1'};
}
// A missing status alone never establishes that a station did not claim a job.
// A pre-upgrade timeout has already terminated the pairing window. It can
// only be restored manually, without issuing a new permit or model request.
const sfOldPairTimeout='15 分钟内没有设备配对，派单已过期。';
function sfCanWithdraw(row,data,now=Date.now()){
 const p=data.pair;
 if(row.kind!=='film'||!p||p.stage!=='preview'||p.started||p.device||p.released||p.claimConfirmed||row.progress!==0||row.result||
    data.board?.version!==4||!data.plan?.canFilm||data.preview||data.production||data.acceptedAt||data.commission||data.pendingAssembly||
    !Number.isSafeInteger(p.created)||!Number.isSafeInteger(p.deadline)||!sfId(p.previewId))return false;
 if(row.state==='rendering'&&p.phase==='pair')return true;
 return row.state==='failed'&&p.phase==='failed'&&now>p.created+920000&&
   (row.issue===sfOldPairTimeout||row.issue==='加密中转授权已到期。不会重复试渲。'&&now>=p.deadline*1000);
}
async function sfWithdraw(env,row,data,body,automatic=false){
 const p=data.pair,now=Date.now();
 if(!sfCanWithdraw(row,data,now)||!automatic&&(body.attempt!==p.previewId||body.confirmed!==true||
    body.digest!==data.digest||body.revision!==data.revision))fail('配对或分镜已变化，请刷新本次任务。',409);
 const legacy=row.state==='failed'&&row.issue===sfOldPairTimeout;
 const timedOut=now>=p.deadline*1000;
 if(automatic&&(timedOut||legacy||now<=p.created+920000))fail('尚不能自动收回派单。',409);
 if(!timedOut){
  const link=await sfLinks(env,p);
  try{await link.raw('withdraw','POST')}
  catch(e){
   // Old versions removed their mailbox on timeout. Only this exact,
   // explicitly acknowledged case may lack a mailbox before hard expiry.
   if(!legacy||e.status!==410||automatic)throw e;
  }
 }
 const note=legacy||timedOut?'旧配对已失效，未收到制作回执。已按本人确认恢复原分镜。':
  automatic?'15 分钟内没有设备领取。已撤回配对，保留原分镜和选材。':'已撤回未领取的派单，保留原分镜和选材。';
 delete data.pair;
 data.pairGeneration=crypto.randomUUID(); // reject delayed authorizations from earlier tabs
 sfAudit(data,'unpaired',note+'未调用写稿模型，未重新派单。');
 const saved=await sfPairSave(env,row,'draft',data,0);
 if(!saved.meta.changes)fail('状态已变化，请刷新。',409);
 if(!automatic)return sfJobDetail(env,await sfCurrent(env,row.owner,row.id));
}
async function sfLinkSync(env,row,data){
 const p=data.pair;
 if(row.state!=='rendering'||!p)return;
 const now=Date.now();
 let dirty=false,link;
 const phase=(next,note)=>{
  if(next===p.phase)return;
  p.phase=next;dirty=true;sfAudit(data,next,note||sfPairPhases[next]);
 };
 async function stop(message){
  phase('failed',message);
  const saved=await sfPairSave(env,row,'failed',data,row.progress,message);
  if(saved.meta.changes&&link)await link.drop().catch(()=>{});
 }
 if(p.deadline*1000<=now)return stop('加密中转授权已到期。不会重复试渲。');
 if(p.phase==='packing'&&now-p.created<180000)return;
 link=await sfLinks(env,p);
 if(p.phase==='packing')return stop('准备文件超时。请核对中转网络。');
 try{
  const status=await link.read('status');
  if(!status&&now-p.created>920000&&sfCanWithdraw(row,data,now)){
   try{await sfWithdraw(env,row,data,null,true)}catch(e){
    // If claim won the race a station may still be downloading. Keep its
    // lease active until it reports a status or reaches the hard deadline.
    if(e.status!==409)throw e;
    p.claimConfirmed=true;
    phase('assets','设备已领取，尚未收到模型下载回执。');
    await sfPairSave(env,row,'rendering',data,row.progress);
   }
   return;
  }
  if(status){
   if(!['assets','benchmark','preview','master','failed'].includes(status.phase))fail('设备回执阶段异常。',422);
   if(!p.started&&status.phase!=='failed'){p.started=now;dirty=true}
   if(status.phase!=='failed'&&(!data.preview||status.phase==='master'))phase(status.phase);
   if(status.phase!=='failed'&&(!Number.isInteger(status.progress)||status.progress<0||status.progress>100))fail('设备进度异常。',422);
  }
  if(!p.device&&status){
   const d=await link.read('device');
   if(d){p.device=sfVerifiedGPU(d);dirty=true;sfAudit(data,'probe','已核对 RTX 4090 · OptiX · 24 帧基准用时 '+(d.probeMs/1000).toFixed(1)+' 秒。')}
  }
  let progress=row.progress;
  if(status&&status.phase!=='failed'){
   const n=status.progress;
   progress=Math.max(progress,status.phase==='master'?50+Math.floor(n*.49):status.phase==='preview'?9+Math.floor(n*.40):status.phase==='benchmark'?2+Math.floor(n*.06):1);
  }
  if(!data.preview&&p.device){
   const preview=await link.read('preview-ok');
   if(preview){
    data.preview=await sfLinkReceive(env,row,data,link,'preview',preview);
    phase('review','预演已回读，视频轨、编码和帧数核对通过。');
    progress=Math.max(progress,50);dirty=true;
   }
  }
  if(data.preview&&p.stage==='master'){
   const meta=await link.read('master-ok');
   if(meta){
    const result=await sfLinkReceive(env,row,data,link,'master',meta);
    phase('complete','正式片已保存，视频轨、帧数和 SHA-256 回读一致。');
    const ok=await sfPairSave(env,row,'ready',data,100,null,result);
    if(ok.meta.changes)await link.drop().catch(()=>{});
    return;
   }
  }
  if(status?.phase==='failed')return stop(sfPairIssues[status.code]||'设备已停止，未重新领取。');
  if(data.preview&&p.master&&!p.released){
   // Persist the verified preview before sending the bound second-stage permit.
   if(dirty){await sfPairSave(env,row,'rendering',data,progress);return}
   await link.put('master-go',{preview:data.preview.sha256,digest:data.digest,attempt:p.masterId},true);
   p.stage='master';p.released=true;dirty=true;
   sfAudit(data,'approved','依照本次授权，预演技术核验通过，允许制作同一版正式片。');
  }
  if(dirty||progress!==row.progress)await sfPairSave(env,row,'rendering',data,progress);
 }catch(e){
  if([410,422].includes(e.status))return stop(e.message);
  throw e;
 }
}
async function sfLinkStop(env,row,data){
 const p=data.pair;
 if(!p||row.state!=='rendering')return;
 if(Date.now()<p.deadline*1000){
  const link=await sfLinks(env,p);
  try{await link.put('halt',{stop:true},true)}catch(e){if(e.status!==410)throw e}
 }
 p.phase='stopped';sfAudit(data,'stopped','已请求渲染端停止，不自动重新派单。');
 const saved=await sfPairSave(env,row,'cancelled',data,row.progress);
 if(!saved.meta.changes)fail('状态已变化，请刷新核对。');
 return sfReply(sfPublic(await sfCurrent(env,row.owner,row.id),true));
}
async function sfLinkPump(env){
 const list=await env.DB.prepare("SELECT * FROM sf8_jobs WHERE kind='film' AND state='rendering' AND json_extract(data,'$.pair.session') IS NOT NULL LIMIT 2").all();
 const summaries=[];
 for(const r of list.results){
  await sfLinkSync(env,r,JSON.parse(r.data));
  const current=await sfCurrent(env,r.owner,r.id),p=JSON.parse(current.data).pair;
  summaries.push({phase:p?.phase||current.state,progress:current.progress,card:p.device?.card||null,completed:current.state==='ready'});
 }
 return sfReply({summaries});
}
