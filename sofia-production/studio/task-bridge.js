// Renders in the pre-existing home and goal screens. No task is copied on GET.
const sofiaVideoHere=()=>browserWorkspace()==='sofia'&&state.agentBrowserStatus?.sofiaConnection?.runtime==='sites';
function sfResumeVideo(g){
 if(!sofiaVideoHere()||!sfVideoOrder(g.text)||!g.flow||!['blocked','needs_input','failed','waiting','paused'].includes(g.flow.status)&&
  !g.flow.nodes?.some(n=>n.status==='needs_input'))return '';
 return `<div class="sf9-resume"><b>这是视频创作任务</b><span>保留本页记录，按原委托重新规划分镜。确认写稿前不调用模型。</span>
 <button type="button" class="primary" data-sf9-resume="${esc(g.id)}">转入视频制作</button></div>`;
}
document.addEventListener('click',async e=>{
 const b=e.target.closest('[data-sf9-resume]');
 if(!b||b.disabled||!sofiaVideoHere())return;
 const g=current();if(g?.id!==b.dataset.sf9Resume)return;
 b.disabled=true;
 try{
  const r=await post('sofia/studio/intake',{goalId:g.id,version:g.version});
  if(sofiaVideoHere()&&current()?.id===g.id&&r.mode==='sofia-film')location.assign('/sofia-film?brief='+encodeURIComponent(r.id));
 }catch(err){toast(err.message)}finally{b.disabled=false}
});
function sfVideoInbox(){
 if(!sofiaVideoHere())return '';
 queueMicrotask(async()=>{
  const region=document.querySelector('[data-sf9-inbox]');
  if(!region||!sofiaVideoHere())return;
  try{
   const result=await api('sofia/studio/events');
   if(!region.isConnected||!sofiaVideoHere())return;
   const done=new Set(result.jobs.map(j=>j.briefId).filter(Boolean));
   const list=result.jobs.filter(j=>j.kind==='film'&&j.state!=='cancelled'&&!(j.intake&&done.has(j.id))).slice(0,4);
   if(!list.length)return;
   const stateTitle=j=>j.intake?'待确认写稿':j.accepted?'已验收':({draft:'核对分镜',writing:'正在写稿',queued:'已排队',rendering:'正在制作',failed:'需处理',ready:'查看回传'})[j.state]||'查看';
   region.innerHTML=`<div class="sf9-in-title"><b>视频制作</b><a href="/sofia-film?view=works">全部制作记录</a></div>${list.map(j=>
    `<a class="sf9-in-job" href="/sofia-film?${j.intake?'brief':'job'}=${encodeURIComponent(j.id)}"><span>${esc(j.title)}</span><strong>${stateTitle(j)}</strong></a>`).join('')}`;
  }catch{if(region.isConnected&&sofiaVideoHere())region.innerHTML='<a href="/sofia-film?view=works">查看我的视频任务</a>'}
 });
 return '<div data-sf9-inbox></div>';
}
