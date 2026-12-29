// Apply the same small UI changes to the pinned private client and the
// public workspace. All branches require the signed-in task's P15 snapshot.
export function supervisorUI({once,patch}){
 patch('app.js',s=>{
  s=once(s," if(hasPartialFlowDelivery(g))return",` if(g.flow?.planningHold)return {label:'等待核对规划回执',group:'paused',tab:'tasks',action:'查看记录'};
 if(g.flow?.plan?.outcomes){
  const stopped=g.flow.nodes.filter(blockedStep);
  if(stopped.length){
   const user=stopped.find(n=>n.handling?.owner==='user'),n=user||stopped[0];
   return {label:n.handling?.label||'已暂停',group:user?'attention':'paused',tab:'tasks',action:user?'查看所需条件':'查看进度'};
  }
 }
 if(hasPartialFlowDelivery(g))return`);
  return once(s,'   if(blocked.question)return',`   if(flow.plan?.outcomes&&blocked.handling?.label)return {...base,title:blocked.title,status:blocked.handling.label,focus:'intervention',node:blocked.id,label:'查看处理记录',icon:'task-hold'};
   if(blocked.question)return`);
 });
 patch('flows.js',s=>{
  s=once(s,"   current=card('规划未完成',f.error,", "   current=f.planningHold?card('等待核对规划回执',f.error,''):card('规划未完成',f.error,");
  s=once(s,'const stepLabel=n=>issueLabels[n.failureKind]',"const stepLabel=n=>(['needs_input','needs_capability','failed'].includes(n.status)&&n.handling?.label)||issueLabels[n.failureKind]");
  s=once(s,' function intervention(g,n){',` function intervention(g,n){
  if(g.flow.plan?.outcomes&&n.handling){
   const h=n.handling,kept=g.flow.nodes.filter(x=>x.decision?.kind==='deliver'&&x.status==='succeeded').length;
   const note=h.next||h.note||'已保留本轮记录。';
   const retry=h.retryable&&!g.paused?'<button class="secondary" data-flow-retry="'+esc(n.id)+'" data-goal="'+esc(g.id)+'">'+(h.owner==='user'?'补充后继续':'服务恢复后继续')+'</button>':'';
   return '<small>'+esc(note)+'</small>'+retry+(kept?'<button class="text-button" data-tab="artifacts">查看已交付的 '+kept+' 项成果</button>':'');
  }`);
  return once(s,'>待处理 · 第 ${nodes.indexOf(n)+1} 步','>${esc(n.handling?.label||"待处理")} · 第 ${nodes.indexOf(n)+1} 步');
 });
 patch('deliberation.js',s=>once(s," title('版本与目标');",` if(plan?.outcomes){
  title('总控判断和成果状态');
  row('方案 v'+plan.outcomes.version,'任务 v'+g.version,'本轮模型请求 '+calls.length+' 次');
  for(const n of f.nodes){
   const h=n.handling;
   row(n.id,n.title,n.status,h?.label,h?.owner&&({user:'由你决定',system:'系统处理',service:'等待服务'})[h.owner],h?.note,h?.next);
  }
  title('执行及恢复记录');
  for(const log of f.outcomeLog||[]){
   row(log.node,log.result,'模型请求 '+log.calls+' 次','保留成果 '+log.artifacts.length+' 件',log.handling?.note);
   for(const a of log.attempts)row('方法 '+a.key,a.status,'有效记录 '+a.count+' 条');
  }
  return lines.join('\\n');
 }
 title('版本与目标');`));
}
