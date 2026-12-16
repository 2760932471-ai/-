import {createHash} from 'node:crypto';
import {navigationUrl} from '../browser/report-navigation.js';
import {recentReportDays} from './report-sync.js';

// A checkpoint is a receipt for one finished investigation in this task,
// not a general report cache. Never restore a tab, command or login from it.
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const reportDate=now=>recentReportDays(now)[0];
function validArtifact(file,site){
 const o=file?.browserObservation;
 if(!o?.supervised||o.siteId!==site.id||o.siteRevision!==site.revision||o.siteName!==site.name||
    !o.snapshotId||!Number.isFinite(Date.parse(o.observedAt))||!file.evidence||
    navigationUrl(site.endpoint,file.evidence)!==file.evidence||typeof o.sync?.complete!=='boolean'||
    !Array.isArray(o.tables)||!Array.isArray(o.citations)||!o.citations.length||!Array.isArray(o.quotes))return false;
 return o.citations.length===o.quotes.length&&o.citations.every((ref,i)=>{
  const {table,row}=ref||{};
  if(!Number.isSafeInteger(table)||table<1||!Number.isSafeInteger(row)||row<1)return false;
  const cells=o.tables[table-1]?.[row];
  return Array.isArray(cells)&&cells.length&&cells.length===o.tables[table-1][0]?.length&&
   cells.some(v=>String(v).trim())&&cells.join('\t')===o.quotes[i];
 });
}

// 0.56.1 marked every earlier station's artifact partial when a later
// station blocked. Recover only a delivered, cited site batch whose original
// run, binding, scope, observation and final station receipt can be matched.
function previousReceipt(site,index,mission,mode,day,options){
 const trace=options.resumeTrace,files=options.resumeArtifacts;
 if(!Array.isArray(trace)||!Array.isArray(files)||trace.some(e=>!e))return;
 const station=e=>e.phase==='report_research'&&e.index===index&&e.mode===mode&&e.planned?.[index]===site.name;
 const start=trace.find(e=>station(e)&&e.progress?.status==='reading'&&e.progress.question===mission?.question&&
  e.progress.criterion===mission?.enoughWhen);
 const end=trace.find(e=>station(e)&&['done','sample','gap'].includes(e.progress?.status));
 if(!start||!end||trace.indexOf(end)<=trace.indexOf(start))return;
 const section=trace.slice(trace.indexOf(start)+1,trace.indexOf(end));
 if(!section.some(e=>e.phase==='browser_site_selected'&&e.siteId===site.id&&e.siteName===site.name&&
  e.siteRevision===site.revision&&e.connectorId===site.executorId&&e.entryUrl===site.endpoint))return;
 const artifacts=files.filter(a=>a?.browserObservation?.siteId===site.id).map(({title,body,evidence,scope,browserObservation})=>
  ({title,body,evidence,scope,browserObservation}));
 if(!artifacts.length||!artifacts.every(file=>{
  const o=file.browserObservation;
  return validArtifact(file,site)&&reportDate(Date.parse(o.observedAt))===day&&section.some(e=>
   e.phase==='browser_observation'&&e.connectorId===site.executorId&&e.revision===site.executorRevision&&e.siteName===site.name&&
   e.snapshotId===o.snapshotId&&e.url===file.evidence&&e.at===o.observedAt&&e.rows>0);
 }))return;
 const gap=options.resumeGaps?.find(g=>typeof g==='string'&&g.startsWith(site.name+' '))?.slice(site.name.length+1);
 const progress=end.progress;
 const limitedEvidence=progress.status==='gap'||!!gap||progress.status==='sample';
 return {artifacts,progress,limitedEvidence,reportGap:gap||(limitedEvidence?'沿用上次已核实的样本，未确认完整范围。':''),
  summary:progress.summary};
}

export function reportCheckpoint(site,index,mission,mode,input,options){
 const scope=options.reportScope;
 if(!scope?.goalId||!scope.nodeId||!Number.isSafeInteger(scope.version)||!site.supervised||!site.monitored)return;
 const day=reportDate(options.reportNow);
 const signature=hash([scope.goalId,scope.version,scope.nodeId,input.goal,input.muyajuProcess?.category,
  mission,mode,day,site.id,site.name,site.endpoint,site.revision,site.executorId,site.executorRevision]);
 const valid=entry=>Array.isArray(entry.artifacts)&&entry.artifacts.length>0&&entry.artifacts.every(file=>validArtifact(file,site));
 const seen=new Set(),batches=[];
 const key=(page,header,row)=>hash([page.url,page.scopeHash,page.title,header,row]);
 function read(){
  if(site.loginRequired)return;
  if(!options.stageOnly&&/强制刷新|重新采集|全量刷新|不(?:用|使用)缓存/.test(input.goal))return;
  const saved=options.reportCheckpoints?.[site.id];
  let entry;
  if(saved){
   const {digest,...payload}=saved;
   if(signature!==payload.signature||site.id!==payload.siteId||hash(payload)!==digest||!valid(payload))return;
   if(payload.inProgress&&!options.stageOnly){
    // An interrupted observation is available to the preview, never a
    // finished answer. Retain its original coordinates across retries.
    for(const file of payload.artifacts){
     batches.push(file);
     const o=file.browserObservation;
     for(const [header,...rows] of o.tables)for(const row of rows)
      seen.add(key({url:file.evidence,title:file.title,scopeHash:o.sync.scopeHash},header,row));
    }
    return;
   }
   entry=payload;
  }else entry=previousReceipt(site,index,mission,mode,day,options);
  if(!entry)return;
  // A study may end with a useful sample. A partial export or a daily
  // import still needs its missing pages/dates via the ordinary sync path.
  if(!options.stageOnly&&mode!=='study'&&(entry.reportGap||entry.limitedEvidence||
     entry.artifacts.some(a=>!a.browserObservation.sync.complete)))return;
  const {artifacts,progress,summary,reportGap,limitedEvidence}=structuredClone(entry);
  for(const file of artifacts)file.browserObservation.sync.resumed=true;
  return {status:'succeeded',summary,reportGap,limitedEvidence,artifacts,progress};
 }
 // Keep only projected report cells, not the page, action handles or
 // credentials. Deduplicate overlaps in a scrolling window, retaining a
 // changed value and different filters as distinct observations.
 async function observe(page,progress){
  if(!options.saveReportCheckpoint||!page.tables.length||page.blocked||page.monitor?.filterGap||
     options.stageOnly||navigationUrl(site.endpoint,page.url)!==page.url)return;
  const tables=[],citations=[],quotes=[],positions=new Map();
  // The authorized reader has already projected these tables through
  // reportTables on the server. Keep the observed values independent of
  // the model's proposed metric names and any later citation choices.
  for(const [i,[header,...rows]] of page.tables.entries()){
   if(!header?.length||header.some(h=>/手机|电话|密码|用户ID|买家昵称|身份证|收货|邮箱|地址|账号|订单号|密钥|cookie|token/i.test(h)))continue;
   const path=header.findIndex(h=>/^(?:类目|品类|类目名称)$/.test(h));
   for(const [j,row] of rows.entries()){
    const category=row[path]||page.market?.category;
    if(category&&input.muyajuProcess?.category&&!category.includes(input.muyajuProcess.category))continue;
    if(row.length!==header.length||!row.every(v=>typeof v==='string')||!row.some(v=>/\d/.test(v)))continue;
    const identity=key(page,header,row);
    if(seen.has(identity))continue;
    seen.add(identity);
    if(!positions.has(i))positions.set(i,tables.push([header]));
    const table=positions.get(i);
    citations.push({table,row:tables[table-1].push(row)-1,sourceTable:i+1,sourceRow:j+1,
     snapshotId:page.snapshotId,observedAt:page.observedAt});
    quotes.push(row.join('\t'));
   }
  }
  if(!citations.length)return;
  const note='已保存当前读到的原始行，本站仍待核对。未确认读完或通过独立复核。';
  const file={title:page.title,evidence:page.url,body:note,scope:note,browserObservation:{
   sessionId:page.sessionId,snapshotId:page.snapshotId,observedAt:page.observedAt,supervised:true,
   siteId:site.id,siteName:site.name,siteRevision:site.revision,tables,citations,quotes,
   sync:{complete:false,inProgress:true,scopeHash:page.scopeHash}}};
  if(!validArtifact(file,site))return;
  batches.push(file);
  await save({status:'succeeded',artifacts:batches,summary:note,reportGap:note,limitedEvidence:true},progress,true);
 }
 async function save(result,progress,inProgress=false){
  if(!options.saveReportCheckpoint||result.status!=='succeeded'||!valid(result))return;
  const payload={siteId:site.id,signature,...(inProgress?{inProgress:true}:{}),artifacts:result.artifacts,progress,summary:result.researchSummary||result.summary,
   reportGap:result.reportGap||'',limitedEvidence:!!result.limitedEvidence};
  // The later cross-check and artifact registrar may decorate their own
  // copies. Never let these mutations alter the persisted receipt.
  await options.saveReportCheckpoint(structuredClone({...payload,digest:hash(payload)}));
 }
 return {read,save,observe};
}
