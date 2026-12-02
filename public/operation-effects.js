// Operators inspect a strategy's actual use separately from its measured business outcome.
export function createOperationEffects({state,api,esc,render}){
 let view=null,dialog=null;
 const visible=v=>v===view&&state.view==='operations'&&state.operationsTab==='effects';
 const path=id=>'operations/experiences/'+encodeURIComponent(id);
 const percent=x=>Number.isFinite(x)?(x*100).toLocaleString('zh-CN',{maximumFractionDigits:1})+'%':'—';
 const points=x=>Number.isFinite(x)?(x*100).toLocaleString('zh-CN',{maximumFractionDigits:1}):'—';
 const date=x=>x&&Number.isFinite(Date.parse(x))?new Date(x).toLocaleString('zh-CN',{hour12:false}):'—';
 const armLabel=arm=>arm==='treatment'?'策略组':'对照组';
 function route(active){if(!active){view=null;dialog?.close();}}
 async function load(v){
  const sequence=++v.sequence,previousError=v.error;
  v.loading=true;v.checkedAt=Date.now();let changed=false;
  try{
   const data=await api(path(v.item.id)+'/stats');
   if(sequence===v.sequence){changed=JSON.stringify(v.stats)!==JSON.stringify(data);v.stats=data;v.error='';}
  }catch(e){if(sequence===v.sequence)v.error=e.message;}
  if(sequence===v.sequence){v.loading=false;if(visible(v)&&(changed||v.error!==previousError))render(true);}
 }
 function refresh(force=false){if(view&&visible(view)&&!view.busy&&!view.loading&&(force||Date.now()-view.checkedAt>6500))return load(view);}
 function button(action,label,attr='',style='secondary'){
  return '<button type="button" class="'+style+'" data-effect-action="'+action+'" '+attr+'>'+label+'</button>';
 }
 function usage(u){
  const measures=[['提供给员工',u.supplied,'任务调用时带入的策略'],['已用于交付',u.applied,'交付物记录了策略应用'],['应用后经验收',u.accepted,'负责人验收了对应交付物']];
  return '<dl class="effect-usage">'+measures.map(([label,value,detail])=>'<div><dt>'+label+'</dt><dd>'+esc(value??0)+'<small> 个任务</small><span>'+detail+'</span></dd></div>').join('')+'</dl>';
 }
 function comparison(t){
  const {treatment,control}=t.groups, effect=t.effect||{};
  const signed=value=>(value>0?'+':'')+points(value);
  const bars=[['treatment',treatment],['control',control]].map(([arm,group])=>{
   const valid=Number.isFinite(group.rate);
   const fill=valid?'<i style="width:'+Math.max(0,Math.min(100,group.rate*100))+'%"></i>':'';
   return '<div class="effect-bar '+arm+'"><span>'+armLabel(arm)+'</span><span class="effect-track" aria-hidden="true">'+fill+'</span><strong>'+esc(valid?percent(group.rate):'暂无')+'</strong></div>';
  }).join('');
  const known=Number.isFinite(effect.difference),interval=effect.interval;
  return '<div class="effect-comparison"><div class="effect-bars"><h3>'+esc(t.metricName)+'</h3><p>已观察任务中，达到试验标准的任务占比。</p>'+bars+'<div class="effect-axis" aria-hidden="true"><span>0%</span><span>50%</span><span>100%</span></div></div>'+
   '<div class="effect-estimate"><span>策略组较对照组</span><div class="effect-value"><strong>'+esc(known?signed(effect.difference):'—')+'</strong>'+(known?' 个百分点':' 暂无可比结果')+'</div>'+
   (Array.isArray(interval)&&interval.every(Number.isFinite)?'<p>95% 置信区间 '+esc(signed(interval[0]))+' 至 '+esc(signed(interval[1]))+' 个百分点</p>':'')+
   '<small>有效样本 · 策略组 '+esc(treatment.observed)+' 个，对照组 '+esc(control.observed)+' 个</small>'+(effect.message?'<p>'+esc(effect.message)+'</p>':'')+'</div></div>';
 }
 function groupDetails(t,canReview,busy){
  const attr='data-trial="'+esc(t.id)+'" '+(busy?'disabled':'');
  const rows=['treatment','control'].map(key=>{const group=t.groups[key];
   return '<tr><th scope="row"><span class="effect-dot '+key+'" aria-hidden="true"></span>'+armLabel(key)+'</th>'+[group.assigned,group.observed,group.successes,group.missing,percent(group.rate),group.exposed,group.applied].map(value=>'<td>'+esc(value??'—')+'</td>').join('')+'</tr>';
  }).join('');
  const assignments=t.assignments||[],automatic=t.metricSource==='goal_acceptance';
  const taskTable=assignments.length?'<details class="effect-tasks" data-trial-id="'+esc(t.id)+'" '+(view.expanded.has(t.id)?'open':'')+'><summary>查看任务明细（'+assignments.length+'）</summary><ul>'+assignments.map(a=>{
   const status=a.stale?'任务版本已变化，未计入结果':a.outcome?(a.outcome.success?'达标':'未达标'):automatic?'待系统观察':'待登记';
   const action=canReview&&!automatic&&!a.stale?button('outcome',a.outcome?'更正结果':'记录结果',attr+' data-goal="'+esc(a.goalId)+'" data-version="'+esc(a.goalVersion)+'"','text-button'):'';
   return '<li><div><a href="#overview/goal/'+encodeURIComponent(a.goalId)+'/details">'+esc(a.goalTitle||a.goalId)+'</a><small>'+armLabel(a.arm)+' · v'+esc(a.goalVersion)+' · '+status+'</small>'+
    (a.outcome?'<small>依据 · '+esc(a.outcome.source)+' · '+esc(date(a.outcome.observedAt))+'</small>':a.deadlineAt?'<small>观察至 '+esc(date(a.deadlineAt))+'</small>':'')+'</div>'+action+'</li>';
  }).join('')+'</ul></details>':'';
  return '<section class="effect-group-data"><header><h2>分组结果</h2></header><div class="effect-scroll" role="region" aria-label="试验分组指标" tabindex="0"><table><thead><tr>'+
   ['随机分组','入组任务','已观察','达标任务','未观察','达标率','接触策略','实际采用'].map(label=>'<th scope="col">'+label+'</th>').join('')+'</tr></thead><tbody>'+rows+'</tbody></table></div>'+
   '<footer>共 '+esc(t.groups.treatment.assigned+t.groups.control.assigned)+' 个任务，'+esc(t.groups.treatment.missing+t.groups.control.missing)+' 个尚无有效结果。</footer>'+taskTable+'</section>';
 }
 function page(items,canReview,employeeId,employeeFilter=''){
  const options=items.filter(x=>['active','retired'].includes(x.status)&&(!employeeId||x.employeeId===employeeId));
  if(!options.length){route(false);return '<section class="effect-empty">'+employeeFilter+'<p class="emp-empty">此范围暂无可分析的已采纳策略。可在 <a href="#operations/review">策略审核</a> 查看候选经验。</p></section>';}
  const selected=options.find(x=>x.id===view?.item.id)||options[0];
  if(!view||selected.id!==view.item.id){dialog?.close();view={item:selected,sequence:0,stats:null,error:'',busy:false,notice:'',expanded:new Set()};load(view);}
  Object.assign(view,{item:selected,canReview,options});
  const {stats,error,busy,notice}=view,trials=stats?.trials||[];
  const trial=trials.find(t=>t.id===view.trialId)||trials.find(t=>t.status==='running')||trials[0];
  const shared=Boolean(selected.knowledgeDocumentId||selected.publishedAt);
  const feedback=error?'<p class="exp-feedback" role="alert">'+esc(error)+'</p>':notice?'<p class="exp-feedback" role="status">'+esc(notice)+'</p>':'';
  const strategyPicker='<label>分析策略<select data-effect-pick>'+options.map(item=>'<option value="'+esc(item.id)+'" '+(item.id===selected.id?'selected':'')+'>'+esc((item.employeeName?item.employeeName+' · ':'')+item.text)+'</option>').join('')+'</select></label>';
  const trialPicker=trials.length>1?'<label>查看试验<select data-effect-trial>'+trials.map(t=>'<option value="'+esc(t.id)+'" '+(t.id===trial.id?'selected':'')+'>'+esc(t.metricName)+' · '+esc(date(t.startedAt))+'</option>').join('')+'</select></label>':'';
  const trialSettings=trial?'<p>每组目标 '+esc(trial.targetPerArm)+' 个任务 · 观察 '+esc(trial.windowDays)+' 天 · '+(trial.metricSource==='goal_acceptance'?'系统统计交付验收':trial.metricMode==='event'?'记录期内事件':'期末判定')+'</p>':'';
  const controls='<details class="effect-settings" '+(view.settingsOpen?'open':'')+'><summary>分析设置</summary><div class="effect-settings-body">'+employeeFilter+strategyPicker+trialPicker+trialSettings+
   button('refresh','刷新数据',busy?'disabled':'','text-button')+(canReview&&trial?.status==='running'?button('close','结束分流','data-trial="'+esc(trial.id)+'" '+(busy?'disabled':'')):'')+'</div></details>';
  const canStart=stats&&canReview&&selected.status==='active'&&!shared&&!stats.currentTrial;
  const status=trial?(trial.status==='running'?'试验中':'已结束'):'';
  const meta=[selected.employeeName,trial?.channel&&trial.channel!=='general'?state.workforce?.profileOptions?.channels?.find(c=>c.id===trial.channel)?.name||trial.channel:null,trial?.startedAt?date(trial.startedAt)+' 开始':null].filter(Boolean);
  return '<div class="effect-workspace">'+feedback+'<div class="effect-trial"><section class="effect-overview"><header class="effect-heading"><div><h2>'+esc(trial?.strategyText||selected.text)+'</h2>'+
   (status?'<span class="effect-status'+(trial.status==='running'?' running':'')+'">'+status+'</span>':'')+
   (meta.length?'<small>'+meta.map(esc).join(' · ')+'</small>':'')+'</div><div class="effect-actions">'+(canStart?button('start','开始试验',busy?'disabled':'','primary'):'')+controls+'</div></header>'+
   (trial?comparison(trial):stats?'<p class="emp-empty">尚未开展对照试验。设定同一达标标准后，可比较使用与未使用策略的任务。</p>':error?'':'<p role="status" class="emp-empty">正在读取效果数据…</p>')+'</section>'+
   (trial?groupDetails(trial,canReview,busy):'')+'</div>'+(shared?'<p class="emp-muted">策略已共享到知识库，对照组也可能接触；已有试验仍可查看。</p>':'')+
   (stats?'<section class="effect-use-card"><h2>使用情况</h2>'+usage(stats.usage)+'</section>':'')+'</div>';
 }
 function editor(v,action,trial,assignment){
  dialog?.close();
  if(!dialog){dialog=document.createElement('dialog');dialog.className='effect-dialog';dialog.setAttribute('aria-labelledby','effect-dialog-title');document.body.append(dialog);}
  const title={start:'开始对照试验',close:'结束本次分流',outcome:'记录观察结果'}[action];
  let fields;
  if(action==='start'){
   fields=[
    '<label>结果来源<select name="metricSource"><option value="business_record">业务指标（按记录登记）</option><option value="goal_acceptance">人工验收（系统自动统计）</option></select></label>',
    '<label data-business-field>任务达标标准<input name="metricName" maxlength="160" placeholder="例如，咨询后七天内完成复购" required></label>',
    '<label>每组目标任务数<input name="targetPerArm" type="number" value="20" min="20" max="10000" step="1" required></label>',
    '<label>观察天数<input name="windowDays" type="number" min="0" max="365" value="7" step="1" required></label>',
    '<label data-business-field>指标判定时间<select name="metricMode"><option value="window_end">观察期结束时判定（如 48 小时内无重复咨询）</option><option value="event">记录期内发生的事件（如客户完成复购）</option></select></label>',
    '<p class="emp-muted" data-auto-explanation hidden>系统核对负责人在观察期内对本任务的验收记录。此指标衡量交付验收情况，业务成效请另设指标观察。</p>'
   ].join('');
  }else if(action==='close'){
   fields='<p>结束后，新任务将停止分组。已分组任务会继续按原定观察期统计。</p>';
  }else{
   const timing=trial.windowDays===0?'此指标可即时判定。':trial.metricMode==='event'?'达标请填写期内实际发生时间，未达标须等观察期结束。':'达标与未达标均须在观察期结束后判定。';
   fields='<p>'+esc(assignment.goalTitle||assignment.goalId)+' · '+esc(trial.metricName)+'</p><p class="emp-muted">'+timing+' 观察至 '+esc(date(assignment.deadlineAt))+'。</p>'+
    '<label>观察结果<select name="success" required><option value="">选择结果</option><option value="yes">达标</option><option value="no">未达标</option></select></label>'+
    '<label>实际观察时间（留空使用当前时间）<input type="datetime-local" step="any" name="observedAt"></label>'+
    '<label>结果依据<textarea name="source" maxlength="500" rows="3" required placeholder="填写可复查的报表、记录编号或来源说明"></textarea></label>';
  }
  dialog.innerHTML='<form><div class="dialog-head"><h2 id="effect-dialog-title">'+title+'</h2><button type="button" class="icon-btn" data-cancel aria-label="关闭">×</button></div>'+fields+'<p class="form-error" role="alert"></p><div class="dialog-footer"><button type="button" class="secondary" data-cancel>取消</button><button type="submit" class="primary">'+({start:'开始分流',close:'确认结束',outcome:'保存结果'}[action])+'</button></div></form>';
  for(const b of dialog.querySelectorAll('[data-cancel]'))b.onclick=()=>dialog.close();
  const form=dialog.querySelector('form');
  if(action==='start'){
   form.elements.metricSource.onchange=()=>{
    const auto=form.elements.metricSource.value==='goal_acceptance';
    for(const label of form.querySelectorAll('[data-business-field]'))label.hidden=auto;
    form.elements.metricName.required=!auto;
    form.elements.windowDays.min=auto?'1':'0';
    if(auto&&Number(form.elements.windowDays.value)<1)form.elements.windowDays.value='1';
    form.querySelector('[data-auto-explanation]').hidden=!auto;
   };
  }else if(assignment?.outcome){
   const existing=assignment.outcome;
   form.elements.success.value=existing.success?'yes':'no';form.elements.source.value=existing.source;
   if(existing.observedAt){
    const d=new Date(existing.observedAt);
    form.elements.observedAt.value=new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,-1);
   }
  }
  form.onsubmit=async e=>{
   e.preventDefault();if(v.busy||!visible(v)||!v.canReview)return;
   const data=new FormData(form),submit=form.querySelector('[type=submit]');
   const input=trial?{trialId:trial.id,revision:trial.revision}:{revision:v.item.revision};
   if(action==='start'){
    const automatic=data.get('metricSource')==='goal_acceptance';
    Object.assign(input,{metricSource:data.get('metricSource'),metricName:automatic?'任务在观察期内获人工验收':data.get('metricName').trim(),
     targetPerArm:Number(data.get('targetPerArm')),windowDays:Number(data.get('windowDays')),metricMode:automatic?'event':data.get('metricMode')});
   }
   if(assignment){Object.assign(input,{goalId:assignment.goalId,goalVersion:assignment.goalVersion,success:data.get('success')==='yes',source:data.get('source').trim()});if(data.get('observedAt'))input.observedAt=new Date(data.get('observedAt')).toISOString();}
   v.busy=true;submit.disabled=true;form.querySelector('.form-error').textContent='';
   try{
    await api(path(v.item.id)+'/trials/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});
    if(visible(v)){dialog.close();if(action==='start')v.trialId=null;v.notice={start:'已开始试验。',close:'已结束分流。',outcome:'已保存观察结果。'}[action];await load(v);}
   }catch(error){if(visible(v)){form.querySelector('.form-error').textContent=error.message;await load(v);}}
   finally{v.busy=false;submit.disabled=false;if(visible(v))render(true);}
  };
  dialog.showModal();
 }
 document.addEventListener('toggle',e=>{
  const target=e.target;if(!view||!visible(view)||!target.isConnected)return;
  if(target.matches?.('details.effect-settings')){view.settingsOpen=target.open;return;}
  if(!target.matches?.('details.effect-tasks'))return;
  if(target.open)view.expanded.add(target.dataset.trialId);else view.expanded.delete(target.dataset.trialId);
 },true);
 document.addEventListener('pointerdown',e=>{
  if(!view?.settingsOpen||!visible(view)||e.target.closest('.effect-settings,.select-menu,dialog'))return;
  const settings=document.querySelector('.effect-settings[open]');
  if(settings)settings.open=false;
 });
 document.addEventListener('keydown',e=>{
  if(e.key!=='Escape'||e.defaultPrevented||!view?.settingsOpen||!visible(view)||dialog?.open)return;
  const settings=e.target.closest('.effect-settings[open]');
  if(settings){settings.open=false;settings.querySelector('summary').focus();e.preventDefault();}
 });
 document.addEventListener('change',e=>{
  if(!view||!visible(view)||view.busy)return;
  if(e.target.matches('[data-effect-trial]')){view.trialId=e.target.value;render(true);return;}
  if(!e.target.matches('[data-effect-pick]'))return;
  const item=view.options.find(x=>x.id===e.target.value);if(!item||view.item.id===item.id)return;
  view={...view,item,trialId:null,sequence:0,stats:null,error:'',notice:'',expanded:new Set()};load(view);render(true);
 });
 document.addEventListener('click',e=>{
  const b=e.target.closest('[data-effect-action]');if(!b||!view||!visible(view)||view.busy)return;
  const action=b.dataset.effectAction;
  if(action==='refresh'){refresh(true);return;}
  if(!view.canReview)return;
  const trial=view.stats?.trials?.find(t=>t.id===b.dataset.trial);
  const assignment=trial?.assignments.find(a=>a.goalId===b.dataset.goal&&a.goalVersion===Number(b.dataset.version));
  const canStart=action==='start'&&view.item.status==='active'&&!view.item.knowledgeDocumentId&&!view.item.publishedAt&&!view.stats?.currentTrial;
  if(canStart||(action==='close'&&trial?.status==='running')||(action==='outcome'&&trial?.metricSource!=='goal_acceptance'&&assignment&&!assignment.stale))editor(view,action,trial,assignment);
 });
 return {page,route,refresh};
}
