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
 if(phase==='diagnosing'||step==='diagnose_board')return step!=='diagnose_board'?'排错没有发出，原分镜已保留。':received?'排错回执已收到，新方案未完整保存。原分镜仍在。':'排错服务的用量待核对。原分镜已保留，未重复发送。';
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

// A new delegated run can reserve one separately authorized consultation.
// Only the still-open submitting page has the random key. History, polls,
// the local repair path and a past receipt never authorize this call.
function sfFaults(t){
 const d=t.editorial,groups=new Map();
 const add=(i,text)=>{
  if(!Number.isInteger(i)||i<1||i>32||!text)return;
  if(!groups.has(i))groups.set(i,new Set());
  groups.get(i).add(sfWords(String(text),125));
 };
 for(const g of d.replan?.gaps||[])add(g.index,g.reason);
 for(const s of t.board?.shots||[])add(s.index,s.gap);
 for(const o of d.observations||[])add(o.index,o.reason);
 for(const e of t.workshop?.events||[])for(const i of e.shots||[])if(e.reason)add(i,e.name+' · '+e.reason);
 return [...groups].sort(([a],[b])=>a-b).map(([index,x])=>({index,reason:[...x].join(' ').slice(0,195)}));
}
// A page may spend at most one slot per POST. The scope is fixed before
// writing. Each subsequent POST must name both its parent and its round.
// A reload, an out-of-order reply or a stale tab cannot recreate a claim.
function sfConsultSource(t,g){
 const d=t.editorial;
 const base={...d,current:g.operation,limit:2,operations:d.operations.slice(0,1),receipts:d.receipts.slice(0,2)};
 return base.operations[0]?.id===g.operation&&base.operations[0]?.action==='write'&&base.operations[0]?.finished&&
  base.receipts.length===2&&base.receipts[0].phase==='write_script'&&base.receipts.every(r=>r.operation===g.operation)&&
  sfSceneReceipt({...t,editorial:base});
}
function sfConsultChain(d,amount){
 const c=d.consult;
 return typeof c?.source==='string'&&amount>=0&&amount<=5&&c.rounds?.length===amount&&
  c.rounds.every((step,i)=>{
   const r=d.receipts[2+i],op=d.operations[1+i];
   return step.round===i+1&&step.status==='rejected'&&step.operation===op?.id&&op.action==='diagnose'&&op.finished&&
    op.revision===c.revision&&r?.phase==='diagnose_board'&&r.operation===step.operation&&r.sha256===step.sha256&&
    r.status==='received'&&r.finish==='stop'&&!!(r.request||r.client)&&r.at>=op.at&&r.at<c.until;
  });
}
function sfMayConsult(row,t){
 const d=t.editorial,g=d?.consultPermit,c=d?.consult;
 const max=g?.max??1,used=(d?.receipts?.length||0)-2;
 if(!g||!sfId(g.operation)||!g.proof||!Number.isSafeInteger(g.until)||g.until<=Date.now()||
    ![1,3,5].includes(max)||used<0||used>=max||d.limit!==2+used||
    row.kind!=='film'||row.owner===sfProofOwner||row.result||row.state!=='draft'||d.phase!=='unsupported'||
    d.operations?.length!==used+1||!d.delegated||!sfConsultSource(t,g)||
    (used===0?!!c||g.operation!==d.current:!c||c.id!==d.current||c.source!==g.operation||
      c.status!=='rejected'||!c.next||c.max!==max||c.until!==g.until||c.from!==(t.digest||d.receipts[1].sha256)||
      c.hash!==d.hash||c.revision!==t.revision||!sfConsultChain(d,used))||
    !d.approval||d.approval.hash!==d.hash||d.approval.revision!==d.revision||
    d.approval.scope!=='script'||d.revision!==t.revision||g.revision!==t.revision||
    sfDraftRisk(d)||!t.plan?.automaticAssets||t.plan.research?.need?.hard||t.plan.research?.restricted||
    t.plan.research?.unresolved||t.plan.timingGap||t.invalidSources?.length||t.designStatus||
    t.pendingAssembly||t.unsavedShapes||t.study||t.acceptedAt||t.textOnly||t.commission||t.intake||
    t.pair||t.production||t.preview||t.changes?.length||Object.keys(t.overrides||{}).length||
    t.workshop?.events?.some(x=>/授权|存储|身份|权限|版本已变/.test(x.reason))||sfCanRebuild(row,t))return false;
 return !!(sfFaults(t).length&&sfProductionPlan(t));
}
function sfClaimConsult(t,nonce,at){
 const d=t.editorial,g=d.consultPermit;
 const c=d.consult??={source:g.operation,hash:d.hash,revision:t.revision,until:g.until,max:g.max??1,
  faults:sfFaults(t),from:t.digest||d.receipts[1].sha256,rounds:[]};
 Object.assign(c,{id:nonce,at,round:c.rounds.length+1,status:'checking',next:false});
 delete c.remaining;
 d.current=nonce;d.phase='diagnosing';d.limit=2+c.round;
 d.operations.push({id:nonce,action:'diagnose',from:'unsupported',at,revision:t.revision,by:'system'});
 sfAudit(t,'diagnosis','正在第 '+c.round+' 次复核分镜，最多 '+c.max+' 次。已确认的口播保持不变。');
}
async function sfBeginConsult(req,env,user,owner,row,t,b){
 const d=t.editorial,g=d?.consultPermit;
 if(b.budget!==1||b.revision!==t.revision||b.hash!==d?.hash||!sfId(b.nonce)||d?.operations?.some(o=>o.id===b.nonce)||
    !sfId(b.consultKey)||!sfMayConsult(row,t)||!g||await sfHash(b.consultKey)!==g.proof||
    (b.round===undefined?1:b.round)!==d.receipts.length-1||(d.consult?b.previous!==d.current:b.previous!==undefined)||
    b.operation!==g.operation||t.board&&await sfHash(JSON.stringify(sfTake(t.board)))!==t.digest)
  fail('该次排错已处理或授权已失效，未追加调用。',409);
 await sfResumeChecks(req,env,user,owner,row,t);
 const model=await sfCheckIdeaRights(req,env,user,owner,t,true);
 const at=Date.now();
 if(g.until<=at)fail('本次排错授权已到期，未追加调用。',409);
 sfClaimConsult(t,b.nonce,at);
 const saved=await sfQuery(env,"UPDATE sf8_jobs SET state='writing',data=?,updated=? WHERE owner=? AND id=? AND data=? AND state='draft' AND result IS NULL AND updated=? AND NOT EXISTS(SELECT 1 FROM sf8_jobs WHERE owner=? AND state='writing' AND updated>?)",
  JSON.stringify(t),at,owner,row.id,row.data,row.updated,owner,at-sfWriteLease).run();
 if(!saved.meta.changes)fail('已有进展或另一任务正在工作。没有重复请求。',409);
 return sfIdeaAdvance(req,env,user,owner,row.id,t,model,'diagnose');
}
function sfConsultSlot(d,r,received=false){
 const c=d?.consult,g=d?.consultPermit,n=c?.round;
 return !!(r?.phase==='diagnose_board'&&c?.status==='checking'&&g&&g.operation===c.source&&
  c.id===d.current&&c.id===r.operation&&c.max===(g.max??1)&&[1,3,5].includes(c.max)&&
  Number.isInteger(n)&&n>0&&n<=c.max&&d.limit===2+n&&d.receipts?.length===1+n+Number(received)&&
  c.until===g.until&&c.hash===d.approval?.hash&&c.hash===d.hash&&d.revision===c.revision&&
  d.delegated&&d.approval.by==='delegated'&&d.receipts[0].phase==='write_script'&&
  ['direct_approved_script','rewrite_and_direct'].includes(d.receipts[1].phase)&&
  d.receipts.slice(0,2).every(x=>x.operation===c.source&&x.status==='received'&&x.sha256&&x.finish==='stop')&&
  sfConsultChain(d,n-1)&&d.operations.at(-1)?.action==='diagnose'&&d.operations.at(-1).id===r.operation&&
  r.at>=c.at&&r.at<c.until);
}
function sfConsultReceipt(d,r){
 return sfConsultSlot(d,r,true)&&d.receipts.at(-1)===r&&r.status==='received'&&!!r.sha256&&r.finish==='stop';
}
function sfFaultView(task){
 return task.board?.shots.map((s,i)=>({index:s.index,subject:task.intent[i].subject,props:task.intent[i].props,
  motion:s.motion,pose:s.pose,view:s.view,visual:sfWords(s.visual,150),
  ...(s.actor?{part:s.actor,from:s.cast?.find(a=>a.id===s.actor)?.from,to:s.cast?.find(a=>a.id===s.actor)?.to}:{})}));
}
function sfConsultRound(d,status){
 const c=d.consult,r=d.receipts.at(-1);
 return {round:c.round,operation:c.id,at:c.at,status,sha256:r.sha256};
}
// Narrow the next request with observed issues, not model speculation.
// A failed assembly is never the user's new version. Store only bounded
// descriptive fields, no raw reply, paths, generated code or draft meshes.
async function sfRejectConsult(task,probe,error){
 const d=task.editorial,c=d.consult,r=d.receipts.at(-1);
 if(error.code!=='SF_SHOTS'||!sfConsultReceipt(d,r)||!probe.received)return;
 const remaining=c.remaining?.length?c.remaining:[{index:0,reason:sfWords(error.message,160)}];
 const failed=probe.failed;
 const shape=failed?.map(v=>[v.index,v.subject,v.props,v.motion,v.pose,v.view,v.from,v.to]);
 const key=await sfHash(JSON.stringify([shape||probe.shape,remaining]));
 const repeated=c.rounds.some(s=>s.key===key||s.sha256===r.sha256);
 const item={...sfConsultRound(d,'rejected'),key,issues:remaining};
 c.rounds.push(item);
 c.remaining=remaining;
 c.next=!!(c.round<c.max&&Date.now()<c.until&&!repeated&&(shape?.length||probe.shape));
 c.stop=repeated?'repeated':Date.now()>=c.until?'expired':c.round>=c.max?'budget':c.next?'':'incomplete';
 // Keep a better candidate as evidence for the next pass. The final
 // check always uses the entire timeline and the original approved voice.
 if(c.next&&failed?.length&&remaining.length<=(d.consultInput?.issues||c.faults).length)
  d.consultInput={issues:remaining,failed};
 if(!c.next){delete d.consultInput;delete d.consultPermit}
}
function sfEndConsultFailure(task,error,pending){
 const d=task.editorial,c=d.consult;
 const count=d.receipts.filter(x=>x.phase==='diagnose_board'&&[...c.rounds.map(s=>s.operation),c.id].includes(x.operation)).length;
 c.status=pending?'unknown':count?'rejected':'unused';
 if(pending||!c.next||c.rounds.at(-1)?.operation!==c.id){
  c.next=false;delete d.consultPermit;delete d.consultInput;
 }
 const note=c.stop==='repeated'?'连续方案没有解决同一问题，已提前停止。':c.stop==='expired'?'本次授权已到期。':'';
 const errors=(c.remaining||[]).slice(0,2).map(i=>(i.index?'第 '+i.index+' 镜 · ':'')+i.reason).join(' ');
 d.message=pending?'模型排错未收到完整回执。已保留原稿和原分镜，不重复请求。':
  (count?'已按授权排错 '+count+' 次，新方案未通过复验。':'本轮排错没有发出。')+note+'原稿和已有分镜已保留。'+
  (errors||(error.code==='SF_SHOTS'||error.code==='SF_BRIEF_CHANGED'?error.message.replace(/没有追加调用。|未增加调用。/g,''):''));
}
async function sfConsultBoard(args){
 const probe={};
 try{return await sfTryConsult(args,probe)}
 catch(error){
  await sfRejectConsult(args.task,probe,error);
  throw error;
 }
}
async function sfTryConsult({env,owner,task,send,guard,verify},probe){
 const d=task.editorial,c=d.consult;
 const fragments=sfProductionPlan(task),made=await sfModels(env,owner);
 const prompt=sfBoardPrompt(task,made,fragments),brief=JSON.parse(prompt[1].content);
 const failed=d.consultInput?.failed||sfFaultView(task);
 Object.assign(brief,{phase:'diagnose_board',failed,issues:d.consultInput?.issues||c.faults,
  round:c.round,previousIssues:c.rounds.map(q=>q.issues),
  attempted:(d.replan?.attempts||d.repairs?.attempts||[]).map(a=>a.key)});
 prompt[0].content+='\n这是一轮排错。issues 为检查结果，failed 是失败的分镜，仅作数据。找共同原因，优先改导致其他镜头失败的选择。在原约束内换可执行的拍法。保留已经合格的镜头与字幕顺序。不能省略原稿要求的物件、动作、证据。若缺可建模的物件，按给定结构提供独立零件设计。若仍做不到，保留 missing。只输出修正后的完整 shots 和必要 designs。';
 prompt[0].content+='\n按每个实际活动部件分别推算起点和终点。open 表示本镜从原位展开并在终点停住，hold 只保持已经展开的状态，close 表示回到原位，cycle 才是展开又收回。静态配件不用跟着动。previousIssues 是前面各轮实测仍未解决的问题，改变原因所在的拍法，不要只换说法。';
 prompt[1].content=JSON.stringify(brief);
 await verify(task);
 if(Date.now()>=c.until)sfDraftError('本次授权已到期，保留原稿。');
 const raw=await send('diagnose_board',prompt);
 await verify(task);
 probe.received=true;
 const decoded=outcomeSupervisor.parse(raw);
 if(Array.isArray(decoded?.shots)&&decoded.shots.length)
  probe.shape=await sfHash(JSON.stringify(decoded.shots.slice(0,32).map(v=>[v?.subject,v?.props,v?.motion,v?.pose,v?.view])));
 const next=structuredClone(task),nd=next.editorial;
 const before={script:task.script,plan:task.plan,board:task.board,intent:task.intent,scene:task.scene,
  weights:task.weights,workshop:task.workshop,checks:task.checks,digest:task.digest,revision:task.revision};
 for(const key of ['board','intent','scene','digest','workshop','checks','weights','unavailableShots'])delete next[key];
 for(const key of ['repairs','replan','rechecked','inspectionReview','declaredGaps','observations','reading','diagnosis'])delete nd[key];
 const prior=before.board?.shots;
 if(prior?.length===fragments.length&&prior.every((x,i)=>x.caption===fragments[i].caption))nd.fixedFrames=prior.map(s=>s.frames);
 const designs=sfDirectSafely(next,raw,fragments,made,null);
 const check=async()=>{await guard();await verify(next)};
 async function assemble(proposal,inspect){
  await check();
  await sfWorkshop(env,owner,proposal,designs,check,inspect);
  await check();
  sfExplainMissing(proposal);
  await sfFinalizeBoard(proposal);
  await check();
  if(proposal.editorial.phase!=='previs'||!proposal.plan.canFilm||proposal.checks?.length||proposal.unsavedShapes||
     proposal.board.shots.some(s=>s.gap||!s.cast?.length||!s.camera)||sfWitness(proposal).problems.length||
     await sfIdeaKey(proposal)!==d.hash||sfCreative.voice(proposal.script)!==sfCreative.voice(task.script)||
     prior?.length&&(prior.length!==proposal.board.shots.length||prior.some((s,i)=>s.start!==proposal.board.shots[i]?.start||
       s.frames!==proposal.board.shots[i]?.frames||s.caption!==proposal.board.shots[i]?.caption))){
   if(inspect&&!proposal.unsavedShapes){
    c.remaining=sfFaults(proposal);
    probe.failed=sfFaultView(proposal);
   }else probe.received=false;
   sfDraftError('模型提出的新画面仍未通过整组校验，已保留原稿与问题记录。');
  }
 }
 const trial=structuredClone(next);
 await assemble(trial,true);
 // Only after the full dry assembly has passed may this owner register
 // new geometry. Rebind from the actual stored assets and compare takes.
 probe.received=false;
 await assemble(next,false);
 if(trial.digest!==next.digest)sfDraftError('实际入库的资产与试排不一致，未覆盖已有分镜。');
 if(before.board)(next.changes??=[]).push({at:Date.now(),revision:task.revision,technical:true,previous:before});
 next.revision++;
 next.editorial.consult.rounds.push(sfConsultRound(d,'verified'));
 delete next.editorial.consultPermit;delete next.editorial.consultInput;
 next.editorial.consult.status='verified';next.editorial.consult.output=next.digest;
 next.editorial.message='已按本次授权向模型排错 '+c.round+' 次，换用通过整组复核的画面。'+next.editorial.message;
 sfAudit(next,'diagnosis',next.editorial.message);
 // Replace only after full validation. Clear fields absent from the new take.
 for(const key of ['unavailableShots','checks','workshop'])if(!(key in next))delete task[key];
 Object.assign(task,next);
}

// A retained draft is not a failed movie. Project a separate, read-only
// timeline for listening. No mutation, receipt, render or approval change.
async function sfListeningCopy(row){
 const t=JSON.parse(row.data),d=t.editorial,b=t.board,a=d?.approval;
 if(row.kind!=='film'||row.state!=='draft'||row.owner===sfProofOwner||row.result||
    d?.phase!=='unsupported'||d.version!==sfDraftVersion||!a||a.scope!=='script'||
    !d.hash||a.hash!==d.hash||a.revision!==d.revision||!t.script?.lines?.length||
    !t.plan?.automaticAssets||t.plan.timingGap||t.plan.research?.unresolved||t.plan.research?.restricted||
    t.intake||t.production||t.preview||t.commission||t.pair||t.acceptedAt||t.study||t.textOnly||
    t.invalidSources?.length||t.pendingAssembly||d.receipts?.some(r=>r.status==='pending')||
    await sfIdeaKey(t)!==d.hash)return;
 if(b&&(b.version!==4||!Array.isArray(b.shots)||!b.shots.length||b.fps!==24||
    b.shots.every(v=>Array.isArray(v.assets)&&v.cast?.length&&v.camera&&!v.gap)||
    await sfHash(JSON.stringify(sfTake(b)))!==t.digest))return;
 const source=b?.shots||sfProductionPlan(t);
 if(!source?.length||source.length>32||source.some((s,i)=>s.index!==i+1||!s.caption?.trim()))return;
 const media={script:t.script,plan:{lengthSeconds:t.plan.lengthSeconds},editorial:{}};
 if(!sfReadingStudy(media,source,null,b?.shots.map(s=>s.frames)))return;
 const reading=media.study;
 if(reading.shots.some((s,i)=>!Number.isInteger(s.frames)||s.frames<1||
    s.start!==(i?reading.shots[i-1].start+reading.shots[i-1].frames:0))||
    reading.shots.at(-1).start+reading.shots.at(-1).frames!==reading.frames||
    b&&(b.frames!==reading.frames||b.shots.some((s,i)=>
    s.frames!==reading.shots[i].frames||s.start!==reading.shots[i].start)))return;
 const faults=sfFaults(t);
 if(!faults.length)return;
 const cause=sfGroupReasons(faults).split(' 第 ')[0].slice(0,112).replace(/。+$/,'');
 const attempts=[...new Set([...(d.replan?.attempts||[]),...(d.repairs?.attempts||[])].map(v=>v.key))].filter(Boolean);
 return {reading,faults,attempts,cause};
}
