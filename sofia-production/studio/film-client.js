import {sfTurnShot,sfFormula,sfPlan,SF_SERIES,SF_ANGLES,SF_STORY_FORMS,sfNarrative,SF_PREFERENCES,sfPreference,sfBriefDuration,SF_LENGTH_HINT,sfProductNotice,sfReviewNote} from './studio-skills.js';
import {sfMount,sfPrevis,sfCastingPlan,sfPageOptions,sfSourceCard,sfShotCard,sfEditShot,sfReadEdit,sfPanelVoice} from './studio-panels.js';
import {PICS} from './sofia-assets.js';
const $=id=>document.getElementById(id),app=$('screen'),qs=new URLSearchParams(location.search);
const esc=v=>String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const route='/api/sofia/studio/', states={writing:'员工写稿中',queued:'等待接单',rendering:'制作中',draft:'分镜待确认',ready:'已回传',failed:'未完成',cancelled:'已取消'};
const recent=t=>new Date(t).toLocaleString('zh-CN',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
const elapsed=s=>(s>=3600?Math.floor(s/3600)+' 小时 ':'')+Math.floor((s%3600)/60)+' 分 '+s%60+' 秒';
const tag=(s,c='')=>`<span class="chip ${c}">${esc(s)}</span>`;
const jobs=()=>{const list=data.jobs||[],children=new Set(list.map(j=>j.briefId));return list.filter(j=>!j.intake||!children.has(j.id))};
const jobPath=j=>'/sofia-film?'+(j.intake?'brief':'job')+'='+encodeURIComponent(j.id);
const filmStatus=j=>j.taskStatus?.label||(j.awaitingDevice?'等待设备配对':j.intake&&j.state==='draft'?'待确认写稿':j.accepted?'已验收':j.kind==='read'&&j.state==='rendering'?'正在读取':j.state==='ready'&&j.stage?(j.stage==='preview'?'动作预演待审':'正式片待验收'):states[j.state]);
const state=j=>tag(filmStatus(j),j.state==='ready'?'ok':j.state==='failed'?'off':'');
const selected=(group,what)=>group.find(t=>t.id===what)||group[0];
const opts=(group,id)=>group.map(s=>`<option value="${esc(s.id)}" ${s.id===id?'selected':''}>${esc(s.title||s.name||s.model)}</option>`).join('');
// A page can request one local export upon delegation or explicit approval.
// A job id is never authorization. The current visitor must still own it.
const localVoiceKey='sofia:local-voice-once';
function sfRememberSound(id,hash=null){
 if(!id||!hash&&(!sfDelegate||!sfAutoSound||scriptOnly))return;
 const by=hash?'user':'delegated';
 try{sessionStorage.setItem(localVoiceKey,JSON.stringify({id,by,hash,until:Date.now()+1800000}))}catch{}
}
function sfStartSound(j){
 if(!j.id||j.state==='writing')return;
 try{
  const saved=JSON.parse(sessionStorage.getItem(localVoiceKey)||'null');
  if(!saved||saved.id!==j.id)return;
  sessionStorage.removeItem(localVoiceKey);
  if(!['delegated','user'].includes(saved.by)||!Number.isFinite(saved.until)||saved.until<Date.now()||data.readOnly||j.state!=='draft'||
     !(j.plan?.canFilm&&j.editorial?.phase==='previs'||j.study?.type==='study'&&j.editorial?.phase==='study')||
     j.editorial?.approval?.by!==saved.by||
     saved.by==='user'&&(!saved.hash||saved.hash!==j.editorial.hash)||
     j.editorial.approval.hash!==j.editorial.hash||j.accepted||j.pair)return;
  if(j.study){
   sfSwitchPane('work');app.querySelector('[data-produce]')?.click();
  }else app.querySelector('[data-dub]')?.click();
 }catch{}
}
// This is a separate, local operation on a just-verified master. No
// credentials, pair codes, media, text or instructions go in the ticket.
const returnVoiceKey='sofia:approved-return-voice:';
function sfMasterCheck(j){
 const d=j.editorial;
 return !data.readOnly&&!j.accepted&&!j.commission&&j.kind==='film'&&j.board?.version===4&&
  j.plan?.canFilm&&d?.phase==='previs'&&d?.hash&&['delegated','user'].includes(d.approval?.by)&&
  d.approval.hash===d.hash&&/^[a-f0-9]{64}$/.test(j.digest)&&Number.isInteger(j.revision);
}
function sfMasterChoice(j,id){
 if(!sfMasterCheck(j))return '';
 const enabled=!(typeof navigator!=='undefined'&&navigator.connection?.saveData);
 return `<label class="check"><input type="checkbox" id="${id}" ${enabled?'checked':''}>正式片回传后自动配普通话旁白</label>
 <p class="note">在本机配音，首次下载约 62 MB。原片会单独保留。</p>`;
}
function sfExpectMaster(j,selection,binding){
 try{
  const key=returnVoiceKey+j.id;
  sessionStorage.removeItem(key);
  if(!selection||!sfMasterCheck(j))return;
  const {attempt,pairedAt}=binding;
  const station=typeof attempt==='string'&&!!attempt,paired=Number.isSafeInteger(pairedAt)&&pairedAt>0;
  if(station===paired)return;
  const record={attempt,pairedAt,revision:j.revision,digest:j.digest,hash:j.editorial.hash,until:Date.now()+60*60*1000};
  sessionStorage.setItem(key,JSON.stringify(record));
 }catch{}
}
function sfMasterSound(j){
 if(!j?.id)return;
 try{
  const key=returnVoiceKey+j.id;
  const saved=JSON.parse(sessionStorage.getItem(key)||'null');
  if(!saved)return;
  const valid=sfMasterCheck(j)&&Number.isSafeInteger(saved.until)&&saved.until>=Date.now()&&
   j.revision===saved.revision&&j.digest===saved.digest&&j.editorial.hash===saved.hash;
  if(valid&&['queued','rendering'].includes(j.state))return;
  sessionStorage.removeItem(key);
  const r=j.result;
  if(!valid||j.state!=='ready'||j.stage!=='master'||!r?.verified||r.stage!=='master'||
    r.digest!==j.digest||r.revision!==j.revision||!/^[a-f0-9]{64}$/.test(r.sha256)||
    typeof r.attempt!=='string'||!r.attempt)return;
  if(j.pair){
   if(saved.attempt||!Number.isSafeInteger(saved.pairedAt)||saved.pairedAt!==j.pair.created||
      j.pair.masterId!==r.attempt||!j.pair.released)return;
  }else if(saved.pairedAt||!saved.attempt||saved.attempt!==r.attempt||saved.attempt!==j.production?.attempt)return;
  app.querySelector('[data-dub]')?.click();
 }catch{}
}
const go=j=>{sfRememberSound(j.id);location.assign('/sofia-film?job='+encodeURIComponent(j.id))};

const warn=s=>{const el=$('alert');el.hidden=!s;el.textContent=s;el.scrollIntoView({block:'nearest'})};
let data,busy=false,source,skill,model,nonce=crypto.randomUUID(),timer;
async function api(path,body){
 const r=await fetch(route+path,{method:body?'POST':'GET',mode:'same-origin',redirect:'error',credentials:'same-origin',cache:'no-store',headers:{'x-workspace-id':'sofia',...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
 const d=await r.json().catch(()=>({}));
 if(!r.ok)throw Object.assign(Error(d.error||'请在本人登录的私站查看，稍后再试。'),{status:r.status});
 return d;
}
function sfTaskName(j){
 return j.taskTitle||j.source?.title||j.title||'视频任务';
}
function nav(id,title,filmTitle=''){
 const area=id==='works'?'works':id==='read'?'inspiration/discover':'overview';
 document.querySelectorAll('[data-rail]').forEach(a=>a.classList.toggle('active',a.dataset.rail===area));
 if($('recents'))$('recents').innerHTML=jobs().slice(0,4).map(j=>`<a href="${jobPath(j)}" title="${esc([sfTaskName(j),j.title!==sfTaskName(j)&&j.title].filter(Boolean).join(' · '))}">${esc(j.title||sfTaskName(j))}</a>`).join('')||'<a href="/#inspiration/discover">从灵感库开始 →</a>';
 $(id).className='on';$('head').textContent=title;document.title=title+' · 索菲亚';
 const sub=$('sf-film-title');
 if(sub){
  sub.hidden=!filmTitle||filmTitle===title;
  sub.textContent=sub.hidden?'':'视频标题　'+filmTitle;
 }
}
function station(k){
 const m=data.nodes[k];
 if(k==='film'&&m?.pairable&&!m.online)return tag('云 GPU · '+esc(m.phase||'按任务配对'),'off');
 return tag((k==='film'?'云 GPU':'浏览器')+(data.readOnly?' · 空间只读':m?.online?' · 在线':' · 等待连接'),m?.online&&!data.readOnly?'ok':'off');
}
function section(title,body,extra=''){return `<div class="box"><div class="flex between wrap"><h2>${title}</h2>${extra}</div>${body}</div>`}
function historyCard(limit=36){
 const list=jobs().slice(0,limit);
 const sample=data.example;
 const releases=[...data.editions||[],...(data.released?[{...data.released,path:'/sofia-run'}]:[])];
 const delivered=limit!==36?'':releases.filter(x=>/^\/sofia-run(?:-[a-z0-9-]{1,32})?$/.test(x.path)).map(x=>
  '<a class="job" href="'+esc(x.path)+'"><div><strong>'+esc(x.title)+'</strong><small>原委托独立试跑 · 普通话旁白 · 可查分镜与模型回执</small></div><span>查看制作</span></a>').join('');
 const reference=data.storyExample&&limit===36?'<a class="job" href="/sofia-story-example"><div><strong>画面怎样对应口播</strong><small>独立示意样片 · 可下载视频和逐镜稿</small></div><span>看样片 →</span></a>':'';
 if(sample&&limit===36)list.unshift({...sample,skillName:'独立联调 · 云机 Qwen3-8B'});
 return section('制作记录',delivered+reference+(list.length?list.map(j=>`<a class="job" href="${jobPath(j)}"><div><strong>${esc(j.title)}</strong><small>${esc(j.skillName||(j.intake?'视频委托':'浏览器取材'))} · ${recent(j.created)}</small></div>${state(j)}</a>`).join(''):'<p class="muted pad">还没有制作记录。</p>'),limit<36?'<a href="/sofia-film?view=works">全部 →</a>':'');
}
let choice,checked,allowGap=false,scriptOnly=false,checking=false,failedPlan='',disposePrevis,composing=false;
function resetChoice(formula='auto'){
 sfDelegate=false;sfAutoSound=false;sfConsultOnce=false;sfConsultRounds=1;
 choice={formula,angle:SF_ANGLES.find(a=>a.id===qs.get('angle'))?.id||'auto',free:false,sequel:false,automaticAssets:source?.platform==='brief'||qs.get('mode')!=='preset',series:'auto',platform:'',goal:'',audience:'',url:source?.url||'',lookup:false};
 checked=null;failedPlan='';allowGap=false;scriptOnly=false;nonce=crypto.randomUUID();
}
const taskPlan=()=>({source:source.id,revision:source.revision,...choice,...(sfChosenDuration()?{timingVersion:1,duration:sfChosenDuration()}:{}),goal:choice.goal.trim(),url:choice.url.trim(),audience:choice.audience.trim()});
function field(k,label,n,placeholder){
 return `<label class="pad">${label}<input id="${k}" maxlength="${n}" placeholder="${esc(placeholder)}" value="${esc(choice[k])}"></label>`
}
function assetLinks(ids){
 return (ids||[]).map(id=>`<a href="/#ai-config/assets?model=${encodeURIComponent(id)}">${esc((data.catalogue||data.inventory)?.find(r=>r.id===id)?.name||id)}</a>`).join(' · ');
}
function scopeNote(plan){
 const info=plan.research,ev=plan.evidence,check=plan.check,waiting=['queued','rendering'].includes(check?.state);
 const needs=plan.browser.mode!=='reuse'||info?.unresolved;
 const local=info?.need.local;
 const consent=`<label class="check"><input type="checkbox" id="gap" ${allowGap?'checked':''} ${waiting&&!info?'disabled':''}>保留缺口，只写不含未核实事实的通用草案</label>`;
 if(local)return `<p class="note">本次仅查本空间的资料。${needs?'没有找到可引用的依据。':'无须访问网页。'}</p>${needs?consent:''}`;
 return `<h3 class="pad">网页取材</h3><p class="note">${esc(plan.browser.reason)}</p>
 <label class="check"><input id="lookup" type="checkbox" ${choice.lookup?'checked':''}>需要核对公开原文</label>
 ${needs?`${sfPageOptions(info)}${field('url','公开详情页',480,info?.url||'索菲亚官网产品、抖音视频或小红书笔记')}
 ${info?.url&&!choice.url?`<p class="note">总控建议　<a class="readurl" href="${esc(info.url)}" target="_blank" rel="noreferrer">${esc(info.url)}</a></p>`:''}
 ${info?.unusable?`<p class="warn pad">${esc(info.unusable)} 请改查其他来源，或保留缺口。</p>`:''}
 <p class="note pad">待核对　${esc(plan.browser.question)}</p>
 ${ev?`<p class="note">P1 · ${esc(ev.platform)}　${recent(ev.readAt)}　<a href="${esc(ev.url)}" rel="noreferrer" target="_blank">查看来源 ↗</a></p><details class="pad"><summary>核对回传的文字</summary><p>${esc(ev.text)}</p></details>`:`
 ${check?`<p class="note"><a href="/sofia-film?job=${esc(check.id)}">查看取材记录</a> · ${esc(check.error||states[check.state])}</p>`:''}
 <div class="flex wrap pad">${station('read')}<button id="verify" ${!(choice.url||info?.url)||waiting||checking||data.readOnly||choice.automaticAssets&&!checked||!data.nodes.read?.online?'disabled':''}>${waiting?'正在核对':check?'授权重试此页':'授权总控核对此页'}</button></div>
 ${consent}`}`:''}`;
}
function author(){
 clearTimeout(timer);nav('create',source?.title||'视频创作任务');
 if(!source){app.innerHTML=section('选择素材','<p class="pad">请先在<a href="/#inspiration/discover">灵感库</a>加入一条可用素材。</p>');return}
 const dynamic=choice.automaticAssets,brief=source.platform==='brief';
 const plan=checked||sfPlan(source,{...choice,goal:choice.goal.trim(),url:choice.url.trim()});
 const failed=failedPlan===JSON.stringify(taskPlan());
 if(dynamic&&!checked){plan.scene=null;plan.gap='';plan.canFilm=true;}
 skill=sfFormula(plan.formula);
 const modelOk=!!model&&!!data.employee&&!data.readOnly;
 const needs=!!plan.research?.unresolved||plan.browser.mode!=='reuse'&&!plan.evidence;
 const waiting=plan.browser.mode!=='reuse'&&['queued','rendering'].includes(plan.check?.state);
 const image=/^demo-(\d+)$/.exec(source.id)?.[1],example=source.id.startsWith('studio-');
 const visual=example?'/api/sofia/studio/media/v4r1/proofs/'+source.id.slice(7)+'-1.jpg':PICS[image];
 const material=section(brief?'本次委托':'灵感素材',`<select id="source" aria-label="选择灵感素材">${opts(data.sources,source.id)}</select>
  <div class="flex pad">${visual?`<img class="cover" alt="" src="${esc(visual)}">`:''}<div><p>${esc(source.excerpt)}</p><small>${esc(source.rights)}</small></div></div>
  <details class="pad"><summary>本次发给模型的参考内容</summary><p class="note">${esc([source.title,source.excerpt,source.angle].join(' · '))}</p></details>
  ${brief&&source.uploads?.length?`<details class="pad"><summary>委托附件 · ${source.uploads.length} 份</summary>${source.uploads.map(f=>`<p class="note pad"><a href="${route}media/brief/${encodeURIComponent(source.id.slice(6))}/${encodeURIComponent(f.id)}">${esc(f.name)}</a> · ${f.readable?f.clipped?'仅检索前 32000 字':'已提取供核对':'仅保存原件，未用于写稿'}</p>`).join('')}</details>`:''}
  ${choice.goal?'<p class="note pad">拍摄重点 · '+esc(choice.goal)+'</p>':''}`,tag(brief?'来自任务':example?'内部选题':source.favorite?'我的收藏':'灵感库'));
 const story=dynamic&&sfNarrative(choice.storyForm);
 const selectedStructure=story?.id||(dynamic&&choice.free?'custom':choice.formula);
 const methods=section('短视频脚本',`${dynamic?sfIdeaChoices():''}<div class="options">
  ${[{id:'auto',name:'自动推荐'},...(dynamic?SF_STORY_FORMS:[]),...data.skills,...(dynamic?[{id:'custom',name:'自由叙事'}]:[])].map(s=>`<button data-s="${s.id}" class="${selectedStructure===s.id?'active':''}" aria-pressed="${selectedStructure===s.id}">${esc(s.name)}</button>`).join('')}</div>
  ${story?`<div class="pad sf17-method"><strong>${esc(story.name)} · ${esc(story.summary)}</strong><p>${esc(story.instructions)}</p><p class="note">${esc(story.contra)}　参考　${esc(story.origin.label)}</p></div>`:dynamic&&!plan.manual?'<p class="note pad">'+(choice.free?'按你的要求自由编排，不套用既有公式。':'总控会按创作需要挑选结构，也可以不套用公式。')+'</p>':`<h3 class="pad">${plan.manual?'已选':'推荐'} · ${esc(skill.name)}</h3><p class="muted">${esc(plan.reason)}</p>
  <ol class="steps pad">${skill.steps.map((p,i)=>`<li><span>${i+1}</span>${esc(p)}</li>`).join('')}</ol>
  <p class="note pad">${esc(skill.instructions)}</p>
  <p class="note pad">来源　${esc(skill.origin.label)}。${esc(skill.origin.evidence)}。</p><p class="note">${esc(skill.contra)}</p>`}`,tag('脚本公式 · v'+skill.version));
 const scene=plan.scene,cover=scene?.rebuilt?'仅供内部示意':'已验证场景';
 const recommendation=section('总控计划',`${brief?'':`<label class="pad">选材方式<select id="casting"><option value="auto" ${dynamic?'selected':''}>逐镜匹配三维资产</option><option value="preset" ${!dynamic?'selected':''}>沿用旧版预设场景</option></select></label>`}
  <label class="pad">产品系列<select id="series"><option value="auto">${plan.selection?.series&&choice.series==='auto'?esc(plan.selection.series)+' · 按委托匹配':'按委托自动选择'}</option>${opts(SF_SERIES.map(s=>({id:s.series,name:dynamic?s.series:s.name})),choice.series)}</select></label>
  ${dynamic?sfCastingPlan(checked,choice,failed):`<p class="pad">${esc(scene?.name||'缺匹配资产')}</p>`}
  ${scene?`<p class="note">${esc(scene.fix)}</p>`:''}
  ${scene?.rebuilt?`<p class="note pad">${assetLinks(scene.assets)}</p><p class="note">模型按参考图重建，尺寸以实物为准。</p>`:''}
  ${plan.gap?`<p class="warn pad">${esc(plan.gap)}</p>`:''}
  ${dynamic?'':`<label class="check"><input type="checkbox" id="script-only" ${scriptOnly||!plan.canFilm?'checked':''} ${!plan.canFilm?'disabled':''}>仅写脚本与建议分镜</label>`}
  <div class="line"></div>${dynamic&&!checked?'':scopeNote(plan)}`,tag(dynamic?'自动选材':plan.canFilm?cover:'仅分镜'));
 const modelField=model?`<label class="sf-order-model">创作模型<select id="model">${opts(data.models,model.id)}</select></label>`:'<p class="warn pad">请先<a href="/sofia-openai">绑定个人凭据</a>并测试对话模型。</p>';
 const enabled=modelOk&&!checking&&!plan.selection?.problem&&(!dynamic||checked)&&(!waiting||dynamic&&allowGap)&&(!needs||allowGap);
 const submit=dynamic?`<section class="box sf-order" aria-label="制作设置">
  <div class="sf-order-heading"><h2>制作设置</h2>${modelField}</div>
  ${!data.employee?'<p class="warn pad">短视频脚本员工未启用</p>':data.readOnly?'<p class="warn pad">当前空间只读。</p>':''}
  ${sfPlanMatch(plan)}
  ${sfDraftActions(plan)}
  <div class="sf-order-end"><div id="sf-saving" role="status"></div>
  <button id="submit" type="button" class="primary" ${enabled?'':'disabled'}>${sfSubmitTitle()}</button></div></section>`:
  section('交给数字员工',`<div class="pad"><strong>${esc(data.employee?.name||'短视频脚本员工未启用')}</strong></div>
  ${modelField}
  ${!scriptOnly&&plan.canFilm?`<div class="flex wrap pad">${station('film')}</div><p class="note">先审分镜，再单独确认预演和费用。GPU 未就绪时可以保留分镜。</p>`:''}
  <p class="note pad">旧版预设会调用模型一次，同步生成脚本和分镜，按预设的镜头表创作。</p>
  <div id="sf-saving" role="status"></div>
  <button id="submit" class="primary large pad" ${enabled?'':'disabled'}>使用旧版预设写稿并生成分镜</button>`);
 app.innerHTML=sfTaskAuthor({plan,material,methods,recommendation,submit,needs,waiting,modelOk});
 sfBindAuthor();
 const reset=()=>{checked=null;failedPlan='';allowGap=false;author()};
 if(dynamic)sfBindChoices(reset);
 if($('casting'))$('casting').onchange=e=>{choice.automaticAssets=e.target.value==='auto';choice.free=false;delete choice.storyForm;scriptOnly=false;sfDelegate=false;sfAutoSound=false;sfConsultOnce=false;sfConsultRounds=1;reset()};
 if($('retry-plan'))$('retry-plan').onclick=reset;
 app.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>{choice.url=plan.research.pages[+b.dataset.page].url;choice.lookup=true;reset()});
 $('source').onchange=e=>{if(!conversation){source=selected(data.sources,e.target.value);const picked=choice.storyForm;resetChoice(choice.formula);if(picked&&choice.automaticAssets)choice.storyForm=picked;question='';author()}};
 if(model)$('model').onchange=e=>{model=selected(data.models,e.target.value)};
 for(const k of ['series','lookup'])if($(k))$(k).onchange=e=>{choice[k]=k==='lookup'?e.target.checked:e.target.value;reset()};
 for(const k of ($('url')?['url']:[])){
  const input=$(k);
  input.oncompositionstart=()=>{composing=true;clearTimeout(timer)};
  input.oncompositionend=()=>{composing=false;input.oninput()};
  input.oninput=e=>{
   if(e?.isComposing)return;
   choice[k]=input.value;checked=null;failedPlan='';allowGap=false;
   if($('verify'))$('verify').disabled=true;
   $('submit').disabled=true;
   clearTimeout(timer);
   timer=setTimeout(()=>{if(busy||checking)return;const editing=document.activeElement===input,start=input.selectionStart,end=input.selectionEnd;
    author();if(editing&&$(k)){$(k).focus({preventScroll:true});$(k).setSelectionRange(start,end)}},370);
  };
 }
 if($('script-only'))$('script-only').onchange=e=>{scriptOnly=e.target.checked;sfDelegate=false;sfAutoSound=false;sfConsultOnce=false;sfConsultRounds=1;author()};
 if($('gap'))$('gap').onchange=e=>{allowGap=e.target.checked;author()};
 if($('verify'))$('verify').onclick=()=>review(true);
 app.querySelectorAll('[data-s]').forEach(b=>b.onclick=()=>{
  const id=b.dataset.s,method=dynamic&&sfNarrative(id);
  choice.free=id==='custom';choice.formula=choice.free||method?'auto':id;
  if(method)choice.storyForm=method.id;
  else delete choice.storyForm;
  reset();
 });
 if(waiting)timer=setTimeout(()=>review(false),6500);
 else if(!nextQuestion()&&dynamic&&!checked&&!failed&&!checking&&!busy&&!data.readOnly)timer=setTimeout(()=>review(false),20);
 $('submit').onclick=()=>enabled&&!nextQuestion()&&conversation&&post('jobs',{...taskPlan(),discussionId:conversation.id,answerCount:conversation.answers.length,...(dynamic?{editorial:15,delegate:sfDelegate&&!scriptOnly,redraft:sfDelegate&&!scriptOnly,...(sfDelegate&&!scriptOnly&&sfConsultOnce?{consultOnce:true,...(sfConsultRounds>1?{consultRounds:sfConsultRounds}:{})}:{}),budget:sfDelegate&&!scriptOnly?2+(sfConsultOnce?sfConsultRounds:0):1}:{}),scriptOnly,allowGap,research:plan.research?.fingerprint,evidence:plan.evidence?.id,nonce,confirmed:true,skill:skill.id,version:skill.version,model:model.id,modelRevision:model.revision,employeeRevision:data.employee.revision,render:false},'正在写稿…');
}
async function review(dispatch){
 if(busy||checking)return;
 checking=true;clearTimeout(timer);$('alert').hidden=true;
 const before=JSON.stringify(taskPlan());
 if($('verify'))$('verify').disabled=true;
 if($('submit'))$('submit').disabled=true;
 try{
  const plan=await api('plan',{...taskPlan(),dispatch,allowRead:dispatch,retry:!!checked?.check,nonce:crypto.randomUUID()});
  if(JSON.stringify(taskPlan())===before){checked=plan;failedPlan='';allowGap=false}
 }catch(e){failedPlan=before;if(before===JSON.stringify(taskPlan()))warn(e.message)}
 finally{
  checking=false;
  if(!busy&&!composing){
   const input=document.activeElement,key=input?.id;
   const cursor=['url','goal','audience'].includes(key)?[input.selectionStart,input.selectionEnd]:null;
   author();
   if(cursor&&$(key)){$(key).focus({preventScroll:true});$(key).setSelectionRange(...cursor)}
  }
 }
}
async function post(path,body,text,onReceipt){
 if(busy)return;
 busy=true;const fields=[...app.querySelectorAll('button,input,select')].filter(b=>!b.disabled);fields.forEach(b=>b.disabled=true);
 const previous=$('submit')?.textContent;
 if($('submit'))$('submit').textContent=text;
 // Only this explicit submission can carry the second authorisation.
 // Neither history navigation nor a refresh knows the in-memory key.
 const cap=body.consultOnce===true?(body.consultRounds??1):0;
 const staged=path==='jobs'&&body.editorial===15&&body.delegate===true&&[0,1,3,5].includes(cap)&&body.budget===2+cap;
 if(staged)body={...body,stageKey:crypto.randomUUID(),...(body.consultOnce===true?{consultKey:crypto.randomUUID()}:{})};
 if(path==='jobs')sfWatch(body.nonce,staged&&body.consultOnce===true);
 try{
  let j=await api(path,body);
  if(staged&&j.taskStatus?.handoff&&j.editorial?.receipts?.at(-1)?.operation===body.nonce){
   sfRememberSound(j.id);
   if($('sf-saving'))$('sf-saving').textContent='脚本已定稿，正在安排分镜…';
   try{
    j=await api('jobs/'+j.id+'/script',{action:'accept_direction',stageKey:body.stageKey,
     nonce:body.nonce,hash:j.editorial.hash,revision:j.revision,budget:1});
   }catch{
    // The second request may have reached the server. Observe, never resend.
    clearInterval(watchWrite);go(j);return;
   }
  }
  let parent=body.nonce;
  for(let round=1;staged&&round<=cap&&j.canConsult&&busy;round++){
   if(j.editorial?.receipts?.at(-1)?.operation!==parent||j.editorial.receipts.length!==round+1)break;
   const key=crypto.randomUUID();
   if($('sf-saving'))$('sf-saving').textContent='正在复核分镜，排错第 '+round+' / '+cap+' 次…';
   try{
    j=await api('jobs/'+j.id+'/script',{action:'accept_diagnosis',nonce:key,
     operation:body.nonce,consultKey:body.consultKey,hash:j.editorial.hash,revision:j.revision,budget:1,
     ...(round>1?{round,previous:parent}:{})});
    parent=key;
   }catch{
    // The claim may have been accepted. Only observe the stored state.
    clearInterval(watchWrite);go(j);return;
   }
  }
  clearInterval(watchWrite);onReceipt?.(j);go(j);
 }catch(e){
  clearInterval(watchWrite);
  if($('sf-saving'))$('sf-saving').textContent='';
  if(['continue_local','resume_saved'].includes(body?.action)){
   // A second tab may have won. Check current state before replaying a
   // lost response. An uncertain local repair must not lock conversation.
   const id=path.split('/')[1];
   if(body.budget===0&&(!e.status||e.status>=500)){
    // A broken connection may have stopped the free POST before it was
    // sent. Check the server first. Only that same local claim can be
    // repeated once, with the exact same nonce and approved version.
    try{
     const check=await api('jobs/'+id);
     if((body.action==='resume_saved'?check.taskStatus?.canResume:check.taskStatus?.canRebuild)&&!check.discussionUnavailable&&check.revision===body.revision&&
        check.editorial?.hash===body.hash&&!data.readOnly){
      const resumed=await api(path,body);
      if(resumed?.id===id){go(resumed);return}
     }
    }catch{}
   }
   busy=false;fields.forEach(b=>b.disabled=false);
   if(e.status===409||!e.status||e.status>=500){
    await detail(id);
    const note=$('sf-followup-note');
    if(e.status===409&&note&&!note.hidden&&note.textContent.startsWith('复核还未完成')&&e.message)
     note.textContent=e.message;
   }else warn(e.message);
   return;
  }
  if(path==='jobs'&&!(e.status>=400&&e.status<500)){
   try{const entry=await api('writes/'+body.nonce);go(entry);return}catch{}
  }
  if(e.status>=400&&e.status<500){
   busy=false;fields.forEach(b=>b.disabled=false);
   if($('submit'))$('submit').textContent=previous;
   warn(e.message);return;
  }
  warn(e.message+' 请先查看制作记录。网络中断后，本次可能已创建任务。');
  const a=document.createElement('a');a.href='/sofia-film?view=works';a.className='btn';a.textContent='查看制作记录';$('alert').append(a);
  const back=document.createElement('button');back.type='button';back.onclick=()=>location.reload();back.textContent='刷新并核对';$('alert').append(back);
 }
}
function contact(j){
 const stills=j.stills||[];
 if(!j.board||!stills.length)return '';
 return section('本次实渲画面',`<div class="contact">${stills.map(v=>{
  const s=j.board.shots[v.index-1],url=route+'media/'+j.id+'/'+v.index+'.png';
  return `<a target="_blank" rel="noopener noreferrer" href="${url}" aria-label="查看第 ${v.index} 镜原图">
  <img width="540" height="960" src="${url}" alt="${esc(s.caption)}"><span>${('0'+v.index).slice(-2)}　${esc(s.phase)}</span>
  <small>${(v.frame/24).toFixed(1)} 秒 · 查看原图 ↗</small></a>`
 }).join('')}</div><p class="note pad">本次 Blender 分镜的原始画面，未叠字幕。成片完成后可在本页播放。</p>`,tag(stills.length+' / '+j.board.shots.length+' 镜'));
}
let displaySignature='';
function updateProduction(j,active){
 const signature=[j.id,j.kind,j.state,j.progress,j.updated,j.stills?.length||0,j.pair?.phase,!!sfCurrentPair].join('/');
 if(active&&displaySignature===signature&&$('meter')){
  if(j.state==='rendering')$('meter').value=j.progress;
  $('progress-text').textContent=j.progress?j.progress+'%':'状态自动刷新';
  $('node-live').innerHTML=station(j.kind);
  timer=setTimeout(()=>detail(j.id),j.pair?4700:11000);
  return true;
 }
 displaySignature=signature;
 return false;
}
const cost=v=>Number.isInteger(v)?'US$'+(v/100).toFixed(2):'未报价';
function board(j){
 const editable=!j.commission&&!data.readOnly&&!j.accepted&&j.plan&&['draft','ready','failed'].includes(j.state);
 const shots=j.board.shots.map(s=>{
  const canDelay=['test','extend','return','convert','lift'].includes(s.action)&&j.scene;
  const max=s.cast?32:Math.min(32,Math.floor(s.frames/24*6.3+.5)),limit=Math.min(24,Math.floor(s.frames/3));
  return `<div class="timing" id="shot-${s.index}"><span class="seq">${s.index}</span><div>
  <small>${(s.start/24).toFixed(1)}–${((s.start+s.frames)/24).toFixed(1)} 秒　${esc(s.phase)} · ${({wide:'全景',medium:'中景',detail:'特写'})[s.view]} · ${({hold:'固定',slide:'横移',push:'推进'})[s.move]}</small>
  <h3>${esc(sfPanelVoice(j.board,s))}</h3><p>${esc(s.visual)}</p>
  ${s.basis?`<p class="note pad">${s.basis==='S1'?'S1 · 创作示意':esc(s.basis)+' · '+(s.basis==='P1'?'网页原文':s.basis.startsWith('K')?'空间知识库':'原任务资料')+'「'+esc(s.quote)+'」'}${s.delay?' · 动作延后 '+s.delay+' 帧':''}</p>`:''}
  ${s.cast?sfShotCard(s,data.catalogue):''}
  ${(j.checks||[]).filter(v=>v.index===s.index).map(v=>`<p class="warn pad">${esc(v.message)}</p>`).join('')}
  ${editable?`<details id="edit-${s.index}" class="pad" ${j.checks?.some(c=>c.index===s.index)?'open':''}><summary>调整本镜${s.cast?'与选材':''}</summary>
   ${s.cast?sfEditShot(j,s,data.catalogue):''}
   ${j.invalidSources?.includes(s.index)?`<label class="check"><input type="checkbox" id="illustration-${s.index}">已改成不含事实断言的示意镜头，取消未核实的引用</label>`:''}
   <label class="pad">${j.board.readingTrack?'传输片段 · 字幕可跨镜显示':'字幕 · ≤ '+max+' 字'}<input id="cap-${s.index}" ${j.editorial?'readonly aria-label="已确认口播，请在讨论修改"':''} maxlength="${max}" value="${esc(s.caption)}"></label>
   ${canDelay?`<label class="pad">动作延后帧数 · 0 至 ${limit} 帧（24 帧/秒）<input type="number" min="0" max="${limit}" step="1" id="delay-${s.index}" value="${s.delay||0}"></label>`:''}
   <p class="note pad">仅保存改动，保留旧版记录。新版本须重新审片，不会自动写稿或排队。</p>
   <button type="button" class="pad" data-revise="${s.index}">另存为第 ${j.revision+1} 版</button></details>`:''}</div></div>`;
 }).join('');
 const headline=editable&&!j.editorial&&j.board.version===4?`<details class="pad" id="sf-heading" ${j.checks?.some(c=>!c.index)?'open':''}><summary>修改标题与创意</summary>
 ${(j.checks||[]).filter(v=>!v.index).map(v=>`<p class="warn pad">${esc(v.message)}</p>`).join('')}
 <label class="pad">标题<input id="new-title" maxlength="65" value="${esc(j.script.title)}"></label>
 <label class="pad">创意<textarea id="new-idea" maxlength="360">${esc(j.script.idea)}</textarea></label>
 <button type="button" id="edit-heading" class="pad">保存并重新校验</button></details>`:'';
 return section('脚本与分镜',`<div id="sf-board">${headline}</div>
 ${j.board.readingTrack?'<p class="note pad">站内预演按语意显示 '+j.board.readingTrack.length+' 条字幕。字幕可以跨镜，外部渲染仍按镜头切分。</p>':''}
 ${j.workshop?.events.length?sfCraftNote(j):''}
 ${sfDesignActions(j)}
 ${j.designStatus?`<p class="note pad">${esc(j.designStatus)}${j.designReceipt?` · 输入 ${j.designReceipt.input} / 输出 ${j.designReceipt.output} tokens`:''}</p>`:''}
 ${j.buildAvailable?`<div class="compact pad"><b>可重新装配</b><p class="note">保留原稿，不调用写稿模型或 GPU。</p><button class="primary pad" data-build>核对模型并另存 v${j.revision+1}</button></div>`:''}
 ${j.recast?`<div class="compact pad" id="sf-refit"><b>${j.recast.positionOnly?'可复核静止位置':'已找到可用补件'}</b><p>${esc(j.recast.note)}</p><p class="note">原稿保留，不会再次调用模型。${esc(j.recast.gap)}</p><button class="primary pad" data-refit>${j.recast.positionOnly?'复核动作':'采用补件'}并另存 v${j.revision+1}</button></div>`:''}
 ${j.board.shots.some(s=>s.cast?.some(c=>c.fit))?`<p class="note pad">已加载试作补件。口播不变，设备和动线仅供内部示意。${j.board.shots.some(s=>s.cast?.some(c=>c.fit&&c.id==='FAYVEN.K01'))?`　<a href="${route}media/fittings/SINK.01.glb" download>下载水槽与龙头 GLB</a>`:''}</p>`:''}
 ${j.script.idea?`<div class="pad sf17-idea"><strong>创作思路</strong><p>${esc(j.script.idea)}</p></div>`:''}
 ${sfDirectionPanel(j,true)}
 <section class="compact pad sf17-voice" aria-label="口播脚本"><h3>口播脚本</h3>
 ${j.script.lines.map(line=>`<p>${esc(line)}</p>`).join('')}</section>
 <h3 class="sf17-shots">逐镜画面</h3>${shots}`,tag('v'+j.revision+' · '+j.board.shots.length+' 镜 · '+(j.board.frames/24).toFixed(1)+' 秒'));
}
function lineage(j,media){
 const list=(j.changes||[]).slice().reverse();
 if(!list.length)return '';
 return section('保留的版本',list.map(c=>`<details class="pad"><summary>v${c.revision} · ${c.build?'自主建模前的原稿':c.recast?'补件前的原稿':'第 '+c.index+' 镜'} · ${recent(c.at)}</summary>
  ${c.previous?c.previous.board.shots.map(s=>`<p class="pad">${s.index}. ${esc(s.caption)}</p><p class="note">${esc(s.visual)} · ${esc(s.gap||s.reason)}</p>`).join(''):''}
  ${c.history?`<p class="note pad">${esc(c.history.visual)}</p><p class="note">${assetLinks(c.history.assets)}</p>`:''}
  <p class="pad">${esc(c.caption)}${c.delay?' · 延后 '+c.delay+' 帧':''}</p>
  ${[c.preview,c.output].filter(r=>r?.stage).map(r=>`<a class="btn pad" href="${media}-v${c.revision}-${esc(r.stage)}.mp4" target="_blank" rel="noopener">${r.stage==='preview'?'动作预演':'正式片'} ↗</a>`).join('')}
  <p class="note pad">分镜校验值</p><code class="digest">${esc(c.digest)}</code></details>`).join(''));
}
function explainPlan(j){
 const p=j.plan;if(!p)return '';
 const e=p.evidence,s=j.scene||p.scene;
 const fields=[['渠道',p.platform],['受众',p.audience],['时长',p.duration],['叙事方式',j.skill?.name]];
 const origin=[j.skill?.origin?.label,j.skill?.origin?.evidence].filter(Boolean).join(' · ');
 return section('制作信息',`<dl class="sf-meta-list">
 ${fields.filter(([,v])=>v).map(([k,v])=>`<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}
 ${s?.assets?.length?`<dt>分镜选材</dt><dd>${assetLinks(s.assets)}<small>仅供内部示意，尺寸以实物为准。</small></dd>`:''}
 </dl>
 ${p.gap?`<p class="warn pad">${esc(p.gap)}</p>`:''}
 <details class="sf-meta-more"><summary>创作思路与参考资料</summary>
 <p class="note">${esc(p.goal)}</p><p class="note">${esc(p.reason)}</p>
 ${origin?`<p class="note">${esc(origin)}</p>`:''}
 <p class="note">${esc(s?.name||'仅建议分镜')}</p>
 <p class="note">S1 · ${esc(j.source.title)}</p>${sfSourceCard(p.research)}
 ${e?`<details class="pad"><summary>P1 · ${esc(e.platform)} · ${recent(e.readAt)}</summary><p class="note">${esc(e.text)}</p><a class="readurl" href="${esc(e.url)}" rel="noreferrer" target="_blank">查看原文 ↗</a></details>`:`<p class="note">${esc(p.browser?.gap?'未核实网页 · '+p.browser.gap:p.browser?.reason)}</p>`}
 </details>`);
}
function reviewPanel(j){
 if(!j.scene||!j.board||j.commission||data.readOnly||j.accepted)return '';
 const master=j.state==='ready'&&j.stage==='master';
 if(master)return `<p class="note pad">核对本版字幕、镜头和完整原片后，可在站内验收。不会发布或投放。</p><button id="accept" class="pad">确认已审完本版正式片</button>`;
 if(!['draft','failed'].includes(j.state)&&!(j.state==='ready'&&j.stage==='preview'))return '';
 if(!j.plan)return '<p class="note pad">历史分镜保留原样。请从原素材创建新计划，核对资产与费用。</p>';
 if(j.scene.library&&j.plan.canFilm===false)return `<p class="warn pad">${esc(j.plan.gap)}</p><p class="note pad">可在下方核对每镜，调整本镜后另存新版本。尚未发送站外制作。</p>`;
 if(j.board.shots.some(s=>s.cast?.some(c=>c.mount)))return '<p class="note pad">已核验自建模型。可先在页面预演，站外制作请使用 4090 加密配对。</p>';
 const final=j.stage==='preview'&&j.state==='ready'||j.stage==='master'&&j.state==='failed';
 const q=j.nodes?.film||data.nodes?.film;
 let html=`<div class="line"></div><h3>${final?'制作正式片 · 540 × 960 / 24 fps':'动作预演 · 270 × 480 / 12 fps'}</h3>
 <p class="note pad">仅发送分镜、动作参数和字幕。每次单独确认，不再调用写稿模型。</p>`;
 if(!q?.online||!q.offer)return html+'<p class="warn pad">独立云 GPU 未连接，本次未排队。当前内容已保留，连接后请刷新本页。</p><button id="refresh-quote" class="pad">检查节点</button>';
 if(j.scene.library&&q.offer.library!==j.board.library)return html+'<p class="warn pad">站外节点尚未核对本版资产。可先使用站内预演。</p>';
 const d=q.offer;
 return html+`<p class="pad">${esc(d.card)} · ${esc(d.backend)}</p><p class="note">24 帧基准耗时 ${(d.probeMs/1000).toFixed(1)} 秒。每小时 ${cost(d.hourCents)}，本阶段限时 ${elapsed(d.limit)}，预留费用 ${cost(d.reserveCents)}。账单以服务商为准。</p>
 ${j.scene.rebuilt||j.scene.library?'<label class="check"><input type="checkbox" id="demo-accept">已核对示意模型，仅用于内部预览</label>':''}
 ${final?'<label class="check"><input type="checkbox" id="reviewed">已审阅本版动作预演，确认进入正式制作</label>':''}
 ${final?sfMasterChoice(j,'sf-callback-sound'):''}
 <label class="check"><input type="checkbox" id="cost-accept">同意本阶段预算上限 ${cost(q.maxCents)}</label>
 <button class="primary large pad" id="approve" disabled>${j.state==='failed'?'重新提交':'确认提交'}${final?'正式片':'动作预演'}</button>`;
}
function sfDesignActions(j){
 return j.offerDesign?.length?`<div class="compact pad" id="sf-makeup"><b>只补缺件 · ${esc(j.offerDesign.join('、'))}</b>
 <p class="note pad">先复查个人目录。仍缺物件时，只发送名称、画面和结构问题。保留口播与原分镜，另存为 v${j.revision+1}。不提交 GPU 制作。</p>
 <label class="check pad"><input type="checkbox" id="design-fee">允许 ${esc(j.model.model)} 为这些缺件再设计一次，可能产生模型费用</label>
 <button class="primary pad" id="design-only" disabled>只补缺件，保留原稿</button></div>`:'';
}
function bindProduction(j){
 const base='jobs/'+j.id+'/';
 const context={revision:j.revision,digest:j.digest,confirmed:true};
 if(j.board?.version===4)sfBindRelay(j,context,base);
 if(j.offerDesign?.length&&$('design-only')){
  const consent=$('design-fee'),send=$('design-only');
  consent.onchange=()=>send.disabled=!consent.checked;
  send.onclick=()=>{
   if(!consent.checked||busy)return;
   send.disabled=true;send.textContent='正在核对目录和结构…';
   post(base+'design',{...context,allowDesign:true,names:j.offerDesign,model:j.model.id,modelRevision:j.model.revision}).finally(()=>{
    if(!busy){consent.checked=false;send.textContent='只补缺件，保留原稿';send.disabled=true}
   });
  };
 }
 if(j.recoverable)app.querySelectorAll('[data-recover]').forEach(el=>el.onclick=()=>post(base+'recover',context));
 if(j.buildAvailable)app.querySelectorAll('[data-build]').forEach(el=>el.onclick=()=>post(base+'build',context));
 if(j.recast)app.querySelectorAll('[data-refit]').forEach(el=>el.onclick=()=>{
  el.textContent='正在核对本版…';post(base+'recast',context);
 });
 if($('edit-heading'))$('edit-heading').onclick=()=>post(base+'revise',{...context,index:1,headline:true,title:$('new-title').value.trim(),idea:$('new-idea').value.trim()});
 app.querySelectorAll('[data-revise]').forEach(button=>button.onclick=()=>{
  const index=Number(button.dataset.revise);
  const caption=$('cap-'+index).value.trim(),delay=$('delay-'+index);
  if(!caption||delay&&(!delay.value||!delay.checkValidity()))return warn('请核对本镜字幕和帧数。');
  post(base+'revise',{...context,index,caption,delay:Number(delay?.value||0),...(j.scene?.library?{edit:{...sfReadEdit(index),illustration:!!$('illustration-'+index)?.checked}}:{})});
 });
 if($('refresh-quote'))$('refresh-quote').onclick=()=>detail(j.id);
 if($('accept'))$('accept').onclick=()=>{if(confirm('确认已审完这版正式片？验收后保留本版本。'))post(base+'accept',{...context,sha256:j.result.sha256})};
 if(!$('approve'))return;
 const demo=$('demo-accept'),reviewed=$('reviewed'),allow=$('cost-accept'),q=j.nodes?.film||data.nodes?.film;
 const checks=[demo,reviewed,allow].filter(Boolean);
 const enabled=()=>checks.every(c=>c.checked)&&q?.online;
 for(const c of checks)c.onchange=()=>{$('approve').disabled=!enabled()};
 $('approve').onclick=()=>{
  if(!enabled())return;
  const op=j.state==='draft'?'approve':j.state==='ready'?'master':'retry';
  const mix=$('sf-callback-sound')?.checked;
  post(base+op,{...context,allowCost:allow.checked,quote:q.id,maxCents:q.maxCents,
   demoAccepted:!!demo?.checked,reviewed:!!reviewed?.checked,sha256:reviewed?(j.preview||j.result)?.sha256:undefined},undefined,
   r=>sfExpectMaster(j,mix&&r.id===j.id&&r.stage==='master'&&r.digest===j.digest,{attempt:r.production?.attempt}));
 };
}
function show(j){
 const film=j.kind==='film',active=['writing','queued','rendering'].includes(j.state);
 const ready=j.state==='ready',reload=active&&(!busy);
 if(updateProduction(j,reload))return;
 if(disposePrevis){disposePrevis();disposePrevis=null}
 if(j.catalogue)data.catalogue=j.catalogue;
 const showTask=film&&!j.commission;
 nav(showTask?'create':'works',showTask?sfTaskName(j):j.title,showTask?j.script?.title:'');
 if(film&&!j.commission)sfKeepAlive(j);
 if(film&&j.taskStatus&&!['offline','previs'].includes(j.taskStatus.code)&&!j.recoverable)return sfIdeaScreen(j,reload);
 const result=j.result;
 const media=route+'media/'+j.id;
 let panel=j.error?`<div class="warn pad">${esc(j.error)}</div>`:'';
 if(film&&j.state==='failed'&&!j.board&&j.source){
  const q=j.briefId?'brief='+encodeURIComponent(j.briefId):'source='+encodeURIComponent(j.source.id);
  panel+=`<a class="btn pad" href="/sofia-film?${q}">返回委托并调整</a>`;
 }
 if(film&&ready)panel+=`<video id="player" class="pad" aria-label="本次试拍原片" controls playsinline preload="metadata" ${j.stills?.length?'poster="'+media+'/'+j.stills[0].index+'.png"':''} src="${media}.mp4"></video>
  <div class="audition pad" role="group" aria-label="按镜头播放原片">${j.board.shots.map(s=>`<button type="button" data-seek="${s.index}" aria-label="播放第 ${s.index} 镜，${esc(s.phase)}"><b>${String(s.index).padStart(2,'0')}</b> ${esc(s.phase)}</button>`).join('')}</div>
  <p class="note pad" id="play-note">选择镜号，从这一镜开始播放。</p>
  ${j.board.version===4&&result?.verified?'<button class="btn primary large pad" type="button" data-dub>合成普通话有声版</button>':''}
  <a class="btn pad" href="${media}-download.mp4">下载无配音原片</a>
  <p class="note pad">Blender ${esc(result.blender)} · ${result.width} × ${result.height} · ${result.fps} fps · ${result.frames} 帧<br>${j.accepted?'已验收 · 仅供内部使用':j.stage==='preview'?'低清动作预演 · 待审片':'内部设计示意，待本人审片'}</p>
  ${result.verified?`<details class="pad"><summary>原片校验通过 · 查看回执</summary>
   <p class="note">站外制作耗时 ${elapsed(result.seconds)}<br>片长 ${(result.frames/result.fps).toFixed(2)} 秒 · ${result.bytes.toLocaleString('zh-CN')} 字节</p>
   <p class="note pad">站点回读的 SHA-256 与上传原片一致</p><code class="digest">${esc(result.sha256)}</code></details>`:''}`;
 if(active)panel+=`<p class="muted pad">${j.state==='writing'?'数字员工正在撰写原创脚本。':j.state==='queued'?'等待站外节点领取任务，可关闭本页。':j.pair?esc(j.pair.label):film?'正在根据这次分镜制作动画。':'正在核对页面可见内容。'}</p><progress id="meter" class="pad" ${j.state==='rendering'?'value="'+j.progress+'"':''} max="100"></progress><div class="end pad"><span id="node-live">${station(j.kind)}</span><small id="progress-text">${j.progress?j.progress+'%':'状态自动刷新'}</small></div>`;
 if(film&&j.preview?.verified)panel+=`<a class="btn pad" href="${media}-preview.mp4" target="_blank" rel="noopener">回看本版动作预演 ↗</a>`;
 if(film&&j.acceptedAt)panel+=`<p class="note pad">已在站内验收 · ${recent(j.acceptedAt)}</p>`;
 if(film&&result?.device)panel+=`<p class="note pad">${esc(result.device)} · ${esc(result.backend)}<br>排队 ${elapsed(result.queueSeconds)} · 制作 ${elapsed(result.seconds)}<br>新渲染 ${result.newFrames} 帧 · 复用 ${result.reused} 帧<br>${esc(sfTaskDeviceLine(j))}</p>`;
 if(film)panel+=sfRelayPanel(j)+(j.pair&&j.state!=='ready'||!j.pair&&j.board?.version===4&&j.plan?.canFilm&&j.state==='draft'&&!data.nodes?.film?.online?'':reviewPanel(j));
 if(!film&&j.link)panel+=`<p class="note pad">${esc(j.link.question)}</p><a href="/sofia-film?resume=${esc(j.id)}" class="btn pad">返回原创作计划 →</a>`;
 if(!j.commission&&(active||j.state==='draft'))panel+='<button class="push" id="cancel">停止本次任务</button>';
 if(film&&!j.scene&&j.board&&j.board.version!==4)panel+='<p class="muted pad">该素材没有匹配的三维资产，已保存脚本与分镜。</p>';
 if(j.commission)panel='<p class="note pad">独立联调 · 使用云机 Qwen3-8B 现场写稿，仅用灵感库演示素材，未使用个人绑定。</p>'+panel;
 let proof=film?section('创作依据',`<p class="pad">${esc(j.source.title)}</p><p class="note smalltop">${esc(j.source.rights)}</p><div class="line"></div><p>${esc(j.employee.name)}</p><p class="note">${esc(j.skill.name)} v${j.skill.version} · ${esc(j.model.model)}</p>
  ${j.receipt?`<details class="pad"><summary>模型回执与用量</summary><p class="note">${j.receipt.engine?esc(j.receipt.engine)+' · 本地模型推理<br>':''}${j.receipt.input} 输入 · ${j.receipt.output} 输出 tokens<br>${j.receipt.seconds} 秒 · ${esc(j.receipt.finish)}<br>${j.receipt.request?'请求编号':'任务编号'}　${esc(j.receipt.request||j.receipt.client)}<br>文稿 SHA-256　${esc(j.receipt.sha256)}<br>分镜 SHA-256　${esc(j.digest)}<br>${result?.sha256?'成片 SHA-256　'+esc(result.sha256):''}</p></details>`:''}`):section('页面来源',`<a class="readurl" target="_blank" rel="noopener noreferrer" href="${esc(j.url)}">${esc(j.url)}</a>`);
 let primary=film&&j.board?contact(j)+(j.board.version===4?sfPrevis(j,data.catalogue):'')+board(j):!film&&ready?section(esc(result.title),`<p class="pad">${esc(result.text)}</p><p class="note pad">${recent(result.readAt)} · 已滚动 ${result.scrolls} 次 · 仅保留公开正文</p>`):proof;
 const work=`<div class="grid ${film&&ready?'preview-first':''}"><div class="stack">${primary}${film&&!j.commission?'':historyCard(4)}</div><div class="stack" id="sf-production">${section(film?'本次制作':'读取进度',panel,state(j))}${film?explainPlan(j)+lineage(j,media):''}${primary===proof?'':proof}</div></div>`;
 app.innerHTML=film&&!j.commission?sfShowConversation(j,work):work;
 if(film&&!j.commission)sfBindTask(j);
 if(film&&ready)attachPlayer(j.board);
 if(!film&&!data.readOnly&&['ready','failed'].includes(j.state)&&/https:\/\/www\.(?:douyin|xiaohongshu)\.com\//.test(j.url))sourceForm(j);
 if(film)bindProduction(j);
 if(j.editorial)sfBindIdea(j);
 if(film&&j.board?.version===4){
  disposePrevis=sfMount(j.board,app,ready&&result?.verified?{url:media+'.mp4',sha:result.sha256}:null,data.catalogue,sfMediaSession(j));
  for(const dub of app.querySelectorAll('[data-dub]'))dub.onclick=()=>{
   sfSwitchPane('work');
   const target=app.querySelector('[data-sf-voice]');
   target?.scrollIntoView({block:'center'});
   const action=target?.querySelector('[data-produce]');
   if(action&&!action.disabled&&!action.hidden)action.click();
  };
  if(!reload){sfStartSound(j);sfMasterSound(j)}
 }
 if($('cancel'))$('cancel').onclick=()=>{if(confirm('停止本次任务？已发生的模型调用无法撤回。'))post('jobs/'+j.id+'/cancel',{})};
 if(reload)timer=setTimeout(()=>detail(j.id),j.pair?4700:11000);
}
async function detail(id){
 try{
  const path='jobs/'+encodeURIComponent(id);
  const [d,raw]=await Promise.all([api('events'),api(path)]);data=d;
  // GET is read-only. A signed, zero-cost continuation is separate and only
  // valid for the same previously approved, recoverable legacy task.
  const j=raw.pair&&raw.state==='rendering'&&!d.readOnly?await api(path+'/sync',{}):raw;
  if(j.pair?.phase!=='pair'||sfCurrentPair?.expires<Date.now())sfCurrentPair=null;
 if(j.intake){location.replace(jobPath(j));return}
 const field=$('sf-followup');
 // Never detach a composing textarea or drop the reply of an in-flight
 // send during polling. Only defer a redraw for the current task view.
 if(field?.dataset?.composing==='yes'||field?.dataset?.sending==='yes'){
  clearTimeout(timer);timer=setTimeout(()=>detail(id),1700);return;
 }
 if(!busy){$('alert').hidden=true;show(j)}}
 catch(e){warn(e.message);if(data?.jobs?.some(j=>j.id===id&&['writing','queued','rendering'].includes(j.state)))timer=setTimeout(()=>detail(id),15000)}
}
async function pollReader(){
 if(busy||document.visibilityState==='hidden')return;
 try{
  Object.assign(data,await api('nodes'));
  if($('read-state'))$('read-state').innerHTML=station('read');
 }catch{if($('read-state'))$('read-state').innerHTML=tag('节点状态暂不可用','off')}
}
function reader(){
 nav('read','总控取材记录');
 const list=data.jobs.filter(j=>j.kind==='read');
 app.innerHTML=`<div class="grid"><div class="stack">${section('浏览器执行智能体',`<p class="muted pad">总控先检查灵感摘录。需要核对原文时，会列明要查的内容和公开网址，经你授权后再读取。</p>
 <p class="note pad">支持索菲亚官网产品页、抖音视频和小红书笔记详情页。站外浏览器仅读取可见文字。登录、验证或访问受限时停止，不使用本机账号。</p>
 <a href="/#inspiration/discover" class="btn primary pad">从灵感库开始 →</a> <a class="btn pad" href="/sofia-film?check=1">规划一次取材</a>`,'<span id="read-state">'+station('read')+'</span>')}</div>
 <div>${section('近期网页核对',list.map(j=>`<a class="job" href="/sofia-film?job=${esc(j.id)}"><div><strong>${esc(j.title)}</strong><small>${recent(j.created)}</small></div>${state(j)}</a>`).join('')||'<p class="muted pad">尚无网页核对记录。</p>')}</div></div>`;
}
async function init(){
 const view=qs.get('view'),job=qs.get('job');
 if(job)return detail(job);
 data=await api(view==='works'||view==='read'||view==='example'?'events':'options');
 if(view==='example'){const current=await api('example');return detail(current.id)}
 if(view==='works'){nav('works','制作记录');app.innerHTML=historyCard();watchHistory();return}
 if(view==='read'){reader();timer=setInterval(pollReader,19000);return}
 const resume=qs.get('resume')?await api('jobs/'+encodeURIComponent(qs.get('resume'))):null;
 if(resume&&(!resume.link||resume.kind!=='read'))throw Error('找不到关联的取材记录。');
 const carry=qs.has('continue')?await api('continue/'+encodeURIComponent(qs.get('continue'))+'/'+encodeURIComponent(qs.get('version'))):null;
 if(carry?.studio){location.replace(carry.studio);return}
 const requested=carry?.id||qs.get('brief'),wanted=resume?.link.source||(requested?'brief-'+requested:qs.get('source')||'demo-11');
 let brief=null;
 let selectedId=wanted;
 if(wanted.startsWith('brief-')){
  brief=carry||await api('jobs/'+encodeURIComponent(wanted.slice(6)));
  if(!brief?.intake||brief.state!=='draft'||!brief.fromLibrary&&brief.source.id!==wanted)throw Error('这条视频委托不可用。');
  conversation=brief;
  if(brief.fromLibrary)selectedId=brief.source.id;
  else data.sources.unshift({...brief.source,uploads:brief.uploads});
 }
 source=data.sources.find(row=>row.id===selectedId&&(!brief||brief.source.revision===row.revision));
 if(!source||resume&&source.revision!==resume.link.revision){
  nav('create','选择灵感');app.innerHTML=section('原素材不可用','<p class="pad">素材或授权已变化，请<a href="/#inspiration/discover">返回灵感库</a>重新选择。</p>');return;
 }
 model=selected(data.models,brief?.modelId);resetChoice(sfFormula(qs.get('skill'))?.id||'auto');
 const story=sfNarrative(qs.get('story'));
 if(!resume&&story&&choice.automaticAssets&&choice.formula==='auto')choice.storyForm=story.id;
 Object.assign(choice,answers());
 if(qs.get('check')==='1')choice.lookup=true;
 if(resume){
  Object.assign(choice,resume.link.choice,{url:resume.url,automaticAssets:!!brief||resume.link.choice.automaticAssets===true});
  checked=await api('plan',taskPlan());
 }
 if(resume)Object.assign(choice,answers());
 author();
}
init().catch(e=>{app.textContent='';warn(e.message+' 请返回索菲亚工作台，核对登录后刷新。')});

function watchHistory(){
 if(!data.jobs.some(j=>['writing','queued','rendering'].includes(j.state)))return;
 timer=setTimeout(async()=>{
  if(!document.hidden)try{
   const next=await api('events');
   if(JSON.stringify(data.jobs)!==JSON.stringify(next.jobs)){
    const focus=app.contains(document.activeElement)&&document.activeElement.getAttribute('href');
    data=next;
    nav('works','制作记录');app.innerHTML=historyCard();
    if(focus)[...app.querySelectorAll('a')].find(a=>a.getAttribute('href')===focus)?.focus({preventScroll:true});
   }
  }catch{/* Keep the previous links available through transient errors. */}
  watchHistory();
 },16000);
}

function sourceForm(j){
 const url=new URL(j.url),platform=url.hostname==='www.douyin.com'?'douyin':'xhs';
 const target=app.querySelector('.stack');
 let pending;
 const html=section('核对后导入灵感库',`<p class="note pad">${platform==='douyin'?'抖音':'小红书'} · 仅录入有使用权的标题和摘录。请删除联系方式、个人信息和无关内容。</p>
  <label class="pad">素材标题<input id="source-title" maxlength="80" required value="${esc(j.result?.title||'')}"></label>
  <label class="pad">已授权摘录<textarea id="source-text" rows="5" maxlength="2400" placeholder="也可以从本人已授权的页面补录原文">${esc(j.result?.text||'')}</textarea></label>
  <label class="pad">授权说明<input id="rights" maxlength="320" placeholder="授权方、范围和使用条件"></label>
  <label class="pad">授权截止日期（可选）<input type="date" id="expires"></label>
  <button id="keep" class="primary pad">确认授权，导入素材</button>`);
 const holder=document.createElement('div');holder.innerHTML=html;
 target.insertBefore(holder,target.children[1]||null);
 $('keep').onclick=async()=>{
  const source={platform,origin:'authorized',title:$('source-title').value.trim(),excerpt:$('source-text').value.trim(),rights:$('rights').value.trim(),url:url.href,expiresAt:$('expires').value};
  if(!source.title||!source.excerpt||!source.rights)return warn('请核对标题、摘录和授权说明。');
  if(/sk-[A-Za-z0-9_-]{18,}|[\d -]{10,}|[\w.+-]+@[\w.-]+\./.test([source.title,source.excerpt,source.rights].join(' ')))return warn('请先移除可能的个人信息或凭据。');
  if($('keep').disabled)return;
  $('keep').disabled=true;
  const payload=JSON.stringify(source);
  // If the first response is lost, replay the same operation instead of
  // importing the material twice. An edit is a new authorization.
  if(pending?.payload!==payload)pending={payload,key:crypto.randomUUID()};
  try{
   const response=await fetch('/api/sofia/video/sources',{method:'POST',mode:'same-origin',redirect:'error',credentials:'same-origin',headers:{'Content-Type':'application/json','X-Workspace-Id':'sofia','Idempotency-Key':pending.key},body:payload});
   const saved=await response.json();
   if(!response.ok||!saved.sourceId)throw Error(saved.error||'导入未完成，请回到灵感库核对。');
   holder.innerHTML=section('素材已导入','<a class="btn primary pad" href="/sofia-film?source='+encodeURIComponent(saved.sourceId)+'">选择公式写脚本</a>');
  }catch(e){warn(e.message);$('keep').disabled=false}
 };
}

// Each jump reuses the original media element. Do not request a new render
// or start playback on arrival, focus, or the automatic progress refresh.
function attachPlayer({shots,fps}){
 const player=$('player'),note=$('play-note'),buttons=[...app.querySelectorAll('[data-seek]')];
 const mark=()=>{
  const frame=Math.floor(Math.max(0,player.currentTime*fps)+1e-6);
  const current=shots.find(s=>frame>=s.start&&frame<s.start+s.frames)??shots.at(-1);
  for(const b of buttons){
   const active=Number(b.dataset.seek)===current.index;
   if(active&&!b.hasAttribute('aria-current'))b.setAttribute('aria-current','true');
   if(!active&&b.hasAttribute('aria-current'))b.removeAttribute('aria-current');
  }
 };
 let intent=0;
 player.ontimeupdate=player.onseeked=mark;
 player.onerror=()=>{note.textContent='播放器暂时无法读取原片，请重新登录查看，或下载 MP4。'};
 for(const b of buttons)b.onclick=async()=>{
  const shot=shots.find(s=>s.index===Number(b.dataset.seek));
  if(!shot)return;
  const click=++intent;
  try{
   // Aim at the centre of the first frame to avoid displaying the previous shot.
   player.currentTime=(shot.start+0.5)/fps;
   mark();
   note.textContent='选择镜号，从这一镜开始播放。';
   await player.play();
  }catch{
   if(intent===click&&!player.error)note.textContent='请点播放器的播放键继续。';
  }
 };
 mark();
}
