// Renders in the pre-existing home and goal screens. No task is copied on GET.
const sofiaVideoHere=()=>browserWorkspace()==='sofia'&&state.agentBrowserStatus?.sofiaConnection?.runtime==='sites';
function sfOldVideo(g){
 return sofiaVideoHere()&&sfVideoOrder(g.text)&&g.flow&&(['blocked','needs_input','failed','waiting','paused'].includes(g.flow.status)||
   g.flow.nodes?.some(n=>n.status==='needs_input'));
}
function sfContinueUrl(g){
 return '/sofia-film?continue='+encodeURIComponent(g.id)+'&version='+encodeURIComponent(g.version);
}
function sfGoToCreative(g,action){
 if(!sfOldVideo(g))return false;
 const next=sfContinueDecision(g);
 if(!next||action&&action!==next.step)return false;
 const linked=sfInboxRows.find(r=>r.g.former===g.id&&r.g.formerVersion===g.version);
 location.replace(linked?.g.sfLink||sfContinueUrl(g));
 return true;
}
function sfArchivedView(g){
 const historical=new URLSearchParams(location.search).get('history')===g.id;
 if(historical||!['discussion','tasks'].includes(state.tab)||!sfOldVideo(g)||!sfContinueDecision(g))return;
 // A normal visit continues the unfinished commission. Viewing the audit
 // record is an explicit, separate navigation and remains entirely read-only.
 queueMicrotask(()=>{
  if(state.view==='overview'&&!state.home&&['discussion','tasks'].includes(state.tab)&&current()?.id===g.id&&
     current()?.version===g.version&&sofiaVideoHere())sfGoToCreative(current());
 });
 return '<section class="workbench"><div class="goal-space">'+sfResumeVideo(g)+'</div></section>';
}
function sfResumeVideo(g){
 if(!sfOldVideo(g))return '';
 const linked=sfInboxRows.find(r=>r.g.former===g.id&&r.g.formerVersion===g.version);
 if(linked)return `<div class="sf9-resume"><b>旧分析记录</b><span>视频制作已转入关联任务。这里仅显示当时的分析进度。</span><a class="primary" href="${esc(linked.g.sfLink)}">继续已关联的视频</a></div>`;
 const next=sfContinueDecision(g);
 if(next)return `<div class="sf9-resume"><b>可直接继续创作</b><span>${esc(next.reason)} 下方保留旧分析记录。</span><a class="primary" href="${esc(sfContinueUrl(g))}">继续视频任务</a></div>`;
 const reason=g.flow.nodes?.some(n=>n.status==='needs_input'&&n.capability==='analysis.reason')?'旧流程在等比较资料。':'旧流程仍在等待处理。';
 return `<div class="sf9-resume"><b>旧分析记录 · 未启动渲染</b><span>${reason}重试分析不会生成视频。已有分镜请从任务列表打开原视频。转入制作会保留本页，确认前不写稿。</span>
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
let sfInboxRows=[],sfInboxSync=null,sfInboxRead=0,sfInboxError='';
function sfVideoRow(j){
 const group=j.accepted?'done':j.state==='ready'?'review':['writing','queued','rendering'].includes(j.state)?'active':j.state==='cancelled'?'paused':'attention';
 const label=j.awaitingDevice?'等待配对':{active:'执行中',review:'待验收',done:'已完成',attention:'待处理',paused:'已停止'}[group];
 const detail=j.intake?(j.answered?'已保存回答，待确认写稿':'等待确认投放渠道和目标人群'):
  j.error||({writing:'数字员工正在写原创脚本和分镜',queued:'等待云端节点领取',rendering:j.awaitingDevice?'等待算家云设备配对，暂未收到渲染进度':(j.phase||'正在渲染')+' · '+j.progress+'%',ready:j.accepted?'已验收成片':j.stage==='preview'?'等待核对动作预演':'成片已回传，等待验收',failed:'待核对本次制作',draft:'脚本已保存，待核对分镜和资产',cancelled:'本次制作已停止'})[j.state]||'查看视频任务';
 return {status:j.taskStatus?{group:j.taskStatus.group,label:j.taskStatus.label}:{group,label},detail:'视频 · '+(j.taskStatus?.detail||detail),g:{id:j.id,displayTitle:j.title,text:j.title+' '+(j.script||''),
  assignedEmployeeName:j.employee,createdAt:new Date(j.created).toISOString(),updatedAt:new Date(j.updated).toISOString(),
  sfLink:'/sofia-film?'+(j.intake?'brief':'job')+'='+encodeURIComponent(j.id),former:j.former,formerVersion:j.version}};
}
function sfGroupVideos(jobs){
 const map=new Map();
 for(const item of jobs){
  const key=item.thread||item.id;
  if(!map.has(key))map.set(key,{});
  const group=map.get(key);
  if(item.intake)group.root=item;
  else if(!group.newest||item.created>group.newest.created)group.newest=item;
 }
 const rows=[];
 for(const {root,newest} of map.values()){
  const revise=root&&newest&&root.updated>newest.created;
  const job=revise?root:newest||root;
  if(job.state==='cancelled'&&root?.state!=='draft')continue;
  const current=job.state==='cancelled'?root:job;
  rows.push(sfVideoRow({...current,former:root?.former,version:root?.version,created:root?.created||current.created}));
 }
 return rows;
}
function sfJoinInbox(rows){
 if(!sofiaVideoHere())return rows;
 const superseded=new Set(sfInboxRows.filter(a=>a.g.former).map(a=>a.g.former+'/'+a.g.formerVersion));
 return [...rows.filter(({g})=>!superseded.has(g.id+'/'+g.version)).map(r=>{
  const {g}=r;
  if(!sfOldVideo(g))return r;
  if(sfContinueDecision(g))return {...r,g:{...g,displayTitle:g.displayTitle||g.text,sfLink:sfContinueUrl(g),assignedEmployeeName:'目标总控'},
   status:{group:'attention',label:'待确认'},detail:'视频 · 无需等待备选比较，继续确认渠道和人群'};
  return {...r,g:{...g,displayTitle:'旧分析 · '+(g.displayTitle||g.text)},detail:'旧分析记录 · 尚未派发渲染。请进入视频制作，或打开已有分镜。'};
 }),...sfInboxRows];
}
function sfHistoryVideo({g,status,detail}){
 return `<li><a class="inbox-row sf10-link" href="${g.sfLink}"><span class="history-title"><span class="history-icon">${icon('file')}</span><span class="history-name"><strong>${esc(g.displayTitle)}</strong><small title="${esc(detail)}">${esc(detail)}</small></span></span></a>
 <span class="history-owner">${esc(g.assignedEmployeeName)}</span>
 <a class="history-open sf10-link" href="${g.sfLink}" aria-label="${esc(g.displayTitle+' · '+status.label)}"><span class="history-state ${status.group}">${esc(status.label)}</span></a>
 <div class="history-time record-time"><time datetime="${esc(g.updatedAt)}">${date(g.updatedAt)}</time></div></li>`;
}
function sfSyncInbox(force=false){
 if(!sofiaVideoHere()){
  sfInboxRows=[];sfInboxRead=0;sfInboxError='';sfInboxSync=null;return;
 }
 if(sfInboxSync||!force&&Date.now()-sfInboxRead<12000)return sfInboxSync;
 sfInboxSync=Promise.resolve().then(async()=>{
  const turn=sfInboxSync,rows=[];
  try{
   let next='';
   const seen=new Set();
   do{
    const result=await api('sofia/studio/tasks'+(next?'/'+encodeURIComponent(next):''));
    if(!sofiaVideoHere()||turn!==sfInboxSync)return;
    rows.push(...result.jobs);next=result.next;
    if(next&&seen.has(next))throw Error('重复分页');
    seen.add(next);
   }while(next);
   sfInboxRows=sfGroupVideos(rows);
   sfInboxError='';
  }catch{if(turn===sfInboxSync)sfInboxError='暂时无法更新视频任务'}
  finally{
   if(turn===sfInboxSync){
    sfInboxSync=null;sfInboxRead=Date.now();
    if(sofiaVideoHere()){
     const note=document.querySelector('[data-sf10-status]');
     if(note)note.textContent=sfInboxError?' · '+sfInboxError+'，点击重试':'';
     if(document.querySelector('.history-filters')&&document.querySelector('#history-result'))filterHistory(historySearch);
     renderSidebarRecent();
    }
   }
  }
 });
 return sfInboxSync;
}
document.addEventListener('click',e=>{if(e.target.closest('[data-sf10-status]'))void sfSyncInbox(true)});
window.addEventListener('pageshow',()=>{if(sofiaVideoHere())void sfSyncInbox(true)});
