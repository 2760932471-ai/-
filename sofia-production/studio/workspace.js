// Included in the workforce controller. Reuse its workspace, render lifecycle
// and access checks. Never fetch customer projects just to show availability.
let sfNodeMemo, sfNodeUpdate;
function sfNodeText(kind){
 const snap=sfNodeMemo;
 if(!snap)return ['核对中','pending'];
 if(!snap.value)return ['状态待核对','pending'];
 if(snap.value.readOnly)return ['空间只读','pending'];
 const current=snap.value.nodes?.[kind];
 if(kind==='film'&&current?.phase)return [current.phase,'pending'];
 if(kind==='film'&&current?.pairable&&!current.online)return ['按任务配对','pending'];
 return snap.value.nodes?.[kind]?.online?['站外在线','good']:['等待连接','pending'];
}
function sfNodeLabel(kind){
 if(!sofiaStudioEnabled())return '';
 const [label,tone]=sfNodeText(kind);
 queueMicrotask(sfRefreshNodes);
 return `<span class="ability-status ${tone}" data-studio-node="${kind}">${label}</span>`;
}
async function sfRefreshNodes(){
 if(!sofiaStudioEnabled()){sfNodeMemo=null;return}
 if(document.hidden||!document.querySelector('[data-studio-node]'))return;
 if(sfNodeUpdate)return sfNodeUpdate;
 if(sfNodeMemo&&Date.now()-sfNodeMemo.at<(sfNodeMemo.value?20000:6500))return;
 sfNodeUpdate=Promise.resolve().then(async()=>{
  let value=null;
  try{value=await api('sofia/studio/nodes',{signal:AbortSignal.timeout(7500)})}catch{}
  if(!sofiaStudioEnabled()){sfNodeMemo=null;return}
  sfNodeMemo={value,at:Date.now()};
  for(const node of document.querySelectorAll('[data-studio-node]')){
   const [label,tone]=sfNodeText(node.dataset.studioNode);
   node.textContent=label;
   node.className='ability-status '+tone;
  }
 }).finally(()=>{sfNodeUpdate=null});
 return sfNodeUpdate;
}
function sfStudioConnectors(){
 if(!sofiaStudioEnabled())return '';
 return `<section class="panel" aria-label="索菲亚站外服务">
 <div class="sf-model-path">
  <div><strong>浏览器执行智能体　${sfNodeLabel('read')}</strong><a class="staff-link" href="/sofia-film?view=read">检查读取工具 →</a></div>
  <p>由总控按需调用。仅访问已授权的官网产品页、抖音视频或小红书笔记的公开正文。</p>
  <div><strong>独立云 GPU · Blender　${sfNodeLabel('film')}</strong><a class="staff-link" href="/sofia-film?view=works">查看制作记录 →</a></div>
  <p>分镜和选材通过后，在视频任务中连接已开机的 4090。配对前不会占用设备。</p>
 </div></section>`;
}
function sfAuthorEnabled(e){
 return Boolean(e?.enabled&&e.skillIds?.includes('copy.video'));
}
function sfMethodStatus(){
 if(!sfAuthorEnabled(data().employees.find(e=>e.id==='employee-copy-video')))return '待启用岗位';
 return data().models.some(m=>m.enabled!==false&&m.provider==='api'&&m.endpoint==='https://api.openai.com/v1/chat/completions'&&m.secretEnv==='MODEL_SECRET_PRIMARY'&&m.credentialConfigured&&m.lastTest?.status==='succeeded'&&m.lastTest?.revision===m.revision&&m.lastTest?.bindingVersion)?'可调用':'待连接模型';
}
function sfEmployeeFormulas(e){
 if(!sofiaStudioEnabled()||e.id!=='employee-copy-video')return '';
 return `<section class="emp-section staff-overview-card">
 <div class="staff-overview-heading"><h3>短视频脚本 · 脚本公式</h3><a class="staff-link" href="/sofia-film?view=works">制作记录 →</a></div>
 <p class="emp-muted">${sfAuthorEnabled(e)?'可让总控选写法，也可指定结构。选择有使用权的灵感，确认写稿后才调用模型。':'请先启用本岗位并装配短视频脚本技能。可以先查看各公式的步骤。'}</p>
 <div class="emp-actions"><a class="staff-link" href="/sofia-film">自动推荐 →</a>${sfFormulas.map(s=>`<a class="staff-link" href="${sfAuthorEnabled(e)?esc(s.href):'#ai-config/skills/'+esc(s.id)}">${esc(s.name)} →</a>`).join('')}</div>
 </section>`;
}

// Only the existing employee capability appears in the directory.
const sfVideoSkill={id:'copy.video',type:'builtin',studio:true,name:'短视频脚本',categories:['内容创作'],
 description:'脚本公式 · '+sfAngles.length+' 种角度、'+sfFormulas.length+' 种写法。可自动选择，也可指定。'+sfFormulas.filter(f=>f.origin.type!=='reference').map(f=>f.name).join('、')+'，另含麻烦从哪来、把误会讲透等写法。',guidance:sfFormulas.map(f=>f.name)};
function sfFormulaPage(old){
 const menu=old?[old,...sfFormulas.filter(f=>f!==old)]:sfFormulas;
 return head('短视频脚本','一项岗位技能。可以组合角度和结构，也可以自由创作。')+
 '<a class="capability-back" href="#ai-config/skills">← 返回能力目录</a>'+
 `<article class="panel"><h2>创作角度</h2>
 <p>先选讲什么，再选怎么讲。以下五种角度来自本次创作需求，尚未验证投放效果。</p>
 ${sfAngles.map(a=>`<section class="emp-section"><div class="staff-overview-heading"><h3>${esc(a.name)}</h3>
 <a class="staff-link" href="/sofia-film?angle=${esc(a.id)}">使用此角度 →</a></div><p>${esc(a.method)}</p></section>`).join('')}
 <h2>脚本公式</h2>
 <p>总控根据受众、委托与可用证据选用，也能自由编排。结构只指导表达，不固定镜头数。手选后沿用你的选择，确认写稿后才会调用模型。</p>
 <a href="/sofia-film" class="staff-link">选择灵感，自动推荐 →</a>
 ${menu.map(s=>`<section class="emp-section"><div class="staff-overview-heading"><h3>${esc(s.name)} · v${s.revision}</h3><a class="staff-link" href="${esc(s.href)}">使用此写法 →</a></div>
 <p>${esc(s.description)}</p><p>${esc(s.guidance.join(' → '))}</p><p>${s.origin.type==='reference'?'':esc(s.methods[0])+' '}${esc(s.contra)}</p>
 <p class="emp-muted">来源　${esc(s.origin.label)} · ${esc(s.origin.evidence)}</p></section>`).join('')}</article>`;
}
