const states=[['candidate','待确认'],['active','已启用'],['retired','已停用'],['rejected','未采纳']];
const evidenceKinds={feedback:'用户反馈',accepted:'交付验收',dialogue:'任务对话',withdrawn:'负责人撤回'};

export function experienceScope(state,item,employee){
  const skill=state.workforce?.skills.find(s=>s.id===item.capability)||state.flows?.capabilities?.find(s=>s.id===item.capability);
  const channel=state.workforce?.profileOptions?.channels?.find(c=>c.id===item.channel)?.name;
  return [item.capability?skill?.name||item.capability:employee.name+'的岗位任务',
   item.channel&&item.channel!=='general'?channel||item.channel:'',item.context].filter(x=>typeof x==='string'&&x.trim()).join(' · ');
 }
export function experienceEvidenceRows(state,item){
 return (item.evidence||[]).map(row=>{
  const goal=state.goals.find(g=>g.id===row.goalId);
  const message=goal?.messages?.find(m=>m.id===row.messageId);
  const artifact=goal?.artifacts?.find(a=>a.id===row.artifactId);
  const tab=row.kind==='accepted'?'artifacts':'discussion';
  return {goalId:row.goalId,label:evidenceKinds[row.kind]||'任务记录',title:goal?.text||'来源任务暂不可用',
   href:goal?'#overview/goal/'+encodeURIComponent(goal.id)+'/'+tab:null,
   quote:row.quote||message?.text||artifact?.title||'',at:row.at||message?.at||''};
 });
}
export function experienceEvidence(state,item,esc,expanded=false){
 const rows=experienceEvidenceRows(state,item);
 if(!rows.length)return '<p class="emp-muted">尚无来源记录</p>';
 const goals=new Set(rows.map(row=>row.goalId).filter(Boolean));
 return '<details class="exp-evidence" '+(expanded?'open':'')+'><summary>查看依据 · '+goals.size+' 个任务，'+rows.length+' 条记录</summary><ul>'+
  rows.map(row=>'<li><strong>'+esc(row.label)+'</strong> '+(row.href?'<a href="'+row.href+'">'+esc(row.title)+'</a>':esc(row.title))+
   (row.quote?'<p>'+esc(row.quote.slice(0,240))+(row.quote.length>240?'…':'')+'</p>':'')+'</li>').join('')+'</ul></details>';
}

export function createEmployeeExperiences({state,api,esc,render}){
 let current=null;
 const working=new Set();
 const path=id=>'employees/'+encodeURIComponent(id)+'/experiences';
 const post=(url,input)=>api(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});
 const visible=view=>view===current&&state.view==='employees'&&state.employeeTab==='experiences'&&state.employeeId===view.id;

 function redraw(view){if(visible(view))render(true);}
 async function load(view){
  const seq=++view.sequence;
  view.pending=true;view.checkedAt=Date.now();
  const previousError=view.error;
  let changed=false;
  try{
   const {items,learning}=await api(path(view.id));
   if(seq===view.sequence){
    changed=JSON.stringify(items)!==JSON.stringify(view.items)||JSON.stringify(learning)!==JSON.stringify(view.learning);
    view.items=items;view.learning=learning;view.error='';
   }
  }catch(error){if(seq===view.sequence)view.error=error.message;}
  if(seq===view.sequence){view.pending=false;if(changed||view.error!==previousError)redraw(view);}
 }
 function refresh(){
  if(current&&visible(current)&&!current.pending&&!working.has(current.id)&&Date.now()-current.checkedAt>6000)load(current);
 }
 function route(id){
  if(current&&current.id!==id){current=null;}
 }
 function row(item,employee){
  const section=item.status==='candidate'?'review':'history';
  const dest='#operations/'+section+'/'+encodeURIComponent(employee.id)+'/'+encodeURIComponent(item.id);
  const doc=item.knowledgeDocumentId?'<button class="text-button" type="button" data-kb-chunks="'+esc(item.knowledgeDocumentId)+'">查看知识条目</button>':'';
  return '<article class="exp-entry" data-experience="'+esc(item.id)+'"><div class="exp-text"><p>'+esc(item.text)+'</p><small>适用范围 · '+esc(experienceScope(state,item,employee))+'</small></div>'+
   '<div class="exp-actions"><a href="'+dest+'">在运营工作台查看</a>'+doc+'</div>'+experienceEvidence(state,item,esc,current.expanded.has(item.id))+'</article>';
 }
 function page(employee){
  if(current?.id!==employee.id){
   current={id:employee.id,items:null,error:'',notice:'',sequence:0,expanded:new Set()};
   load(current);
  }
  const {items,error,notice,learning}=current,pending=working.has(employee.id);
  const groups=states.map(([status,title])=>{
   const entries=items?.filter(item=>item.status===status)||[];
   return entries.length?'<section class="exp-group"><h3>'+title+' <span>'+entries.length+'</span></h3><div>'+entries.map(item=>row(item,employee)).join('')+'</div></section>':'';
  }).join('');
  const content=groups||(!items&&!error?'<p class="emp-empty" role="status">正在读取岗位经验…</p>':items?'<p class="emp-empty">还没有岗位经验。可从这位员工已有的任务对话中提炼，也可在讨论中告诉员工以后该怎么做。</p>':'');
  return '<section class="emp-section emp-experiences" aria-label="执行策略"><div class="emp-section-head"><div><h2>执行策略</h2><p>经审核采纳的经验会在适用的任务中被引用。</p></div><div class="exp-actions"><a class="staff-link" href="#operations/review/'+encodeURIComponent(employee.id)+'">前往策略审核 ↗</a>'+
   '<button class="secondary" type="button" data-exp-action="distill" '+(pending?'disabled':'')+'>'+ (pending&&current.distilling?'正在提炼…':'从历史对话提炼')+'</button></div></div>'+
   (learning?.message?'<p class="exp-feedback" role="'+(learning.status==='failed'?'alert':'status')+'">'+esc(learning.message)+'</p>':'')+
   (error?'<div class="exp-feedback" role="alert">'+esc(error)+' <button class="text-button" data-exp-action="reload">重新读取</button></div>':'')+
   (notice?'<p class="exp-feedback" role="status">'+esc(notice)+'</p>':'')+content+'</section>';
 }
 async function distill(view){
  working.add(view.id);view.notice='';view.error='';view.distilling=true;view.sequence++;redraw(view);
  try{
   const result=await post(path(view.id)+'/distill',{});
   view.notice=result.message;
   await load(view);
  }catch(error){view.error=error.message;}
  finally{
   working.delete(view.id);view.distilling=false;
   if(current?.id===view.id&&current!==view)await load(current);
   else redraw(view);
  }
 }
 document.addEventListener('toggle',event=>{
  const details=event.target;
  if(!current||!details.isConnected||!details.matches?.('details.exp-evidence'))return;
  const id=details.closest('[data-experience]')?.dataset.experience;
  if(details.open)current.expanded.add(id);else current.expanded.delete(id);
 },true);
 document.addEventListener('click',async event=>{
  const button=event.target.closest('button[data-exp-action]');
  const view=current;
  if(!button||!view||!visible(view)||working.has(view.id))return;
  const action=button.dataset.expAction;
  if(action==='reload'){await load(view);return;}
  if(action==='distill')await distill(view);
 });
 return {page,route,refresh};
}
