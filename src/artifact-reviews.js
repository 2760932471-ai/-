import {createHash,randomUUID} from 'node:crypto';

const now=()=>new Date().toISOString();
const conflict=message=>{throw Object.assign(new Error(message),{status:409});};
const supportingCapabilities=new Set(['evidence.collect','research.compare','delivery.review','result.compile']);
const supplementalOrigins=new Set(['discussion_skill','analysis_tool','attachment','reference']);

export function artifactProducer(goal,artifact){
 return goal.flow?.nodes?.find(node=>node.artifactIds?.includes(artifact.id)||
  artifact.taskId===node.id||artifact.imageJobId&&artifact.imageJobId===node.imageJobId);
}

function fingerprint(artifact){
 return createHash('sha256').update(JSON.stringify({title:artifact.title,body:artifact.body,evidence:artifact.evidence,
  imageJobId:artifact.imageJobId,fileId:artifact.fileId,url:artifact.url,reading:artifact.reading,
  readingSources:artifact.readingSources})).digest('hex');
}

function required(goal,artifact,node){
 if(supplementalOrigins.has(artifact.origin)||artifact.attachmentId&&!artifact.runId&&!artifact.imageJobId)return false;
 if(goal.production)return Boolean(artifact.imageJobId);
 if(!goal.flow)return artifact.requiredForAcceptance!==false;
 if(!node||node.required===false||supportingCapabilities.has(node.capability))return false;
 // A proposal or a progress note from an unfinished producer is not a delivery.
 return !node.capabilityProposal;
}

/** Add review metadata without changing historical completed goals. Safe on response clones. */
export function ensureArtifactReviews(goal){
 goal.artifactReviews??=[];
 const slots=new Map();
 for(const artifact of goal.artifacts||[]){
  const node=artifactProducer(goal,artifact);
  const producer=node?.id||artifact.taskId||artifact.agent||(artifact.imageJobId?'image:'+artifact.imageJobId:'delivery');
  const group=[artifact.version,producer,artifact.runId||artifact.imageJobId||'legacy'].join(':');
  const slot=slots.get(group)||0;slots.set(group,slot+1);
  artifact.deliveryKey??=producer+':'+slot;
  artifact.artifactRevision??=1+Math.max(0,...goal.artifacts.filter(other=>other!==artifact&&
   other.deliveryKey===artifact.deliveryKey&&Number.isInteger(other.artifactRevision)).map(other=>other.artifactRevision));
  artifact.requiredForAcceptance=required(goal,artifact,node);
  const hash=fingerprint(artifact);
  if(artifact.reviewFingerprint&&artifact.reviewFingerprint!==hash&&artifact.status!=='superseded'&&goal.stage!=='completed'){
   artifact.artifactRevision=1+Math.max(artifact.artifactRevision,...goal.artifacts.filter(other=>other.deliveryKey===artifact.deliveryKey).map(other=>other.artifactRevision||0));
   artifact.status='draft';delete artifact.review;
  }
  artifact.reviewFingerprint=hash;
  // Only completed historical goals can retain an acceptance lacking a file-bound record.
  if(artifact.status==='accepted'&&goal.stage!=='completed'&&(!artifact.review||
   artifact.review.decision!=='accept'||artifact.review.artifactId!==artifact.id||
   artifact.review.goalVersion!==goal.version||artifact.review.artifactRevision!==artifact.artifactRevision)){
   artifact.status='draft';delete artifact.review;
  }
 }
 return goal;
}

/** Register a newly generated logical file; its revision advances across local reruns. */
export function registerArtifact(goal,artifact,{producerId,slot=0}={}){
 ensureArtifactReviews(goal);
 artifact.deliveryKey=(producerId||artifact.taskId||artifact.agent||'delivery')+':'+slot;
 artifact.artifactRevision=1+Math.max(0,...goal.artifacts.filter(other=>other.deliveryKey===artifact.deliveryKey).map(other=>other.artifactRevision||1));
 for(const previous of goal.artifacts.filter(other=>other.version===goal.version&&other.deliveryKey===artifact.deliveryKey&&other.status!=='superseded')){
  const node=artifactProducer(goal,previous);
  supersedeArtifact(goal,previous);
  if(node)node.artifactIds=node.artifactIds.filter(id=>id!==previous.id);
 }
 artifact.reviewFingerprint=fingerprint(artifact);
 delete artifact.review;
 artifact.status='draft';
 goal.artifacts.push(artifact);
 artifact.requiredForAcceptance=required(goal,artifact,artifactProducer(goal,artifact));
 return artifact;
}

export function supersedeArtifact(goal,artifact,reason='文件或其依赖已更新'){
 ensureArtifactReviews(goal);
 artifact.status='superseded';artifact.invalidatedAt=now();artifact.invalidatedReason=reason;
 // Keep the acceptance record and feedback attached to the historical file.
 delete goal.deliveryReview;
 return artifact;
}

export function requiredArtifacts(goal){
 ensureArtifactReviews(goal);
 return (goal.artifacts||[]).filter(file=>file.version===goal.version&&file.status!=='superseded'&&file.requiredForAcceptance);
}

export function artifactAcceptanceSummary(goal){
 const files=requiredArtifacts(goal),pending=files.filter(file=>file.status!=='accepted');
 return {required:files.length,accepted:files.length-pending.length,pending:pending.length,
  allAccepted:files.length>0&&!pending.length,pendingIds:pending.map(file=>file.id)};
}

export function assertArtifactsAccepted(goal){
 // This is a compatibility read, not a path to complete a new goal.
 if(goal.stage==='completed'&&!goal.deliveryReview)return;
 const summary=artifactAcceptanceSummary(goal);
 if(!summary.required)conflict('当前没有可验收的必需交付文件，请先完成实际交付');
 if(summary.pending)conflict('还有 '+summary.pending+' 份必需文件未通过，请逐份验收后再完成任务');
}

/** Called inside the platform transaction; never promotes a whole goal by itself. */
export function reviewArtifact(goal,input,{reviewedBy='你'}={}){
 if(input.expectedVersion!==goal.version)conflict('目标版本已更新，请刷新后重试');
 if(goal.stage==='completed')conflict('任务已完成，请创建后续任务；历史验收记录不会被覆盖');
 if(goal.paused)conflict('请先恢复任务');
 ensureArtifactReviews(goal);
 const artifact=goal.artifacts.find(file=>file.id===input.artifactId);
 if(!artifact||artifact.version!==goal.version||artifact.status==='superseded')conflict('文件已过期或被替代，请查看当前版本');
 if(!Number.isInteger(input.artifactRevision)||input.artifactRevision!==artifact.artifactRevision)conflict('文件版本已更新，请刷新后重新验收');
 if(!['accept','revise'].includes(input.decision))throw new Error('请选择通过或要求修改');
 if(artifact.status!=='draft')conflict('这份文件已处理，请刷新后查看最新状态');
 const node=artifactProducer(goal,artifact);
 if(goal.flow&&(!node||node.status!=='succeeded'||!node.artifactIds?.includes(artifact.id)))conflict('这份文件的执行步骤尚未完成，暂不能验收');
 if(!artifact.body?.trim()&&!artifact.imageJobId&&!artifact.fileId)conflict('文件缺少实际交付内容，不能验收');
 if(input.reason!==undefined&&typeof input.reason!=='string')throw new Error('修改意见须为文字');
 const reason=(input.reason||'').trim();
 if(reason.length>2000)throw new Error('修改意见最多 2000 字');
 if(input.decision==='revise'&&!reason)throw new Error('请说明这份文件需要修改的内容');
 const record={id:randomUUID(),artifactId:artifact.id,deliveryKey:artifact.deliveryKey,
  goalVersion:goal.version,planVersion:goal.flow?.version??goal.version,artifactRevision:artifact.artifactRevision,
  decision:input.decision,status:input.decision==='accept'?'accepted':'revision_requested',reason,
  reviewedAt:now(),reviewedBy};
 artifact.status=record.status;artifact.review=record;goal.artifactReviews.push(record);
 goal.deliveryReview={status:'pending',blockers:[],checkedAt:null};
 return {artifact,record,allAccepted:artifactAcceptanceSummary(goal).allAccepted};
}

/** Preserve individual acceptances if a final evidence/plan check is blocked. */
export function checkArtifactCompletion(goal,validate){
 const summary=artifactAcceptanceSummary(goal);
 if(!summary.allAccepted)return false;
 try{
  validate();
  goal.deliveryReview={status:'completed',blockers:[],checkedAt:now()};
  return true;
 }catch(error){
  goal.deliveryReview={status:'blocked',blockers:[error.message||'整体交付复核未通过'],checkedAt:now()};
  return false;
 }
}
