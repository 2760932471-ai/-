// The workbench and the downloadable report use the same receipts. No
// raw prompts, private notes, browser parameters or historical values here.
export function researchProgress(g){
 const {nodes,supervision:s,plan}=g.flow||{};
 if(!s||!plan?.dispatch||!Array.isArray(nodes))return;
 const active=nodes.find(n=>n.status==='running');
 const blocked=nodes.find(n=>['failed','needs_input','needs_capability'].includes(n.status));
 const methods=nodes.filter(n=>plan.dispatch.skills?.some(m=>m.id===n.capability));
 const finished=methods.filter(n=>n.status==='succeeded');
 const work=(s.work||[]).filter(w=>finished.some(n=>n.id===w.nodeId&&n.runId===w.runId));
 const records=Object.entries(s.records||{}).filter(([id])=>nodes.some(n=>n.status==='succeeded'&&n.artifactIds?.includes(id))).map(([,r])=>r);
 const changes=s.changes||[],proposal=plan.dispatch.proposal;
 const verdict=finished.length===methods.length?s.verdict:null;
 const citations=verdict?.citations?.length||0;
 const waiting=active?.reportResearch?.sites?.find(s=>s.status==='reading');
 const reading=active?.capability==='browser.investigate';
 const latest=changes.at(-1);
 const status=g.paused?'已暂停':g.runtimeAttention?(g.runtimeAttention.state==='reviewing'?'独立复核中':'仍有异议待核实'):blocked?(verdict?.state==='partial'?'待补证 · ':'待处理 · ')+blocked.title:
  reading?(latest?'正在补查':'正在取证')+' · '+(waiting?waiting.name+' 已读 '+waiting.rows+' 行':active.title):
  finished.length<methods.length?'专项分析 '+finished.length+'/'+methods.length+(active?' · '+active.title:''):
  verdict?.state==='partial'?(verdict.issues?.length?'阶段结论 · '+verdict.issues.length+' 项待核实':'阶段结论 · 待核实'):
  verdict?.state==='enough'?'复核通过 · '+citations+' 条引文'+(active?' · '+active.title:''):
  '独立复核中 · 校验引文与反例';
 const rows=[];
 const add=(label,text)=>{if(text)rows.push([label,text]);};
 add('要做的判断',s.decision);
 add('停止条件',s.finishWhen);
 add('可能的反例',plan.dispatch.muyajuProcess?.research?.counterexample);
 if(s.memory)add('业务记忆','参考 '+(s.memory.previous?.length||0)+' 个同类任务和 '+(s.memory.userNotes?.length||0)+' 条业务提醒。历史结论不计入本轮依据。');
 if(proposal){
  add('员工提议',proposal.employeeName+' · '+proposal.reason);
  add('员工异议',proposal.objection);
 }
 for(const w of work){
  const title=methods.find(n=>n.id===w.nodeId).title;
  add(title,w.employee+' · '+w.findings+' 条发现，'+w.citations+' 处引文');
  for(const issue of w.objections||[])add('员工异议',issue);
 }
 const bySite=new Map();
 for(const record of records){
  const row=bySite.get(record.site)||{rows:0,reused:0,full:true};
  row.rows+=record.rows;
  if(record.reused)row.reused+=record.rows;
  if(!record.complete)row.full=false;
  bySite.set(record.site,row);
 }
 for(const [site,row] of bySite)add(site,'已读 '+row.rows+' 行'+(row.reused?'，含复用或复核 '+row.reused+' 行':'')+
   (row.full?'，已核实所读范围。':'，未确认全表覆盖。'));
 for(const change of changes)add('调整分工',[change.source,change.method,change.question,change.reason].filter(Boolean).join(' · '));
 if(verdict?.state!=='checking'&&verdict){
  add('独立复核',verdict.reason);
  if(verdict.reviewer)add('复核模型',verdict.reviewer.status==='returned'?
   (verdict.reviewer.model||'已连接模型')+' · '+(verdict.reviewer.separate?'独立连接':'单独请求'):'本轮无法取得复核结果');
  if(verdict.publication)add('上架评估',verdict.publication.reason);
  for(const item of verdict.responses||[])add('异议核对',(item.decision==='upheld'?'采纳 · ':item.decision==='dismissed'?'驳回 · ':'')+item.text+' · '+item.resolution+
   (item.refs?.length?'（'+item.refs.join('、')+'）':''));
  for(const issue of verdict.issues||[])if(issue!==verdict.reason)add('尚待核实',issue);
  add('停止补查',verdict.stopReason);
 }
 return {status,rows,partial:verdict?.state==='partial'};
}
