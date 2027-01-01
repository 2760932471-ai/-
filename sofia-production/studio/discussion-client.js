// Bundled into studio.js. The conversational form and the shot editor share
// the same private task; no second goal or local store of personal data.
let conversation=null,question='',thread=crypto.randomUUID(),pendingMessage=null,tab='chat',showSettings=false,heartbeat,watchWrite;
const prompts={platform:'这条视频准备发在哪个平台？',audience:'主要想给谁看？',duration:'这条视频想做多少秒？',goal:'这条片子想重点讲什么？'};
const answers=()=>Object.fromEntries((conversation?.answers||[]).map(a=>[a.field,a.value]));
function sfChosenDuration(){
 const a=answers();
 return a.duration||sfBriefDuration(a.goal)||sfBriefDuration(source?.platform==='brief'?source.excerpt:'');
}
const nextQuestion=()=>question||(!answers().platform?'platform':!answers().audience?'audience':!sfChosenDuration()?'duration':'');
function sfBubble(text,who='目标总控',when){
 const mine=who==='我';
 return `<article class="sf10-msg ${mine?'mine':''}"><span class="sf10-avatar" aria-hidden="true">${mine?'我':'<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path opacity=".55" d="M2 16.5 12 22l10-5.5-3.1-1.7-6.9 3.8-6.9-3.8z"/><path opacity=".8" d="M2 12l10 5.5L22 12l-3.1-1.7-6.9 3.8-6.9-3.8z"/><path d="M2 7.5 12 13l10-5.5L12 2z"/></svg>'}</span><div><div class="sf10-by">${who}${when?'　'+recent(when):''}</div><div class="sf10-text">${text}</div></div></article>`;
}
function sfDecisionNote(d){
 return d?[d.reason,d.omitted].filter(Boolean).join(' '):'';
}
function sfHistoryText(j,s){
 let html=sfBubble(esc(s.platform==='brief'?s.excerpt:'从灵感库创作 · '+s.title),'我',j?.created);
 if(j?.continuation)html+=sfBubble('<strong>沿用原委托</strong><p>'+esc(sfDecisionNote(j.continuation))+'</p>');
 if(j?.plan?.direction&&j.plan.direction!==j.script?.idea)html+=sfBubble('<strong>创作思路 · '+esc(j.skill?.name||'创作方向')+'</strong><p>'+esc(j.plan.direction)+'</p>');
 if(j?.plan?.decision)html+=sfBubble('<details><summary>总控判断</summary><p>'+esc(sfDecisionNote(j.plan.decision))+'</p></details>');
 for(const a of j?.answers||[])html+=sfBubble(esc(a.question))+sfBubble(esc(a.value),'我',a.at);
 if(!j?.answers?.length&&j?.plan)html+=sfBubble(esc([j.plan.platform,j.plan.audience].filter(Boolean).join(' · ')),'我');
 return html;
}
function sfQuestionBox(k){
 const variants=SF_PREFERENCES[k]?.options||[];
 const hint=k==='duration'?SF_LENGTH_HINT:k==='platform'?'可多选。所选渠道共用一条视频，不会自动发布。':k==='audience'?'单选后直接发送。要选多类人群，请先点「多选人群」。':'写下希望拍到的场景和动作。';
 return sfBubble(`<strong>${prompts[k]}</strong><small>${hint}</small>
 ${k==='audience'?'<button type="button" class="sf15-multi" id="multiple-audiences" aria-pressed="false" aria-controls="answer-text">多选人群</button>':''}
 <div class="sf10-answers">${variants.map(v=>`<button type="button" data-answer="${esc(v)}"${k==='platform'?' aria-pressed="false"':''}>${esc(v)}</button>`).join('')}${variants.length?'<button type="button" class="sf15-other" id="other-answer" aria-controls="answer-text">其他 · 自定义</button>':''}</div>`);
}
function sfForm(k){
 return `<div class="sf10-compose">
 <textarea aria-label="${k?prompts[k]:'补充创作要求'}" rows="2" id="answer-text" maxlength="${SF_PREFERENCES[k]?.max||180}" placeholder="${k?prompts[k]:'选填，补充你想讲的重点…'}">${esc(k==='goal'?choice.goal:question?(k==='duration'?sfChosenDuration():answers()[k])||'':'')}</textarea>
 <div class="sf10-send">${question?'<button type="button" class="btn" id="undo-question">取消修改</button>':''}<small>Enter 发送，Shift + Enter 换行</small><button type="button" class="primary" id="send-answer">${k==='platform'?'确认渠道':k?'发送 ↑':'补充要求'}</button></div></div>`;
}
function sfStepItems(j){
 const draft=j?.intake||!j,board=j?.board,active=j?.state,receipt=j?.receipt,failed=active==='failed';
 const gap=j?.checks?.[0]?.message||j?.plan?.gap;
 const matched=board?.shots.filter(s=>s.assets?.length&&!s.gap).length||0;
 const outcome=j?.result?.verified?'回读通过 · '+j.result.frames+' 帧':null;
 const judgment=(j?.plan||((!j||j.intake)&&checked))?.decision;
 const rows=[
  ...(j?.continuation?[['复核原任务',sfDecisionNote(j.continuation),'完成']]:[]),
  ['确认渠道、人群和时长',draft&&nextQuestion()?prompts[nextQuestion()]:[j?.plan?.platform||choice?.platform,j?.plan?.audience||choice?.audience,j?.plan?.duration||(draft?sfChosenDuration():'')].filter(Boolean).join(' · '),draft&&nextQuestion()?'待确认':'完成'],
  ...(judgment?[['判断是否需要补查',sfDecisionNote(judgment),judgment.action==='verify'||judgment.action==='requested'?'需处理':'完成']]:[]),
  ['数字员工原创脚本',receipt?('模型已返回 · '+receipt.seconds+' 秒'):active==='writing'?'已提交模型，等待完整回复':failed&&!board?j.error:'确认后调用本人绑定的模型',receipt||board?'完成':active==='writing'?'进行中':failed?'需处理':'待开始'],
  ['检查分镜与引用',j?.checks?.[0]?.message||(!board&&receipt&&failed?j.error:board?board.shots.length+' 镜 · '+(board.frames/24).toFixed(1)+' 秒':'检查每镜字幕、画面、动作与依据'),j?.checks?.length||!board&&receipt&&failed?'需处理':board?'完成':'待开始'],
  ['按镜头匹配三维资产',board?.version===4?matched+' / '+board.shots.length+' 镜已匹配'+(j.workshop?.rows.length?' · 自建 '+j.workshop.rows.length+' 件':'')+(gap?' · '+gap:''):board?'历史分镜':'待分镜生成',board?(gap?'需处理':'完成'):'待开始'],
  ['云端 Blender 预演',j?.awaitingDevice?'等待设备配对，暂未收到渲染回执':j?.preview?.verified?(j.pair?'预演已回读 · '+j.preview.frames+' 帧':'已保留上版预演'):j?.stage==='preview'?outcome||j.error||filmStatus(j)+' · '+(j.progress||0)+'%':'确认设备与时限后发送',j?.preview?.verified||j?.stage==='preview'&&outcome?'完成':j?.stage==='preview'?(failed?'需处理':j.awaitingDevice?'待配对':'进行中'):'待开始'],
  ['正式渲染与回传',j?.stage==='master'?outcome||j.error||filmStatus(j)+' · '+(j.progress||0)+'%':(j?.pair?'预演文件核验后开始':'审阅预演后提交，回传时校验文件'),j?.stage==='master'?(outcome?'完成':failed?'需处理':'进行中'):'待开始']
 ];
 return j?.taskStatus?sfEditorialSteps(j,rows):rows;
}
// Local playback is ephemeral and is never merged into the saved task.
const sfMediaReports=new WeakMap();
function sfUseNote(j){
 const u=j?.assetUse;
 if(!u)return '';
 return `<div class="note pad sf-use-note"><b>本片选材</b>　${esc(u.note)}<span data-sf-use-result></span></div>`;
}
function sfMediaSession(j){
 const log=new Map();
 sfMediaReports.set(j,log);
 return {references:j.references,report(index,state){
  const label=({loading:'正在读取',ready:'已载入',drawn:'已显示三维',fallback:'三维未能显示，已用示意',poster:'三维未能显示，已切到参考图'})[state];
  if(!label||log.get(index)===label)return;
  log.set(index,label);
  for(const el of app.querySelectorAll('[data-sf-playback="'+index+'"]'))el.textContent=' · '+label;
  const notes=[...log.entries()].filter(([i,v])=>v.includes('未能显示')).map(([i,v])=>'第 '+i+' 镜'+v+'。');
  for(const el of app.querySelectorAll('[data-sf-use-result]'))el.textContent=notes.length?' 本次预演中，'+notes.join(''):'';
 }};
}
function sfStepPane(j){
 return `<section class="sf10-steps box"><h2>视频制作进度</h2>${sfUseNote(j)}${sfStepItems(j).map(([name,detail,status],i)=>`<div class="sf10-step"><span class="seq">${i+1}</span><div><strong>${name}</strong><p class="note">${esc(detail)}</p></div>${tag(status,status==='完成'?'ok':status==='需处理'?'off':'')}</div>`).join('')}${sfAttempts(j)}</section>`;
}
function sfAttempts(j){
 const history=(j?.attempts||[]).filter(x=>x.id!==j?.id);
 const previous=j?.former?`<a class="btn" href="/?history=${encodeURIComponent(j.former)}#overview/goal/${encodeURIComponent(j.former)}">查看原总控记录</a>`:'';
 const releases=typeof data==='undefined'?[]:[...data?.editions||[],...(data?.released?[{...data.released,path:'/sofia-run'}]:[])];
 const delivered=releases.filter(x=>j?.id&&x.basedOn===j.id&&/^\/sofia-run(?:-[a-z0-9-]{1,32})?$/.test(x.path)).map(x=>
  sfBubble('<strong>同一委托的有声试跑</strong><p>'+esc(x.title)+'</p><p>原任务和历史进度保留。新片可逐镜核对口播、画面和模型回执。</p><a class="btn primary" href="'+esc(x.path)+'">查看有声视频</a>')).join('');
 return delivered+previous+(history.length?`<details class="pad sf10-past"><summary>同一委托的其他记录 · ${history.length}</summary>${history.map(r=>`<a href="${jobPath(r)}">${recent(r.created)} · ${esc(r.issue||filmStatus(r))}</a>`).join('')}</details>`:'');
}
function sfTaskLayout(j,chat,work,title){
 const isJob=j&&!j.intake;
 const entries=[['chat','讨论'],['steps','执行步骤'],['work',title]];
 if(!entries.some(x=>x[0]===tab))tab='chat';
 return `<div class="sf10-tabs" aria-label="视频任务">
 ${entries.map(([key,name])=>`<button type="button" data-pane="${key}" aria-pressed="${tab===key}">${esc(name)}</button>`).join('')}
 <button type="button" class="sf10-export" id="export-log">导出排错记录</button></div>
 <div data-page-pane="chat" ${tab!=='chat'?'hidden':''}>${chat}</div>
 <div data-page-pane="steps" ${tab!=='steps'?'hidden':''}>${sfStepPane(j)}</div>
 <div data-page-pane="work" ${tab!=='work'?'hidden':''}>${work}</div>`;
}
function sfSwitchPane(k){
 tab=k;
 app.querySelectorAll('[data-pane]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.pane===k)));
 app.querySelectorAll('[data-page-pane]').forEach(el=>el.hidden=el.dataset.pagePane!==k);
 if(k==='chat')sfScrollToLast();
 window.dispatchEvent?.(new Event('resize'));
}
function sfScrollToLast(){
 const stream=$('sf-thread');
 if(stream)stream.scrollTop=stream.scrollHeight;
}

// Re-rendering a task (including a render heartbeat) must not discard an
// in-progress Chinese composition or a retry token. Never put messages,
// server responses or model credentials in browser storage.
const sfTalkDrafts=new Map();
function sfHasTalk(j){
 return !!j&&!j.intake&&!j.commission&&j.kind==='film'&&Array.isArray(j.discussion);
}
function sfAllowsQuestion(j){
 return !!(j.editorial&&j.script&&j.model&&['draft','ready'].includes(j.state)&&!j.assembling&&
  !j.editorial.receipts?.some(x=>x.status==='pending')&&!j.taskStatus?.canRebuild&&!j.taskStatus?.canResume);
}
function sfCanOfferEdit(j){
 return !data.readOnly&&!!(j.script&&j.editorial&&j.state==='draft'&&!j.assembling&&!j.pair&&!j.production&&!j.accepted&&
  !j.taskStatus?.canRebuild&&!j.editorial.receipts?.some(x=>x.status==='pending')&&['review','unsupported','previs'].includes(j.editorial.phase));
}
function sfTalkLog(j){
 return (j.discussion||[]).map(turn=>{
  const shot=turn.shot&&turn.revision===j.revision&&(j.assist?.reading||j.board||j.study)?.shots?.find(x=>x.index===turn.shot&&!x.gap);
  const canJump=shot&&(j.study||j.assist?.reading||j.plan.canFilm&&['offline','previs'].includes(j.taskStatus?.code));
  const offer=sfCanOfferEdit(j)&&turn.revision===j.revision&&turn===j.discussion.at(-1)&&
    (turn.mode==='local'?turn.suggestion:turn.status==='received');
  const continued=j.editorial?.continuation?.id===turn.id&&j.editorial?.phase==='previs'&&j.plan?.canFilm&&j.board;
  const archive=continued&&!turn.resume&&turn.answer?'<details><summary>查看当时的回复</summary><p class="sf18-message">'+esc(turn.answer)+'</p></details>':'';
  const content=continued?'已沿用定稿完成 '+j.board.shots.length+' 镜复核，站内预演可以查看了。未追加模型或 GPU 调用。':turn.status==='pending'&&Date.now()-turn.at>380000?'尚未取得模型回复，请先核对回执。没有自动重发。':turn.answer;
  const actions=(canJump?'<button type="button" data-talk-shot="'+shot.index+'">看第 '+shot.index+' 镜</button>':'')+
   (offer?'<button type="button" data-talk-edit>用这条意见改稿</button>':'');
  const usage=turn.receipt?.request?'<small>模型讨论 · '+esc(turn.receipt.input??'—')+' 输入 / '+esc(turn.receipt.output??'—')+' 输出 tokens</small>':'';
  return sfBubble('<p class="sf18-message">'+esc(turn.text)+'</p>','我',turn.at)+
   sfBubble('<p class="sf18-message">'+esc(content)+'</p>'+archive+usage+(actions?'<div class="sf10-answers">'+actions+'</div>':''),'目标总控',turn.at);
 }).join('');
}
function sfTalkEnd(j,actions,credit){
 const old=`<div class="sf10-foot"><span>${esc(credit)}</span><div>${actions}</div></div>`;
 if(j.discussionUnavailable)return '</div><p class="note" role="status">讨论暂时无法读取，刷新后可继续。任务记录已保留。</p>'+old;
 if(!sfHasTalk(j))return '</div>'+old;
 const log=`<div id="sf-followup-log" role="log" aria-label="任务后续讨论" aria-live="polite">${sfTalkLog(j)}</div></div>`;
 if(data.readOnly)return log+old;
 const canAsk=sfAllowsQuestion(j);
 return log+`<div class="sf10-compose sf18-composer">
  <textarea rows="2" id="sf-followup" maxlength="500" aria-label="继续和总控讨论这条视频" placeholder="问问当前进度、某个镜头，或说说想怎么改…" aria-describedby="sf-followup-hint"></textarea>
  <div id="sf-followup-note" role="status" hidden></div>
  <div class="sf18-tools">
   ${canAsk?'<select id="sf-talk-mode" aria-label="选择回答方式"><option value="local">任务答疑 · 不调模型</option><option value="model">请模型回答 · 1 次</option></select>':'<small>任务答疑 · 不调模型</small>'}
   <span id="sf-followup-hint">Enter 发送，Shift + Enter 换行</span>
   <div class="sf18-actions">${actions}</div>
   <button type="button" class="primary" id="sf-talk-send">发送 ↑</button>
  </div></div>`;
}
function sfBindTalkActions(j){
 app.querySelectorAll('[data-talk-shot]').forEach(b=>b.onclick=()=>{
  sfSwitchPane('work');
  const n=Number(b.dataset.talkShot);
  const el=app.querySelector('[data-shot="'+n+'"]');
  el?.click();$('sf-previs')?.scrollIntoView({block:'center'});
 });
 const edit=app.querySelector?.('[data-talk-edit]');
 if(edit)edit.onclick=()=>{
  const turn=j.discussion.at(-1),detail=app.querySelector('.sf15-opinion');
  if(!turn||!detail||!sfCanOfferEdit(j))return;
  const target=$('sf-opinion');
  if(target.value.trim()&&!confirm('用这条意见替换尚未提交的修改建议？'))return;
  $('sf-scope').value='all';target.value=turn.text;
  detail.open=true;detail.scrollIntoView({block:'center'});target.focus({preventScroll:true});
 };
}
function sfBindTalk(j){
 if(!sfHasTalk(j)||data.readOnly)return;
 const input=$('sf-followup'),send=$('sf-talk-send'),mode=sfAllowsQuestion(j)?$('sf-talk-mode'):null;
 const note=$('sf-followup-note'),log=$('sf-followup-log');
 if(!input||!send||!log)return;
 const draft=sfTalkDrafts.get(j.id)||{value:'',mode:'local'};
 sfTalkDrafts.set(j.id,draft);
 input.value=draft.value;
 const message=text=>{note.textContent=text;note.hidden=!text};
 const setMode=()=>{
  const paid=mode?.value==='model';
  draft.mode=paid?'model':'local';
  send.textContent=paid?'发送 · 1 次':'发送 ↑';
  message(paid?'将问题、最近 6 轮讨论和脚本分镜发送给绑定的模型。仅讨论，不改稿。':'');
 };
 if(mode){mode.value=draft.mode;mode.onchange=setMode}
 setMode();
 input.addEventListener('compositionstart',()=>{input.dataset.composing='yes'});
 input.addEventListener('compositionend',()=>{delete input.dataset.composing;draft.value=input.value});
 input.oninput=()=>{draft.value=input.value};
 sfBindTalkActions(j);
 const submit=async()=>{
  if(send.disabled||busy||data.readOnly||input.dataset.composing==='yes')return;
  const text=input.value.trim();
  if(!text){message('请先输入问题或意见。');input.focus();return}
  const paid=mode?.value==='model';
  const key=JSON.stringify([j.revision,text,paid]);
  if(draft.key!==key){
   draft.key=key;draft.nonce=crypto.randomUUID();
  }
  draft.value=input.value;
  const b={nonce:draft.nonce,text,revision:j.revision,version:j.discussion.length,
   mode:paid?'model':'local',budget:paid?1:0,...(paid?{confirmed:true}:{})};
  send.disabled=true;if(mode)mode.disabled=true;
  input.readOnly=true;input.dataset.sending='yes';
  message(paid?'模型正在回答，请勿重复提交…':'正在核对这条任务…');
  let refresh=false;
  try{
   const result=await api('jobs/'+j.id+'/discuss',b);
   if(!result.turns?.some(t=>t.id===b.nonce))throw Error('没有收到消息回执。');
   j.discussion=result.turns;
   log.innerHTML=sfTalkLog(j);
   draft.value='';draft.key=null;input.value='';
   if(result.refresh){await detail(j.id);return}
   // Ask for an explicit choice before every paid follow-up.
   if(mode)mode.value='local';setMode();
   sfBindTalkActions(j);sfScrollToLast();input.focus({preventScroll:true});
   refresh=result.turns.some(r=>r.status==='pending'&&Date.now()-r.at<380000);
  }catch(e){
   message(e.message+' 内容还在输入框里。');
   if(e.status===409){
    const btn=document.createElement('button');btn.type='button';btn.textContent='更新讨论';
    btn.onclick=()=>detail(j.id);note.append(btn);
   }
  }finally{
   delete input.dataset.sending;input.readOnly=false;send.disabled=false;if(mode)mode.disabled=false;
   if(refresh)timer=setTimeout(()=>detail(j.id),4500);
  }
 };
 send.onclick=submit;
 input.onkeydown=e=>{
  if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229){
   e.preventDefault();void submit();
  }
 };
}

function sfBindTask(j){
 document.body?.classList.add('sf10-task');
 app.querySelectorAll('[data-pane]').forEach(b=>b.onclick=()=>sfSwitchPane(b.dataset.pane));
 app.querySelectorAll('[data-dive]').forEach(b=>b.onclick=()=>{
  sfSwitchPane('work');
  const target=$(b.dataset.dive);if(target){if(target.tagName==='DETAILS')target.open=true;target.scrollIntoView({block:'center'})}
 });
 $('export-log').onclick=()=>sfReport(j);
 sfBindTalk(j);
 if(tab==='chat')sfScrollToLast();
}
function sfTaskAuthor({plan,material,methods,recommendation,submit,needs,waiting,modelOk}){
 const k=nextQuestion(),brief=source.platform==='brief';
 const options=`<div class="grid"><div class="stack">${material+methods}</div><div class="stack">${recommendation}</div></div>`;
 const summary=`${choice.automaticAssets?sfIdeaSummary(plan):`<strong>${plan.autoStory?'建议 · ':''}${esc(skill.name)}</strong> · ${esc(choice.platform)} · ${esc(choice.audience)}
 ${plan.decision?'<p class="note"><b>总控判断</b>　'+esc(sfDecisionNote(plan.decision))+'</p>':''}
 <p class="note">${esc(plan.reason)}</p><p class="note">${esc(skill.steps.join(' → '))}</p>
 ${plan.autoStory?'<p class="note">数字员工会结合你的委托选择写法，也可自行编排。要固定写法，请在创作设置中指定。</p>':''}
 <p class="note">按已选预设场景制作。</p>`}
 ${!checked&&choice.automaticAssets?'<p id="sf-planning" class="note">'+(failedPlan?'规划未完成。请打开创作设置重试。':'正在核对素材与可用依据…')+'</p>':''}
 ${plan.gap&&!plan.selection?.problem?'<p class="warn">'+esc(plan.gap)+'</p>':''}
 ${needs&&!allowGap&&checked?'<p class="warn">请在创作设置中核对来源，或明确选择只写通用草案。</p>':''}
 <p><strong>视频时长</strong>　${esc(sfChosenDuration())}${!answers().duration&&sfChosenDuration()?' · 已从委托带入':''}</p>
 <div class="sf10-answers"><button data-question="platform">改渠道</button><button data-question="audience">改人群</button><button data-question="duration">改时长</button><button data-question="goal">改重点</button><button data-dive="source">选择角度与结构</button></div>`;
 const stream=`<div class="sf10-discuss"><div id="sf-thread" tabindex="0">${sfHistoryText(conversation,source)}
 ${k?sfQuestionBox(k):sfBubble(summary)}
 ${k?'':submit}
 ${sfAttempts(conversation)}</div>${sfForm(k)}</div>`;
 const next=k?(k==='platform'?'等待确认渠道':k==='audience'?'等待确认目标人群':k==='duration'?'等待确认视频时长':'补充创作重点'):plan.selection?.problem?'请核对产品范围':waiting?'总控正在核对来源':needs&&!allowGap&&checked?'须核对依据或调整要求':!modelOk?'检查可用模型':choice.automaticAssets?'请选择制作方式':'确认计划后交给数字员工';
 const chat=`<div class="sf10-progress"><span class="sf10-dot"></span><div><strong>${next}</strong><small>${brief?'本次委托':'灵感库'} · ${esc(source.title)}</small></div><button type="button" data-dive="source">${conversation?'查看委托':'更换灵感'}</button></div>${stream}`;
 return sfTaskLayout(conversation,chat,options+(k?'<details hidden>'+submit+'</details>':''),'创作设置');
}
async function sfSendAnswer(v){
 if(busy||data.readOnly)return;
 const field=nextQuestion()||'goal';
 let value=v.trim();
 if(field==='platform')value=value.replace(/^(?:发布|发|投放)(?:在|到)\s*(?=\S)/,'');
 if(field==='platform'){
  value=sfPreference(field,value.replace(/\r?\n/g,'、'));
  if(!value)return warn('请选择渠道。每个渠道最多 56 字，多个用顿号分隔，合计最多 180 字。请去掉空项、链接、凭据和联系方式。');
 }
 if(field==='duration'){
  value=sfPreference('duration',value);
  if(!value)return warn(SF_LENGTH_HINT);
 }
 if(field!=='goal'&&!sfPreference(field,value))return warn('请填写'+(field==='platform'?'渠道名称':'目标人群')+'，最多 '+SF_PREFERENCES[field].max+' 字。请去掉链接、凭据和联系方式。');
 if(!value){
  if(!nextQuestion())return;
  return warn('请填写回答或选择一个选项。');
 }
 const candidate={id:conversation?.id,thread,source:source.id,revision:source.revision,version:conversation?.answers?.length||0,field,value};
 if(JSON.stringify(candidate)!==pendingMessage?.key)pendingMessage={key:JSON.stringify(candidate),id:crypto.randomUUID()};
 busy=true;clearTimeout(timer);$('alert').hidden=true;
 const btn=$('send-answer');btn.disabled=true;btn.textContent='保存中…';
 try{
  if(conversation?.carry){
   const link=await api('intake',{...conversation.carry,resume:true});
   if(!link.id||link.answered&&!conversation.answers?.length){location.replace(link.studio);return}
   candidate.id=link.id;candidate.source='brief-'+link.id;
  }
  conversation=await api('answer',{...candidate,message:pendingMessage.id});
  if(!conversation.fromLibrary&&conversation.source.id!==source.id){
   const old=source;source=conversation.source;
   data.sources=data.sources.map(s=>s.id===old.id?source:s);
  }
  pendingMessage=null;question='';Object.assign(choice,answers());
  if(typeof history!=='undefined')history.replaceState(null,'','/sofia-film?brief='+encodeURIComponent(conversation.id));
  checked=null;failedPlan='';allowGap=false;tab='chat';
 }catch(e){warn(e.message);btn.disabled=false;btn.textContent=field==='platform'?'确认渠道':'发送 ↑';return}
 finally{busy=false}
 author();
}
function sfBindAuthor(){
 sfBindTask(conversation);
 if(conversation)$('source').disabled=true;
 const multi=$('multiple-audiences');
 const options=app.querySelectorAll('[data-answer]');
 const selecting=nextQuestion(),channels=selecting==='platform';
 let combine=channels;
 const key=s=>channels?s.normalize('NFKC').toLowerCase():s;
 const selectedOptions=()=>{
  const values=new Map();
  for(const name of field.value.split(channels?/[、，,；;\n]/u:'、').map(x=>x.trim()).filter(Boolean)){
   if(!values.has(key(name)))values.set(key(name),name);
  }
  return values;
 };
 const refresh=()=>{
  const selected=selectedOptions();
  if(channels){
   const send=$('send-answer');
   send.textContent=selected.size?'确认渠道（'+selected.size+'）':'确认渠道';
   send.disabled=!selected.size||busy||data.readOnly;
  }
  options.forEach(b=>combine?b.setAttribute('aria-pressed',String(selected.has(key(b.dataset.answer)))):b.removeAttribute?.('aria-pressed'));
 };
 if(multi)multi.onclick=()=>{
  combine=!combine;
  multi.textContent=combine?'多选中 · 选好后点发送':'多选人群';
  multi.setAttribute('aria-pressed',String(combine));
  refresh();
 };
 options.forEach(b=>b.onclick=()=>{
  if(!combine)return sfSendAnswer(b.dataset.answer);
  const values=selectedOptions(),item=b.dataset.answer;
  if(values.has(key(item)))values.delete(key(item));else values.set(key(item),item);
  const next=[...values.values()].join('、');
  if(next.length>SF_PREFERENCES[selecting].max)return warn(channels?'渠道合计最多 180 字，请先精简。':'目标人群最多 120 字，请先精简。');
  field.value=next;refresh();
 });
 app.querySelectorAll('[data-question]').forEach(b=>b.onclick=()=>{question=b.dataset.question;author()});
 if($('undo-question'))$('undo-question').onclick=()=>{question='';author()};
 const field=$('answer-text');
 if(channels)refresh();
 const optional=!nextQuestion();
 const syncAnswer=()=>{if(optional)$('send-answer').disabled=!field.value.trim()||!!data.readOnly||busy};
 syncAnswer();
 field.addEventListener?.('input',()=>{if(combine)refresh();syncAnswer()});
 if($('other-answer'))$('other-answer').onclick=()=>{
  field.placeholder=selecting==='duration'?'例如 60 秒或 1 分 30 秒（4–90 秒）':nextQuestion()==='platform'?'例如 品牌直播间、线下展会':'例如 有两只猫、准备改造小户型的租客';
  field.focus();
  if(combine&&field.value){
   if(!(channels?/[、，,；;\n]\s*$/u.test(field.value):field.value.endsWith('、'))&&field.value.length<SF_PREFERENCES[selecting].max)field.value+='、';
   field.setSelectionRange?.(field.value.length,field.value.length);
  }else field.select?.();
 };
 $('send-answer').onclick=()=>sfSendAnswer(field.value);
 field.onkeydown=e=>{if(!e.isComposing&&e.key==='Enter'&&!e.shiftKey){e.preventDefault();sfSendAnswer(field.value)}};
 if(nextQuestion())$('submit').disabled=true;
}
function sfCraftNote(j){
 const details=j.workshop.events.map(e=>{
  const name=esc(e.name),where='第 '+e.shots.join('、')+' 镜';
  const what=e.id?`<a href="/#ai-config/assets?set=made&amp;model=${encodeURIComponent(e.id)}" target="_blank" rel="noopener">${name} ↗</a>`:name;
  const note=(e.retried?'存储已重试 · ':'')+(e.oriented?'朝向校准 '+e.oriented+' 处 · ':'')+(e.reason||((e.adjusted?'贴合后复核 · ':'')+e.origin+' · '+e.pieces+' 个部件'));
  return `<p class="note pad">${esc(e.action)}　${what} · ${esc(where)} · ${esc(note)}</p>`;
 }).join('');
 return `<div class="compact pad"><b>自主建模</b>${details}<p class="note pad">自建静物用于画面示意，不能作为实物效果依据。</p></div>`;
}
function sfFocus(j){
 if(j.recoverable)return ['已保留原稿','从已保存的分镜继续，不会重新写稿或扣模型费。','恢复选材','sf-board'];
 if(j.taskStatus)return [j.taskStatus.label,j.taskStatus.detail,j.taskStatus.next,j.study||j.board?.version===4?'sf-previs':j.board?'sf-board':'sf-production'];
 if(j.assembling)return [j.assembling==='design'?'补充结构设计':'总控正在装配和校验','原稿已保存，正在逐镜核对。','查看分镜','sf-board'];
 if(j.recast?.positionOnly)return ['核对静止位置 · 第 '+j.recast.fixed.join('、')+' 镜',j.positionNotice||j.recast.note,'重新核对动作','sf-refit'];
 if(j.recast)return ['已找到可用补件 · 第 '+j.recast.fixed.join('、')+' 镜',j.recast.note+'保留原稿、口播与时长，不再调用写稿模型。'+(j.recast.gap?'另有待核对项。':''),'采用补件并另存 v'+(j.revision+1),'sf-refit'];
 if(j.buildAvailable)return ['可从原稿重新装配','自动核对本人目录及可用组件，保留原稿，不再调用写稿模型。','核对并另存 v'+(j.revision+1),'sf-board'];
 if(j.offerDesign?.length)return ['可继续补件','原稿已保存。只为「'+j.offerDesign.join('、')+'」补充结构，先查目录，需要调用模型时最多一次。','查看补件与费用','sf-makeup'];
 const issue=j.checks?.[0],gap=j.board?.shots.find(s=>s.gap),old=j.error?.match(/第\s*(\d+)\s*镜/);
 if(issue)return ['等待修正 · '+(issue.index?'第 '+issue.index+' 镜':'标题或创意'),issue.message,'修改并重新校验',issue.index?'edit-'+issue.index:'sf-heading'];
 if(gap)return ['等待选材 · 第 '+gap.index+' 镜',gap.gap,'调整本镜','edit-'+gap.index];
 if(j.state==='failed'&&j.pair?.canWithdraw&&!data.readOnly)return ['配对已过期 · 原稿已保存','没有收到制作回执。可恢复原分镜和选材，检查网络后再配对。','恢复原分镜和选材','sf-link'];
 if(j.state==='draft'&&j.timeline?.at(-1)?.step==='unpaired')return ['已保留第 '+j.revision+' 版分镜',j.timeline.at(-1).note,'查看分镜','sf-board'];
 if(j.state==='failed')return [old?'分镜校验 · 第 '+old[1]+' 镜':j.stage?'站外制作失败':'写稿未完成',
  (j.error||'暂时未收到结果。')+(old&&!j.board?' 旧版本只保留了镜号和失败原因，没有保存当时的原句。':'')+(j.receipt&&!j.board?' 已收到模型回执，再次写稿需要重新确认费用。':''),'查看记录','sf-production'];
 if(j.state==='writing')return ['数字员工正在写稿','等待完整的模型回执。刷新只查询状态，不会重复写稿。','查看进度','sf-production'];
 if(j.state==='queued')return ['等待 GPU 领取任务','分镜已经保存。超过领取时限会显示原因。','查看进度','sf-production'];
 if(j.state==='rendering'&&j.pair?.phase==='pair')return ['等待设备配对','尚未收到设备回执。配对截止于 '+recent(j.pair.created+900000)+'。如遇 403，请先检查连接。','查看配对与网络','sf-link'];
 if(j.state==='rendering'&&j.pair)return [j.pair.label+' · '+j.progress+'%','正在核对本次渲染进度。请保持本页打开。','查看节点','sf-link'];
 if(j.state==='rendering')return ['正在渲染 · '+(j.progress||0)+'%','已领任务，等待渲染与回传。','查看进度','sf-production'];
 if(j.state==='cancelled')return ['制作已停止','原有记录可继续查阅。','查看记录','sf-production'];
 if(j.state==='ready')return [j.accepted?'成片已验收':j.stage==='preview'?'动作预演已回传':'成片已回传',j.result?.verified?'已核对回传文件，可按分镜播放原片。':'请核对回传记录。','播放原片','player'];
 if(j.plan?.gap)return ['等待核对',j.plan.gap,'查看分镜','sf-production'];
 return ['脚本与分镜已保存',j.board?.version===4?'已经逐镜选择三维资产，请核对画面和动作。':'请核对本次草稿。','核对分镜','sf-board'];
}
function sfShowConversation(j,work){
 const [label,why,next,id]=sfFocus(j);
 const edits=(j.changes||[]).map(c=>sfBubble(esc(c.projection?'总控已保留原分镜，另存一版动态示意。':c.technical?'已在原稿上复验动作和素材。':c.recast?.positionOnly?'总控已复核第 '+c.recast.fixed.join('、')+' 镜，按原稿保持关闭，运镜和口播不变。':c.build?'已让总控重新装配。':c.recast?'已补齐第 '+c.recast.fixed.join('、')+' 镜的选材。':c.meta?'已调整标题或创意。':'已调整第 '+c.index+' 镜。')+'已保留 v'+c.revision+'。',c.recast?.positionOnly?'目标总控':'我',c.at)).join('');
 const focus=sfBubble(`<strong>${esc(label)}</strong><p>${esc(why)}</p>${sfUseNote(j)}
  <div class="sf10-answers"><button class="primary" ${j.state==='failed'&&j.pair?.canWithdraw&&!data.readOnly?'data-recover-pair':j.recast?'data-refit':j.buildAvailable?'data-build':j.recoverable?'data-recover':`data-dive="${id}"`}>${next}</button>
   ${j.state==='failed'&&j.pair?.canWithdraw&&!data.readOnly?'<button data-dive="sf-link">检查网络</button>':''}
   ${['draft','ready'].includes(j.state)&&j.plan?.canFilm&&j.board?.version===4&&!j.commission&&j.board.shots.every(s=>!s.gap&&s.caption?.trim())?`<button type="button" data-dub>${j.result?.verified?'给原片配音':'合成有声预演'}</button>`:''}
   ${j.state==='draft'&&j.plan?.canFilm&&j.board?.version===4&&!j.commission&&!data.readOnly?'<button data-dive="sf-link">连接算家云 4090</button>':''}
   ${j.state==='failed'&&!j.board?`<a class="btn" href="/sofia-film?${j.briefId?'brief='+encodeURIComponent(j.briefId):'source='+encodeURIComponent(j.source.id)}">返回委托并调整</a>`:''}
  </div>${j.taskStatus&&j.board&&!data.readOnly&&!j.editorial?.receipts?.some(x=>x.status==='pending')?sfOpinion(j):''}`,'目标总控',j.updated);
 const script=j.board?sfBubble(`<strong>视频标题　${esc(j.script.title)}</strong><p><b>创作思路</b>　${esc(j.script.idea)}</p><p class="note">${esc(j.skill.name)} · ${j.board.shots.length} 镜 · ${(j.board.frames/j.board.fps).toFixed(1)} 秒</p>
  ${sfDirectionPanel(j)}${sfEvidenceNotes(j.editorial)}<details><summary>阅读脚本和选材</summary><b class="sf17-label">口播脚本</b>${j.script.lines.map(line=>`<p>${esc(line)}</p>`).join('')}<b class="sf17-label">逐镜选材</b>${j.board.shots.map(s=>`<p class="pad">${s.index}. ${esc(sfPanelVoice(j.board,s))}</p><small>${esc(s.gap||s.assets?.join(' · ')||s.visual)}</small>`).join('')}</details>`,'短视频脚本数字员工',j.created):'';
 const final=j.result?.verified&&j.state==='ready'?sfBubble(`<strong>${j.stage==='preview'?'动作预演':'视频成片'}</strong><div class="sf10-answers"><button data-dive="player">播放与核对</button>
 <a href="${route}media/${j.id}-download.mp4">下载无配音原片</a></div>`,'目标总控',j.updated):'';
 const chat=`<div class="sf10-progress"><span class="sf10-dot"></span><div><strong id="sf-stage">${esc(label)}</strong><small id="sf-since">更新于 ${recent(j.updated)} · ${esc(j.skill.name)}${j.board?' · '+j.board.shots.length+' 镜':''}</small></div>
 <button data-pane="steps">查看步骤详情</button></div>
 <div class="sf10-discuss"><div id="sf-thread" tabindex="0">${sfHistoryText(j,j.source)}${script}${edits}${j.workshop?.events.length?sfBubble(sfCraftNote(j),'目标总控',j.updated):''}${focus}${final}${sfAttempts(j)}${sfTalkEnd(j,`<button ${j.state==='failed'&&j.pair?.canWithdraw&&!data.readOnly?'data-recover-pair':j.recast?'data-refit':j.buildAvailable?'data-build':j.recoverable?'data-recover':`data-dive="${id}"`}>${next}</button>`,j.skill.name+' · '+(j.model.model||j.employee.name))}</div>`;
 return sfTaskLayout(j,chat,work,j.board?'交付物与分镜':'制作详情');
}
function sfKeepAlive(j){
 clearInterval(heartbeat);
 if(!['writing','queued','rendering'].includes(j.state))return;
 const update=()=>{
  const age=Math.max(0,Math.round((Date.now()-j.updated)/1000));
  if($('sf-stage'))$('sf-stage').textContent=sfFocus(j)[0];
  if($('sf-since'))$('sf-since').textContent='上次更新 '+age+' 秒前 · '+(age>90?'正在等待回执，可导出排错记录':'自动检查中');
 };update();heartbeat=setInterval(update,2000);
}
function sfWatch(n,consult=false){
 const started=Date.now();
 let id='',polling=false,progress='',stage='',since=started;
 const run=async()=>{
  const target=$('sf-saving');if(!target||!busy)return;
  const t=Math.round((Date.now()-started)/1000);
  target.textContent=(progress||(id?'已创建任务，数字员工正在写稿':'正在核对本次提交'))+' · 本步 '+Math.max(0,Math.round((Date.now()-since)/1000))+' 秒'+(t>=90?'。已保留进度，请勿重复提交。':'');
  if(!polling){
   polling=true;
   try{
    const r=await api('writes/'+n);
    if(!busy||nonce!==n)return;
    id=r.id;
    sfRememberSound(id);
    if(typeof history!=='undefined')history.replaceState(null,'',jobPath(r));
    if(r.taskStatus?.label&&stage!==r.taskStatus.label){
     since=r.updated||Date.now();stage=r.taskStatus.label;progress=stage;
    }
    if(r.editorial?.phase==='diagnosing'&&r.editorial.consult?.round)
     progress='总控复验分镜 · 第 '+r.editorial.consult.round+' / '+r.editorial.consult.max+' 次排错';
    if(r.assembling)progress=r.assembling==='design'?'原稿已保存，正在补设计':'原稿已保存，正在装配并校验';
    // A finished directing POST can race this read. Let the submitting
    // page use the short-lived opt-in key before leaving. A stale tab
    // cannot send anything from this read, even after that grace period.
    if(consult&&r.state==='draft'&&r.taskStatus?.code==='unsupported'&&
       Date.now()-r.updated<15000&&t<900)return;
    if(r.state!=='writing'||r.recoverable||r.taskStatus?.canResume)go(r);
   }catch{}finally{polling=false}
  }
 };
 watchWrite=setInterval(run,3000);void run();
}
function sfSafe(v){
 return String(v??'').replace(/https?:\/\/[^\s]+/gi,'[链接]').replace(/(?:sk-|Bearer\s+|(?:token|password|secret|key)\s*[:=]\s*)[\w./+=-]+/gi,'[隐去]')
  .replace(/[\w.+-]+@[\w.-]+/g,'[邮箱]').replace(/\b\d{11}\b/g,'[号码]').replace(/[\r\n]+/g,' ').replace(/[<>\[\]!*`\\]/g,'').slice(0,440);
}
function sfExportText(j){
 const logs=['# 索菲亚视频任务排错记录','',new Date().toISOString(),''];
 const add=(...parts)=>logs.push('- '+parts.filter(v=>v!==undefined&&v!==null&&v!=='').map(sfSafe).join(' · '));
 const stamp=t=>t?new Date(t).toISOString():'';
 const s=j?.source||source||{},p=j?.plan||checked||choice;
 add('任务',j?.id||'尚未提交',j?.state||'讨论中','v'+(j?.revision||1));
 if(j?.assetUse){
  add('本片选材',j.assetUse.note);
  for(const v of j.assetUse.segments){
   const label=j.assetUse.kind==='reference'?'外观参考':j.assetUse.kind==='full'?'三维主画面':'候选';
   add('第 '+v.index+' 镜',label,...v.items.map(m=>m.source+' / '+m.name+' / '+m.id),sfMediaReports.get(j)?.get(v.index)||'本页尚无显示记录');
  }
 }
 if(j?.continuation)add('沿用原委托',j.former||j.previousGoal?.id,j.continuation.origin,sfDecisionNote(j.continuation));
 if(p?.selection)add('产品范围',sfProductNotice(p.selection,false),p.selection.match);
 if(j?.correction)add('原稿选材复核',sfReviewNote(j));
 if(p?.guidance)add('建议写法',sfFormula(p.guidance.preferred)?.name,p.guidance.reason);
 if(j?.editorial?.method){
  const m=j.editorial.method;
  add('实际写法',j.skill?.name,m.reason);
  for(const [i,q] of m.trace.entries())if(j.script?.lines[q.line-1]?.includes(q.words))
   add('第 '+(i+1)+' 步',sfFormula(m.preferred)?.steps[i],'第 '+q.line+' 段',q.words);
 }
 if(p?.direction)add('创作方向',p.direction);
 if(p?.decision)add('总控判断',p.decision.action,sfDecisionNote(p.decision));
 if(p?.research?.unusable)add('未采纳的材料',p.research.unusable);
 if(p?.check?.error)add('取材结果',p.check.error);
 if(j?.taskStatus)add('当前状态',j.taskStatus.label,j.taskStatus.detail,'负责方',j.taskStatus.owner,j.taskStatus.next);
 if(j?.editorial){
  const d=j.editorial;
  add('脚本版本',d.revision,d.angleName,d.structure,d.approval?'已经确认':'未启动制作',d.approval?.by,d.approval?.revision,d.hash);
  if(d.interruption){
   const r=d.interruption;
   add('分镜中断',stamp(r.at),r.reason,'原分镜请求',r.receipt,'沿用定稿',r.hash);
   if(r.late)add('补收分镜回执',stamp(r.late.receivedAt),r.late.request||r.late.client,r.late.input,r.late.output,r.late.sha256,'保留站内结果');
   add('站内接续',({study:'动态示意',reading:'分段口播',previs:'三维预演'})[r.output],r.digest,'新增调用',r.calls);
  }
  if(j.study){
   add('本地时间轴',j.study.shots.length+' 段',j.study.frames+' 帧',j.study.frames/j.study.fps+' 秒');
   for(const x of j.study.shots)add('第 '+x.index+' 段',x.phase,x.visual,x.start+'–'+(x.start+x.frames-1)+' 帧');
  }
  if(d.screen)add('口播检查',d.screen.compared+' 个有效候选',d.screen.links.length+' 段附带观察依据',d.screen.logic.traced?'已对应开头、依据和回应':'未完整对应三处原文');
  for(const c of d.screen?.pending||[])add('能力缺口','第 '+c.line+' 段',c.reason);
  for(const g of d.previousReview?.gaps||[])add('恢复前记录','第 '+g.index+' 镜',g.reason);
  if(d.continuation)add('继续制作','沿用第 '+d.continuation.revision+' 版定稿',d.continuation.source?'参考同版讨论':'直接继续','未追加调用');
  for(const v of d.continuation?.views||[])add('构图参考','第 '+v.index+' 镜',v.top?'俯视':'',v.simple?'精简构图':'',({hold:'固定机位',push:'推进',slide:'横移'})[v.move]||'');
  const probe=d.replan||d.repairs;
  const names={repair_fields:'核对分镜字段',align_to_voice:'按定稿重排',sequence:'核对前后动作',second_path:'检查替代顺序',recompose:'按依赖重组画面',recompose_next:'复查可选拍法',recast:'匹配同类可动资产',recast_next:'核验备选构图'};
  for(const g of probe?.groups||[])if(g.steps.length>1)add('共同依赖','第 '+g.steps.join('、')+' 镜',({timeline:'动作衔接',cast:'主体与同框物件',framing:'构图'})[g.assumption]);
  for(const a of probe?.attempts||[])add('本地复核',names[a.key]||'调整画面',a.status==='verified'?(d.phase==='previs'?'已通过':'分镜字段通过，原画面未通过'):'未通过');
  for(const g of d.replan?.gaps||[])add('未解决','第 '+g.index+' 镜',g.reason);
  if(j.assist){
   add('单独保留口播',j.assist.reading.frames+' 帧','仅用于试听，整组画面仍未通过');
   for(const v of j.assist.faults)add('保留原因','第 '+v.index+' 镜',v.reason);
  }
  for(const q of [...(d.pastConsults||[]),...(d.consult?[d.consult]:[])]){
   add(q.max>1?'模型排错 · 上限 '+q.max+' 次':'单次模型排错',stamp(q.at),q.status,q.from,q.output);
   for(const step of q.rounds||[]){
    add('第 '+step.round+' 次排错',stamp(step.at),step.status==='verified'?'整组通过':'未通过',step.sha256);
    for(const issue of step.issues||[])add('本轮复验',issue.index?'第 '+issue.index+' 镜':'整组',issue.reason);
   }
   if(q.stop==='repeated')add('停止原因','同一问题与方案重复，已提前停止。');
   for(const x of q.faults)add('原检查','第 '+x.index+' 镜',x.reason);
   for(const x of q.remaining||[])add('仍未通过','第 '+x.index+' 镜',x.reason);
  }
  if(d.diagnosis){
   const v=d.diagnosis;
   add('排错依据',v.basis,'原分镜',v.source);
   for(const g of v.groups)add('关联镜头',g.steps.join('、'),g.assumption,g.codes.join('、'));
   for(const a of v.attempts)add('替代方案',a.key==='axis'?'中心投影对照':a.key==='positions'?'相对方位示意':'立面位置对照',a.status==='verified'?'整组通过':'未通过');
   for(const o of v.original||[])add('原画面检查','第 '+o.index+' 镜',o.names.join('、'),o.reason);
   add('整组复验',v.checked.length+' 段通过','新增调用',v.extraCalls,v.output||'未采用');
  }
  for(const r of d.repairs?.fixed||[])add(d.phase==='previs'?'自动修复':'尝试调整','第 '+r.index+' 镜',r.reason,'未增加模型调用');
  for(const x of d.observations||[])add('画面复验','第 '+x.index+' 镜',x.anchor,x.names.join('、'),x.framing,x.action,x.observed||'',x.reason);
  if(d.checked)add('近作核对',d.checked,'近似稿排除',d.repeated);
  for(const r of d.receipts||[])add('模型调用',r.phase,r.status,stamp(r.at),r.request||r.client||r.operation,r.input,r.output,r.sha256);
  for(const r of d.rounds||[])add('修订前脚本',r.revision,r.diff.title?'标题变化':'',r.diff.idea?'创意变化':'',r.diff.changed.join('、'));
 }
 add('主题',s.title);add('创建',stamp(j?.created));add('最后更新',stamp(j?.updated));
 for(const a of j?.answers||[]){add('总控',a.question);add('回答',a.value,stamp(a.at))}
 if(p?.duration||j?.board?.frames)add('视频时长',p?.duration?'目标 '+p.duration:'未指定',j?.board?.frames?'预演 '+(j.board.frames/24).toFixed(2)+' 秒':'');
 add('渠道和人群',p?.platform,p?.audience);add('公式',j?.skill?.name||skill?.name);add('模型',j?.model?.model||model?.model);
 for(const turn of j?.discussion||[]){
  add('任务追问',stamp(turn.at),'v'+turn.revision,turn.text);
  add('总控回复',turn.mode==='model'?'模型讨论':'任务答疑',turn.status,turn.answer);
  if(turn.receipt)add('讨论回执',turn.receipt.request,turn.receipt.input,turn.receipt.output);
 }
 for(const shot of j?.board?.shots||[])if(shot.guide)
  add('画面替代','第 '+shot.index+' 镜',shot.guide.label,'原限制',j.editorial?.declaredGaps?.find(x=>x.index===shot.index)?.why,'保留口播 · 未追加调用');
 if(j?.receipt)add('写稿回执',j.receipt.finish,j.receipt.seconds+' 秒','输入 '+j.receipt.input,'输出 '+j.receipt.output,j.receipt.sha256);
 logs.push('','## 当前进度','');
 for(const entry of sfStepItems(j))add(...entry);
 if(j?.designStatus)add('追加结构设计',j.designStatus,j.designReceipt?.request,j.designReceipt?.input,j.designReceipt?.output);
 if(j?.error)add('阻塞原因',j.error);
 if(j?.kind==='film'&&!j.intake)add('下一步',...sfFocus(j).slice(0,3));
 for(const v of j?.checks||[])add('待纠正',v.message);
 for(const e of j?.workshop?.events||[])add('自主建模',e.name,'第 '+e.shots.join('、')+' 镜',e.action,e.origin,e.oriented?'朝向校准 '+e.oriented+' 处':'',e.retried?'已重试存储':'',e.adjusted?'已贴合并复核':'',e.id,e.pieces?e.pieces+' 个部件':'',e.sha,e.reason);
 if(j?.recast)add('可用补件',j.recast.note,j.recast.gap);
 for(const s of j?.board?.shots||[]){
  add('第 '+s.index+' 镜',s.phase,s.assets?.join(' / '),s.motion,s.gap||s.reason);
  if(s.gap)add('该镜待核对',s.subject,s.props?.join('、'),s.visual);
  if(s.assembly)add('已验证组件',s.cast.filter(c=>c.fit).map(c=>c.id+'@'+c.fit.slice(0,10)).join(' '),s.actor,s.pose);
 }
 for(const x of j?.changes||[])add('修改前 v'+x.revision,stamp(x.at),x.technical?'局部复核动作 '+(x.fixed||[]).join('、'):x.build?'自主建模前的原稿':x.recast?.positionOnly?'已校正静止状态 · '+x.recast.fixed.join('、'):x.recast?'已补件 · '+x.recast.note:x.meta?'标题与创意':'第 '+x.index+' 镜',x.checks?.map(f=>f.message).join(' '));
 for(const a of j?.attempts||[])add('同委托记录',a.id,stamp(a.updated),a.state,a.issue);
 for(const e of j?.timeline||[])add(stamp(e.at),e.step,e.note);
 const device=j?.production?.offer,r=j?.result;
 if(j?.pair)add('配对状态',j.pair.label,j.pair.device?.card,j.pair.device?.backend,j.pair.seconds+' 秒上限');
 if(device)add('节点',device.card,device.backend,j.production.stage,(j.progress||0)+'%',device.limit+' 秒上限');
 if(j?.preview?.verified)add('预演已回读',j.preview.frames+' 帧',j.preview.sha256);
 if(r)add('回传',r.verified?'回读通过':'未核验',r.frames+' 帧',r.seconds+' 秒',r.sha256);
 if(!$('alert')?.hidden&&$('alert')?.textContent)add('页面提示',$('alert').textContent);
 return logs.join('\n')+'\n';
}
function sfReport(j){
 const file=new Blob([sfExportText(j)],{type:'text/markdown;charset=utf-8'});
 const url=URL.createObjectURL(file),a=document.createElement('a');
 a.href=url;a.download='总控排错记录-'+(j?.id?.slice(0,8)||'视频讨论')+'-v'+(j?.revision||1)+'.md';a.click();
 setTimeout(()=>URL.revokeObjectURL(url),30000);
}
