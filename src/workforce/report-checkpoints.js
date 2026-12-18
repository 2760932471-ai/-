import {titleLead,bathroomScope,departmentRow,sinkCategory,sinkRow,sinkScopeFor} from './selection-subject.js';
import {marketSampleScope} from './report-monitor.js';
import {createHash} from 'node:crypto';
import {navigationUrl} from '../browser/report-navigation.js';
import {keywordMatch} from './selection-measures.js';
import {selectionClues,selectionExclusions} from './selection-stage.js';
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

// A cited observation can still answer a narrower question when the
// investigator cannot substantiate the requested comparison. Project only
// eligible rows and keep source coordinates separate from the new indices.
function projectClues(file,site,input){
 const o=file.browserObservation,tables=[],citations=[],quotes=[],positions=new Map();
 const refs=new Map(o.citations.map(c=>[c.table+'-'+c.row,c]));
 const args={goal:input.goal,process:input.muyajuProcess,site,file};
 const rows=selectionClues(args);
 if(!rows.length)return {excluded:selectionExclusions(args)};
 for(const {table,row,quote} of rows){
  const original=o.tables[table-1],citation=refs.get(table+'-'+row);
  if(!positions.has(table))positions.set(table,tables.push([original[0]]));
  const number=positions.get(table);
  citations.push({...citation,table:number,row:tables[number-1].push(original[row])-1});
  quotes.push(quote);
 }
 const scope=(o.sync?.marketScope||'')+'仅作调研线索，未核实完整范围及目标商品的成交归属。'+
  (rows.some(r=>r.related)?'含相关品类或近义检索词，不能据此推算目标商品的需求。':'');
 return {file:{...file,scope,body:[scope,...tables.map(t=>t.map(r=>r.join('\t')).join('\n'))].join('\n'),
  browserObservation:{...o,tables,citations,quotes,sync:{...o.sync,complete:false,inProgress:false,clueOnly:true}}}};
}

export function reportCheckpoint(site,index,mission,mode,input,options){
 const scope=options.reportScope;
 if(!scope?.goalId||!scope.nodeId||!Number.isSafeInteger(scope.version)||!site.supervised||!site.monitored)return;
 const day=reportDate(options.reportNow);
 const sinkScope=mode==='study'?sinkScopeFor(input.muyajuProcess,site.id):'';
 const signature=hash([scope.goalId,scope.version,scope.nodeId,input.goal,input.muyajuProcess?.category,
  ...(sinkScope?[sinkScope]:[]),mission,mode,day,site.id,site.name,site.endpoint,site.revision,site.executorId,site.executorRevision]);
 // Plan/node IDs are deliberately excluded only from this secondary
 // fingerprint. It permits rechecking original cells, never a completion
 // receipt. Versioned grants, brief, category, price and date must still match.
 const projection=scope.binding&&mode==='study'&&mission?hash([scope.goalId,scope.binding,input.goal,
  input.muyajuProcess?.category,input.muyajuProcess?.priceBand,...(sinkScope?[sinkScope]:[]),day,site.id,site.name,site.endpoint,
  site.revision,site.executorId,site.executorRevision]):null;
 // Older tasks acquire their first explicit execution grant on handback.
 // The optional projection below pins an existing grant when one was saved.
 const bounds=hash([input.muyajuProcess?.priceBand,input.muyajuProcess?.channelGuide]);
 const valid=entry=>Array.isArray(entry.artifacts)&&entry.artifacts.length>0&&entry.artifacts.every(file=>validArtifact(file,site));
 const seen=new Set(),batches=[];
 let resumed=false,cursor,prior=[],resumeProgress;
 const key=(page,header,row)=>hash([page.url,page.scopeHash,page.title,header,row]);
 function related(){
  if(!projection||site.loginRequired||options.stageOnly||!options.previousProjection||
     /强制刷新|重新采集|全量刷新|不(?:用|使用)缓存/.test(input.goal))return;
  const entry=options.previousProjection(site.id,projection);
  if(!entry)return;
  const {digest,...payload}=entry;
  if(payload.projection!==projection||payload.siteId!==site.id||!valid(payload)||hash(payload)!==digest||
     !entry.artifacts.every(a=>reportDate(Date.parse(a.browserObservation.observedAt))===day))return;
  // Re-run eligibility for every row after a new question. Never trust
  // prior model decisions, query labels, progress or assertions of coverage.
  if(batches.length)return;
  batches.push(...structuredClone(entry.artifacts));
  const projected=clues();
  if(!projected?.artifacts?.length){batches.length=0;return;}
  return {...projected,projected:true};
 }
 function read(){
  if(site.loginRequired)return;
  if(!options.stageOnly&&/强制刷新|重新采集|全量刷新|不(?:用|使用)缓存/.test(input.goal))return;
  const saved=options.reportCheckpoints?.[site.id];
  let entry;
  if(saved){
   const {digest,...payload}=saved;
   if(signature!==payload.signature||site.id!==payload.siteId||hash(payload)!==digest||
      payload.bounds&&payload.bounds!==bounds||payload.projection&&payload.projection!==projection)return;
   const empty=mode==='study'&&mission&&payload.bounds===bounds&&Array.isArray(payload.artifacts)&&!payload.artifacts.length;
   if(empty&&payload.finishedEmpty===true&&payload.reportGap&&payload.progress?.status==='gap'&&!payload.inProgress){
    if(!options.recoverStudyGaps&&!options.reportRetryEmpty?.includes(site.id))
     return {...structuredClone(payload),status:'succeeded',limitedEvidence:true};
    return;
   }
   if(!valid(payload)&&!(empty&&payload.inProgress&&payload.cursor&&!options.stageOnly))return;
   if(payload.inProgress&&!options.stageOnly){
    resumed=true;
    if(mode==='study'&&mission){
     cursor=structuredClone(payload.cursor);
     prior=structuredClone(payload.artifacts);
     resumeProgress=structuredClone(payload.progress);
    }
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
  return {status:'succeeded',summary,reportGap,limitedEvidence,artifacts,progress,
   ...(artifacts.every(a=>a.browserObservation.sync.clueOnly)?{clueOnly:true}:{})};
 }
 // A fresh result and the interrupted projection can overlap on the same
 // viewport. Retain earlier in-scope rows once, with their original snapshot
 // and source coordinates. These rows never certify a complete ranking.
 function combine(result){
  if(!prior.length||!cursor||result.status!=='succeeded'||!result.artifacts?.length||result.clueOnly)return result;
  const used=new Set(),kept=[];
  const identity=(file,header,row)=>hash([file.evidence,header,row]);
  for(const file of result.artifacts)for(const [header,...rows] of file.browserObservation.tables)
   for(const row of rows)used.add(identity(file,header,row));
  for(const saved of prior){
   const {file}=projectClues(saved,site,input);
   if(!file)continue;
   const o=file.browserObservation,tables=[],citations=[],quotes=[],mapping=new Map();
   for(const c of o.citations){
    const source=o.tables[c.table-1],row=source[c.row],token=identity(file,source[0],row);
    if(used.has(token))continue;
    used.add(token);
    if(!mapping.has(c.table))mapping.set(c.table,tables.push([source[0]]));
    const table=mapping.get(c.table);
    citations.push({...c,table,row:tables[table-1].push(row)-1});
    quotes.push(row.join('\t'));
   }
   if(!citations.length)continue;
   file.body=[file.scope,...tables.map(t=>t.map(r=>r.join('\t')).join('\n'))].join('\n');
   Object.assign(o,{tables,citations,quotes});
   o.sync.resumed=true;
   kept.push(file);
  }
  if(!kept.length)return result;
  const rows=kept.reduce((n,a)=>n+a.browserObservation.citations.length,0);
  const note='接管前已核对的 '+rows+' 行原文按样本保留。';
  return {...result,artifacts:[...result.artifacts,...kept],limitedEvidence:true,
   researchSummary:note+(result.researchSummary||result.summary||'')};
 }
 function clues(){
  if(mode!=='study'||!mission||!batches.length||site.loginRequired||options.stageOnly)return;
  const selected=batches.map(file=>projectClues(file,site,input));
  const artifacts=selected.flatMap(row=>row.file?[row.file]:[]);
  const rows=artifacts.reduce((n,a)=>n+a.browserObservation.citations.length,0);
  if(!rows)return {excluded:selected.map(s=>s.excluded).filter(Boolean).join('，').slice(0,180)};
  const note='已核对 '+rows+' 行相关原文，仅用于局部分析。尚未证实本题要求的完整口径，不能据此认定成交或优先打样。';
  return {status:'succeeded',artifacts,reportGap:note,summary:note,limitedEvidence:true,clueOnly:true,
   progress:{status:'sample',question:mission.question,criterion:mission.enoughWhen,summary:note,rows,subjects:0}};
 }
 // Keep only projected report cells, not the page, action handles or
 // credentials. Deduplicate overlaps in a scrolling window, retaining a
 // changed value and different filters as distinct observations.
 async function observe(page,progress,position){
  if(!options.saveReportCheckpoint||page.blocked||page.monitor?.filterGap||
     options.stageOnly||navigationUrl(site.endpoint,page.url)!==page.url)return;
  if(position&&mode==='study'&&mission)cursor=position;
  const savePosition=async()=>{
   if(!position||!cursor||mode!=='study'||!mission)return;
   await save({status:'succeeded',artifacts:batches,summary:progress.summary||'已保存本站进度。',
    reportGap:'本站尚未核对结束。',limitedEvidence:true},progress,true);
  };
  if(!page.tables.length)return savePosition();
  const target=sinkScope==='水槽'&&site.id==='agent-browser-dmp'?
   sinkCategory(page.market?.category)||input.muyajuProcess?.category:sinkScope||input.muyajuProcess?.category;
  const sample=mode==='study'&&['agent-browser-dmp','agent-browser-sycm','agent-browser-chanmama'].includes(site.id)&&target&&page.marketSample?.target===target?page.marketSample:null;
  const tables=[],citations=[],quotes=[],positions=new Map();
  // The authorized reader has already projected these tables through
  // reportTables on the server. Keep the observed values independent of
  // the model's proposed metric names and any later citation choices.
  for(const [i,[header,...rows]] of page.tables.entries()){
   if(!header?.length||header.some(h=>/手机|电话|密码|用户ID|买家昵称|身份证|收货|邮箱|地址|账号|订单号|密钥|cookie|token/i.test(h)))continue;
   const path=header.findIndex(h=>/^(?:类目|品类|类目名称|商品类目)$/.test(h));
   for(const [j,row] of rows.entries()){
    const category=row[path]||page.market?.category||sample?.category;
    if(mode==='study'&&(sinkCategory(target)||target==='水槽')){
     const item=header.findIndex(h=>/^(?:天猫)?(?:商品|宝贝|产品)(?:名称|标题|名|信息|款式)?$|^品名$/.test(h));
     if(!sinkRow(category,row[item],target))continue;
    }else if(mode==='study'&&bathroomScope(target)){
     const item=header.findIndex(h=>/^(?:天猫)?(?:商品|宝贝|产品)(?:名称|标题|名|信息|款式)?$|^品名$|^(?:搜索词|关键词|搜索关键词|热搜词)$/.test(h));
     if(!departmentRow(category,row[item]))continue;
    }else if(!sample&&category&&target&&!category.includes(target)){
     // A broader category can contain an exact search term. Save it as
     // an observation only. Final scope is checked again per citation.
     const term=header.findIndex(h=>/^(?:搜索词|搜索关键词|搜索关键字|搜索热词|热搜词|关键词)$/.test(h));
     const item=header.findIndex(h=>/^(?:天猫)?(?:商品|宝贝|产品)(?:名称|标题|名|信息|款式)?$|^品名$/.test(h));
     const named=input.muyajuProcess?.qualitative===true&&titleLead(row[item],target,category);
     if(mode!=='study'||!mission||!named&&(term<0||!keywordMatch(row[term],category,input.muyajuProcess,
        header.map((h,k)=>[h,row[k]]))))continue;
    }
    if(row.length!==header.length||!row.every(v=>typeof v==='string')||!row.some(v=>/\d/.test(v)))continue;
    const identity=key(page,header,row);
    if(seen.has(identity))continue;
    seen.add(identity);
    if(!positions.has(i))positions.set(i,tables.push([header]));
    const table=positions.get(i);
    citations.push({table,row:tables[table-1].push(row)-1,sourceTable:sample?.source[i]?.table??i+1,sourceRow:sample?.source[i]?.rows[j]??page.rankingRows?.[j]??j+1,
     snapshotId:page.snapshotId,observedAt:page.observedAt,...(page.monitor?.pageNo?{sourcePage:page.monitor.pageNo}:{})});
    quotes.push(row.join('\t'));
   }
  }
  if(!citations.length)return savePosition();
  const marketScope=sample&&['sink','dmp-fallback','dmp-entry','dmp-observation','dmp-leaf'].includes(sample.channel)?marketSampleScope(sample):sample?.channel==='chanmama'?'蝉妈妈仅按名称筛选同类商品，销量为站外预估。':sample?'在榜单类目「'+sample.category+'」按名称筛选「'+target+'」样本，排名和指标保留原榜口径。':'';
  const note=marketScope+'已保存当前读到的原始行，本站仍待核对。未确认读完或通过独立复核。';
  const file={title:page.title,evidence:page.url,body:note,scope:note,browserObservation:{
   sessionId:page.sessionId,snapshotId:page.snapshotId,observedAt:page.observedAt,supervised:true,
   siteId:site.id,siteName:site.name,siteRevision:site.revision,tables,citations,quotes,
   sync:{complete:false,inProgress:true,scopeHash:page.scopeHash,...(marketScope?{marketScope}:{})}}};
  if(!validArtifact(file,site))return;
  batches.push(file);
  await save({status:'succeeded',artifacts:batches,summary:note,reportGap:note,limitedEvidence:true},progress,true);
 }
 async function save(result,progress,inProgress=false){
  const finishedEmpty=mode==='study'&&mission&&!inProgress&&result.finishedEmpty===true&&
   !!result.reportGap&&progress.status==='gap'&&!result.artifacts?.length;
  if(!options.saveReportCheckpoint||!finishedEmpty&&(result.status!=='succeeded'||!valid(result)&&!(inProgress&&cursor&&!result.artifacts.length)))return;
  const payload={siteId:site.id,signature,bounds,...(projection?{projection}:{}),...(inProgress?{inProgress:true,...(cursor?{cursor}:{})}:{}),
   ...(finishedEmpty?{finishedEmpty:true}:{}),artifacts:result.artifacts,progress,summary:result.researchSummary||result.summary,
   reportGap:result.reportGap||'',limitedEvidence:!!result.limitedEvidence};
  // The later cross-check and artifact registrar may decorate their own
  // copies. Never let these mutations alter the persisted receipt.
  await options.saveReportCheckpoint(structuredClone({...payload,digest:hash(payload)}));
 }
 return {read,save,observe,clues,related,combine,resuming:()=>resumed,position:()=>cursor,previous:()=>resumeProgress};
}
