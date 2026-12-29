// Sofia conversations are projected from the existing private job store. Reading a
// task never copies an old goal, starts a model, claims a queue, or changes a workspace.
const sfAnswerFields={platform:'这条视频准备发在哪个平台？',audience:'主要想给谁看？',goal:'这条片子想重点讲什么？'};
const sfWriteExpired=r=>r.kind==='film'&&r.state==='writing'&&Date.now()-r.updated>380000;
const sfTimeoutReason='写稿超过 6 分 20 秒，未收到完整回执。请先核对用量，系统没有重新调用模型。';
function sfConversationId(data){
 return sfId(data.discussionId)?data.discussionId:sfBriefId(data.source?.id)?data.source.id.slice(6):null;
}
async function sfAnswer(req,env,user,owner,b){
 if(!sfId(b.message)||!Object.hasOwn(sfAnswerFields,b.field)||typeof b.value!=='string'||!Number.isInteger(b.version))
  fail('请从任务讨论里回答。',422);
 const field=b.field,limit=SF_PREFERENCES[field]?.max||180;
 if(b.value.trim().length>limit)fail('这项回答请控制在 '+limit+' 字以内。',422);
 const value=field==='goal'?sfWords(b.value,limit+1):sfPreference(field,b.value);
 if(!value||value.length>limit||sfBlocked.test(value))
  fail('请核对回答，去掉链接、账号、联系方式和密钥。',422);
 let row;
 if(b.id){
  if(sfId(b.id))row=await sfCurrent(env,owner,b.id);
 }else{
  if(b.version!==0||!sfId(b.thread)||sfBriefId(b.source))fail('请返回原始委托。');
  const {rows}=await sfContext(req,env,user);
  const source=rows.find(s=>s.id===b.source&&s.revision===b.revision);
  if(!source)fail('该素材已变更，请重新选择。',409);
  const now=Date.now(),key='discussion/'+b.thread;
  const entry={intake:true,fromLibrary:true,source:sfBrief(source),revision:1};
  await sfQuery(env,"INSERT OR IGNORE INTO sf8_jobs(id,owner,kind,state,created,updated,nonce,data) VALUES(?,?,'film','draft',?,?,?,?)",crypto.randomUUID(),owner,now,now,key,JSON.stringify(entry)).run();
  row=await sfQuery(env,'SELECT * FROM sf8_jobs WHERE owner=? AND nonce=?',owner,key).first();
 }
 if(!row||row.kind!=='film'||row.state!=='draft')fail('当前讨论不可用。',404);
 const data=JSON.parse(row.data);
 if(!data.intake||data.source.id!==b.source||data.source.revision!==b.revision)fail('委托或素材已变化，请重新查看。');
 const log=data.answers||[],prior=log.find(m=>m.id===b.message);
 if(prior&&prior.field===field&&prior.value===value)return sfReply(sfPublic(row,true));
 if(prior||b.version!==log.length)fail('其他页面更新了回答，请刷新后继续。');
 if(log.length>=48)fail('本次讨论已保留 48 条回答，请新开任务。');
 const at=Date.now();
 data.answers=[...log,{id:b.message,field,question:sfAnswerFields[field],value,at}];
 const save=await sfQuery(env,"UPDATE sf8_jobs SET data=?,updated=? WHERE id=? AND owner=? AND data=? AND state='draft'",
  JSON.stringify(data),at,row.id,owner,row.data).run();
 if(!save.meta.changes)fail('回答已更新，请刷新查看。');
 return sfReply(sfPublic(await sfCurrent(env,owner,row.id),true));
}
async function sfAttachDiscussion(env,owner,body,task){
 const id=body.discussionId;
 if(!id)return;
 const row=sfId(id)?await sfCurrent(env,owner,id):null;
 if(!row||row.kind!=='film'||row.state!=='draft')fail('请返回当前讨论。',404);
 const d=JSON.parse(row.data);
 if(!d.intake||d.source.id!==task.source.id||d.source.revision!==task.source.revision||
  !d.answers||d.answers.length!==body.answerCount)fail('讨论中的要求已更新，请刷新后确认。');
 const answers=Object.fromEntries(d.answers.map(a=>[a.field,a.value]));
 if(!answers.audience||!answers.platform||answers.audience!==task.plan.audience||answers.platform!==task.plan.platform||
    answers.goal&&answers.goal!==task.plan.goal)fail('请先在讨论中确认受众、渠道和主题。',422);
 task.answers=d.answers;task.discussionId=id;
 if(d.continuation&&d.previousGoal){
  task.continuation=d.continuation;
  task.previousGoal={id:d.previousGoal.id,version:d.previousGoal.version};
 }
}
// Thin, allowlisted feed. Documents, instructions, prompts, replies and attachment
// contents do not enter the inbox. Clients page by the stable created,id tuple.
async function sfTaskFeed(env,owner,cursor){
 let before=Number.MAX_SAFE_INTEGER,tie='';
 if(cursor){
  const m=/^(\d{1,16})_([a-f0-9-]{36})$/.exec(cursor);
  if(!m||!sfId(m[2])||!Number.isSafeInteger(+m[1]))fail('任务分页位置无效。',400);
  before=+m[1];tie=m[2];
 }
 const {results}=await sfQuery(env,`SELECT id,kind,state,created,updated,progress,issue,until,
  json_extract(data,'$.source.title') AS title,json_extract(data,'$.script.title') AS script,
  json_extract(data,'$.employee.name') AS employee,json_extract(data,'$.source.id') AS source,
  json_extract(data,'$.intake') AS intake,json_extract(data,'$.previousGoal.id') AS former,
  json_extract(data,'$.previousGoal.version') AS version,json_extract(data,'$.discussionId') AS discussionId,
  json_extract(data,'$.plan.gap') AS gap,json_extract(data,'$.acceptedAt') AS accepted,
  coalesce(json_extract(data,'$.pair.stage'),json_extract(data,'$.production.stage')) AS stage,json_extract(data,'$.pair.phase') AS phase,json_extract(data,'$.production.expires') AS expires,
  json_extract(data,'$.editorial.phase') AS editorial,json_extract(data,'$.editorial.message') AS statusNote,
  CASE WHEN state='draft' AND result IS NULL AND json_extract(data,'$.editorial.phase')='previs'
   AND (json_type(data,'$.editorial.reconstructed')='object' OR json_extract(data,'$.editorial.screen') IS NULL)
   AND json_extract(data,'$.production') IS NULL
   AND json_extract(data,'$.pair') IS NULL AND json_extract(data,'$.preview') IS NULL AND json_extract(data,'$.acceptedAt') IS NULL
   THEN json_extract(data,'$.script.lines') END AS oldLines,
  CASE WHEN state='draft' AND result IS NULL AND json_extract(data,'$.editorial.phase')='unsupported'
   AND json_extract(data,'$.plan.automaticAssets')=1 AND json_array_length(data,'$.script.lines')>0
   AND NOT coalesce(json_extract(data,'$.textOnly'),0) AND NOT coalesce(json_extract(data,'$.intake'),0)
   AND json_extract(data,'$.commission') IS NULL AND json_extract(data,'$.pendingAssembly') IS NULL
   AND json_extract(data,'$.board') IS NULL AND json_extract(data,'$.digest') IS NULL
   AND json_extract(data,'$.production') IS NULL AND json_extract(data,'$.pair') IS NULL
   AND json_extract(data,'$.preview') IS NULL AND json_extract(data,'$.acceptedAt') IS NULL
   THEN json_object('version',json_extract(data,'$.editorial.version'),'phase','unsupported',
    'message',json_extract(data,'$.editorial.message'),'boardFormat',json_extract(data,'$.editorial.boardFormat'),
    'hash',json_extract(data,'$.editorial.hash'),'revision',json_extract(data,'$.editorial.revision'),
    'approval',json_extract(data,'$.editorial.approval'),'current',json_extract(data,'$.editorial.current'),
    'operations',json_extract(data,'$.editorial.operations'),'receipts',json_extract(data,'$.editorial.receipts')) END AS repair,
  (state='draft' AND result IS NULL AND json_extract(data,'$.board.version')=4 AND
   json_type(data,'$.intent')='array' AND json_extract(data,'$.digest') IS NOT NULL AND
   NOT coalesce(json_extract(data,'$.textOnly'),0) AND json_extract(data,'$.commission') IS NULL AND
   json_type(data,'$.editorial') IS NULL AND json_type(data,'$.pendingAssembly') IS NULL AND
   json_type(data,'$.pair') IS NULL AND json_type(data,'$.production') IS NULL AND
   json_type(data,'$.preview') IS NULL AND json_extract(data,'$.acceptedAt') IS NULL) AS legacy,
  json_extract(data,'$.answers[#-1].field') AS answered,json_extract(data,'$.checks[0].message') AS warning
  FROM sf8_jobs WHERE owner=? AND kind='film' AND (created<? OR (created=? AND id<?))
  ORDER BY created DESC,id DESC LIMIT 81`,owner,before,before,tie).all();
 const online=results.some(r=>r.editorial==='previs'&&r.state==='draft')&&!!await sfGPU(env);
 const jobs=results.slice(0,80).map(r=>{
  const expired=(r.state==='rendering'&&r.until<=Date.now()||r.state==='queued'&&r.expires&&r.expires<=Date.now());
  const error=sfWriteExpired(r)?sfTimeoutReason:expired?'制作已超时，保留原分镜。':r.issue||r.warning||r.gap;
  const taskStatus=sfEditorialStatus(sfWriteExpired(r)?'failed':r.state,r.editorial,r.legacy,online,r.statusNote,!!r.script,
   r.repair&&owner!==sfProofOwner&&sfRebuildReceipt(JSON.parse(r.repair)),r.oldLines&&sfLegacyIssue(JSON.parse(r.oldLines)));
  return {id:r.id,...(taskStatus?{taskStatus}:{}),thread:sfConversationId({discussionId:r.discussionId,source:{id:r.source}})||r.id,
   title:r.title||r.script||'视频任务',script:r.script,employee:r.employee||'目标总控',former:r.former,version:r.version,
   intake:!!r.intake,awaitingDevice:r.phase==='pair'&&r.state==='rendering'&&!expired,phase:sfPairPhases[r.phase]||'',answered:r.answered,accepted:!!r.accepted,stage:r.stage,created:r.created,updated:r.updated,
   state:expired||sfWriteExpired(r)?'failed':r.state,progress:r.progress,error:sfWords(error||'',210)};
 });
 const last=jobs.at(-1);
 return sfReply({jobs,next:results.length>80?last.created+'_'+last.id:null});
}
async function sfPreviousAttempts(env,owner,id){
 const {results}=await sfQuery(env,`SELECT id,state,created,updated,issue,
 json_extract(data,'$.production.stage') AS stage,json_extract(data,'$.checks[0].message') AS message
 FROM sf8_jobs WHERE owner=? AND kind='film' AND id<>?
 AND (json_extract(data,'$.discussionId')=? OR json_extract(data,'$.source.id')=?)
 ORDER BY created DESC,id DESC LIMIT 50`,owner,id,id,'brief-'+id).all();
 return results.map(r=>({id:r.id,state:r.state,stage:r.stage,created:r.created,updated:r.updated,issue:r.issue||r.message||''}));
}
async function sfFindWrite(env,owner,nonce){
 if(!sfId(nonce))fail('请求编号有误',400);
 const row=await sfQuery(env,"SELECT * FROM sf8_jobs WHERE owner=? AND kind='film' AND nonce=?",owner,nonce).first();
 if(!row||JSON.parse(row.data).intake)return httpError('未查询到对应的写稿记录。',404);
 return sfReply(sfPublic(row));
}
