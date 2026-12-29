// Signed, short-lived capacity offers. The Site cannot rent a device or start a
// process. A card name without an on-device render probe never enables a queue.
export function sfDevice(offer){
 if(!offer||!/^RTX |^NVIDIA |^Tesla /.test(offer.card)||!/^[a-zA-Z0-9._ +()-]{4,80}$/.test(offer.card)||
  !['OPTIX','CUDA'].includes(offer.backend)||!/^[a-z0-9-]{8,52}$/.test(offer.slot)||
  !Number.isInteger(offer.memory)||offer.memory<1024||offer.memory>256*1024||
  !Number.isSafeInteger(offer.probeMs)||offer.probeMs<1||offer.probeMs>7200000||offer.samples!==24||
  !Number.isInteger(offer.hourCents)||offer.hourCents<1||offer.hourCents>100000||
  !Number.isInteger(offer.reserveCents)||offer.reserveCents<0||offer.reserveCents>100000||
  !Number.isInteger(offer.limit)||offer.limit<120||offer.limit>10800||
  !/^[a-f\d]{64}$/.test(offer.program)||offer.currency!=='USD'||offer.gpuOnly!==true)return null;
 const {card,backend,slot,memory,probeMs,samples,hourCents,reserveCents,limit,program,currency}=offer;
 return {card,backend,slot,memory,probeMs,samples,hourCents,reserveCents,limit,program,currency,gpuOnly:true,
  ...(/^[a-f0-9]{64}$/.test(offer.library||'')?{library:offer.library}:{})};
}
export function sfBudget(offer){
 return Math.ceil(offer.hourCents*offer.limit/3600)+offer.reserveCents;
}
export function sfProfile(stage,frames){
 if(!Number.isInteger(frames)||frames<=0||frames>1036)return null;
 if(stage==='preview')return {stage,width:270,height:480,fps:12,frames:Math.ceil(frames/2),samples:4};
 if(stage==='master')return {stage,width:540,height:960,fps:24,frames,samples:10};
 return null;
}
async function sfGPU(env){
 const row=await sfQuery(env,'SELECT build,seen FROM sf8_stations WHERE kind=?','gpu').first();
 if(!row||Date.now()-row.seen>95000||row.seen>Date.now()+2000)return null;
 try{
  const offer=sfDevice(JSON.parse(row.build));
  return offer?{offer,id:await sfHash(JSON.stringify(offer)),maxCents:sfBudget(offer),seen:row.seen}:null;
 }catch{return null}
}
async function sfUpdateGPU(env,body,now){
 const device=sfDevice(body.gpu);
 if(!device)fail('独立 GPU 尚未通过基准与报价检查。',422);
 const encoded=JSON.stringify(device);
 await sfQuery(env,"INSERT INTO sf8_stations(kind,build,seen) VALUES('gpu',?,?) ON CONFLICT(kind) DO UPDATE SET build=excluded.build,seen=excluded.seen",encoded,now).run();
 return await sfHash(encoded);
}
function sfCanRevise(row,data){
 return row.kind==='film'&&!!data.board&&!data.commission&&!!data.plan&&!data.acceptedAt&&['draft','ready','failed'].includes(row.state);
}
async function sfReviseData(row,data,body){
 if(!sfCanRevise(row,data)||!Number.isInteger(body.index)||body.index<1||body.index>data.board.shots.length)fail('此版本暂时不能改镜头。');
 if(data.editorial?.approval&&(body.headline||body.caption!==data.board.shots[body.index-1].caption))
  fail('已确认的文字仅可通过讨论里的修改意见修订。',409);
 const meta=body.headline===true?sfReviewTitle(data,body):null;
 let shot=data.board.shots[body.index-1];
 if(meta){body.caption=shot.caption;body.delay=shot.delay;delete body.edit}
 const history=shot.cast?{intent:data.intent[body.index-1],assets:shot.assets,visual:shot.visual,view:shot.view,move:shot.move}:null;
 const caption=sfWords(body.caption,33),delay=body.delay??0;
 const canDelay=['test','extend','return','convert','lift'].includes(shot.action)&&data.scene;
 if(typeof body.caption!=='string'||caption!==body.caption.trim()||!/\p{Script=Han}/u.test(caption)||caption.length>(data.scene?.library?32:Math.min(32,Math.floor(shot.frames/24*6.3+.5)))||
  sfBlocked.test(caption)||!sfContinuity(data.scene,shot.action,caption,shot.visual,sfIsContinuation(data,data.board.shots,body.index-1))||
  data.board.shots.some(s=>s.index!==body.index&&s.caption===caption))fail('请检查字幕完整性、重复内容、画面约束或本镜字数。',422);
 if(!Number.isInteger(delay)||delay<0||delay>Math.min(24,Math.floor(shot.frames/3))||(!canDelay&&delay))fail('动作延迟超出当前镜头允许的范围。',422);
 if(!meta&&data.scene?.library&&sfClaimProblem(caption,shot.quote))fail('字幕里「'+sfClaimFlags(caption,shot.quote)[0].term+'」需要同镜引用。',422);
 const edited=sfAdjustShot(data,shot,body);
 shot=data.board.shots[body.index-1];
 if(!meta&&!edited&&caption===shot.caption&&delay===(shot.delay||0))fail('本镜没有改动。',422);
 const log=data.changes||[];
 if(log.length>=48)fail('已保留 48 次改动，请另建任务。');
 log.push({revision:data.revision,index:body.index,caption:shot.caption,delay:shot.delay||0,digest:data.digest,
  ...(history?{history}:{}),...(meta?{meta}:{}),...(data.checks?.length?{checks:data.checks}:{}),at:Date.now(),preview:data.preview||null,output:row.result?JSON.parse(row.result):null});
 data.changes=log;data.revision++;shot.caption=caption;if(!data.editorial?.approval)data.script.lines[body.index-1]=caption;
 if(delay)shot.delay=delay;else delete shot.delay;
 if(data.board.version===4)sfBindBoard(data,data.board);
 data.digest=await sfHash(JSON.stringify(sfTake(data.board)));
 delete data.pair;delete data.production;delete data.preview;delete data.acceptedAt;
}
async function sfProduce(req,env,user,owner,row,data,op,body){
 if(row.kind!=='film'||data.commission||!data.board||!data.digest||body.confirmed!==true||body.digest!==data.digest||
  body.revision!==data.revision||data.acceptedAt)fail('任务状态或分镜版本已变，请重新核对。');
 const result=row.result?JSON.parse(row.result):null;
 const now=Date.now();
 let state=row.state,progress=row.progress,savedResult=row.result;
 const context=await sfContext(req,env,user);
 const source=await sfSource(env,owner,context,{source:data.source.id,revision:data.source.revision});
 if(!source)fail('素材授权或版本已变化，请重新检查。');
 const guard=async()=>{
  const current=await sfCurrent(env,owner,row.id);
  if(!current||current.state!==row.state||current.updated!==row.updated||current.data!==row.data)fail('分镜版本已变。');
 };
 if(op==='accept'){
  if(row.state!=='ready'||result?.stage!=='master'||!result.verified||body.sha256!==result.sha256||result.digest!==data.digest)fail('请先核对本次正式片。');
  data.acceptedAt=now;
 }else if(op==='recast'){
  if(row.state!=='draft'||!sfCanRevise(row,data)||data.preview||result)fail('请先核对草稿版本。');
  if(body.positionOnly&&await sfHash(JSON.stringify(sfTake(data.board)))!==data.digest)fail('分镜校验未通过，请核对保存版本。',409);
  await sfRecast(data,!!body.positionOnly);progress=0;
 }else if(op==='build'){
  if(row.state!=='draft'||!sfCanRevise(row,data)||data.preview||result||data.pair||data.production||
     data.board.version!==4||data.textOnly||data.changes?.length>=48)fail('请先核对草稿版本。');
  const {plan,scene,board,script,intent,checks,workshop,autoFit,overrides}=structuredClone(data);
  await sfWorkshop(env,owner,data,[],guard);
  if(!data.workshop?.events?.length||(!data.workshop.events.some(e=>e.restored)&&
   JSON.stringify(data.board)===JSON.stringify(board)))fail('没有可新增的装配。请在原镜核对具体物件、动作或结构设计。',422);
  (data.changes??=[]).push({revision:data.revision,digest:data.digest,at:now,previous:{plan,scene,board,script,intent,checks,workshop,autoFit,overrides},build:true});
  data.revision++;data.digest=await sfHash(JSON.stringify(sfTake(data.board)));progress=0;
 }else if(op==='revise'){
  if(data.board.version===4&&body.edit?.asset&&sfMadeID.test(body.edit.asset)&&!data.workshop?.rows.some(r=>r.id===body.edit.asset)){
   const asset=await sfMadeSelect(env,owner,'id',body.edit.asset);
   if(!asset)fail('该模型没有登记。',422);
   (data.workshop??={version:1,rows:[],events:[]}).rows.push(sfMadeRow(asset));
  }
  await sfReviseData(row,data,body);state='draft';progress=0;savedResult=null;
  if(data.board.version===4){
   await sfWorkshop(env,owner,data,[],guard);
   data.digest=await sfHash(JSON.stringify(sfTake(data.board)));
   if(body.edit?.asset&&body.edit.asset!=='auto'&&data.board.shots[body.index-1].assets[0]!==body.edit.asset)
    fail('所选物件与镜头主体或系列不一致。',422);
  }
 }else{
  if(data.board?.shots.some(s=>s.cast?.some(c=>sfMadeID.test(c.id))))fail('自建模型请使用 4090 加密配对制作。',422);
  if(data.pair)fail('本轮已结束。请在原记录查看结果，未重新授权节点。');
  if(!data.scene||!data.board||data.plan?.canFilm===false||!['approve','master','retry'].includes(op))fail('当前版本不能提交三维制作。',422);
  const stage=op==='retry'?data.production?.stage||'preview':op==='master'?'master':'preview';
  if(op==='retry'?row.state!=='failed':op==='approve'?row.state!=='draft':row.state!=='ready'||result?.stage!=='preview')fail('当前制作阶段已变化。');
  const preview=op==='master'?result:data.preview;
  if(stage==='master'&&(!preview?.verified||preview.digest!==data.digest||body.sha256!==preview.sha256||body.reviewed!==true))fail('请先确认本版动作预演。');
  if(data.scene.rebuilt){
   const latest=SF_SERIES.find(s=>s.id===data.scene.id);
   if(body.demoAccepted!==true||latest?.revision!==data.board.variant||
    JSON.stringify(latest?.assets)!==JSON.stringify(data.scene.assets)||
    !data.scene.assets.every(id=>SF_LIBRARY.rows.some(x=>x.id===id&&x.action?.id===data.scene.id))||!await sfArchiveReady(env))
    fail('请先确认当前示意资产及内部预览范围。');
  }
  if(data.scene.library)await sfValidateShoot(data,env,context,source,body);
  const quote=await sfGPU(env);
  if(data.scene.library&&quote&&quote.offer.library!==SF_LIBRARY.digest)fail('该节点尚未核对本版三维文件。');
  if(!quote)fail('独立云 GPU 未就绪，已保留脚本和分镜。不会转到本机或 CPU。',409);
  if(body.quote!==quote.id||!Number.isInteger(body.maxCents)||body.maxCents!==quote.maxCents||body.allowCost!==true)
   fail('请根据当前节点和本次费用上限重新确认。',409);
  data.production={...sfProfile(stage,data.board.frames),offer:quote.offer,quote:quote.id,maxCents:quote.maxCents,
   authorized:now,expires:now+300000,attempt:crypto.randomUUID(),revision:data.revision,assetDigest:(data.scene.rebuilt||data.scene.library)?SF_LIBRARY.digest:null};
  if(stage==='master')data.preview=preview;
  state='queued';progress=0;savedResult=null;
 }
 if(data.editorial&&['build','revise'].includes(op))await sfFinalizeBoard(data);
 sfAudit(data,op,({build:'已从原稿重新核对模型并保留旧版。未再次调用写稿模型。',recast:data.changes?.at(-1)?.recast?.positionOnly?'按原稿保持关闭，已重新检查跨镜动作。未调用模型或 GPU。':'保留原稿，逐镜复核并补齐三维部件。未再次调用写稿模型。',revise:body.headline?'修改标题和创意':'修改第 '+body.index+' 镜，已复核选材与引用。',approve:'已授权动作预演',retry:'人工重试本阶段',master:'已确认预演，提交正式片',accept:'已验收成片'})[op],now);
 const saved=await sfQuery(env,'UPDATE sf8_jobs SET state=?,updated=?,progress=?,data=?,result=?,issue=NULL,lease=NULL,until=NULL,retries=0 WHERE id=? AND owner=? AND state=? AND data=? AND updated=?',
   state,now,progress,JSON.stringify(data),savedResult,row.id,owner,row.state,row.data,row.updated).run();
 if(!saved.meta.changes)fail('此操作已经处理，请刷新核对。');
 return sfReply(sfPublic(await sfCurrent(env,owner,row.id),true));
}
function sfProduced(meta,task,body){
 const p=task.production;
 if(!p)return meta;
 const actual=body.device;
 if(!actual||actual.card!==p.offer.card||actual.backend!==p.offer.backend||actual.slot!==p.offer.slot||
   actual.program!==p.offer.program||actual.gpuOnly!==true||body.attempt!==p.attempt||
   meta.seconds>p.offer.limit||!Number.isInteger(body.reused)||body.reused<0||body.reused>meta.frames||
   !Number.isInteger(body.newFrames)||body.newFrames<0||body.newFrames+body.reused!==meta.frames)fail('设备、时限或复用数据不符。',422);
 return {...meta,stage:p.stage,revision:task.revision,digest:task.digest,device:p.offer.card,backend:p.offer.backend,attempt:p.attempt,
  maxCents:p.maxCents,estimateCents:Math.ceil(p.offer.hourCents*meta.seconds/3600)+p.offer.reserveCents,
  currency:p.offer.currency,reused:body.reused,newFrames:body.newFrames,queueSeconds:Math.max(0,Math.floor((p.started-p.authorized)/1000))};
}

// No automatic second rental or re-claim after a GPU lease lapses.
async function sfExpireGPU(env,now,owner){
 const clause=owner?' AND owner=?':'';
 await sfQuery(env,"UPDATE sf8_jobs SET state='failed',issue='节点或费用确认已过期，未自动追加费用。请复核后重试。',updated=?,lease=NULL,until=NULL WHERE kind='film' AND json_extract(data,'$.production') IS NOT NULL AND ((state='rendering' AND until<=?) OR (state='queued' AND json_extract(data,'$.production.expires')<=?))"+clause,now,now,now,...(owner?[owner]:[])).run();
}
