// Optional evidence, completely separate from acceptance or production leases.
// The station may only publish immutable PNGs from a currently running board.
const sfFramesPrefix=(job,digest)=>'sofia/v8/contact/'+job+'/'+digest+'/';
const sfFrameRoute=/^\/still\/([1-9]|1[0-6])\/(\d{1,4})$/;
async function sfFrameSession(env,path,a){
 const {job,lease,body,type,now,blob,digest}=a;
 if(type!=='film'||!sfId(job))fail('此节点无法传递分镜。',403);
 const row=await sfQuery(env,"SELECT * FROM sf8_jobs WHERE id=? AND kind='film' AND state='rendering' AND until>?",job,now).first();
 if(!row?.lease)fail('本次渲染已停止。',409);
 const task=JSON.parse(row.data);
 const prefix=sfFramesPrefix(job,task.digest);
 const key=prefix+'session.json',attempt=await sfHash(row.lease);
 const manifest=prefix+'index.json';
 const old=await env.BUCKET.get(manifest);
 const items=(old?await old.json():[]).filter(item=>Number.isInteger(item.index));
 if(path==='/preview'){
  if(lease||typeof body.digest!=='string'||task.digest!==body.digest)fail('本轮分镜不一致。',409);
  const token=crypto.randomUUID();
  await env.BUCKET.put(key,JSON.stringify({attempt,token:await sfHash(token),expires:now+150000}));
  return sfReply({session:token,existing:items.map(i=>i.index)});
 }
 const match=sfFrameRoute.exec(path);
 if(!match||!sfId(lease))fail('没有该分镜。',404);
 const session=await (await env.BUCKET.get(key))?.json();
 if(!session||session.expires<=now||session.attempt!==attempt||session.token!==await sfHash(lease))fail('分镜预览会话已结束。',409);
 const index=Number(match[1]),frame=Number(match[2]),s=task.board.shots[index-1];
 if(!s||s.index!==index||frame<s.start||frame>=s.start+s.frames)fail('帧号不属于所选分镜。',422);
 const found=items.find(o=>o.index===index);
 if(found){
  if(found.hash!==digest||frame!==found.frame)fail('此镜已有预览。',409);
  return sfReply(found);
 }
 const png=new Uint8Array(blob);
 const check=(start,v)=>v.every((n,i)=>png[start+i]===n);
 if(png.length<4096||!check(0,[137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82])||!check(png.length-12,[0,0,0,0,73,69,78,68,174,66,96,130]))fail('预览 PNG 不完整。',422);
 const info=new DataView(blob);
 if(info.getUint32(16)!==(task.production?.width||540)||info.getUint32(20)!==(task.production?.height||960)||png[24]!==8||png[25]!==2)fail('预览画面规格有误。',422);
 const filename=prefix+index+'-'+digest+'.png';
 await env.BUCKET.put(filename,blob,{httpMetadata:{contentType:'image/png'}});
 const saved=await env.BUCKET.get(filename);
 if(!saved||saved.size!==blob.byteLength||await sfHash(await saved.arrayBuffer())!==digest)fail('预览回读校验未通过。',502);
 const next={index,frame,hash:digest,bytes:blob.byteLength};
 const latest=await sfQuery(env,"SELECT id FROM sf8_jobs WHERE id=? AND state='rendering' AND lease=? AND until>?",job,row.lease,Date.now()).first();
 if(!latest)fail('本次渲染已停止。',409);
 const done=await env.BUCKET.put(manifest,JSON.stringify([...items,next].sort((a,b)=>a.index-b.index)),{onlyIf:old?{etagMatches:old.etag}:{etagDoesNotMatch:'*'}});
 if(!done)fail('预览已更新，请刷新。',409);
 return sfReply(next);
}
async function sfGetStills(env,row,digest){
 if(row.kind!=='film'||!digest||!['rendering','ready'].includes(row.state))return [];
 try{
  const obj=await env.BUCKET.get(sfFramesPrefix(row.id,digest)+'index.json');
  return obj?await obj.json():[];
 }catch{return []}
}
async function sfJobDetail(env,row){
 const availability=await sfNodes(env,row.owner);
 const data=sfPublic(row,true,availability.nodes.film.online);
 if(row.state==='draft'&&!sfReadOnly(env)&&row.owner!==sfProofOwner){
  const suggestion=sfRecastOption(data);
  if(suggestion)data.recast=suggestion.summary;
 }
 if(sfTalkable(row,data)){
  try{
   data.discussion=(await sfReadTalk(env,row)).turns;
   const approval=sfRecoveryDirection(data.discussion,data);
   if((data.taskStatus?.canRebuild||data.taskStatus?.canResume||data.taskStatus?.handoff)&&(approval?.pause||sfTalkInFlight(data.discussion))){
    data.taskStatus={code:'waiting',group:'paused',owner:'系统',label:approval?.pause?'按要求暂停':'正等讨论回复',
     detail:approval?.pause?'已保留定稿，想接着做时说“继续制作”。':'回复返回后会核对最新意见。',next:'查看讨论'};
   }
  }
  catch{data.discussionUnavailable=true}
  if((data.taskStatus?.canResume||data.taskStatus?.canRebuild)&&(sfReadOnly(env)||data.discussionUnavailable)){
   data.taskStatus={code:'waiting',group:'paused',owner:'系统',label:'定稿已保存',
    detail:sfReadOnly(env)?'当前空间只读，原分镜请求没有重发。':'讨论暂时无法核对，原稿与回执保留。',next:'查看记录'};
  }
 }
 if(data.taskStatus?.code==='unsupported'&&!data.discussionUnavailable){
  const copy=await sfListeningCopy(row).catch(()=>null);
  if(copy)data.assist=copy;
 }
 await sfDescribeAssets(env,row,data);
 const thread=data.intake?row.id:data.briefId;
 if(thread)data.attempts=await sfPreviousAttempts(env,row.owner,thread);
 const stills=await sfGetStills(env,row,data.digest);
 const own=data.board?.version===4&&row.owner!==sfProofOwner?await sfModels(env,row.owner).catch(()=>[]):[];
 const made=[...new Map([...own,...data.workshop?.rows||[]].map(r=>[r.id,r])).values()];
 const correction=sfPreviousSelection(row,data,made);
 if(correction){
  const parent=await sfCurrent(env,row.owner,data.briefId);
  const original=parent?.state==='draft'?JSON.parse(parent.data):null;
  data.correction={...correction,available:!!(original?.intake&&original.source?.id===data.source?.id&&
   original.source.revision===data.source.revision&&!data.discussionUnavailable&&!sfReadOnly(env))};
  data.taskStatus.label='原稿选材与委托不符';
  data.taskStatus.detail=sfReviewNote(data);
  data.taskStatus.next=data.correction.available?'沿用委托重新策划':'查看原稿';
 }
 if(row.state==='draft'&&!sfReadOnly(env)&&row.owner!==sfProofOwner&&data.board?.version===4&&!data.textOnly&&
    !data.preview&&!data.pair&&!data.production&&data.intent&&data.board.shots.some(s=>s.gap)&&
    (data.awaitingStorage||sfAskShapes(data,made,[]).some(n=>!data.workshop?.events.some(e=>e.name===n.name&&e.id)&&
     n.shots.some(k=>data.board.shots[k-1].gap))))data.buildAvailable=true;
 if(!data.recast&&!data.buildAvailable&&!sfReadOnly(env)&&row.owner!==sfProofOwner){
  const names=sfDesignOffer(row,data);
  if(names.length)data.offerDesign=names;
 }
 return sfReply({...data,...(data.board?.version===4?{catalogue:sfCatalogue(made)}:{}),stills:stills.map(({index,frame})=>({index,frame})),...availability});
}
async function sfReadStill(req,env,owner,match){
 const row=await sfCurrent(env,owner,match[1]);
 const missing=()=>httpError('未找到该帧。',404);
 if(!row)return missing();
 const {digest}=JSON.parse(row.data);
 const entry=(await sfGetStills(env,row,digest)).find(v=>v.index===Number(match[2]));
 if(!entry)return missing();
 const raw=await env.BUCKET.get(sfFramesPrefix(row.id,digest)+entry.index+'-'+entry.hash+'.png');
 if(!raw||raw.size!==entry.bytes)return missing();
 const body=await raw.arrayBuffer();
 if(await sfHash(body)!==entry.hash)return httpError('该帧暂时无法验证。',503);
 const headers={'Content-Length':String(entry.bytes),'Content-Type':'image/png','Cache-Control':'private, no-store','Content-Security-Policy':"default-src 'none'; sandbox",'Cross-Origin-Resource-Policy':'same-origin','X-Content-Type-Options':'nosniff'};
 return new Response(req.method==='HEAD'?null:body,{headers});
}
