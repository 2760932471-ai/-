import {imagesPatch} from "./images-patch.mjs";
export function applyPatches({backend,once,patch,put,read,SF_SKILLS}){
 patch('workforce.js',source=>{
  const formulas=SF_SKILLS.map(s=>({
   id:'script.'+s.id,name:s.name,type:'builtin',categories:['脚本公式'],studio:true,
   description:'脚本公式 · '+s.summary,guidance:s.steps,methods:[s.instructions],revision:s.version,origin:s.origin,contra:s.contra,
   href:'/sofia-film?skill='+s.id
  }));
  let s=once(source,' function directorySkills(){',`
 const sofiaStudioEnabled=()=>currentWorkspace?.()==='sofia'&&state.agentBrowserStatus?.sofiaConnection?.runtime==='sites';
 const sfFormulas=${JSON.stringify(formulas)};
 ${read('workspace.js')}
 function directorySkills(){`);
  s=once(s,'   const pack=(data().contentPacks||[]).find','   content+=sfEmployeeFormulas(e);\n   const pack=(data().contentPacks||[]).find');
  s=once(s,"if(tab==='connectors')body=connectorsUI.page();","if(tab==='connectors')body=sfStudioConnectors()+connectorsUI.page();");
  s=once(s,'return {detachEditor,attachEditor,routeModelForm','return {sfRefreshNodes,detachEditor,attachEditor,routeModelForm');
  s=once(s,"const local=data().skills.filter(item=>!item.id.startsWith('planning.'))",
   "const local=data().skills.filter(item=>!item.id.startsWith('planning.')&&(!sofiaStudioEnabled()||(!['browser.investigate','copy.video'].includes(item.id)&&!sfFormulas.some(f=>f.id===item.id))))");
  s=once(s,'const directory=[...local.filter(s=>s.categories?.length)',"const directory=[...(sofiaStudioEnabled()?[sfVideoSkill]:[]),...local.filter(s=>s.categories?.length)");
  s=once(s,' function skillStatus(s){',` function skillStatus(s){
  if(s.studio)return sfMethodStatus();`);
  s=once(s,'const action=launch?launchSkill(item,false):',`const action=isSkill&&item.studio?'<a class="staff-link" href="/sofia-film">写脚本 →</a>':launch?launchSkill(item,false):`);
  return once(s,' function skillDetailPage(id){',` function skillDetailPage(id){
  if(sofiaStudioEnabled()){
   if(id==='browser.investigate')return head('总控工具','网页读取')+sfStudioConnectors();
   const old=sfFormulas.find(x=>x.id===id);
   if(id==='copy.video'||old)return sfFormulaPage(old);
  }`);
 });
 patch('sofia-video/library.js',s=>{
  const link="${r.usable?'<a class=\"sv-link\" href=\"/sofia-film?source='+encodeURIComponent(r.id)+'\">写脚本</a>':btn('info','查看原因','sv-link',r.id)}";
  s=once(s,"${r.usable?btn('write',icon('edit')+'写脚本','sv-link',r.id):btn('info','查看原因','sv-link',r.id)}",link);
  s=once(s,"${r.usable?btn('write','写脚本','sv-primary',r.id):","${r.usable?btn('write','打开原任务表单','sv-btn',r.id)+'<a class=\"sv-primary\" href=\"/sofia-film?source='+encodeURIComponent(r.id)+'\">写脚本</a>':");
  s=once(s,"const tools=btn('about'","const tools='<a class=\"sv-btn\" href=\"/sofia-film?view=assets\">三维资产</a>'+btn('about'");
  s=once(s,' ${ctx.config.hostedLibrary&&!saved?',` <div class="sv-host-intro"><strong>原创短视频</strong><span>选一条灵感，总控会列出可用资料、推荐写法和能拍的动作。</span><a class="sv-btn" href="/sofia-film?source=studio-royal">看皇家餐厨选题</a><a class="sv-link" href="/sofia-film?view=works">查看制作记录</a></div>
 <details class="sf8-examples"><summary>历史试片与原任务入口</summary>
 \${ctx.config.hostedLibrary&&!saved?`);
  s=once(s,' <div class="sv-row sv-filters">',' </details>\n <div class="sv-row sv-filters">');
  s=once(s,'选一条素材，点「写脚本」，选择「家居改造六步」。验收脚本后可预演并逐镜试拍。','之前的分镜试拍，仅供对照。素材详情里仍可打开原任务表单。');
  return s;
 });
 patch('sofia-video/style.css',s=>s+'\n.sv .sf8-examples{margin:0 0 17px;color:var(--muted);font-size:14px}.sv .sf8-examples summary{cursor:pointer;display:list-item;margin-bottom:9px}\n');
 patch('sofia-video/style.css',s=>s+'\n'+read('works-panel.css'));
 patch('style.css',s=>s+'\n'+read('task-bridge.css'));
 patch('sofia-video/works.js',s=>{
  s=once(s,"heading('我的作品',link('inspiration/discover'","heading('我的作品','<a href=\"/sofia-film?view=works\" class=\"sv-btn\">制作记录</a> '+link('inspiration/discover'");
  s=once(s,'<section class="sv-card">\n <div class="sv-row"><h2>已收录','<div data-studio-shots></div><section class="sv-card">\n <div class="sv-row"><h2>已收录');
  s=once(s," draw();\n root.addEventListener('input'"," draw();\n void sfDisplayWorks(ctx,filter.kind);\n root.addEventListener('input'");
  return s+'\n'+read('works-panel.js');
 });
 patch('app.js',s=>once(s,'${recordUI.bin()}<button class="primary" data-new>',`\${browserWorkspace()==='sofia'&&state.agentBrowserStatus?.sofiaConnection?.runtime==='sites'?'<a class="staff-link" href="/sofia-film">短视频任务</a> <a class="staff-link" href="/sofia-film?view=works">制作记录</a>':''}\${recordUI.bin()}<button class="primary" data-new>`));
 patch('app.js',s=>once(s,'  await videoUI?.tick();','  await videoUI?.tick();\n  void workforceUI.sfRefreshNodes();'));
 patch('app.js',source=>{
  let s=once(source,'function workspaceHome(){',read('intent.js').replace(/^export /gm,'')+'\n'+read('task-bridge.js')+'\nfunction workspaceHome(){');
  s=once(s,'function historyRow({g,status,detail}){','function historyRow({g,status,detail}){\n if(g.sfLink&&sofiaVideoHere())return sfHistoryVideo({g,status,detail});');
  s=once(s,'function historyParts(){\n const rows=state.goals.map(g=>{','function historyParts(){\n const rows=sfJoinInbox(state.goals.map(g=>{');
  s=once(s,' });\n const filters=inboxFilters.filter',' }));\n const filters=inboxFilters.filter');
  s=once(s,'const recent=[...state.goals].sort','const recent=sfJoinInbox(state.goals.map(g=>({g}))).map(x=>x.g).sort');
  s=once(s,'const selected=state.view===\'overview\'&&!state.home&&state.goal===g.id;',`if(g.sfLink&&sofiaVideoHere())return \`<a class="rail-recent-item" href="\${g.sfLink}" title="\${esc(g.displayTitle)}">\${icon('chat')}<span>\${esc(g.displayTitle)}</span></a>\`;
  const selected=state.view==='overview'&&!state.home&&state.goal===g.id;`);
  s=once(s,'function workspaceHome(){\n const {filtersHTML','function workspaceHome(){\n void sfSyncInbox();\n const {filtersHTML');
  s=once(s,'<h2 id="history-list-title">任务列表</h2>',`<h2 id="history-list-title">任务列表</h2>\${sofiaVideoHere()?'<button class="text-button" data-sf10-status>'+(sfInboxError?' · '+sfInboxError+'，点击重试':'')+'</button>':''}`);
  s=once(s,'  void workforceUI.sfRefreshNodes();','  void workforceUI.sfRefreshNodes();\n  if(state.home||!sofiaVideoHere())void sfSyncInbox();');
  s=once(s,'<div class="goal-tabs" role="tablist"', '${sfResumeVideo(g)}<div class="goal-tabs" role="tablist"');
  return once(s,'   pickBrowser.arm(g);','   if(g.mode==="sofia-film"){if(browserWorkspace()==="sofia")location.assign("/sofia-film?brief="+encodeURIComponent(g.id));return}\n   pickBrowser.arm(g);');
 });
 return imagesPatch({once,patch,backend});
}
