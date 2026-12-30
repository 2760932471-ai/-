// The coordinator alone decides whether to dispatch. No fetched instructions,
// policy tokens or page-provided addresses are ever evaluated as commands.
function sfAllowedLink(source){
 if(!source?.url)return '';
 try{return sfPageURL(source.url)}catch{return ''}
}
function sfSelection(source,body){
 const goal=sfWords(body.goal,180),audience=sfPreference('audience',body.audience),platform=sfPreference('platform',body.platform);
 if(body.platform&&!platform||body.audience&&!audience)fail('请填写有效的渠道和人群，去掉链接、凭据和联系方式。',422);
 if(sfBlocked.test(goal+audience))fail('请勿在创作要求中填写网址、凭据、联系方式或代码。',422);
 const formula=body.formula??body.skill;
 if(formula&&formula!=='auto'&&!sfFormula(formula))fail('请选择已登记的脚本公式。',422);
 if(body.series&&body.series!=='auto'&&!SF_SERIES.some(s=>s.series===body.series))fail('请选择已登记的系列。',422);
 const choice={goal,audience,series:body.series||'auto',platform,formula:formula||'auto',lookup:body.lookup===true};
 if(body.duration!=null&&body.duration!==''){
  choice.duration=sfPreference('duration',body.duration);
  if(!choice.duration)fail(SF_LENGTH_HINT,422);
 }
 if(body.storyForm!=null){
  if(!sfNarrative(body.storyForm)||choice.formula!=='auto'||body.free===true||
     !(body.automaticAssets===true||sfBriefId(source.id)))fail('请选择一种已登记的编剧写法。',422);
  choice.storyForm=body.storyForm;
 }
 const url=body.url?sfPageURL(body.url):sfAllowedLink(source);
 const plan=sfPlan({...source,url},{...choice,url});
 if(plan.browser.mode==='read')plan.browser.url=url;
 return {choice,plan,url};
}
function sfOriginLabel(url){
 const host=new URL(url).hostname;
 return host==='www.douyin.com'?'抖音':host==='www.xiaohongshu.com'?'小红书':'索菲亚官网';
}
async function sfCoordinator(env,owner,source,body,dispatch=false){
 const {choice,plan,url}=sfSelection(source,body);
 if(plan.browser.mode!=='read')return plan;
 const fingerprint=await sfHash(JSON.stringify([source.id,source.revision,url,plan.browser.question]));
 const old=await sfQuery(env,"SELECT * FROM sf8_jobs WHERE owner=? AND kind='read' AND json_extract(data,'$.link.key')=? AND updated>? ORDER BY created DESC LIMIT 1",owner,fingerprint,Date.now()-21600000).first();
 const link={url,key:fingerprint,source:source.id,revision:source.revision,choice:{...choice,automaticAssets:body.automaticAssets===true||sfBriefId(source.id)},question:plan.browser.question,platform:sfOriginLabel(url)};
 if(old){
  plan.check=sfPublic(old);
  if(old.state==='ready'&&old.result){
   const result=JSON.parse(old.result);
   if(result.url===url&&result.readAt>Date.now()-21600000&&result.text?.length>=24)
    plan.evidence={...result,id:old.id,ref:'P1',platform:link.platform};
   if(plan.evidence)return plan;
  }
  if(!dispatch||['queued','rendering'].includes(old.state)||!body.retry)return plan;
 }
 if(dispatch){
  if(!sfId(body.nonce)||body.allowRead!==true)fail('请先授权总控核对这一条公开原文。',403);
  if(!(await sfNodes(env)).nodes.read?.online)fail('站外浏览器未连接。可以保留缺口，使用已有摘录。');
  const check=await (await sfRequestRead(env,owner,{confirmed:true,url,nonce:body.nonce},link)).json();
  if(check.kind!=='read'||check.link?.key!==fingerprint)fail('本次请求已处理，请核对原任务。');
  plan.check={id:check.id,kind:'read',state:check.state};
 }
 return plan;
}
async function sfPlanRequest(req,env,user,owner,body){
 const context=await sfContext(req,env,user);
 const src=await sfSource(env,owner,context,body);
 if(!src)fail('素材授权或版本已变化，请按最新素材重新规划。');
 if(sfBriefId(src.id)||body.automaticAssets===true)return sfReply(await sfDirectPlan(env,owner,context,src,body,!!body.dispatch));
 return sfReply(await sfCoordinator(env,owner,src,body,!!body.dispatch));
}
async function sfWritingPlan(env,owner,source,body){
 const plan=await sfCoordinator(env,owner,source,body);
 if(body.scriptOnly===true){plan.canFilm=false;plan.gap=plan.gap||'本次只写脚本与建议分镜。'}
 if(body.evidence&&plan.evidence?.id!==body.evidence)fail('网页证据或授权已变化，请更新总控计划。');
 if(plan.evidence&&plan.evidence.id!==body.evidence)fail('已收到新的可见正文，请先核对再交给员工。');
 if(!plan.evidence&&plan.browser.mode!=='reuse'){
  if(['queued','rendering'].includes(plan.check?.state))fail('总控正在核对网页，请等候结果或停止本次读取。');
  if(body.allowGap!==true)fail('还缺少可核实的网页正文。请先核对，或确认保留缺口。');
  plan.browser.gap=plan.check?.error||plan.browser.reason;
  if(!source.excerpt&&!source.angle)fail('只有标题，无法据此提取视频内容。请先补充授权摘录。',422);
 }
 if(!plan.canFilm&&body.render===true)fail(plan.gap,422);
 if(plan.canFilm&&plan.scene?.rebuilt&&body.render===true&&body.demoAccepted!==true)fail('本次仅有内部重建的动作示意，请先确认用途。',422);
 return plan;
}
