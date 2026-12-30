// A missing transport receipt is still missing after a successful local
// preview. Never spend a model credit or submit a render from this path.
const sfWriteLease=380000;
// Respect the whole transport timeout, including the platform's legacy
// 120s normalization, and leave the Worker time to store a full response.
// Existing records without a declared bound keep their original lease.
function sfDirectionLease(model){
 const ms=model?.timeoutMs;
 return Number.isSafeInteger(ms)&&ms>=1000&&ms<=300000?Math.max(120000,ms)+30000:sfWriteLease;
}
function sfWriteProblem(phase,step,received){
 if(phase==='handoff')return '定稿已保存，分镜请求没有发出。';
 if(step==='rewrite_and_direct')return '换稿与分镜没有收到完整回执。已保留首轮记录，没有再次发送。';
 if(phase==='directing'||step==='direct_approved_script')return received?
  '分镜回执已收到，画面未完整保存。原稿已保留。':'定稿已保存。分镜回执不完整，用量待核对，未重发。';
 if(phase==='revising')return '修订没有收到完整回执，前版仍在，未重复提交。';
 if(phase==='rebuilding')return '站内复核中断，已保留原稿和回执。';
 return received?'收到写稿回执，但未确认保存完整脚本。未重复提交。':'写稿未收到完整回执。已保留请求记录，用量待核对，未重复提交。';
}
function sfDirectionBase(row,t){
 const d=t?.editorial,a=d?.approval,last=d?.operations?.at(-1);
 if(row?.kind!=='film'||row.owner===sfProofOwner||row.result||t.intake||t.commission||t.textOnly||
    t.production||t.pair||t.preview||t.acceptedAt||t.pendingAssembly||t.unsavedShapes||t.study||t.board||t.digest||
    t.invalidSources?.length||Object.keys(t.overrides||{}).length||!t.script?.lines?.length||
    !t.plan?.automaticAssets||t.plan.research?.unresolved||d?.version!==sfDraftVersion||!d.hash||
    d.hash!==a?.hash||a.revision!==d.revision||t.revision!==d.revision||a.scope!=='script'||
    !d.current||last?.id!==d.current||!['write','confirm'].includes(last.action)||
    (last.action==='write'?(!d.delegated||a.by!=='delegated'):a.by!=='user')||
    d.operations.length>=sfIdeaLimit||d.interruption||d.combined||d.reuse||!d.receipts?.length)return;
 // A manual approval can belong to a different operation than the author.
 const input=d.receipts.findLast(r=>['write_script','revise_script'].includes(r.phase));
 if(!input||input.status!=='received'||input.finish!=='stop'||!input.sha256||!input.operation||
    !(input.request||input.client)||input.at>a.at||!d.operations.some(o=>o.id===input.operation&&['write','feedback'].includes(o.action))||
    (last.action==='write'&&input.operation!==last.id)||d.receipts.some((r,i)=>i<d.receipts.length-1&&r.status!=='received'))return;
 return input;
}
function sfInterrupted(row,t,now=Date.now()){
 const d=t?.editorial;
 if(!['handoff','directing','reconcile'].includes(d?.phase))return;
 const input=sfDirectionBase(row,t);
 if(!input)return;
 const ticket=d.receipts.at(-1),paused=d.phase==='reconcile';
 if(!paused&&d.operations.at(-1).finished)return;
 const unsent=ticket===input&&['directing','handoff'].includes(d.phase)&&!d.operations.at(-1).finished;
 if(!unsent&&(ticket.phase!=='direct_approved_script'||ticket.operation!==d.current||
    !['received','pending'].includes(ticket.status)||ticket.at<d.approval.at||
    ticket.status==='received'&&(ticket.finish!=='stop'||!ticket.sha256||!(ticket.request||ticket.client))))return;
 // A caught transport failure can be acted on immediately. An in-flight
 // Worker gets its entire bounded lease, including time to store its reply.
 const window=ticket.status==='pending'&&Number.isSafeInteger(ticket.waitMs)&&ticket.waitMs>=150000&&ticket.waitMs<=330000?
  ticket.waitMs:sfWriteLease;
 const due=paused?row.state==='draft'&&!!d.operations.at(-1).finished&&ticket.status==='pending':
  (row.state==='failed'&&!d.operations.at(-1).finished||row.state==='writing'&&
   (d.phase==='handoff'?d.handoff?.until<=now:now-row.updated>window));
 if(!due)return;
 const status=unsent?'unsent':ticket.status;
 return {input,operation:d.current,status,at:unsent?d.approval.at:ticket.at,
  reason:unsent?'分镜请求尚未发出。':status==='pending'?'分镜服务未返回完整回执，用量待核对。':'已收到分镜回执，但画面没有完整保存。'};
}
function sfRecoveryCard(recovery){
 return {code:'working',group:'active',label:'定稿已保存 · 总控接续分镜',owner:'系统',
  detail:recovery.reason+'将用这版定稿在站内继续，不重写、不重发，也不调用 GPU。',
  next:'查看进度',canResume:true};
}
async function sfResumeChecks(req,env,user,owner,row,t,turnId){
 if(row.owner!==owner||sfReadOnly(env)||await sfIdeaKey(t)!==t.editorial.hash)
  fail('定稿或当前权限有变化，没有覆盖原记录。',409);
 const {turns}=await sfReadTalk(env,row);
 const direction=sfRecoveryDirection(turns,t);
 if(sfTalkInFlight(turns)||direction?.pause||turnId&&direction?.id!==turnId)
  fail('已按最新讨论保留原稿，未重复提交。',409);
 return sfCheckIdeaRights(req,env,user,owner,t,false);
}
async function sfResumeDirection(req,env,user,owner,row,t,b,turnId){
 if(!sfId(b.nonce)||b.budget!==0||b.confirmed!==undefined||row.owner!==owner||
    !b.hash||b.hash!==t.editorial?.hash||t.revision!==b.revision)fail('请查看当前定稿。',409);
 const d=t.editorial;
 if(d.interruption?.nonce===b.nonce&&d.interruption.hash===b.hash)return sfReply(sfPublic(row,true));
 if(d.operations?.some(o=>o.id===b.nonce))fail('操作编号已使用。',409);
 const r=sfInterrupted(row,t);
 if(!r)fail('原任务已更新或正在处理。',409);
 await sfResumeChecks(req,env,user,owner,row,t,turnId);
 const version=d.hash,scope=owner;
 const decision=outcomeSupervisor.resumeFrom({
  input:{...r.input,version,scope,step:r.input.phase},approval:{source:r.input.operation,version:d.approval.hash,scope},
  authority:{scope,version,authorized:true,intact:true,active:false},
  dispatch:{operation:r.operation,version,status:r.status,step:'direct_approved_script',recoverAfter:r.at},
  alternatives:[{key:'local_timeline',local:true,isolated:true,input:version,cost:0,authorized:true,verified:true,preserve:true}]
 });
 if(decision.action!=='switch')fail('本次定稿尚不能接续。',409);
 const fragments=sfProductionPlan(t);
 if(!fragments)fail('当前版本无法还原原来的字幕，已保留全文。',409);
 const task=structuredClone(t),ed=task.editorial;
 const interrupted=ed.interruption={version:1,hash:version,nonce:b.nonce,at:Date.now(),from:r.operation,
  source:r.input.sha256,receipt:r.status,step:'direct_approved_script',calls:0,reason:r.reason};
 delete ed.handling;delete ed.handoff;delete ed.stageKey;
 task.plan.canFilm=false;
 const relation=sfRelationSpec(task,fragments);
 let kind;
 // A schematic claim needs the actual relative geometry. An approximate
 // catalogue match cannot demonstrate a projected overlap on its own.
 if(relation)kind=sfReadingStudy(task,fragments,relation);
 if(!kind&&!sfNeedsDiagram(task)){
  try{
   sfRestorable(task);
   const take=structuredClone(task);
   take.editorial.layoutPolicy=3;
   // Only already-owned models. No generation, storage or render side effects.
   sfDirectSafely(take,null,fragments,await sfModels(env,owner),null,true,r.input);
   await sfFinalizeBoard(take);
   if(take.editorial.phase==='previs'&&take.plan.canFilm&&take.board.shots.every(s=>!s.gap&&s.cast?.length)){
    Object.assign(task,take);kind='previs';
   }
  }catch(error){if(error.code!=='SF_SHOTS')throw error}
 }
 if(!kind)kind=sfReadingStudy(task,fragments,null);
 const final=task.editorial,board=task.study||task.board;
 if(!kind||!board||final.hash!==version||await sfIdeaKey(task)!==version||
    task.plan.lengthSeconds&&board.frames!==task.plan.lengthSeconds*24||
    board.shots.map(s=>s.caption).join('')!==sfCreative.voice(t.script)||
    JSON.stringify(final.receipts)!==JSON.stringify(d.receipts))fail('未通过原稿核对，保留上个版本。',409);
 final.interruption.output=kind;
 final.interruption.digest=task.study?await sfHash(JSON.stringify(task.study)):task.digest;
 final.message='已用第 '+d.revision+' 版定稿在站内接着做。'+final.message+' '+r.reason+'没有重新调用模型或 GPU。';
 task.plan.localPreview={kind,frames:board.frames,shots:board.shots.length,receipt:interrupted.receipt,extraCalls:0};
 final.operations.at(-1).supersededBy=b.nonce;
 final.current=b.nonce;
 final.operations.push({id:b.nonce,action:'resume_saved',from:d.phase,at:interrupted.at,finished:Date.now(),revision:t.revision,by:'system'});
 sfAudit(task,'local',final.message);
 // No ownership claim during computation. The single final compare-and-swap
 // fences cancellations, late receipts, changed approvals and duplicate tabs.
 await sfResumeChecks(req,env,user,owner,row,t,turnId);
 const saved=await sfQuery(env,"UPDATE sf8_jobs SET state='draft',data=?,updated=?,issue=NULL WHERE owner=? AND id=? AND state=? AND updated=? AND data=? AND result IS NULL",
  JSON.stringify(task),Date.now(),owner,row.id,row.state,row.updated,row.data).run();
 const current=await sfCurrent(env,owner,row.id);
 if(!saved.meta.changes&&JSON.parse(current?.data||'{}').editorial?.interruption?.nonce!==b.nonce)
  fail('本次记录已更新，未覆盖新版本。',409);
 return sfReply(sfPublic(current,true));
}

// A request that actually returns a transport exception still has the
// original signed owner context. Do not require a page reload in this case.
async function sfResumeCaught(req,env,user,owner,row){
 const t=JSON.parse(row.data);
 if(t.editorial?.phase==='reconcile'&&sfInterrupted(row,t)){
  try{
   return await sfResumeDirection(req,env,user,owner,row,t,{nonce:crypto.randomUUID(),hash:t.editorial.hash,revision:t.revision,budget:0});
  }catch{
   // Another tab, a newer instruction or revoked access wins. Never use
   // stale state and never initiate a model request from a read.
   row=await sfCurrent(env,owner,row.id);
  }
 }
 return sfReply(sfPublic(row,true));
}

// If a completed reply races a saved local preview, preserve only verified
// usage metadata. Never apply late creative content to a different version.
async function sfKeepLateReceipt(env,owner,id,version,ticket){
 if(sfReadOnly(env)||ticket.phase!=='direct_approved_script'||ticket.status!=='received'||
    !ticket.sha256||!ticket.request&&!ticket.client||ticket.finish!=='stop')return;
 const row=await sfCurrent(env,owner,id);
 if(row?.state!=='draft'||row.kind!=='film'||row.result)return;
 const t=JSON.parse(row.data),d=t.editorial,r=d?.interruption,prior=d?.receipts?.at(-1);
 if(!r||r.late||r.receipt!=='pending'||r.from!==ticket.operation||r.hash!==version||
    d.current!==r.nonce||d.hash!==version||r.output!==d.phase||d.approval?.hash!==version||
    prior?.operation!==ticket.operation||prior.at!==ticket.at||prior.phase!==ticket.phase||prior.status!=='pending'||
    t.acceptedAt||t.pair||t.production||t.preview||await sfIdeaKey(t)!==version)return;
 r.late={...ticket,receivedAt:Date.now()};
 const note='分镜服务的回执随后到达，已补记用量，保留站内预演。';
 d.message=d.message?.replace(r.reason,note)||note;
 if(t.plan.localPreview)t.plan.localPreview.late=true;
 sfAudit(t,'receipt',note);
 const saved=await sfQuery(env,"UPDATE sf8_jobs SET data=?,updated=? WHERE owner=? AND id=? AND state='draft' AND updated=? AND data=? AND result IS NULL",
  JSON.stringify(t),Date.now(),owner,id,row.updated,row.data).run();
 if(saved.meta.changes)return sfReply(sfPublic(await sfCurrent(env,owner,id),true));
}

// One bounded hand-off for the original submitting tab. Neither a GET nor
// an unrelated visitor can consume the remaining delegated transmission.
async function sfAcceptDirection(req,env,user,owner,row,t,b){
 const d=t.editorial,h=d?.handoff,source=sfDirectionBase(row,t);
 if(!source||row.state!=='writing'||d.phase!=='handoff'||d.operations.at(-1).finished||
   !h||h.hash!==d.hash||h.until<=Date.now()||h.operation!==d.current||!sfId(b.stageKey)||
   await sfHash(b.stageKey)!==d.stageKey||!d.delegated||d.limit!==2||d.receipts.length!==1||
   source.phase!=='write_script'||source.operation!==d.current||b.nonce!==d.current||
   b.budget!==1||b.revision!==t.revision||b.hash!==d.hash)fail('本次分镜授权已使用或失效，未重复提交。',409);
 await sfResumeChecks(req,env,user,owner,row,t);
 const model=await sfCheckIdeaRights(req,env,user,owner,t,true);
 delete d.stageKey;delete d.handoff;
 d.phase='directing';
 const now=Date.now();
 if(h.until<=now)fail('该次接续授权已过期。',409);
 const saved=await sfQuery(env,"UPDATE sf8_jobs SET data=?,updated=? WHERE owner=? AND id=? AND data=? AND state='writing' AND updated=?",
  JSON.stringify(t),now,owner,row.id,row.data,row.updated).run();
 if(!saved.meta.changes)fail('已由其他页面接续，未重复提交。',409);
 return sfIdeaAdvance(req,env,user,owner,row.id,t,model,'direct',{reserve:h.reserve});
}
