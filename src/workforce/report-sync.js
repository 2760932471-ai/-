import {createHash} from 'node:crypto';
import {reportSelector} from '../browser/report-sites.js';
import {navigationLabel,navigationUrl} from '../browser/report-navigation.js';
import {createMarketTarget} from './report-market.js';
import {reportRowDay} from './report-store.js';

const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export function recentReportDays(now=Date.now()){
 // Completed civil days in China. Never include today's partial trading day.
 const local=now+8*3600000;
 return Array.from({length:5},(_,i)=>new Date(local-(i+1)*86400000).toISOString().slice(0,10));
}

const datedLabel=label=>/^(?:\d{4}[-年]|近\d+[日天]|昨天|昨日|前天)/.test(label);
function dateOf(label,days){
 if(['昨天','昨日'].includes(label))return days[0];
 if(label==='前天')return days[1];
 return reportRowDay(['日期'],[label]);
}

// An empty attempt has no report_paths entry. On explicit resume only,
// use the previous run's successful menu transitions as hints. Never
// replay a filter, date, pagination, scroll, stale ref or guessed URL.
function resumeMenus(site,trace){
 if(!Array.isArray(trace))return [];
 const readOnly={
  'agent-browser-dmp':/^(?:进入后台|进入达摩盘|市场|市场分析|市场榜单|市场排行|市场排名)(?:NEW)?$/,
  'agent-browser-sycm':/^(?:市场|市场洞察|市场排行|市场排名|搜索排行|搜索分析|搜索词分析)(?:NEW)?$/,
  'agent-browser-chanmama':/^(?:商品|商品榜|商品榜单)$/,
  'agent-browser-bi':/^(?:竞店监控|竞店上新监控|上新监控|竞店上新|竞品分析)(?:NEW)?$/
 }[site.id];
 if(!readOnly)return [];
 let bound=false;
 const route=[];
 for(const [i,step] of trace.entries()){
  if(step.phase==='browser_site_selected'){
   bound=step.siteId===site.id&&step.siteRevision===site.revision&&step.connectorId===site.executorId&&step.entryUrl===site.endpoint;
   continue;
  }
  if(!bound||step.phase!=='browser_action'||step.action!=='click'||step.siteName!==site.name||
     !navigationLabel(step.label)||!readOnly.test(step.label))continue;
  const from=trace[i-1],to=trace[i+1];
  if(from?.phase!=='browser_observation'||from.snapshotId!==step.snapshotId||from.siteName!==site.name||
     to?.phase!=='browser_observation'||to.siteName!==site.name||to.outcome!=='observed'||
     !navigationUrl(site.endpoint,from.url)||!navigationUrl(site.endpoint,to.url))continue;
  if(!route.some(item=>item.label===step.label))route.push({url:from.url,label:step.label});
 }
 return route;
}

// No raw URLs, credential material, control handles or model text are stored
// as navigation hints. A saved step is usable only on a matching live screen.
export function createReportSync(store,site,goal,category,days=[],resumeTrace,optionalDays=false,mission,muyaju=false,qualitative=false){
 const selector=reportSelector(site.id.slice('agent-browser-'.length),goal,true);
 const key=digest([site.id,site.revision,site.executorId,site.executorRevision,site.endpoint,
  selector,category||'',...(mission?.fallbackCategory?['fallback',mission.fallbackCategory]:[]),...(mission?['research',mission.subject,...[...mission.signals].sort()]:[]),...(site.id==='agent-browser-dmp'&&(category==='卫浴'||!category&&goal.includes('卫浴'))?['verified-parent']:[]),goal.replace(/强制刷新|重新采集|全量刷新|不(?:用|使用)缓存/g,'')
   .replace(/^[，。；,;\s]+|[，。；,;\s]+$/g,'').replace(/\s+/g,' ')]);
 const signature=page=>digest([page.url,page.scopeHash,page.title,page.controls.map(c=>c.label),page.scroll]);
 const route=[],attempted=new Set();
 const fresh=/强制刷新|重新采集|全量刷新|不(?:用|使用)缓存/.test(goal);
 let cached,reused=0,previous=[],revalidated=0,interrupted=false;
 try{
  cached=store?.lookup(key)?.route;
  if(days.length&&!fresh)previous=store?.days(key,days).filter(r=>r.complete)||[];
 }catch{/* A live read remains possible if local storage is unavailable. */}
 const completed=new Set(previous.map(r=>r.day));
 const missing=()=>days.filter(d=>!completed.has(d));
 const priorArtifacts=()=>previous.flatMap(r=>r.artifacts).map(file=>({...file,browserObservation:{
  ...file.browserObservation,sync:{...file.browserObservation.sync,fromStore:true,complete:true}
 }}));
 const market=site.id==='agent-browser-dmp'?createMarketTarget(goal,category,optionalDays?()=>[]:missing,selectDay,mission?.subject,optionalDays,muyaju&&(mission||true),qualitative):null;
 const hints=resumeMenus(site,resumeTrace);
 function next(page,preferred){
  if(page.blocked||page.market||page.tables.length||page.scroll?.report){
   hints.length=0;cached=null;return;
  }
  // An existing tab may already be halfway through the same route.
  for(let i=hints.length-1;i>=0;i--){
   const {url,label}=hints[i];
   if(url!==page.url)continue;
   const controls=page.controls.filter(c=>c.label===label&&c.actions.includes('click'));
   if(controls.length!==1)continue;
   // A channel guide may independently select this same verified menu.
   // Never let history override a different live selection.
   if(preferred&&(preferred.action!=='click'||preferred.ref!==controls[0].ref))continue;
   hints.splice(0,i+1);
   cached=null;reused++;
   return {action:'click',ref:controls[0].ref,label};
  }
  if(preferred)return;
  hints.length=0;
  const step=cached?.[route.length];
  if(!step||page.blocked||page.tables.length||signature(page)!==step.signature||datedLabel(step.label)){
   cached=null;return;
  }
  const {value,label}=step;
  if(value&&page.scroll?.[value]===true){
   reused++;return {action:'scroll',value,label};
  }
  const matches=page.controls.filter(c=>c.label===label&&c.actions.includes('click'));
  if(!value&&matches.length===1&&navigationLabel(label)){
   reused++;return {action:'click',ref:matches[0].ref,label};
  }
  cached=null;
 }
 function interrupt(){
  hints.length=0;
  cached=null;
  route.length=0;
  interrupted=true;
 }
 function note(page,decision){
  if(!decision.label||/^(?:第一页|下一页|下页|下一屏|加载更多)$/.test(decision.label))return;
  if(datedLabel(decision.label))attempted.add(decision.label);
  if(!interrupted&&!page.tables.length&&!attempted.size)route.push({signature:signature(page),label:decision.label,
   ...(decision.action==='scroll'?{value:decision.value}:{})});
 }
 function selectDay(page){
  const wanted=missing();
  if(!wanted.length||page.blocked||page.monitor?.stop)return;
  const controls=page.controls.filter(c=>c.actions.includes('click')&&!attempted.has(c.label));
  for(const day of wanted){
   const options=controls.filter(c=>dateOf(c.label,days)===day);
   if(options.length===1)return {action:'click',ref:options[0].ref,label:options[0].label};
  }
 }
 // A landing report often defaults to a seven-day summary or the
 // previously selected day. Prefer a unique missing date on that board.
 function focusDay(page){
  if(optionalDays||!days.length||page.tables.length!==1||!page.scroll?.report||page.blocked||page.monitor?.stop)return;
  const [header,...rows]=page.tables[0];
  const dates=rows.map(row=>reportRowDay(header,row,site.id));
  if(dates.some(d=>missing().includes(d)))return;
  const period=header.findIndex(h=>/^(统计周期|统计窗口|时间窗口)$/.test(h));
  if(!dates.every(Boolean)&&!(period>=0&&rows.every(r=>/^近\d+[天日]$/.test(r[period]))))return;
  const next=selectDay(page);
  if(next)return next;
  const options=page.controls.filter(c=>/^近5[日天]$/.test(c.label)&&c.actions.includes('click')&&!attempted.has(c.label));
  if(options.length===1&&missing().length===days.length)return {action:'click',ref:options[0].ref,label:options[0].label};
 }
 // A complete, static table can be revalidated without another long scroll.
 // The digest covers the entire projected table, including its offscreen tail.
 function unchanged(page){
  const sc=page.scroll;
  if(!store||fresh||page.blocked||page.tables.length!==1||!page.scopeHash||!sc?.contentHash||
     !sc.report||!sc.down||sc.up||sc.truncated||sc.more||page.controls.some(c=>/下一页|加载更多|下页/.test(c.label)))return;
  let prior;
  try{prior=store.read(key,page.scopeHash);}catch{return;}
  if(!prior?.complete||prior.rows.length!==sc.contentRows)return;
  const header=page.tables[0][0],signature=JSON.stringify(header);
  if(prior.rows.some(r=>r.url!==page.url||JSON.stringify(r.header)!==signature))return;
  const table=[header,...prior.rows.map(r=>r.cells)];
  if(digest(table)!==sc.contentHash||page.tables[0].slice(1).some(c=>!table.some(r=>JSON.stringify(c)===JSON.stringify(r))))return;
  return prior;
 }
 function expand(artifacts,matches){
  for(const file of artifacts){
   const o=file.browserObservation,prior=matches.get(o.snapshotId);
   if(!prior||o.tables.length!==1||o.batches?.length>1)continue;
   const table=[o.tables[0][0],...prior.rows.map(r=>r.cells)];
   o.citations=o.citations.map(c=>({...c,row:table.findIndex(r=>JSON.stringify(r)===JSON.stringify(o.tables[0][c.row]))}));
   delete o.batches;
   o.tables=[table];o.revalidatedFrom=prior.observedAt;
   file.body=table.map(row=>row.join('\t')).join('\n');
   file.scope='已核对静态报表全部 '+prior.rows.length+' 行的内容摘要。沿用 '+prior.observedAt+' 的相同数据。';
   revalidated+=prior.rows.length;
  }
 }
 function commit(artifacts,complete){
  if(artifacts.some(a=>a.browserObservation.sync?.marketScope))complete=false;
  let counts,failed=false;
  try{
   if(store&&artifacts.every(a=>a.scopeHash)){
    counts=store.save(key,{route,artifacts,complete});
    // A rolling report can return prior days alongside the missing day.
    // Replace their indices too, and never append the same day twice.
    for(const day of days){
     const sources=new Set(artifacts.filter(a=>a.browserObservation.tables.some(([header,...rows])=>
      rows.some(row=>reportRowDay(header,row,site.id)===day))).map(a=>a.scopeHash));
     // Two unrelated filters for one day must never be stitched together.
     if(sources.size!==1)continue;
     const [scopeHash]=sources;
     if(store.saveDay(key,{day,scopeHash,artifacts,complete})&&complete){
      completed.add(day);
      previous=previous.filter(p=>p.day!==day);
     }
    }
   }
  }catch{failed=true;}
  const summary=(reused?'复用 '+reused+' 步导航。':'')+(revalidated?'静态表摘要一致，复用 '+revalidated+' 行。':'')+
   (counts?'报表库新增 '+counts.inserted+' 行，更新 '+counts.updated+' 行，未变 '+counts.unchanged+' 行。'+
    (counts.removed?'本次不再出现 '+counts.removed+' 行。':''):'未写入报表库，仅保留本次取证。')+
   (failed?'增量记录未能全部保存。':'');
  for(const file of artifacts){
   delete file.scopeHash;
   const marketScope=file.browserObservation.sync?.marketScope;
   file.browserObservation.sync={reused,complete,counts,revalidated,...(marketScope?{marketScope}:{})};
  }
  return {reused,complete,counts,revalidated,summary};
 }
 function coverage(){
  if(!days.length)return {};
  const absent=missing(),covered=days.filter(d=>completed.has(d));
  const gap=absent.length?'尚未核实逐日数据 '+absent.join('、')+'。':'';
  return {days:covered,missingDays:absent,cachedDays:previous.map(r=>r.day),gap,
   summary:'近 5 日已核实 '+covered.length+' 天'+(covered.length?'（'+covered.join('、')+'）':'')+'，其中复用 '+previous.length+' 天。'+gap};
 }
 function followingDay(page){
  if(optionalDays)return;
  return market&&page.market?market.nextDay(page):selectDay(page);
 }
 return {next,note,interrupt,commit,coverage,missing,priorArtifacts,unchanged,expand,followingDay,focusDay,market};
}
