// Authenticated, visitor-owned sidecar for Sofia on the private Site. Never
// take a visitor ID, model address, secret name or R2 object path from JSON.
const sfRoot='/api/sofia/studio', sfNode='/api/sofia-node/v2';
const sfReply=(obj,status=200)=>Response.json(obj,{status,headers:{'cache-control':'private, no-store','x-content-type-options':'nosniff'}});
const sfQuery=(env,sql,...args)=>env.DB.prepare(sql).bind(...args);
const sfHash=async data=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',typeof data==='string'?encoding.encode(data):data)),v=>v.toString(16).padStart(2,'0')).join('');
const sfId=v=>typeof v==='string'&&/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/.test(v);
const sfReadOnly=env=>/^(1|true|yes|on)$/i.test(env.SOFIA_VIDEO_READ_ONLY||'');
const sfOwner=async visitor=>sfHash('sofia/studio/v1/'+visitor);
const sfCurrent=(env,owner,id)=>sfQuery(env,'SELECT * FROM sf8_jobs WHERE owner=? AND id=?',owner,id).first();
// A mismatch on a previously locked film is a read-only diagnosis.
// Check the actual cast and today's accessible catalogue. Never reinterpret
// an explicit selection, a personal override, or a delivered version.
function sfPreviousSelection(row,view,made){
 if(row.state!=='draft'||row.kind!=='film'||row.result||row.owner===sfProofOwner||
   !sfId(view.briefId)||view.intake||view.taskStatus?.code!=='unsupported'||
   view.plan?.selection||view.plan?.series||!view.plan?.automaticAssets||!view.script||
   view.board?.version!==4||view.production||view.pair||view.acceptedAt||view.textOnly||
   view.pendingAssembly||view.assembling||view.preview||Object.keys(view.overrides||{}).length)return null;
 const index=sfIndex([...SF_LIBRARY.rows,...made]);
 const request=[sfBriefId(view.source?.id)?view.source.excerpt:'',view.plan.goal].filter(Boolean).join('，');
 const selection=sfProductRange(request,index);
 if(!selection||selection.problem)return null;
 const ids=[...new Set(view.board.shots.flatMap(s=>s.assets||[]))];
 const actual=index.filter(r=>ids.includes(r.id));
 const incompatible=actual.filter(r=>!sfStockInRange(r,selection));
 // Missing props or a gap alone don't prove the wrong family was used.
 if(!incompatible.length)return null;
 return {version:1,selection,used:incompatible.slice(0,4).map(({name,series})=>({name,series}))};
}
function sfPublic(row,detail=false,online=false){
 const data=JSON.parse(row.data);
 const projection=sfCanResolveScene(row,data),rebuild=projection||sfCanRebuild(row,data),refit=!projection&&sfMayReassess(row,data);
 const consult=detail&&sfMayConsult(row,data);
 const suspended=sfInterrupted(row,data),ticket=data.editorial?.receipts?.at(-1);
 const issue=sfWriteExpired(row)||row.state==='failed'&&['directing','diagnosing'].includes(data.editorial?.phase)?
  sfWriteProblem(data.editorial?.phase,ticket?.phase,ticket?.status==='received'):row.issue;
 const mismatch=sfOldScreenGap(row,data);
 if(mismatch){
  data.plan.canFilm=false;data.plan.gap=mismatch;
  // Project against the historical asset manifest. GET never writes a new
  // approval, take, charge or checksum. The archived plan remains intact.
  if(detail&&data.board?.version===4&&data.board.library===SF_LIBRARY.digest&&
    data.board.shots.every(s=>typeof s.caption==='string'&&Array.isArray(s.cast)))
   data.editorial.observations=sfWitness(data).observations;
 }
 if(detail&&!mismatch&&row.kind==='film')sfPresentDirection(data);
 if(data.editorial){
  const info=data.editorial.reading;
  if(info){
   if(detail&&data.board?.version===4&&info.frames===data.board.frames&&info.track?.length===info.count&&
    info.track.map(c=>c.text).join('')===sfCreative.voice(data.script))data.board.readingTrack=info.track;
   delete info.track;
  }
  delete data.editorial.bindingVersion;delete data.editorial.previousTake;delete data.editorial.initial;
  delete data.editorial.current;delete data.editorial.operations;
  delete data.editorial.stageKey;delete data.editorial.handoff;delete data.editorial.consultPermit;delete data.editorial.consultInput;
  if(consult)data.canConsult=true;
 }
 if(data.unsavedShapes){
  data.awaitingStorage=true;
  delete data.unsavedShapes;
 }
 if(data.pendingAssembly){
  if(['writing','failed'].includes(row.state)){
   data.recoverable=sfDueAssembly(row,data);
   data.assembling=data.pendingAssembly.phase;
  }
  delete data.pendingAssembly;
 }
 if(data.intake&&data.uploads)data.uploads=data.uploads.map(({id,name,size,kind,clipped,text})=>({id,name,size,kind,clipped,readable:!!text}));
 const p=data.production,now=Date.now();
 const status=suspended?sfRecoveryCard(suspended):sfEditorialStatus(sfWriteExpired(row)?'failed':row.state,data.editorial?.phase,sfReadyLegacy(row,data),online,sfWriteExpired(row)&&data.editorial?.phase==='diagnosing'?issue:data.editorial?.message,!!data.script,rebuild,mismatch);
 if(status?.canRebuild&&projection){
  status.label='总控正在复核整组画面';
  status.detail='已找到新的构图方法。正在核对原口播、主体位置和每段时长，不会请求模型或 GPU。';
 }else if(refit&&status?.canRebuild){
  status.detail=sfNewInspection(data)?'总控正在用已选模型复核空间和示意角度。保留定稿，不再调用模型或 GPU。':'已保存定稿和补件。总控将自动复核原有镜头，保留旧版本，不会再次写稿或启动 GPU。';
 }
 if(data.pair){data.pair={...data.pair,canWithdraw:sfCanWithdraw(row,data,now),label:sfPairPhases[data.pair.phase]};delete data.pair.session}
 const expired=(data.pair&&row.state==='rendering'&&data.pair.deadline*1000<=now)||p&&((row.state==='rendering'&&row.until<=now)||(row.state==='queued'&&p.expires<=now));
 return {id:row.id,...(status?{taskStatus:status}:{}),state:suspended?'draft':expired||sfWriteExpired(row)?'failed':row.state,kind:row.kind,created:row.created,updated:row.updated,progress:row.progress,
  ...(row.kind==='film'?{stage:data.pair?.stage||data.production?.stage||null,...(data.pair?.phase==='pair'&&row.state==='rendering'&&!expired?{awaitingDevice:true}:{}),accepted:!!data.acceptedAt,revision:data.revision||1}:{}),
  ...(data.intake?{intake:true,former:data.previousGoal?.id}:data.continuation?{former:data.previousGoal?.id}:{}),
  ...(sfConversationId(data)&&!data.intake?{briefId:sfConversationId(data)}:{}),
  ...(row.kind==='film'&&data.source?.title?{taskTitle:data.source.title}:{}),
  title:data.script?.title||data.source?.title||data.url,skillName:data.skill?.name,error:suspended?null:expired?'节点或费用确认已过期，未自动追加费用。请复核后重试。':issue,
  ...(data.assembling?{assembling:data.assembling,recoverable:data.recoverable}:{}),
  ...(detail?{...data,result:row.result?JSON.parse(row.result):null}:{})};
}
async function sfPayload(req,limit=8192){
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('content-type')||''))fail('请使用 JSON 提交。',415);
 if(+req.headers.get('content-length')>limit)fail('请求太长。',413);
 let value;
 try{let raw=await req.text();if(raw.length<=limit)value=JSON.parse(raw)}catch{}
 if(!value||Array.isArray(value)||typeof value!=='object')fail('请求格式有误。',400);
 return value;
}
async function sfContext(req,env,user){
 const files=await openFiles(env.BUCKET,user,false),runtime=createRuntime(files,vars(env,req));
 await runtime.binding(req,env,user,false);
 async function read(path,input){
  const r=await runtime.route(new Request(new URL('/api/'+path,req.url),{method:input?'POST':'GET',body:input?JSON.stringify(input):undefined,
   headers:{'X-Workspace-Id':'sofia','Content-Type':'application/json',Origin:new URL(req.url).origin}}),env,()=>{});
  if(!r.ok)fail('索菲亚工作台暂时未就绪，请返回工作台检查当前空间。',409);
  return r.json();
 }
 const wf=await read('workforce');
 const employee=wf.employees.find(e=>e.id==='employee-copy-video'&&e.enabled&&e.skillIds.includes('copy.video'));
 const models=wf.models.filter(m=>m.provider==='api'&&m.endpoint==='https://api.openai.com/v1/chat/completions'&&m.secretEnv==='MODEL_SECRET_PRIMARY'&&m.credentialConfigured&&m.enabled!==false&&m.lastTest?.status==='succeeded'&&m.lastTest?.revision===m.revision&&m.lastTest.bindingVersion);
 if(employee?.modelId)models.sort((a,b)=>Number(b.id===employee.modelId)-Number(a.id===employee.modelId));
 const rows=[];
 let cursor='';
 for(let i=0;i<10;i++){
  const batch=await read('sofia/video/sources?limit=50'+(cursor?'&cursor='+encodeURIComponent(cursor):''));
  rows.push(...batch.items.filter(v=>v.usable));
  if(!batch.nextCursor||cursor===batch.nextCursor)break;
  cursor=batch.nextCursor;
 }
 rows.push(...SF_BRIEFS);
 // The list API deliberately omits attachment bodies. Only intersect IDs
 // already visible on this visitor's current Sofia goal and exact revision.
 function attached(goal,ids){
  if(!sfId(goal.id)||!ids?.length)return [];
  const location='/studio/workspaces/sofia/platform.json';
  if(!files.exists(location))return [];
  const original=JSON.parse(files.read(location)).goals.find(g=>g.id===goal.id&&g.version===goal.version);
  return (original?.attachments||[]).filter(f=>f.kind==='document'&&ids.includes(f.id)&&f.text&&goal.attachments?.some(d=>d.id===f.id));
 }
 return {runtime,read,attached,models,rows,employee:employee&&{id:employee.id,name:sfWords(employee.name,40),revision:employee.revision,duty:sfWords(employee.instructions,280)}};
}
async function sfNodes(env,owner){
 const t=Date.now();
 const nodes={};
 for(const n of (await env.DB.prepare('SELECT kind,build,seen FROM sf8_stations').all()).results)if(n.kind==='read')nodes.read={build:n.build,seen:n.seen,online:t>=n.seen&&t-n.seen<95000};
 const q=await sfGPU(env);
 nodes.film=q?{...q,online:true}:{online:false};
 try{
  const relay=sfLinkBase(env);
  nodes.film.pairable=!sfReadOnly(env);
  if(nodes.film.pairable)nodes.film.checkNetwork="curl -sS -m 15 -D - -o /dev/null "+relay+"/health -o /dev/null "+relay+"/client.zip | grep -Ei '^(HTTP/|server:|content-type:|cf-ray:|cf-mitigated:)'";
 }catch{}
 if(owner&&nodes.film.pairable){
  const active=await sfQuery(env,"SELECT updated, json_extract(data,'$.pair.phase') AS phase FROM sf8_jobs WHERE kind='film' AND owner=? AND state='rendering' AND until>? AND json_extract(data,'$.pair.phase') IS NOT NULL ORDER BY updated DESC LIMIT 1",owner,t).first();
  if(active&&sfPairPhases[active.phase])nodes.film.phase=t-active.updated>135000?'等待状态更新':sfPairPhases[active.phase];
 }
 return {readOnly:sfReadOnly(env),nodes};
}
async function sfEvents(env,owner){
 const jobs=await sfQuery(env,'SELECT * FROM sf8_jobs WHERE owner=? ORDER BY created DESC LIMIT 36',owner).all();
 const example=await sfExample(env);
 const availability=await sfNodes(env,owner);
 const release=typeof SF_RELEASED_RUN!=='undefined'&&SF_RELEASED_RUN;
 // A rendition stays discoverable even after the original drops out
 // of the recent list. Never expose its metadata to a different owner.
 const owns=async r=>r&&sfId(r.basedOn)&&(jobs.results.some(row=>row.id===r.basedOn&&row.kind==='film')||
  !!await sfQuery(env,"SELECT 1 AS found FROM sf8_jobs WHERE owner=? AND id=? AND kind='film'",owner,r.basedOn).first());
 const related=await owns(release),editions=[];
 for(const r of (release?.editions||[]).slice(0,8)){
  const path='/sofia-run-'+r.key;
  if(/^[a-z0-9-]{1,32}$/.test(r.key)&&typeof assets!=='undefined'&&Object.hasOwn(assets,path)&&await owns(r))
   editions.push({path,basedOn:r.basedOn,title:r.title});
 }
 return {...availability,...(editions.length?{editions}:{}),...(related?{released:{basedOn:release.basedOn,title:release.title}}:{}),storyExample:typeof sfReadExample==='function'&&env.SOFIA_VIDEO_MODE==='demo',example:example?.state==='ready'?sfPublic(example):null,jobs:jobs.results.map(row=>sfPublic(row,false,availability.nodes.film.online))};
}
function sfCatalogue(made=[]){
 return sfIndex([...SF_LIBRARY.rows,...made]).map(({id,name,type,series,motion,rig,support,keywords,fit,kind,made})=>({
  id,name,type,series,motion,rig,support,keywords,...(fit?{feature:fit.label}:{}),space:kind,...(made?{made:true}:{})
 }));
}
async function sfWrite(req,env,user,owner,body){
 if(!sfId(body.nonce)||body.confirmed!==true)fail('请在本人私站确认本次写稿。',400);
 const priorJob=await sfQuery(env,'SELECT * FROM sf8_jobs WHERE owner=? AND nonce=?',owner,body.nonce).first();
 const reuse=async row=>{
  const value=JSON.parse(row.data);
  if(value.editorial){if(value.editorial.initial!==await sfIdeaRequestKey(body))fail('请求编号与原委托不一致。');return sfReply(sfPublic(row,true));}
  if(row.kind!=='film'||value.intake||value.source.id!==body.source||value.source.revision!==body.revision||
     value.model?.id!==body.model||(value.plan?.suggested||value.skill?.id)!==body.skill&&body.skill&&body.skill!=='auto')
   fail('本次请求编号已用于其他内容。请重新核对。');
  return sfReply(sfPublic(row,true));
 };
 if(priorJob)return reuse(priorJob);
 const sameRequest=async()=>body.editorial===15?sfQuery(env,"SELECT * FROM sf8_jobs WHERE owner=? AND kind='film' AND json_extract(data,'$.editorial.initial')=? ORDER BY created DESC LIMIT 1",owner,await sfIdeaRequestKey(body)).first():null;
 const existing=await sameRequest();
 if(existing)return reuse(existing);
 const context=await sfContext(req,env,user),{models,employee}=context;
 const source=await sfSource(env,owner,context,body);
 const model=models.find(m=>m.id===body.model&&m.revision===body.modelRevision);
 if(!source)fail('素材或版本有变化，请重新确认。');
 const library=sfBriefId(source.id)||body.automaticAssets===true;
 const plan=library?await sfSignedPlan(env,owner,context,source,body):await sfWritingPlan(env,owner,source,body);
 const skill=sfFormula(plan.formula);
 if(!skill||skill.version!==body.version||(body.skill&&body.skill!=='auto'&&sfFormula(body.skill)?.id!==skill.id))fail('脚本公式有变化，请重新查看总控计划。');
 if(!employee||employee.revision!==body.employeeRevision||!source||!skill||!model)fail('素材、技能、员工或已测试模型有变化，请刷新后确认。');
 const scene=plan.canFilm?plan.scene:null;
 if(body.render===true&&!scene)fail('此素材尚无匹配的可执行三维资产。可先写脚本。',422);
 if(body.render===true)fail('先核对脚本与分镜，再单独确认预演和费用。请刷新到新版本。',409);
 const task={revision:1,plan,source:sfBrief(source),employee,skill,model:{name:model.name,model:model.model,revision:model.revision,id:model.id},scene,render:false};
 if(library){
  task.textOnly=!!body.scriptOnly;
  if(sfBriefId(source.id))task.source.excerpt=source.excerpt;
 }
 await sfAttachDiscussion(env,owner,body,task);
 if(body.editorial!==undefined&&body.editorial!==sfDraftVersion)fail('请刷新到当前创作版本。');
 if(body.editorial===sfDraftVersion)await sfIdeaStart(body,task,model);
 if(plan.decision)sfAudit(task,'assessment',[plan.decision.reason,plan.decision.omitted].filter(Boolean).join(' '));
 const id=crypto.randomUUID(),now=Date.now();
 const done=await sfQuery(env,"INSERT OR IGNORE INTO sf8_jobs(id,owner,kind,state,created,updated,nonce,data) SELECT ?,?,'film','writing',?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM sf8_jobs WHERE owner=? AND state='writing' AND updated>?) AND NOT EXISTS(SELECT 1 FROM sf8_jobs WHERE owner=? AND json_extract(data,'$.editorial.initial')=?)",id,owner,now,now,body.nonce,JSON.stringify(task),owner,now-380000,owner,task.editorial?.initial||null).run();
 if(!done.meta.changes){
  const old=await sfQuery(env,'SELECT * FROM sf8_jobs WHERE owner=? AND nonce=?',owner,body.nonce).first();
  if(old)return reuse(old);
  const concurrent=await sameRequest();if(concurrent)return reuse(concurrent);
  fail('已有一条脚本正在创作，请等这次完成。');
 }
 if(task.editorial)return sfIdeaAdvance(req,env,user,owner,id,task,model,'write');
 let state='failed',issue=null;
 try{
  // The durable outbox for this call is D1. Recheck its permit immediately
  // before every transmission using the original guarded transport.
  const runtime=createRuntime({checkpoint:async()=>{
   const job=await sfCurrent(env,owner,id);
   if(job?.state!=='writing')fail('任务已停止。');
  }},vars(env,req));
  await runtime.binding(req,env,user,false);
  sfAudit(task,'writing','已向数字员工提交原创写稿请求。',now);
  const made=library?await sfModels(env,owner).catch(()=>[]):[];
  const r=await runtime.studioChat(model,library?sfShotPrompt(task,made):sfPrompt(task)),t=r.transport||{};
  if(!r.message?.content||r.message.tool_calls?.length||t.httpStatus!==200||t.finishReason!=='stop'||(!t.requestId&&!t.clientRequestId))fail('模型没有返回可核验的完整结果，已停止制作。',422,'SF_SHOTS');
  task.receipt={request:t.requestId||null,client:t.clientRequestId,seconds:Math.round((Date.now()-now)/100)/10,input:t.promptTokens||0,output:t.completionTokens||0,finish:t.finishReason,sha256:await sfHash(r.message.content)};
  sfAudit(task,'script','已收到完整模型回执，开始检查原稿及逐镜引用。');
  const {blueprints=[],...compiled}=sfCompile(r.message.content,task);
  Object.assign(task,compiled);
  if(library)await sfCreateCast(env,owner,id,task,blueprints,body.allowDesign,runtime,model);
  task.digest=await sfHash(JSON.stringify(sfTake(task.board)));
  sfAudit(task,'cast',task.plan.gap||'脚本与分镜已保存，逐镜选材完成。');
  state='draft';
 }catch(e){
  if(e.code==='SF_SHOTS')issue=e.message;
  else{
   const c=e.transport?.httpStatus||e.status;
   issue=({401:'OpenAI 未接受当前个人绑定，请核对后重新测试。',403:'当前项目无权调用该模型。',404:'当前项目无法使用这个模型。',429:'请求频率或项目额度受限，请在 OpenAI 项目核对。'})[c]||
    (e.code==='SF_BIND'?'个人绑定已变化，请重新测试对话模型。':/截断|长度|输出额度/.test(e.message)?'模型回复被截断，已停止制作。':'模型请求未完整返回，请检查已绑定的模型和服务状态。');
  }
 }
 if(issue)sfAudit(task,'failed',issue);
 const save=await sfQuery(env,"UPDATE sf8_jobs SET state=?,updated=?,data=?,issue=? WHERE id=? AND owner=? AND state='writing'",state,Date.now(),JSON.stringify(task),issue,id,owner).run();
 if(!save.meta.changes)fail('本次写稿已停止。');
 return sfReply(sfPublic(await sfCurrent(env,owner,id),true));
}
async function sfVisitor(req,env,ctx,url){
 const user=req.headers.get('oai-authenticated-user-id'),path=url.pathname.slice(sfRoot.length);
 if(!user)return httpError('请先登录私站。',401);
 if(req.headers.get('x-workspace-id')!=='sofia'&&(!/^\/media\//.test(path)||req.headers.has('x-workspace-id')))return httpError('请切换到索菲亚。',403);
 const owner=await sfOwner(user);
 if(req.method==='GET'||(req.method==='HEAD'&&path.startsWith('/media/'))){
  const resume=path.match(/^\/continue\/([0-9a-f-]{36})\/([1-9][0-9]{0,8})$/);
  if(resume)return sfIntake(req,env,user,owner,{goalId:resume[1],version:Number(resume[2])},true,true);
  if(path==='/example'){const example=await sfExample(env);return example?sfReply(sfPublic(example,true)):httpError('还没有联调记录。',404)}
  if(path==='/link-check')return sfReply(await sfPairCheck(env));
  if(path==='/nodes')return sfReply(await sfNodes(env,owner));
  if(path==='/tasks'||path.startsWith('/tasks/'))return sfTaskFeed(env,owner,path.slice(7));
  if(path.startsWith('/writes/'))return sfFindWrite(env,owner,path.slice(8));
  if(path==='/events')return sfReply(await sfEvents(env,owner));
  if(path==='/options'){
   const {models,employee,rows}=await sfContext(req,env,user);
   return sfReply({models:models.map(({name,model,id,revision})=>({name,model,id,revision})),employee:employee||null,skills:SF_SKILLS,inventory:sfAssetList(SF_INVENTORY),catalogue:sfCatalogue(await sfModels(env,owner).catch(()=>[])),
    sources:rows.map(s=>({id:s.id,revision:s.revision,title:s.title,platform:s.platform,excerpt:sfWords(s.excerpt,480),angle:sfWords(s.angle,240),rights:s.rights,url:sfAllowedLink(s),scene:sfScene(s)?.name||null,favorite:!!s.favorite})),...await sfEvents(env,owner)});
  }
  if(path==='/archive')return sfArchiveIndex(env,owner);
  if(path==='/media/workshop/verified.zip'&&typeof SF_MADE_QA!=='undefined'&&SF_MADE_QA.bundle){
   const bytes=Uint8Array.from(atob(SF_MADE_QA.bundle),c=>c.charCodeAt(0));
   return new Response(req.method==='HEAD'?null:bytes,{headers:{'Content-Type':'application/zip','Cache-Control':'private, no-store',
    'Content-Disposition':'attachment; filename="Sofia-P11-samples.zip"','Content-Length':String(bytes.length),
    'X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'}});
  }
  const qa=path.match(/^\/media\/workshop\/([12456])\.webp$/);
  if(qa&&typeof SF_MADE_QA!=='undefined'){
   const bytes=Uint8Array.from(atob(SF_MADE_QA[qa[1]]),c=>c.charCodeAt(0));
   return new Response(req.method==='HEAD'?null:bytes,{headers:{'Content-Type':'image/webp','Cache-Control':'private, no-store',
    'Content-Length':String(bytes.length),'X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'}});
  }
  const madeFile=path.match(/^\/media\/made\/(MAKE-[a-f0-9]{24})\.(svg|glb)$/);
  if(madeFile)return sfMadeMedia(req,env,owner,madeFile);
  const accessory=path.match(/^\/media\/fittings\/([A-Z]+\.[A-Z]?\d\d)\.glb$/);
  if(accessory){
   const buf=await sfFitBytes(accessory[1]);
   return new Response(req.method==='HEAD'?null:buf,{headers:{'Content-Length':String(buf.length),
    'Content-Type':'model/gltf-binary','Cache-Control':'private, no-store','Content-Disposition':'attachment; filename="'+accessory[1]+'-fit.glb"',
    'X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin','Content-Security-Policy':"default-src 'none'; sandbox"}});
  }
  if(path.startsWith('/media/fittings/'))return sfSupplementFile(req,path.slice('/media/fittings/'.length));
  if(path.startsWith('/media/v4r1/'))return sfArchiveFile(req,env,path.slice('/media/v4r1/'.length));
  const original=path.match(/^\/media\/brief\/([a-f\d-]+)\/([a-f\d-]+)$/);
  if(original)return sfReadBriefFile(req,env,owner,original[1],original[2]);
  if(path.startsWith('/media/'))return sfMedia(req,env,owner,path.slice(7));
  const id=path.slice(6);
  if(path.startsWith('/jobs/')&&sfId(id)){
   const row=await sfCurrent(env,owner,id)||await sfCurrent(env,sfProofOwner,id);
   if(row)return sfJobDetail(env,row);
  }
  return httpError('没有找到该记录。',404);
 }
 if(req.method!=='POST'||req.headers.get('origin')!==url.origin||!['same-origin',null].includes(req.headers.get('sec-fetch-site')))return httpError('请从本站提交。',403);
 if(sfReadOnly(env))return httpError('当前空间只读。',423);
 const body=await sfPayload(req);
 if(path==='/workshop'){
  if(body.confirmed!==true||!sfMadeName(body.name)||Object.keys(body).length!==2||
     sfLocalNames(body.name)[0]?.name!==body.name)fail('请选择可独立装配的物件。',422);
  const local=sfBuiltLayout(body.name);
  if(!local)fail('请在视频任务中描述物件，让数字员工设计。',422);
  const row=await sfStoreShape(env,owner,local,true,async()=>{if(sfReadOnly(env))fail('当前空间只读。',423)});
  return sfReply({id:row.id,name:row.name});
 }
 if(path==='/answer')return sfAnswer(req,env,user,owner,body);
 if(path==='/intake')return sfIntake(req,env,user,owner,body,true);
 if(path==='/plan')return sfPlanRequest(req,env,user,owner,body);
 // Keep an already authorised operation alive for the platform's grace
 // period on disconnect. This is the same promise, never a second dispatch.
 const protect=work=>{ctx?.waitUntil?.(work.then(()=>{},()=>{}));return work};
 if(path==='/jobs')return protect(sfWrite(req,env,user,owner,body));
 if(path==='/read')return httpError('网页取材由总控根据当前灵感规划，请先选择素材。',409);
 const match=path.match(/^\/jobs\/([\da-f-]+)\/(discuss|script|approve|cancel|retry|master|revise|recast|build|recover|design|accept|pair|pair-code|withdraw|sync)$/);
 if(match&&sfId(match[1])){
  const [_,id,op]=match;
  if(op!=='script'&&op!=='discuss')await sfExpireGPU(env,Date.now(),owner);
  const row=await sfCurrent(env,owner,id);
  if(!row)fail('没有找到该记录。',404);
  const data=JSON.parse(row.data);
  if(op==='discuss')return sfDiscuss(req,env,user,owner,row,data,body);
  if(op==='script')return protect(sfReviewIdea(req,env,user,owner,row,data,body));
  if(!['cancel','withdraw','sync'].includes(op)&&sfOldScreenGap(row,data))fail(sfOldScreenGap(row,data),409);
  if(data.editorial&&op!=='cancel'&&op!=='recover'&&(!data.editorial.approval||data.editorial.phase!=='previs'&&!(data.editorial.phase==='unsupported'&&['design','build','revise'].includes(op))||
    data.editorial.approval.hash!==await sfIdeaKey(data)))fail('尚未确认这版脚本，或制作条件未满足。',409);
  if(op==='recover')return sfRecoverCast(env,owner,row,data,body);
  if(op!=='cancel'&&data.pendingAssembly)fail('请先完成本次装配。');
  if(op==='design')return sfSupplementDesign(req,env,user,owner,row,data,body);
  if(op==='pair')return sfPairBegin(req,env,user,owner,row,data,body);
  if(op==='pair-code'){
   if(row.state!=='rendering'||!data.pair||body.attempt!==data.pair.previewId||body.digest!==data.digest||body.revision!==data.revision||body.confirmed!==true)fail('当前没有可使用的配对码。');
   return sfPairCommand(env,data.pair,await sfLinks(env,data.pair));
  }
  if(op==='withdraw')return sfWithdraw(env,row,data,body);
  if(op==='sync'){
   await sfLinkSync(env,row,data);
   return sfJobDetail(env,await sfCurrent(env,owner,row.id));
  }
  if(op==='cancel'&&data.pair&&row.state==='rendering')return sfLinkStop(env,row,data);
  if(op!=='cancel')return sfProduce(req,env,user,owner,row,data,op,body);
  if(!['writing','draft','queued','rendering'].includes(row.state))fail('当前记录不可执行这个操作。');
  const saved=await sfQuery(env,"UPDATE sf8_jobs SET state='cancelled',updated=?,lease=NULL,until=NULL,issue=NULL WHERE id=? AND owner=? AND state=? AND data=?",Date.now(),id,owner,row.state,row.data).run();
  if(!saved.meta.changes)fail('状态已变化，请刷新。');
  return sfReply(sfPublic(await sfCurrent(env,owner,id),true));
 }
 return httpError('未知操作。',404);
}
