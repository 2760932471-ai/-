import {interruptedReport,legacyMenuStop,recoverableReportStep,missingResearchRoute,skipSelectionTmall} from './deliberation.js';
import {reportIssues,reportTitles} from './report-extension.js';
// This panel follows only the task on screen. Browser pixels live outside the
// application state, discussion history, draft capture and diagnostic export.
const names={'1688':'1688',tmall:'天猫',...reportTitles};
const reportSites=Object.keys(reportTitles);
const pagePosition=monitor=>monitor.pageNo?'第 '+monitor.pageNo+' 页'+
 (monitor.totalPages?' / 共 '+monitor.totalPages+' 页':'')+' · ':'';
const globe='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/></svg>';
const expand='<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M3 8V3h5m4 0h5v5m0 4v5h-5m-4 0H3v-5"/></svg>';
const hostAction={'s.1688.com':'搜索货源与报价','detail.1688.com':'核对商品详情','list.tmall.com':'查找相关商品','detail.tmall.com':'查看商品与评价'};
const custom=site=>/^custom-[a-f0-9-]{36}$/.test(site);
const valid=site=>Object.hasOwn(names,site)||custom(site);
function siteName(g,site){
 if(!custom(site))return names[site]||'网站';
 const dispatch=g.flow.plan?.dispatch;
 const match=[...(dispatch?.reportSites||[]),dispatch?.reportSite].find(row=>row?.id==='agent-browser-'+site);
 return match?.name||'常用网站';
}
function expectedSite(g){
 const {nodes,plan}=g.flow;
 if(plan?.contract?.decision?.sources==='workspace'||['files','workspace'].includes(plan?.dispatch?.sources))return '';
 const dispatch=plan?.dispatch;
 if(dispatch?.mixedSourcing&&nodes.some(n=>n.capability==='sourcing.1688'&&n.status!=='pending'))return '1688';
 for(const row of [...(dispatch?.reportSites||[]),dispatch?.reportSite,dispatch]){
  const id=row?.siteId||row?.id;
  const report=reportSites.find(site=>id==='agent-browser-'+site)||/^agent-browser-(custom-[a-f0-9-]{36})$/.exec(id)?.[1];
  if(report)return report;
 }
 // Automatic selection may require a report even though no website name
 // appeared in the user message and no browser has been started yet.
 if(dispatch?.sources==='browser'&&dispatch.reportIssue){
  const site=dispatch.muyajuProcess?.sources?.find(row=>reportSites.includes(row.site))?.site;
  if(site)return site;
 }
 if(nodes.some(n=>n.capability==='sourcing.1688'))return '1688';
 if(skipSelectionTmall(dispatch))return '';
 if(dispatch?.requiresTmall)return dispatch.siteId?'':'tmall';
 if(dispatch?.siteId||dispatch?.reportSites?.length)return '';
 if(nodes.length&&!nodes.some(n=>n.capability==='browser.investigate'))return '';
 if(/只用(?:附件|资料|表格)|不要联网|无需联网/.test(g.text))return '';
 return /1688/.test(g.text)?'1688':/天猫/.test(g.text)?'tmall':/达摩盘/.test(g.text)?'dmp':/生意参谋/.test(g.text)?'sycm':/边界\s*BI/i.test(g.text)?'bi':/蝉妈妈|chanmama/i.test(g.text)?'chanmama':'';
}
function visits(g){
 const totals={};
 for(const node of g.flow.nodes){
  for(const [site,count] of Object.entries(node.browserVisits||{})){
   if(valid(site)&&Number.isSafeInteger(count)&&count>0)totals[site]=(totals[site]||0)+count;
  }
 }
 return Object.entries(totals);
}

const researchModes={
 study:['选品抽样','达到初筛条件后核对引用。同一报表连续两批未补到新依据时，停止抽样并说明缺口。'],
 daily:['逐日入库','逐日核对统计日期和表尾，跳过已核实的日期。汇总数据不能补齐日报。'],
 full:['完整读取','核实目标报表的最后一页和表尾。无法确认读完时，保留已读范围并列出缺口。']
};
const siteStates={pending:'待取数',skipped:'本次未查',reading:'核对中',sample:'已抽样',done:'已核对',gap:'有缺口',blocked:'待处理',paused:'已暂停'};
function researchNode(g){
 const nodes=g.flow.nodes.filter(n=>n.capability==='browser.investigate'&&n.runId);
 const node=nodes.find(n=>n.status==='running')||nodes.at(-1);
 const data=node?.reportResearch;
 if(data?.sites?.length&&data.runId===node.runId&&Object.hasOwn(researchModes,data.mode))return node;
}
function dailySummaries(node){
 if(node.status==='succeeded'&&node.reportResearch.mode==='daily'&&!node.reportGaps?.length&&
    node.reportCoverage?.runId===node.runId&&node.reportResearch.sites.every(s=>s.status==='done'))
  return node.reportCoverage.summaries;
}
function productPreview(site,esc){
 const screen=site.productScreen;
 const cards=screen?.items||[];
 const pending=site.name==='达摩盘'?site.dmpPending:[];
 if(!screen&&!pending?.length)return '';
 const product=({label,title,detail,reason,location})=>
  '<article><strong>'+esc(label)+'</strong> '+esc(title)+'<p>'+esc(detail)+'</p><p>'+esc(reason)+'</p><p class="tb-origin">'+esc(location)+'</p></article>';
 const ranking=cards.length?'<b>逐款初筛 · '+esc(screen.count)+' 条商品记录</b>'+product(cards[0])+
  (cards.length>1?'<details><summary>再看 '+(cards.length-1)+' 款及核对依据</summary>'+cards.slice(1,3).map(product).join('')+'</details>':''):'';
 const omitted=screen?.excluded?'<p>已排除 '+esc(screen.excluded)+'</p>':'';
 const unverified=pending?.length?'<div class="tb-unverified"><b>待核榜单 · 不计入已读行和推荐</b>'+
  pending.slice(0,3).map(r=>'<p>'+esc(r.category+' · '+r.title+' · 上架 '+String(r.age).replace(/天$/,'')+' 天 · 成交件数 '+r.sales)+'</p>').join('')+'</div>':'';
 return ranking||omitted||unverified?'<section class="tb-products">'+ranking+omitted+unverified+'</section>':'';
}

function researchList(g,esc){
 const node=researchNode(g);
 if(!node)return '';
 const sites=node.reportResearch.sites,coverage=dailySummaries(node);
 const latest=node.browserProgress;
 return '<ol class="tb-research" aria-label="分站取证进度">'+sites.map(site=>{
  const paused=site.status==='reading'&&(g.paused||node.status!=='running');
  const monitor=site.status==='reading'&&!paused&&latest?.runId===node.runId&&latest.site===site.name&&latest.monitor;
  const status=paused||monitor?.stop?'paused':site.status;
  const subjects=site.subjects?' · 有效对象 '+esc(site.subjects)+' 个':'';
  const count=node.reportSavedRows?.[site.name];
  const saved=site.resumed?(site.rows||count?'已复用':'沿用缺口'):node.reportSaved?.includes(site.name)?'已保存'+(count?' '+esc(count)+' 行':''):'';
  const rows=['pending','skipped'].includes(status)?'':'已读 '+esc(site.rows)+' 行'+subjects;
  const counts=rows||saved?'<small>'+[rows,saved].filter(Boolean).join(' · ')+'</small>':'';
  const criterion=site.criterion&&['sample','gap'].includes(status)?'核对条件为'+site.criterion+'。':'';
  const summary=status!=='paused'&&site.summary&&!coverage?.includes(site.name+' · '+site.summary)?'<p>'+esc(criterion+site.summary)+'</p>':'';
  const question=site.question?'<p>'+esc(site.question)+'</p>':'';
  const review=site.review?'<p>'+esc(site.review)+'</p>':'';
  const activity=monitor&&(monitor.clicks||monitor.scrolls)?
   '<p>'+esc(pagePosition(monitor))+'点击 '+esc(monitor.clicks)+' 次 · 滚动 '+esc(monitor.scrolls)+' 次 · 本次新增 '+esc(monitor.added)+' 行</p>':'';
  return '<li data-state="'+esc(status)+'"><div><b>'+esc(site.name)+'</b><span>'+esc(siteStates[status])+'</span>'+counts+'</div>'+
   (rows?productPreview(site,esc):'')+question+summary+review+activity+'</li>';
 }).join('')+'</ol>';
}
function researchInfo(g,node,final,counted){
 const {mode,sites}=node.reportResearch;
 const planned=mode==='study'&&sites.some(site=>site.question);
 const [label,rule]=planned?['按目标调研','检查原始证据和反例。没有新增判断依据时停止扩读，说明范围和缺口。']:researchModes[mode];
 const site=sites.find(s=>s.status==='reading')||sites.find(s=>s.status==='pending');
 const gap=sites.some(s=>s.status==='gap')||node.reportGaps?.length;
 const sample=sites.some(s=>s.status==='sample');
 if(node.status==='succeeded'){
  const next=g.flow.nodes.find(n=>n.status==='running');
  const coverage=dailySummaries(node);
  const badge=coverage?(counted?'逐日数据已核实':'已复用报表库'):(sample?'抽样结束':'取证结束')+(gap?' · 有缺口':'');
  const title=label+'已结束'+(next?.title?' · 当前步骤为「'+next.title+'」':final?'，结果见讨论或交付物':'');
  const hint=coverage?coverage.join('\n'):(sample?(planned?'依据已读样本分析，未确认整表覆盖。':'仅依据已读样本初筛，未覆盖整张报表。'):'')+
   (gap?'分析仅采用已核实的记录，具体缺口见下方或讨论。':'');
  return {badge,title,hint,tone:gap?'attention':''};
 }
 if(node.status!=='running'||sites.some(s=>s.status==='blocked')){
  return {badge:'取数暂停',title:label+'尚未完成',hint:node.error||'请查看执行步骤中的提示。',tone:'attention'};
 }
 if(!site)return {badge:'整理证据',title:label+' · 正在汇总各站结果',hint:rule,tone:''};
 const latest=node.browserProgress;
 const monitor=latest?.runId===node.runId&&latest.site===site.name&&latest.monitor;
 const stopped=monitor?.stop;
 const action=stopped?'已停止网页操作':site.status==='pending'?'准备取数':'正在核对';
 const checked=sites.filter(s=>['done','sample','gap'].includes(s.status)).length;
 const badge=site.name+(planned?' · 已核对 '+checked+' 站':' · 第 '+(sites.indexOf(site)+1)+' / '+sites.length+' 站');
 if(site.question){
  const criterion=site.criterion?' 转站条件为'+site.criterion:'';
  return {badge,title:'按目标调研 · '+action,hint:stopped||site.question+criterion,tone:stopped?'attention':'live'};
 }
 const criterion=site.criterion?'本站需要'+site.criterion+'。':'';
 const issue=stopped||(monitor?.filterGap!==site.summary&&monitor?.filterGap)||'';
 return {badge,title:label+' · '+action,hint:issue+criterion+rule,tone:stopped?'attention':'live'};
}
export function createTaskBrowserPanel({state,request,esc,active,button,startup,manual,enabled=()=>true,extension=()=>false}){
 let current,zoom;
 function reset(){
  clearTimeout(current?.timer);
  const image=current?.el.querySelector('img');
  if(image){
   image.removeAttribute('src');
   image.parentElement.hidden=true;
   current.el.querySelector('.tb-location').hidden=true;
  }
  current=null;
  if(zoom){zoom.close();zoom.remove();zoom=null;}
 }
 function panel(g,waiting,handoff){
  if(missingResearchRoute(g))return '';
  const previous=visits(g).at(-1)?.[0];
  const planned=handoff||expectedSite(g)||(previous==='tmall'&&skipSelectionTmall(g.flow.plan?.dispatch)?'':previous);
  const nativeSearch=planned==='1688'&&g.supplyBrowser==='chrome'&&g.flow.nodes.some(n=>n.status==='needs_input'&&n.capability==='sourcing.1688');
  // A dedicated execution node does not provide a local browser stream.
  const choose=!planned&&g.flow.status==='awaiting_context'&&/浏览器|agent[- ]?browser/i.test(g.text);
  if(!choose&&!planned&&!g.flow.nodes.some(n=>n.capability==='browser.investigate'&&!g.flow.plan?.dispatch?.siteId&&!g.flow.plan?.dispatch?.reportSites?.length))return '';
  if(!state.agentBrowser&&!planned&&!choose)return '';
  const canConnect=reportSites.includes(planned)&&state.agentBrowserStatus?.reportExtension;
  const ready=!!state.agentBrowser||planned==='tmall'&&g.tmallBrowser==='chrome'||extension(planned)||!!handoff&&canConnect;
  const restart=g.flow.nodes.find(n=>recoverableReportStep(g,n));
  const retry=restart||ready&&!g.paused&&!(g.flow.calls>=g.flow.policy?.maxCalls)&&
   g.flow.nodes.find(n=>n.capability==='browser.investigate'&&n.status==='needs_input'&&n.failureKind!=='budget'&&
    (!waiting&&g.flow.plan?.dispatch?.reportIssue?.includes('启动')||
     (!waiting||waiting===n)&&canConnect&&interruptedReport(g,n)));
  const launch=site=>!enabled(site)||site==='tmall'&&g.tmallBrowser==='chrome'||extension(site)&&g.flow.nodes.some(n=>n.browserProgress?.runId&&n.browserProgress.runId===n.runId)?'':'<button type="button" class="text-button" data-browser-entry="landing" data-browser-start="'+esc(site)+'">打开 '+esc(siteName(g,site))+'</button>';
  const connect=canConnect?'<button type="button" class="secondary" data-report-extension-connect>连接 Chrome 插件</button>':'';
  const quick=nativeSearch?'<button type="button" class="text-button" data-tab="tasks">查看报价进度</button>':!ready?connect+startup().action:waiting?'':planned?launch(planned):choose?['tmall','1688',...reportSites].map(launch).join(''):'';
  const actions='<div class="tb-actions">'+(retry?'<button type="button" class="primary" data-flow-retry="'+esc(retry.id)+'" data-goal="'+esc(g.id)+'">'+(restart?'重新取数并继续':'从此步继续')+'</button>':'')+(restart?(ready?'':connect):quick)+
   '<a href="#ai-config/connectors">'+(restart||nativeSearch?'检查插件与网站':ready?extension(planned)||planned==='tmall'&&g.tmallBrowser==='chrome'?'检查插件与网站':['tmall','1688'].includes(planned)?'网站设置':'管理登录':'查看启动方式')+'</a></div>';
  return '<aside class="task-browser" data-task-browser="'+esc(g.id)+'" data-version="'+esc(String(g.version))+
   '" data-site="'+esc(planned||'')+'" data-handoff="'+esc(handoff||'')+'" aria-label="任务浏览器">'+
   '<div class="tb-head"><strong>'+globe+'任务浏览器</strong><span role="status" class="tb-status"></span>'+
   '<button type="button" class="text-button" data-task-browser-toggle aria-controls="task-browser-body" aria-expanded="true">收起</button></div>'+
   '<div class="tb-body" id="task-browser-body"><div class="tb-location"></div>'+
   '<button type="button" class="tb-screen" data-task-browser-zoom aria-label="放大浏览器画面" hidden>'+
   '<img data-task-browser-frame alt="本次任务的浏览器画面"><span>'+expand+'放大</span></button>'+
   '<div class="tb-info"><strong></strong><p></p></div>'+
   (waiting&&handoff&&!restart&&!(retry&&legacyMenuStop(waiting))?'<div class="tb-handoff">'+button(handoff,g,waiting)+'</div>':'')+
   (retry?actions:'')+researchList(g,esc)+'<ol class="tb-steps" aria-label="本轮总控浏览记录" hidden></ol>'+
   (retry?'':actions)+'</div></aside>';
 }
 function connected(v){return v===current&&active()&&v.el.isConnected&&!document.hidden;}
 function paint(v){
  const {el,g,record}=v;
  const site=el.dataset.handoff||record?.site||el.dataset.site;
  const name=siteName(g,site),list=visits(g);
  const counted=list.map(([key,n])=>siteName(g,key)+' '+n+' 次').join('、');
  const blocked=g.flow.nodes.find(n=>['failed','needs_input','needs_capability'].includes(n.status));
  const handoff=el.dataset.handoff;
  const ended=['ended','unavailable'].includes(record?.status);
  const running=!!record&&!ended;
  const final=['completed','review'].includes(g.stage);
  let badge,title,hint,tone='';
  const progress=g.flow.nodes.filter(n=>n.browserProgress&&n.browserProgress.runId===n.runId);
  const coverage=g.flow.nodes.find(n=>n.reportCoverage?.runId&&n.reportCoverage.runId===n.runId&&n.status==='succeeded')?.reportCoverage;
  const latest=progress.find(n=>n.status==='running')?.browserProgress;
  const research=researchNode(g);
  const native=site==='tmall'&&g.tmallBrowser==='chrome';
  const plugin=extension(site)||reportSites.includes(site)&&(!!blocked?.browserHandoffIssue||!state.agentBrowser&&handoff&&state.agentBrowserStatus?.reportExtension);
  const restart=recoverableReportStep(g,blocked);
  if(restart){
   badge='取数暂停';tone='attention';
   const saved=restart==='recheck'&&Object.values(blocked.reportSavedRows||{}).reduce((sum,n)=>sum+n,0);
   title=saved&&blocked.stageArtifactId?'已核对原始行，请查看阶段报告中的缺口':
    saved?'已保存 '+saved+' 行原始记录，待核对与本题的关系':restart==='decision'?'旧版未能匹配当前网页的操作或引用':
    restart==='recheck'?'本轮未取得可核实的数据行':restart==='empty'?'三站报表尚未核实':
    restart==='route'?'生意参谋 · 旧版未识别报表地址':restart==='limit'?'已达到旧版浏览次数上限':'报表连接信息已更新';
   const summary=saved?'符合目标的原始行可用于局部分析，尚缺的依据会从已授权来源补查。':restart==='recheck'?(research?'各站缺口见下方。':blocked.reportGaps.join('\n')+'\n')+'已核实的历史日报会保留。':counted?'上次访问了'+counted+'。':'尚未取得报表证据。';
   hint=summary+(restart==='empty'||restart==='route'?'请确认已加载 Chrome 插件 v1.14.10。':'')+'点击「重新取数并继续」或回复「继续」，总控会按当前授权'+(restart==='recheck'?'重新核对当前页面，复用已核实的日期，补取缺少的数据。':'重新规划取数。');
  }else if(blocked?.capability==='browser.investigate'&&/本轮浏览器调用预算已用完/.test(blocked.error)){
   badge='取数暂停';tone='attention';title='本轮可用于浏览的调用次数已用完';
   hint='本轮已用 '+g.flow.calls+' / '+g.flow.policy.maxCalls+' 次，后续步骤需要预留次数。可在「任务流 → 总控执行设置」查看上限，再重新规划。';
  }else if(research&&!handoff&&!g.paused&&!running&&!record?.image&&!el.querySelector('[data-flow-retry]')){
   ({badge,title,hint,tone}=researchInfo(g,research,final,counted));
  }else if(site==='1688'&&g.supplyBrowser==='chrome'&&!g.paused&&!final&&g.flow.nodes.some(n=>n.status==='needs_input'&&n.capability==='sourcing.1688')){
   badge='1688 · 本机 Chrome';tone='attention';title='等待 1688 搜索结果';
   hint='请保留工作台和 1688 搜索页。遇到验证时请在 1688 原页操作，取得有效报价后任务会继续。';
  }else if(native&&!g.paused&&!final&&(handoff||!blocked)){
   badge='天猫 · 本机 Chrome';tone=handoff?'attention':'live';
   title=handoff?'天猫评价读取暂停':'正在用本机 Chrome 读取天猫评价';
   hint=handoff?(blocked?.error||'请查看该任务打开的天猫标签页。')+' 请保留原天猫标签页，完成验证后回到本任务。5 分钟内会自动检查，若仍暂停可点击下方按钮。':
    '请保留工作台和天猫标签页。遇到验证时，请直接在天猫页面操作。';
  }else if(!state.agentBrowser&&!plugin){
   ({title,hint}=startup());
   badge=title.replace('工作台浏览器','');tone='attention';
  }else if(g.paused){
   badge='已暂停';title='等待恢复任务';hint='恢复执行后，任务会按需继续访问网页。';
  }else if(handoff){
   badge=name+' · 待处理';tone='attention';
   title=blocked?.browserHandoff?'需要你完成登录或验证':'网页采集尚未完成';
   hint=blocked?.browserHandoff?'登录画面仅在接管窗口显示。完成后点「保存并继续任务」。':'可接管浏览器登录后继续。若网站限制访问，请核对网络或补充资料。';
   if(blocked?.browserHandoffIssue==='popup'){
    title=name+' · 报表控件受遮挡';
    hint='点「接管浏览器」核对原页。若没有弹窗，请把目标控件滚到页面中间再交还。';
   }else if(plugin){
    const issue=blocked?.browserHandoffIssue;
    title=issue==='login'?'请在 Chrome 中完成'+name+'登录或验证':name+' · 需要处理网站访问';
    hint=blocked?.error||'请点「接管浏览器」检查该网站。完成后工作台会自动继续原任务。';
    if(el.querySelector('[data-flow-retry]')){
     title=name+(legacyMenuStop(blocked)?' · 可由总控重新选榜':' · 未能读取页面');
     hint=(legacyMenuStop(blocked)?'总控会重新查看菜单并按任务选择榜单。':reportIssues[issue]||hint)+'可点「从此步继续」或回复「继续」重试。';
    }
   }
  }else if(plugin&&latest&&!blocked&&!final){
   badge=latest.site+' · Chrome 插件';tone='live';title='总控正在浏览网页';
   const actions=latest.siteActions??latest.actions?.filter(step=>step.site===latest.site).length??0;
   const monitor=latest.monitor;
   const activity=monitor?pagePosition(monitor)+'点击 '+monitor.clicks+' 次 · 滚动 '+monitor.scrolls+' 次 · 去重后 '+monitor.rows+' 行（本次新增 '+monitor.added+' 行）':
    '本站网页操作 '+actions+' 次';
   hint=latest.message+(g.flow.policy?.guidedReports?'。'+activity+' · 本轮已调用 '+g.flow.calls+' 次。':'');
   if(monitor?.filterGap)hint+=monitor.filterGap;
  }else if(coverage&&!blocked&&!running&&!record?.image&&!g.flow.nodes.some(n=>n.reportGaps?.length)){
   badge=counted?'逐日数据已核实':'已复用报表库';
   title=counted?'报表库 · 本轮逐日覆盖情况':'已从报表库读取核实过的数据';
   hint=coverage.summaries.join('\n');
  }else if(plugin&&!final&&!blocked&&!counted&&!el.querySelector('[data-flow-retry]')){
   badge=name+' · Chrome 插件';title='正在访问网站';
   hint='请保持工作台与 Chrome 标签页打开。遇到登录或验证时会提醒你。';
  }else if(el.querySelector('[data-flow-retry]')){
   badge=name+' · 读取中断';tone='attention';title='可以继续读取报表';hint=interruptedReport(g,blocked)?
    '点击「从此步继续」或回复「继续」，总控会重新读取页面。':'点击「从此步继续」重试。遇到登录或验证时，请接管浏览器。';
  }else if(v.error){
   badge='连接中断';title='暂时无法读取画面';hint='正在重新连接。可在执行步骤中查看任务进度。';tone='attention';
  }else if(running){
   badge=name+' · 浏览中';tone='live';
   title=record.status==='opening'?'正在打开'+name:record.status==='scrolling'?'正在滚动网页':hostAction[record.host]||'正在读取可见报表';
   hint=custom(site)?'正在读取授权入口的可见表格。只在接管时显示网页。':record.image?'画面随网页操作更新。需要验证时可以接管。':'等待网页画面，登录和验证页面会单独提示。';
  }else if(record?.status==='unavailable'){
   badge='打开失败';tone='attention';title='未能打开'+name;hint='请查看执行步骤，核对网站访问和网络状态。';
  }else if(g.flow.nodes.some(n=>n.reportGaps?.length)){
   const report=g.flow.nodes.find(n=>n.reportGaps?.length);
   badge='报表取数有缺口';tone='attention';title=report.status==='succeeded'?'已取到部分报表数据':'尚未完成报表取数';
   hint=report.reportGaps.join(' ');
  }else if(ended||counted){
   badge=(!record&&list.length>1?'':name+' · ')+'浏览已结束';title=record?.image?'最后画面':'本次浏览已结束';
   hint=(counted?'访问记录 · '+counted+'。':'')+(record?.image?'画面仅短时保留。':'结果请见讨论或执行步骤。');
  }else if(g.flow.status==='awaiting_context'&&el.querySelector('[data-browser-entry]')){
   badge='等待说明';title='可以先打开网站';
   hint='要让总控自动查询，请在讨论中说明网站、商品和要查的内容。';
  }else if(blocked||g.flow.status==='planning_failed'||g.flow.status==='awaiting_context'||final){
   badge='未打开网页';title=final?'本轮没有可显示的浏览记录':'任务尚未进入网页操作';hint=final?'只有工作台浏览器实际访问网站时才会显示画面。':'请先在讨论或执行步骤中处理当前提示。';
  }else{
   badge=name+' · 待执行';title=g.flow.nodes.length?'等待浏览器步骤':'总控正在规划任务';
   hint=custom(site)?'如需登录，请接管浏览器。常用网站的页面仅在接管时可见。':'访问'+name+'时会自动显示画面。'+(reportSites.includes(site)?'如需登录或验证，请按提示接管浏览器。':'公开页面可直接浏览，无需提前登录。');
  }
  const open=v.open??(!!record||!!handoff||!!el.querySelector('[data-flow-retry]')||!final&&!g.paused&&(!counted||research?.status==='running'));
  el.dataset.open=String(open);
  el.dataset.tone=tone;
  const toggle=el.querySelector('[data-task-browser-toggle]');
  toggle.textContent=open?'收起':'展开';
  toggle.setAttribute('aria-expanded',String(open));
  el.querySelector('.tb-body').hidden=!open;
  const status=el.querySelector('.tb-status');
  const recoveries=progress.flatMap(n=>n.browserProgress.recoveries||[]);
  if(recoveries.length&&!restart&&!handoff){
   const corrections=recoveries.reduce((sum,r)=>sum+r.count,0);
   hint+=' 自动核对 '+corrections+' 次，详情见排错记录。';
  }
  if(status.textContent!==badge)status.textContent=badge;
  const show=!!record?.image&&!handoff&&!g.paused&&state.agentBrowser;
  const location=el.querySelector('.tb-location');
  location.textContent=show?record.host+'  ·  '+(ended?'最后画面':'只读画面')+'  '+new Date(record.at).toLocaleTimeString('zh-CN',{hour12:false,timeZone:'Asia/Shanghai'}):'';
  location.hidden=!show;
  const img=el.querySelector('img');
  img.parentElement.hidden=!show;
  if(show&&open&&img.getAttribute('src')!==record.image)img.src=record.image;
  if(!show||!open)img.removeAttribute('src');
  el.querySelector('.tb-info strong').textContent=title;
  el.querySelector('.tb-info p').textContent=hint;
  const steps=el.querySelector('.tb-steps'),moves=progress.flatMap(n=>n.browserProgress.actions||[]).slice(-12);
  steps.hidden=!moves.length;
  if(moves.length)steps.innerHTML=moves.map((m,i)=>{
   const status=m.status==='observed'?'已读取更新':m.status==='reobserved'?'已重新观察':m.status==='unchanged'?'页面未变':
    m.status==='pending'&&latest?.actions.includes(m)?'等待读取':'未确认结果';
   return '<li><span>'+(i+1)+'</span><b>'+esc(m.label)+'</b><small>'+esc(m.site)+' · '+status+'</small></li>';
  }).join('');
  for(const link of el.querySelectorAll('[data-browser-entry]'))link.hidden=running||g.paused||!!latest;
  if(zoom){
   if(!show||!open)zoom.close();
   else{
    zoom.querySelector('span').textContent=location.textContent;
    zoom.querySelector('img').src=record.image;
   }
  }
 }
 function schedule(v,delay){
  clearTimeout(v.timer);
  if(connected(v)&&state.agentBrowser&&!manual())v.timer=setTimeout(()=>poll(v),delay);
 }
 async function poll(v){
  if(!connected(v)||manual()||v.reading)return;
  v.reading=true;
  const {g}=v;
  try{
   const record=await request('observe',{goalId:g.id,version:g.version,knownFrame:v.record?.frameId},6000);
   if(!connected(v)||manual())return;
   if(record.frameId&&record.frameId===v.record?.frameId)record.image=v.record.image;
   if(record.image&&!/^data:image\/jpeg;base64,[a-zA-Z0-9+/]+=*$/.test(record.image))delete record.image;
   v.record=valid(record.site)&&v.g.flow.nodes.some(n=>n.id===record.nodeId&&n.runId===record.runId)?record:null;
   v.error=false;
  }catch{
   if(!connected(v))return;
   v.error=true;v.record=null;
  }finally{
   v.reading=false;
   if(connected(v)&&!manual()){
    paint(v);
    if(v.record||v.error||v.g.flow.nodes.some(n=>n.status==='running')&&!v.g.paused)
     schedule(v,v.error?3500:v.record?.status==='ended'?1600:950);
   }
  }
 }
 function tick(){
  const el=document.querySelector('[data-task-browser]');
  const g=el&&state.goals.find(goal=>goal.id===el.dataset.taskBrowser&&String(goal.version)===el.dataset.version);
  if(!g||!active()||document.hidden||manual()){reset();return;}
  const key=g.id+'/'+g.version;
  if(current?.key!==key){reset();current={key,record:null};}
  const v=current;
  if(v.el===el&&v.plugin===extension(el.dataset.site))return;
  v.plugin=extension(el.dataset.site);
  v.el=el;v.g=g;
  if(!state.agentBrowser||!g.flow.nodes.some(n=>n.id===v.record?.nodeId&&n.runId===v.record?.runId))v.record=null;
  paint(v);
  schedule(v,0);
 }
 document.addEventListener('click',event=>{
  const v=current;
  if(!v||!connected(v)||!v.el.contains(event.target))return;
  if(event.target.closest('[data-task-browser-toggle]')){
   v.open=v.el.dataset.open!=='true';
   paint(v);
  }else if(event.target.closest('[data-task-browser-zoom]')&&v.record?.image&&!zoom){
   const dialog=zoom=document.createElement('dialog');
   dialog.className='tb-zoom';
   dialog.setAttribute('aria-label','任务浏览器大图');
   dialog.innerHTML='<header><span></span><button type="button" class="secondary">关闭</button></header><img alt="本次任务的浏览器画面">';
   dialog.querySelector('button').onclick=()=>dialog.close();
   dialog.onclose=()=>{dialog.remove();if(zoom===dialog)zoom=null;};
   document.body.append(dialog);paint(v);dialog.showModal();
  }
 });
 document.addEventListener('visibilitychange',tick);
 window.addEventListener('pagehide',reset);
 window.addEventListener('pageshow',tick);
 return {panel,tick};
}
