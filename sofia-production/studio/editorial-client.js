// Only an explicit action grants paid work or a revision. A legacy job
// with a locked approval can complete its missing local step at zero cost.
let sfDelegate=false,sfAutoSound=false;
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
 const name=sfNarrative(choice.storyForm)?.name||(choice.free?'自由叙事':plan.manual?skill.name:'总控选择结构');
 return `<strong>${esc(angle?.name||(choice.angle==='custom'?'自由切入':'总控选择角度'))} · ${esc(name)}</strong>
 <p>${esc(choice.platform)} · ${esc(choice.audience)}</p>
 <p class="note"><b>总控判断</b>　${esc(sfDecisionNote(plan.decision)||'结合你提供的素材和要求原创。')} ${choice.sequel?'沿用系列风格，保留本集新意。':''}</p>
 <p class="note">先交标题、创意和完整口播。${scriptOnly?'交稿即结束。':'定稿后再拆分镜、匹配 81 件原库和个人资产、校验动作。'}</p>`;
}
function sfDraftActions(plan){
 return `<div class="sf15-choice">
 <label class="check"><input id="sf-only" type="checkbox" ${scriptOnly?'checked':''}>只要脚本</label>
 ${!scriptOnly?`<label class="check"><input id="sf-delegate" type="checkbox" ${sfDelegate?'checked':''}>本次由总控定稿并继续制作</label>`:''}
 ${sfDelegate&&!scriptOnly?`<label class="check"><input id="sf-local-sound" type="checkbox" ${sfAutoSound?'checked':''}>分镜通过后，在本机自动合成普通话有声预演</label><p class="note">请保持当前页面打开。首次下载约 62 MB 配音组件，不上传文稿。建议使用新版 Chrome 或 Edge。</p>`:''}
 <p class="note">使用私站已绑定的模型。提交本次材料、渠道、人群和本人近期作品摘要，用于创作和避免重复。${sfDelegate&&!scriptOnly?'最多 2 次计费调用。第一次写稿，第二次做分镜。首稿无法拍摄时，允许第二次同时换稿和编排画面。总控仅代审本条，保留旧稿。':'本次仅调用 1 次写稿。你确认后才做分镜，保留你定稿的每一句。'}不会自动启用付费渲染或对外发布。</p>
 </div>`;
}
function sfBindChoices(reset){
 app.querySelectorAll('[data-angle]').forEach(b=>b.onclick=()=>{choice.angle=b.dataset.angle;reset()});
 if($('sf-sequel'))$('sf-sequel').onchange=e=>{choice.sequel=e.target.checked;reset()};
 if($('sf-only'))$('sf-only').onchange=e=>{scriptOnly=e.target.checked;sfDelegate=false;author()};
 if($('sf-delegate'))$('sf-delegate').onchange=e=>{
  sfDelegate=e.target.checked;
  sfAutoSound=sfDelegate&&!(typeof navigator!=='undefined'&&navigator.connection?.saveData);
  author();
 };
 if($('sf-local-sound'))$('sf-local-sound').onchange=e=>{sfAutoSound=e.target.checked};
}
function sfEvidenceNotes(d){
 return ` ${d?.screen?.compared>1?`<small>同次写稿中比较了 ${d.screen.compared} 个候选，检查话题、结尾和可拍性。</small>`:''}
 ${d?.screen?.logic?.traced?`<details><summary>这条片子要说清什么</summary><p>开头　${esc(d.screen.logic.opening)}</p><p>依据　${esc(d.screen.logic.proof)}</p><p>回应　${esc(d.screen.logic.answer)}</p></details>`:''}
 ${d?.replan?.gaps?.length?`<details><summary>查看总控检查过的方案</summary><p>已按原稿核对选材、动作和机位。没有追加模型调用。</p>${d.replan.gaps.map(x=>`<p>第 ${x.index} 镜　${esc(x.reason)}。</p>`).join('')}<p>原稿已保留。可以在下方说明哪些内容能改，无需填写镜头参数。</p></details>`:''}
 ${d?.repairs?.fixed?.length?`<small>总控已在本地修复第 ${d.repairs.fixed.map(v=>v.index).join('、')} 镜并复核，未追加模型调用。</small>`:''}
 ${d?.observations?.length?`<details><summary>逐镜核对口播和画面</summary>${d.observations.map(x=>`<p>第 ${x.index} 镜　${esc(x.anchor)}<br>${esc([x.names.join('、'),x.framing,x.action,x.observed?'可见依据　'+x.observed:'',x.reason].filter(Boolean).join(' · '))}</p>`).join('')}</details>`:''}
`;
}
function sfIdeaContent(j){
 const d=j.editorial,script=j.script;
 if(!script)return '';
 const seconds=d?.seconds||j.board?.frames/(j.board?.fps||24);
 const prior=d?.rounds?.at(-1);
 const edits=prior?.diff,changed=edits?[edits.title?'标题':'',edits.idea?'创意':'',edits.changed.length?'第 '+edits.changed.join('、')+' 段':''].filter(Boolean).join('、'):'';
 return `<article class="sf15-script"><small>脚本 v${d?.revision||j.revision}　·　估时 ${esc(seconds)} 秒　·　${esc(d?.angleName||'原稿')} / ${esc(j.skill.name)}</small>
 <h3>${esc(script.title)}</h3><p class="note"><strong>创作思路</strong>　${esc(script.idea)}</p>
 ${d?.newPart?'<p>本集新增　'+esc(d.newPart)+'</p>':''}
 <div class="sf15-lines"><strong class="sf17-label">口播脚本</strong>${script.lines.map((t,i)=>`<p class="${edits?.changed.includes(i+1)?'sf15-diff':''}">${esc(t)}</p>`).join('')}</div>
 ${changed?`<p class="sf15-note">本轮只改了${esc(changed)}。保留 v${prior.revision}。</p>`:''}
 ${sfEvidenceNotes(d)}
 ${d?.checked?`<small>已核对本人近期 ${d.checked} 篇作品。${d.repeated?'已排除近似稿。':''}</small>`:''}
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
 if(d?.interruption){
  first.push(['确认脚本','锁定第 '+d.approval.revision+' 版口播','完成'],
   ['原分镜请求',d.interruption.late?'已补收原回执，未替换预演。':d.interruption.reason,d.interruption.late?'已核对':d.interruption.receipt==='pending'?'待核对':'已保留'],
   ['站内接续','原稿未改动。没有再发模型请求或调用 GPU。','完成']);
  const result=j.study||j.board;
  if(result)first.push([status.label,result.shots.length+' 段 · '+result.frames/result.fps+' 秒 · '+status.detail,'完成']);
  return first;
 }
 const here=[status.label,status.detail+' 当前负责方 · '+status.owner,status.group==='done'?'完成':status.group==='active'?'进行中':status.group==='attention'?'待确认':'已保留'];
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
 const approvals=can?`<p class="note">${old?'沿用原分镜，总控在副本上复验，本次不调用模型。':'按这版口播生成分镜，调用模型 1 次。用原库和可验证的自建资产，在站内预演。'}不启用付费渲染。</p>`:'';
 const additions=!data.readOnly&&s.code==='unsupported'&&d?.approval?(j.buildAvailable?
  '<button class="primary" data-build>从已存设计继续装配 · 不调用模型</button>':sfDesignActions(j)):'';
 const audio=can&&d?.hash&&j.plan?.automaticAssets?`<label class="check"><input type="checkbox" id="sf-approve-sound" ${typeof navigator!=='undefined'&&navigator.connection?.saveData?'':'checked'}>分镜通过后，在本机自动合成普通话有声预演</label>
 <p class="note">请保持本页打开。首次约下载 62 MB，配音在设备上完成。</p>`:'';
 const actions=!data.readOnly&&canRevise?`${approvals}${audio}
 <div class="sf10-answers">
 ${can?'<button type="button" class="primary" data-draft="confirm">确认这版脚本并制作</button>':''}
 <button type="button" data-draft="only">只要脚本</button></div>${sfOpinion(j)}`:'';
 const revisit=study?'<div class="sf10-answers"><button type="button" class="primary" data-dive="sf-previs">'+esc(s.next)+'</button></div>':retained?'<button type="button" data-dive="sf-previs">对照原稿和历史预演</button>':'';
 const explain=sfBubble(`<strong>${esc(s.label)}</strong><p>${esc(sfReviewNote(j))}</p>${revisit}${additions}${actions}`,'目标总控',j.updated);
 const meta=`<div class="sf10-progress"><span class="sf10-dot"></span><div><strong id="sf-stage">${esc(s.label)}</strong><small id="sf-since">${recent(j.updated)} · ${esc(s.owner)}</small></div>
 <button type="button" data-pane="steps">查看步骤详情</button></div>`;
 const receipts=d?.receipts?.length?d.receipts.map(c=>c.status==='pending'&&d.interruption?.late?.operation===c.operation&&d.interruption.late.at===c.at?
  d.interruption.late:c):j.receipt?[j.receipt]:[];
 const summary=section('本次记录',`<p class="pad">${esc(s.label)}</p><p class="note">${esc(s.detail)}</p>
 <p class="note pad">${esc(j.plan?.platform)} · ${esc(j.plan?.audience)}</p>
 <h3 class="pad">模型回执</h3>${receipts.length?receipts.map(c=>`<p class="note pad">${esc(({write_script:'写稿',revise_script:'修订',rewrite_and_direct:'换稿与分镜',direct_approved_script:'分镜'})[c.phase]||'原稿')} · ${c.status==='pending'?'结果待核对':(c.input||0)+' 输入 / '+(c.output||0)+' 输出 tokens'}</p><code class="digest">${esc(c.request||c.client||c.operation||'')}</code>`).join(''):'<p class="note">尚无完整回执</p>'}
 ${old?'<p class="note pad">已保留历史分镜和版本。确认脚本不会重写口播。</p>':''}`);
 const chat=meta+`<div class="sf10-discuss"><div id="sf-thread" tabindex="0">${sfHistoryText(j,j.source)}
 ${text?sfBubble(text,'短视频脚本数字员工',j.updated):''}${explain}${sfAttempts(j)}${sfTalkEnd(j,`${study?'<button type="button" data-dive="sf-previs">'+esc(s.next)+'</button>':''}${text?'<button type="button" id="sf-copy-script">下载脚本</button>':''}
 ${!data.readOnly&&['writing','draft'].includes(j.state)&&s.code!=='script_done'?'<button id="cancel">停止任务</button>':''}
`,j.employee.name+' · '+j.model.model)}</div>`;
 app.innerHTML=sfTaskLayout(j,chat,`<div class="grid"><div class="stack">${study?sfPrevis({...j,board:j.study},[]):''}${text?section('脚本原文',text):''}${retained?sfPrevis(j,data.catalogue):''}${sfStepPane(j)}</div><div class="stack">${summary}</div></div>`,study?'交付物与分镜':retained?'脚本与历史预演':'脚本与回执');
 sfBindTask(j);sfBindIdea(j);
 if(study&&$('sf-canvas')){
  disposePrevis=sfMount(j.study,app);sfStartSound(j);
 }else if(retained&&$('sf-canvas'))disposePrevis=sfMount(j.board,app,null,data.catalogue);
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
  if(action==='confirm'&&$('sf-approve-sound')?.checked&&j.editorial?.hash)
   sfRememberSound(j.id,j.editorial.hash);
  const budget=feedback||action==='confirm'&&!j.board&&!j.editorial?.reuse?1:0;
  post('jobs/'+j.id+'/script',{action,confirmed:true,nonce,revision:j.revision,hash:j.editorial?.hash,digest:j.digest,budget,
   ...(feedback?{field:$('sf-scope').value,note}:{})},'正在处理…');
 });
}
