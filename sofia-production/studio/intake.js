// Keep a private, durable hand-off. No transaction touches the old goal.
const sfBriefId=id=>typeof id==='string'&&id.startsWith('brief-')&&sfId(id.slice(6));
const sf9BriefLink=row=>({id:row.id,mode:'sofia-film',state:row.state,studio:'/sofia-film?brief='+row.id});
// GET projects the next step in memory. Only a user action can persist it.
async function sfIntake(req,env,user,owner,body,existing,preview=false){
 if(!preview&&sfReadOnly(env))fail('当前空间只读。',423);
 let goal,original,continuation,docs=[],nonce=body.requestId;
 if(existing){
  if(!sfId(body.goalId))fail('请从原任务发起续作。',400);
  const {read}=await sfContext(req,env,user);
  const goals=await read('goals');
  original=goals.find(x=>x.id===body.goalId);
  if(!original||original.version!==body.version||!sfVideoOrder(original.text))fail('未找到当前版本的视频任务。',404);
  if(original.flow?.status==='running')fail('请先暂停正在执行的旧任务。');
  goal=original.text;nonce='previous/'+original.id+'/'+original.version;
  const linked=await sfQuery(env,"SELECT * FROM sf8_jobs WHERE owner=? AND kind='film' AND nonce=?",owner,nonce).first();
  if(linked&&(preview||body.resume===true)){
   const d=JSON.parse(linked.data);
   if(!d.intake||d.previousGoal?.id!==original.id||d.previousGoal?.version!==original.version||linked.state!=='draft')
    fail('续作已停止或来源发生变化，请回到原始记录。');
   const child=(await sfPreviousAttempts(env,owner,linked.id)).find(j=>j.state!=='cancelled');
   if(child)return sfReply({studio:'/sofia-film?job='+child.id});
   return sfReply({...sf9BriefLink(linked),answered:!!d.answers?.length});
  }
  continuation=sfContinueDecision(original);
  if((preview||body.resume===true)&&!continuation)fail('原任务状态或要求已改变，请回到原任务核对。',409);
  docs=(original.attachments||[]).filter(x=>x.kind==='document'&&x.id).slice(0,8).map(x=>x.id);
 }else{
  if(typeof body.text!=='string'||!sfVideoOrder(body.text)||!sfId(nonce))fail('请填写视频委托。',422);
  goal=body.text;
 }
 if(!goal.trim()||goal.length>2000)fail('请把视频委托控制在 2000 字以内。',422);
 const links=[];
 const clean=sfWords(goal.replace(/https?:\/\/[^\s，。！？、；“”<>()（）]+/giu,url=>{
  links.push(sfPageURL(url));return '指定公开详情页';
 }),2000);
 if(sfBlocked.test(clean)||links.length>3)fail('请移除代码、凭据或联系方式，公开来源最多三条。',422);
 const uploads=existing?[]:await sfBriefFiles(req,env,user,owner,body.attachments);
 const fingerprint=await sfHash(JSON.stringify([clean,links,original?.id,original?.version,body.modelId,uploads.map(u=>[u.name,u.sha])]));
 const now=Date.now(),id=preview?original.id:crypto.randomUUID();
 const intake={id:'brief-'+id,revision:1,title:clean.slice(0,120),excerpt:clean,platform:'brief',angle:'按委托原创，不把示意模型当作产品参数。',
  rights:'仅用于本次内部创作',url:links[0]||'',links};
 const answers=Object.entries(sfBriefSlots(goal)).map(([field,value])=>({id:crypto.randomUUID(),field,value,question:sfAnswerFields[field],at:now,origin:'brief'}));
 const data={intake:true,...(answers.length?{answers}:{}),...(uploads.length?{uploads}:{}),source:intake,fingerprint,revision:1,modelId:sfId(body.modelId)?body.modelId:null,
  ...(continuation?{continuation}:{}),
  ...(original?{previousGoal:{id:original.id,version:original.version,docs}}:{})};
 if(preview)return sfReply({id,state:'draft',kind:'film',intake:true,revision:1,source:intake,former:original.id,
  created:Date.parse(original.createdAt)||undefined,answers,continuation,carry:{goalId:original.id,version:original.version}});
 await sfQuery(env,"INSERT OR IGNORE INTO sf8_jobs(id,owner,kind,state,created,updated,nonce,data) VALUES(?,?,'film','draft',?,?,?,?)",id,owner,now,now,nonce,JSON.stringify(data)).run();
 const row=await sfQuery(env,'SELECT * FROM sf8_jobs WHERE owner=? AND nonce=?',owner,nonce).first();
 if(!row||JSON.parse(row.data).fingerprint!==fingerprint)fail('这次委托的内容已变化，请重新发起。');
 return sfReply(sf9BriefLink(row),201);
}
async function sfGoalBridge(req,env,url){
 if(url.pathname!=='/api/goals'||req.method!=='POST'||req.headers.get('X-Workspace-Id')!=='sofia'||
  env.SOFIA_VIDEO_MODE!=='demo'||env.SOFIA_SITE_TRIALS!=='fayven-v4'||url.protocol!=='https:'||+req.headers.get('content-length')>25000000)return;
 const user=req.headers.get('oai-authenticated-user-id');
 if(!user||!/^application\/json\b/i.test(req.headers.get('content-type')||''))return;
 const body=await req.clone().json().catch(()=>null);
 if(!body||typeof body.text!=='string'||!sfVideoOrder(body.text)||sfCommission(body.text).multiple||!sfId(body.requestId)||
    body.templateId||body.initiative||body.skillData||body.references?.length||
    (body.executionMode!=='flow'&&body.assignedEmployeeId!=='employee-copy-video')||
    (body.assignedEmployeeId&&body.assignedEmployeeId!=='employee-copy-video'))return;
 if(req.headers.get('origin')!==url.origin||!['same-origin',null].includes(req.headers.get('sec-fetch-site')))
  return httpError('请从本站发起视频任务。',403);
 return sfIntake(req,env,user,await sfOwner(user),body,false);
}
async function sfLoadBrief(env,owner,sourceId){
 if(!sfBriefId(sourceId))return;
 const row=await sfCurrent(env,owner,sourceId.slice(6));
 if(!row||row.state==='cancelled')fail('当前委托已取消或不可用。',404);
 const payload=JSON.parse(row.data);
 if(!payload.intake||payload.source.id!==sourceId)fail('该记录不是视频委托。',404);
 return payload;
}
async function sfSource(env,owner,ctx,body){
 if(sfBriefId(body.source)){
  const entry=await sfLoadBrief(env,owner,body.source);
  if(entry.previousGoal){
   const goals=await ctx.read('goals');
   const old=goals.find(g=>g.id===entry.previousGoal.id&&g.version===entry.previousGoal.version);
   if(!old||!sfVideoOrder(old.text))fail('原任务已变化。请回到原任务重新确认委托。');
   if(entry.continuation&&(!sfContinueDecision(old)||old.text.length>2000))
    fail('任务状态或交付条件已改变，请从原任务重新核对。',409);
   ctx.documents=ctx.attached(old,entry.previousGoal.docs);
  }
  if(entry.uploads)ctx.documents=entry.uploads.filter(u=>u.text);
  return body.revision===1?entry.source:null;
 }
 return ctx.rows.find(s=>s.id===body.source&&s.revision===body.revision);
}
