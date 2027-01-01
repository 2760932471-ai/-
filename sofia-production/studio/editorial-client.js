// Only an explicit action grants paid work or a revision. A legacy job
// with a locked approval can complete its missing local step at zero cost.
let sfDelegate=false,sfAutoSound=false,sfConsultOnce=false,sfConsultRounds=1;
const sfLocalRuns=new Set();
function sfIdeaChoices(){
 const angle=SF_ANGLES.find(a=>a.id===choice.angle);
 return `<h3>创作角度</h3><p class="note">先决定观众为什么想看。角度和叙事结构可以分别选择。</p>
 <div class="options sf15-angle">${[{id:'auto',name:'总控选择'},...SF_ANGLES,{id:'custom',name:'自由切入'}].map(a=>
 `<button type="button" data-angle="${a.id}" class="${choice.angle===a.id?'active':''}" aria-pressed="${choice.angle===a.id}">${esc(a.name)}</button>`).join('')}</div>
 <p class="note">${esc(angle?.method||(choice.angle==='custom'?'按照这次委托写，不限定切入方式。':'参考目标人群、渠道和近期同空间作品，避免照搬上一条。'))}</p>
 <label class="check pad"><input type="checkbox" id="sf-sequel" ${choice.sequel?'checked':''}>延续系列风格，说明本集新增内容</label><div class="line"></div><h3>叙事结构</h3>`;
}
function sfIdeaSummary(plan){
 const angle=SF_ANGLES.find(a=>a.id===choice.angle);
 const name=sfNarrative(choice.storyForm)?.name||(choice.free?'自由叙事':plan.manual?skill.name:plan.guidance?skill.name+' · v'+skill.version:'自动选择');
 return `<strong>创作要求</strong><p>${esc(choice.platform)} · ${esc(choice.audience)}</p>
 <details><summary>创作思路</summary><p>${esc(angle?.name||(choice.angle==='custom'?'自由切入':'自动选择角度'))} · ${esc(name)}${choice.sequel?' · 延续系列风格':''}</p>
 ${plan.decision?'<p class="note">总控判断　'+esc(sfDecisionNote(plan.decision))+'</p>':''}</details>`;
}
function sfPlanMatch(plan){
 const v=plan.selection,g=sfFormula(plan.guidance?.preferred);
 if(!v&&!g)return '';
 return `<div id="sf-match" class="sf-match" role="status">
  ${v?`<div><strong>产品范围</strong><span${v.problem?' class="sf-match-issue"':''}>${esc(sfProductNotice(v))}</span>
  <button type="button" class="sf-jump" data-dive="series">${v.problem?'选择系列':'调整系列'}</button></div>`:''}
  ${g?`<div><strong>${plan.guidance.explicit?'指定写法':'建议写法'}</strong><span>${esc(g.name)} · v${g.version}<small>${esc(plan.guidance.reason)}</small></span></div>`:''}
 </div>`;
}
function sfCorrectionLink(j){
 if(!j.correction?.available||!j.briefId||data.readOnly||j.discussionUnavailable)return '';
 return `<div class="sf10-answers"><a class="btn primary" href="/sofia-film?brief=${encodeURIComponent(j.briefId)}">沿用委托重新策划</a></div>`;
}

function sfSubmitTitle(){
 return scriptOnly?'生成脚本':sfDelegate?'开始自动制作':'生成脚本草稿';
}
function sfFee(){
 return !scriptOnly&&sfDelegate?'最多调用模型 '+(2+(sfConsultOnce?sfConsultRounds:0))+' 次':'本次调用模型 1 次';
}
function sfDeliveryOptions(){
 if(scriptOnly||!sfDelegate)return '';
 return `<div class="sf-order-extras">
 <label class="check"><input id="sf-local-sound" type="checkbox" ${sfAutoSound?'checked':''} aria-describedby="sf-local-info">自动配普通话旁白</label>
 <p class="note" id="sf-local-info" ${sfAutoSound?'':'hidden'}>分镜通过后在本机合成，请保持页面打开。首次约下载 62 MB。</p>
 <label class="check"><input id="sf-consult-once" type="checkbox" ${sfConsultOnce?'checked':''} aria-describedby="sf-fix-info">分镜未通过时自动排错 <span class="sf-charge">可能计费</span></label>
 <div class="sf-repair-budget" id="sf-repair-budget" ${sfConsultOnce?'':'hidden'}><label for="sf-consult-rounds">最多额外调用</label>
 <select id="sf-consult-rounds" aria-describedby="sf-fix-info">${[1,3,5].map(n=>'<option value="'+n+'"'+(n===sfConsultRounds?' selected':'')+'>'+n+' 次</option>').join('')}</select></div>
 <p class="note" id="sf-fix-info">先在本地修正，仍有问题才调用模型。只改画面，保留口播。通过或方案重复就停止。</p>
 </div>`;
}
function sfScopeText(){
 const use=scriptOnly?'只写脚本，交稿后结束。':sfDelegate?'本次由总控定稿。第一次调用写脚本，第二次做分镜。如果首稿拍不了，总控可在第二次调用时换稿，并保留原稿。'+(sfConsultOnce?'本页最多再调用模型 '+sfConsultRounds+' 次，逐次提交未通过的分镜和检查结果。离开本页后不再发起新一轮。':''):'现在只写稿。你确认脚本后，再单独生成分镜。';
 return `<p>${use}</p><p>本次材料、渠道、人群和你近期作品的摘要将发给所选模型，用于创作和避免重复。按模型实际用量计费。${sfDelegate&&!scriptOnly?'配音在本机完成，无需另外提交文稿。':''}</p>`;
}
function sfDraftActions(){
 const options=[
  ['review','我来审稿','确认脚本后再做分镜',!sfDelegate&&!scriptOnly],
  ['delegate','自动制作','总控定稿并生成预演',sfDelegate&&!scriptOnly],
  ['only','只要脚本','仅交付脚本，不做分镜',scriptOnly]
 ];
 return `<fieldset class="sf-order-mode"><legend>制作方式</legend><div class="sf-order-options">
 ${options.map(([key,title,note,selected])=>`<label><input id="sf-${key}" type="radio" name="sf-delivery" value="${key}" ${selected?'checked':''}><span><b>${title}</b><small>${note}</small></span></label>`).join('')}
 </div></fieldset>
 <div id="sf-order-options">${sfDeliveryOptions()}</div>
 <div class="sf-order-billing"><div><strong id="sf-cost" role="status">${sfFee()}</strong>
 <span class="note">按用量计费。云端精渲需另行确认，视频不会自动发布。</span></div>
 <details id="sf-scope-details"><summary>费用与授权</summary><div id="sf-order-scope">${sfScopeText()}</div></details></div>`;
}
function sfBindChoices(reset){
 app.querySelectorAll('[data-angle]').forEach(b=>b.onclick=()=>{choice.angle=b.dataset.angle;reset()});
 if($('sf-sequel'))$('sf-sequel').onchange=e=>{choice.sequel=e.target.checked;reset()};
 function updateCost(){
  if($('sf-cost'))$('sf-cost').textContent=sfFee();
  if($('sf-order-scope'))$('sf-order-scope').innerHTML=sfScopeText();
 }
 function bindExtras(){
  if($('sf-consult-once'))$('sf-consult-once').onchange=e=>{
   if(busy)return;
   sfConsultOnce=!!(sfDelegate&&!scriptOnly&&e.target.checked);
   $('sf-repair-budget').hidden=!sfConsultOnce;
   if(!sfConsultOnce){sfConsultRounds=1;$('sf-consult-rounds').value='1'}
   updateCost();
  };
  if($('sf-consult-rounds'))$('sf-consult-rounds').onchange=e=>{
   const cap=Number(e.target.value);
   if(busy||!sfConsultOnce||!sfDelegate||scriptOnly||![1,3,5].includes(cap))return;
   sfConsultRounds=cap;updateCost();
  };
  if($('sf-local-sound'))$('sf-local-sound').onchange=e=>{
   sfAutoSound=!!(sfDelegate&&!scriptOnly&&e.target.checked);
   if($('sf-local-info'))$('sf-local-info').hidden=!sfAutoSound;
  };
 }
 for(const id of ['review','delegate','only']){
  if($('sf-'+id))$('sf-'+id).onchange=e=>{
   if(!e.target.checked||busy)return;
   scriptOnly=id==='only';sfDelegate=id==='delegate';sfConsultOnce=false;sfConsultRounds=1;
   sfAutoSound=sfDelegate&&!(typeof navigator!=='undefined'&&navigator.connection?.saveData);
   const extras=$('sf-order-options');
   if(extras)extras.innerHTML=sfDeliveryOptions();
   bindExtras();updateCost();
   if($('submit'))$('submit').textContent=sfSubmitTitle();
  };
 }
 bindExtras();
}
function sfDirectionPanel(j,onBoard=false){
 const d=j.editorial,b=d?.brief;
 if(!j.script?.lines||b?.version!==1)return '';
 const labels={open:'创作线索',appeal:'动人之处',decision:'选择依据',experience:'体验脉络',learn:'讲解重点',story:'故事转折'};
 const trace=d.method?.trace,form=sfFormula(d.structure);
 const roles=['原有做法','遇到的麻烦','放弃旧做法','调整方案','再次验证','判断结果'];
 const six=form?.id==='remodel'&&Array.isArray(trace)&&trace.length===roles.length;
 const rows=six?trace.map((p,i)=>[p,roles[i]]):[[b.opening,'切入'],[b.turn,j.textOnly?'关键句':'关键画面'],[b.ending,'收尾']];
 const valid=ref=>Number.isInteger(ref?.line)&&typeof ref.words==='string'&&ref.words.length>0&&
  ref.words.length<=64&&j.script.lines[ref.line-1]?.includes(ref.words);
 if(!Object.hasOwn(labels,b.mode)||!rows.every(([ref])=>valid(ref)))return '';
 const seen=new Set();
 const staging=d.staging?.revision===j.revision&&j.board?.version===4&&j.plan?.canFilm?d.staging:null;
 const target=staging&&sfTurnShot(j.script.lines,j.board.shots,b.turn);
 const shot=target&&target.index===staging.turn?target:null;
 const adjusted=staging?.adjusted?.filter(i=>j.board.shots.some(s=>s.index===i&&!s.gap))||[];
 const evidence=d.screen?.links?.find(r=>r.line===b.turn.line);
 const focus=shot?.partFocus?.join('、')||evidence?.observed||evidence?.subject||'';
 return `<details class="sf-direction"><summary>${six?esc(form.name)+' · v'+form.version:labels[b.mode]}${shot?' · 第 '+esc(shot.index)+' 镜':''}</summary>
 <dl>${rows.map(([ref,name],i)=>{
  if(!six&&seen.has(ref.line))return '';
  seen.add(ref.line);
  const key=!six&&ref.line===b.turn.line;
  return `<dt>${key&&j.script.lines.length>2?(j.textOnly?'关键句':'关键画面'):name}</dt>
  <dd>${esc(ref.words)}${key&&focus?'<small>'+esc(focus)+'</small>':''}</dd>`;
 }).join('')}</dl>
 ${d.method?`<p class="note">${d.method.preferred!==d.structure?'建议'+esc(sfFormula(d.method.preferred)?.name)+'，本稿采用'+esc(j.skill?.name||'自由叙事')+'。':''}${esc(d.method.reason)}</p>`:''}
 ${j.plan?.selection?`<p class="note">${esc(sfProductNotice(j.plan.selection,false))}</p>`:''}
 ${adjusted.length?`<p class="note">第 ${esc(adjusted.join('、'))} 镜已换角度，保留原口播和动作。</p>`:''}
 ${shot&&onBoard?`<button class="sf-jump" type="button" data-previs="${esc(shot.index)}">预览关键镜头</button>`:''}
 </details>`;
}
function sfEvidenceNotes(d){
 const evidence=` ${d?.screen?.compared>1?`<small>同次写稿中比较了 ${d.screen.compared} 个候选，检查话题、结尾和可拍性。</small>`:''}
 ${!d?.brief&&d?.screen?.logic?.traced?`<details><summary>这条片子要说清什么</summary><p>开头　${esc(d.screen.logic.opening)}</p><p>依据　${esc(d.screen.logic.proof)}</p><p>回应　${esc(d.screen.logic.answer)}</p></details>`:''}
 ${d?.consult?`<details><summary>模型排错记录</summary><p>${esc(({verified:'新分镜通过了逐镜检查，已保留原口播。',checking:'正在按这次授权复核分镜。',unknown:'回执待核对，已保留原稿，不会重发。',rejected:'新分镜没有通过复核，原稿和已有分镜仍在。',unused:'没有发出排错请求。'})[d.consult.status]||'原稿已保留。')}</p>${d.consult.faults.map(x=>`<p>第 ${x.index} 镜　${esc(x.reason)}</p>`).join('')}</details>`:''}
 ${d?.replan?.gaps?.length?`<details><summary>查看总控检查过的方案</summary><p>已按原稿核对选材、动作和机位。${d.consult?'模型排错另有记录。':'没有追加模型调用。'}</p>${d.replan.gaps.map(x=>`<p>第 ${x.index} 镜　${esc(x.reason)}。</p>`).join('')}<p>原稿已保留。可以在下方说明哪些内容能改，无需填写镜头参数。</p></details>`:''}
 ${d?.diagnosis?`<details><summary>总控如何处理这次冲突</summary><p>${esc(d.diagnosis.basis)}</p><p>${d.diagnosis.output?'已按定稿重新排成位置示意，核对全部 '+d.diagnosis.checked.length+' 段的口播、标记和时长。原三维分镜已保留，示意图不作为实测依据。':'未找到能说明全部口播的画面，已保留原版本。'}没有新增调用。</p></details>`:
 d?.repairs?.fixed?.length?`<small>总控已在本地调整第 ${d.repairs.fixed.map(v=>v.index).join('、')} 镜。${d.phase==='previs'?'整组复核通过。':'整组画面尚未通过。'}${d.consult?'模型排错另有记录。':'未追加模型调用。'}</small>`:''}
 ${d?.observations?.length?`<details><summary>逐镜核对口播和画面</summary>${d.observations.map(x=>`<p>第 ${x.index} 镜　${esc(x.anchor)}<br>${esc([x.names.join('、'),x.framing,x.action,x.observed?'可见依据　'+x.observed:'',x.reason].filter(Boolean).join(' · '))}</p>`).join('')}</details>`:''}

 ${d?.checked?`<small>已核对本人近期 ${d.checked} 篇作品。${d.repeated?'已排除近似稿。':''}</small>`:''}`;
 return evidence.trim()?`<details class="sf-evidence"><summary>创作与校对记录</summary>${evidence}</details>`:'';
}
function sfIdeaContent(j){
 const d=j.editorial,script=j.script;
 if(!script)return '';
 const seconds=d?.seconds||j.board?.frames/(j.board?.fps||24);
 const prior=d?.rounds?.at(-1);
 const edits=prior?.diff,changed=edits?[edits.title?'标题':'',edits.idea?'创意':'',edits.changed.length?'第 '+edits.changed.join('、')+' 段':''].filter(Boolean).join('、'):'';
 return `<article class="sf15-script"><small>脚本 v${d?.revision||j.revision}　·　估时 ${esc(seconds)} 秒　·　${esc(d?.angleName||'原稿')} / ${esc(j.skill.name)}</small>
 <h3>${esc(script.title)}</h3><p class="note"><strong>创作思路</strong>　${esc(script.idea)}</p>
 ${sfDirectionPanel(j)}
 ${d?.newPart?'<p>本集新增　'+esc(d.newPart)+'</p>':''}
 <div class="sf15-lines"><strong class="sf17-label">口播脚本</strong>${script.lines.map((t,i)=>`<p class="${edits?.changed.includes(i+1)?'sf15-diff':''}">${esc(t)}</p>`).join('')}</div>
 ${changed?`<p class="sf15-note">本轮只改了${esc(changed)}。保留 v${prior.revision}。</p>`:''}
 ${sfEvidenceNotes(d)}
 ${d?.citations?.length?`<details><summary>引用依据</summary>${d.citations.map(c=>`<p>第 ${c.line} 段 · ${esc(c.basis)}　${esc(c.quote)}</p>`).join('')}</details>`:''}
 ${d?.rounds?.length?`<details><summary>查看历史脚本</summary>${d.rounds.slice().reverse().map(r=>
 `<section><strong>v${r.revision} · ${esc(r.script.title)}</strong><p>${esc(r.script.idea)}</p><p><b>口播脚本</b>　${esc(r.script.lines.join(''))}</p><small>${r.automatic?'总控改选':'当次意见'}　${esc(r.feedback)}</small></section>`).join('')}</details>`:''}</article>`;
}
function sfOpinion(j){
 return `<details class="sf15-opinion"><summary>说说修改意见</summary>
 <div class="sf15-form"><label>希望调整的范围<select id="sf-scope">${[['title','只改标题'],['idea','只改创意说明'],
 ...j.script.lines.map((s,i)=>['line:'+(i+1),'只改第 '+(i+1)+' 段 · '+s.slice(0,16)]),['all','按意见修改整稿']].map(([value,t])=>`<option value="${value}">${esc(t)}</option>`).join('')}</select></label>
 <label>修改意见<textarea maxlength="500" rows="2" placeholder="例如，开头直接说困扰，再用能看见的差别解释原因" id="sf-opinion"></textarea></label>
 <small>调用模型 1 次。只调整所选范围，保留旧稿。新稿需要重新确认。</small>
 <button type="button" data-draft="feedback" class="primary">发送修改意见</button></div></details>`;
}
function sfEditorialSteps(j,rows){
 const status=j.taskStatus,d=j.editorial;
 if(!status)return rows;
 const state=['working','review','script_done','unsupported','reconcile','study','reading','waiting'].includes(status.code);
 const first=rows.slice(0,rows.findIndex(r=>r[0]==='检查分镜与引用'));
 if(j.script&&first.length)first[first.length-1]=['数字员工原创脚本','第 '+(d?.revision||j.revision)+' 版口播已保存。','完成'];
 if(d?.diagnosis?.output&&j.study){
  first.push(['确认脚本','锁定第 '+d.approval.revision+' 版口播','完成'],
   ['排查画面冲突',d.diagnosis.basis+'保留原来的资产与分镜。','完成'],
   ['复验替代画面',d.diagnosis.checked.length+' 段均与原口播、时长和位置关系对应。未新增模型或 GPU 调用。','完成'],
   [status.label,j.study.frames/j.study.fps+' 秒 · 站内示意，仅供核对位置。','完成']);
  return first;
 }
 if(d?.interruption){
  first.push(['确认脚本','锁定第 '+d.approval.revision+' 版口播','完成'],
   ['原分镜请求',d.interruption.late?'已补收原回执，未替换预演。':d.interruption.reason,d.interruption.late?'已核对':d.interruption.receipt==='pending'?'待核对':'已保留'],
   ['站内接续','原稿未改动。没有再发模型请求或调用 GPU。','完成']);
  const result=j.study||j.board;
  if(result)first.push([status.label,result.shots.length+' 段 · '+result.frames/result.fps+' 秒 · '+status.detail,'完成']);
  return first;
 }
 const here=[status.label,status.detail+' 当前负责方 · '+status.owner,status.group==='done'?'完成':status.group==='active'?'进行中':status.group==='attention'?'待确认':'已保留'];
 if(j.assist?.reading)first.push(['保留可用成果','字幕与旁白 '+j.assist.reading.frames/24+' 秒，可试听。整组画面仍未通过。','已保留']);
 if(state)return [...first,...(d?.approval?[['确认脚本','锁定第 '+d.approval.revision+' 版口播','完成']]:[]),here];
 const split=rows.findIndex(r=>r[0]==='云端 Blender 预演');
 return [...first,['确认脚本','第 '+d.approval.revision+' 版 · '+(d.approval.by==='user'?'本人确认':'授权总控定稿'),'完成'],
  ...rows.slice(first.length,split),here,...rows.slice(split)];
}
function sfIdeaScreen(j,reload){
 const s=j.taskStatus,d=j.editorial,text=sfIdeaContent(j);
 const can=s.code==='review',canRevise=!!j.script&&(can||s.code==='unsupported'&&j.state==='draft');
 const old=!!j.board||!!d?.reuse;
 const study=!!j.study&&['study','reading'].includes(s.code);
 const retained=s.code==='unsupported'&&j.board?.version===4&&j.board?.shots?.length>0
  &&j.board.shots.every(v=>Array.isArray(v.assets)&&v.cast?.length&&v.camera&&!v.gap)&&Array.isArray(data.catalogue);
 const excerpt=!retained&&s.code==='unsupported'&&j.assist?.reading;
 const take=study?j.study:excerpt;
 const dive=excerpt?'试听已保留口播':s.next;
 const approvals=can?`<p class="note">${old?'沿用原分镜，总控在副本上复验，本次不调用模型。':'按此脚本制作分镜和预演，将调用模型 1 次。'}不启用付费渲染。</p>`:'';
 const additions=!data.readOnly&&!j.correction&&s.code==='unsupported'&&d?.approval?(j.buildAvailable?
  '<button class="primary" data-build>从已存设计继续装配 · 不调用模型</button>':sfDesignActions(j)):'';
 const audio=can&&d?.hash&&j.plan?.automaticAssets?`<label class="check"><input type="checkbox" id="sf-approve-sound" ${typeof navigator!=='undefined'&&navigator.connection?.saveData?'':'checked'}>自动配普通话旁白</label>
 <p class="note">请保持页面打开。本机配音首次约下载 62 MB。</p>`:'';
 const actions=!data.readOnly&&canRevise?`${approvals}${audio}
 <div class="sf10-answers">
 ${can?'<button type="button" class="primary" data-draft="confirm">确认这版脚本并制作</button>':''}
 <button type="button" data-draft="only">只要脚本</button></div>${sfOpinion(j)}`:'';
 const revisit=take?'<div class="sf10-answers"><button type="button" class="'+(j.correction?'':'primary')+'" data-dive="sf-previs">'+esc(dive)+'</button></div>':retained?'<button type="button" data-dive="sf-previs">对照原稿和历史预演</button>':'';
 const explain=sfBubble(`<strong>${esc(s.label)}</strong><p>${esc(sfReviewNote(j))}</p>${sfCorrectionLink(j)}${sfUseNote(j)}${revisit}${additions}${actions}`,'目标总控',j.updated);
 const meta=`<div class="sf10-progress"><span class="sf10-dot"></span><div><strong id="sf-stage">${esc(s.label)}</strong><small id="sf-since">${recent(j.updated)} · ${esc(s.owner)}</small></div>
 <button type="button" data-pane="steps">查看步骤详情</button></div>`;
 const receipts=d?.receipts?.length?d.receipts.map(c=>c.status==='pending'&&d.interruption?.late?.operation===c.operation&&d.interruption.late.at===c.at?
  d.interruption.late:c):j.receipt?[j.receipt]:[];
 const summary=section('本次记录',`<p class="pad">${esc(s.label)}</p><p class="note">${esc(s.detail)}</p>
 <p class="note pad">${esc(j.plan?.platform)} · ${esc(j.plan?.audience)}</p>
 <h3 class="pad">模型回执</h3>${receipts.length?receipts.map(c=>`<p class="note pad">${esc(({write_script:'写稿',revise_script:'修订',rewrite_and_direct:'换稿与分镜',direct_approved_script:'分镜',diagnose_board:'模型排错'})[c.phase]||'原稿')} · ${c.status==='pending'?'结果待核对':(c.input||0)+' 输入 / '+(c.output||0)+' 输出 tokens'}</p><code class="digest">${esc(c.request||c.client||c.operation||'')}</code>`).join(''):'<p class="note">尚无完整回执</p>'}
 ${old?'<p class="note pad">已保留历史分镜和版本。确认脚本不会重写口播。</p>':''}`);
 const chat=meta+`<div class="sf10-discuss"><div id="sf-thread" tabindex="0">${sfHistoryText(j,j.source)}
 ${text?sfBubble(text,'短视频脚本数字员工',j.updated):''}${explain}${sfAttempts(j)}${sfTalkEnd(j,`${take?'<button type="button" data-dive="sf-previs">'+esc(dive)+'</button>':''}${text?'<button type="button" id="sf-copy-script">下载脚本</button>':''}
 ${!data.readOnly&&['writing','draft'].includes(j.state)&&s.code!=='script_done'?'<button id="cancel">停止任务</button>':''}
`,j.employee.name+' · '+j.model.model)}</div>`;
 app.innerHTML=sfTaskLayout(j,chat,`<div class="grid"><div class="stack">${take?sfPrevis({...j,board:take},[]):''}${text?section('脚本原文',text):''}${retained?sfPrevis(j,data.catalogue):''}${sfStepPane(j)}</div><div class="stack">${summary}</div></div>`,study?'交付物与分镜':excerpt?'口播试听与脚本':retained?'脚本与历史预演':'脚本与回执');
 sfBindTask(j);sfBindIdea(j);
 if(take&&$('sf-canvas')){
  disposePrevis=sfMount(take,app,null,[],sfMediaSession(j));if(study)sfStartSound(j);
 }else if(retained&&$('sf-canvas'))disposePrevis=sfMount(j.board,app,null,data.catalogue,sfMediaSession(j));
 if(additions)bindProduction(j);
 if($('cancel'))$('cancel').onclick=()=>{if(confirm('停止本次任务？已发生的模型调用无法撤回。'))post('jobs/'+j.id+'/cancel',{})};
 if($('sf-copy-script'))$('sf-copy-script').onclick=()=>{
  const body=['视频标题',j.script.title,'','创作思路',j.script.idea,'','口播脚本',...j.script.lines].join('\n'),a=document.createElement('a');
  const url=URL.createObjectURL(new Blob([body],{type:'text/plain;charset=utf-8'}));
  a.href=url;a.download='原创脚本-'+j.id.slice(0,8)+'-v'+(d?.revision||j.revision)+'.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);
 };
 const opinion=app.querySelector?.('.sf15-opinion');
 if(opinion)opinion.ontoggle=()=>{if(opinion.open)opinion.scrollIntoView({block:'nearest'})};
 if((s.canRebuild||s.canResume)&&sfLocalRuns.has(j.id)&&$('sf-followup-note')&&!busy){
  $('sf-followup-note').hidden=false;
  $('sf-followup-note').textContent='复核还未完成。可继续发消息或刷新检查进度。';
 }
 if((s.canResume||s.canRebuild&&j.state==='draft')&&!data.readOnly&&!j.discussionUnavailable&&!busy&&!sfLocalRuns.has(j.id)){
  sfLocalRuns.add(j.id);
  return post('jobs/'+j.id+'/script',{action:s.canResume?'resume_saved':'continue_local',nonce:crypto.randomUUID(),revision:j.revision,
   hash:d.hash,budget:0},'总控正在核对定稿和分镜…');
 }
 if(reload)timer=setTimeout(()=>detail(j.id),6500);
}
function sfBindIdea(j){
 app.querySelectorAll('[data-draft]').forEach(b=>b.onclick=()=>{
  if(busy||data.readOnly)return;
  const action=b.dataset.draft,feedback=action==='feedback';
  const note=feedback?$('sf-opinion').value.trim():'';
  if(feedback&&!note)return warn('先写下希望调整的内容。');
  const nonce=crypto.randomUUID();
  // A rejected confirmation may have left this job's one-shot local choice behind.
  try{
   if(JSON.parse(sessionStorage.getItem(localVoiceKey)||'null')?.id===j.id)sessionStorage.removeItem(localVoiceKey);
  }catch{}
  if(action==='confirm'&&$('sf-approve-sound')?.checked&&j.editorial?.hash)
   sfRememberSound(j.id,j.editorial.hash);
  const budget=feedback||action==='confirm'&&!j.board&&!j.editorial?.reuse?1:0;
  post('jobs/'+j.id+'/script',{action,confirmed:true,nonce,revision:j.revision,hash:j.editorial?.hash,digest:j.digest,budget,
   ...(feedback?{field:$('sf-scope').value,note}:{})},'正在处理…');
 });
}
