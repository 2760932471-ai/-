import {marketSampleScope} from './report-monitor.js';

const nextPage=page=>page.controls?.some(c=>c.label==='下一页');
const unconfirmed=page=>page.monitor?.coverage||'尚未核实当前榜单末尾。';

// Use only contiguous projections of one table. A click can change filters
// without changing the canonical URL or the visible column names.
function tableRuns(pages,sessionId){
 const runs=new Map();
 let previous=new Map();
 for(const page of pages){
  const current=new Map();
  if(page.sessionId===sessionId&&!page.blocked){
   const headers=page.tables.map(t=>JSON.stringify(t[0]));
   runs.set(page,headers.map((header,i)=>{
    // A unique header can move when a neighbouring table leaves view.
    // Parallel tables with identical columns must retain their own slot.
    const sample=page.marketSample;
    const slot=sample?[sample.target,sample.category,sample.source[i].table]:
     headers.indexOf(header)===headers.lastIndexOf(header)?null:i;
    const key=JSON.stringify([page.scanId,page.scopeHash,page.url,page.title,header,slot]);
    const run=previous.get(key)||{parts:[],long:false};
    run.parts.push({page,table:i+1});
    run.report||=page.scroll?.report===true;
    run.long||=!!sample||page.scroll?.truncated===true||page.scroll?.more===true||
     run.report&&(run.parts.length>1||page.monitor?.atEnd!==true||page.scroll?.up||nextPage(page));
    if(Number.isSafeInteger(page.scanId))current.set(key,run);
    return run;
   }));
  }
  previous=current;
 }
 return runs;
}

function merge(parts,used){
 const first=parts[0],rows=[first.page.tables[first.table-1][0]],seen=new Map();
 const batches=[],citations=[],quotes=[];
 for(const {page,table} of parts){
  const {snapshotId,observedAt}=page;
  // Source and merged row numbers both start at 1 after the header.
  const positions=page.tables[table-1].slice(1).map(cells=>{
   const key=JSON.stringify(cells);
   if(!seen.has(key)){seen.set(key,rows.length);rows.push(cells);}
   return seen.get(key);
  });
  const source=page.marketSample?.source[table-1]||(page.rankingRows?{table,rows:page.rankingRows}:undefined);
  const sourceTable=source?.table??table;
  const sourcePage=page.monitor?.pageNo?{sourcePage:page.monitor.pageNo}:{};
  batches.push({snapshotId,observedAt,table:sourceTable,rows:positions,...sourcePage,...(source?{sourceRows:source.rows}:{})});
  for(const ref of used.get(page)||[]){
   if(ref.table!==table)continue;
   const row=positions[ref.row-1];
   if(citations.some(c=>c.row===row))continue;
   citations.push({table:1,row,snapshotId,observedAt,sourceTable,sourceRow:source?.rows[ref.row-1]??ref.row,...sourcePage});
   quotes.push(ref.quote);
  }
 }
 return {tables:[rows],batches,citations,quotes};
}

// The selection analyst receives quoted CSV, not the tab-separated preview.
const clipping='单表超过 12000 字符，选品分析仅使用开头的完整行，采集表保留全部已读行。';
export function reportAnalysisGap(artifacts){
 return artifacts.some(file=>file.browserObservation.tables.some(analysisClipped))?clipping:'';
}
function analysisClipped(table){
 const csv=table.map(row=>row.map(cell=>'"'+cell.replaceAll('"','""')+'"').join(',')).join('\n');
 return csv.length>12000;
}

export function collectReportArtifacts({pages,used,sessionId,site,stop}){
 const runs=tableRuns(pages,sessionId),included=new Set(),artifacts=[],gaps=new Set();
 if(stop)gaps.add(stop);
 for(const [page,refs] of used){
  if(!runs.has(page)||new URL(page.url).origin!==new URL(site.endpoint).origin)
   throw Error('报表引用与当前网站或浏览会话不匹配。');
  const artifact=(data,scope,body=page.text)=>artifacts.push({title:page.title,body,evidence:page.url,
   ...(page.scopeHash?{scopeHash:page.scopeHash}:{}),
   browserObservation:{sessionId,snapshotId:page.snapshotId,observedAt:page.observedAt,supervised:true,
    siteId:site.id,siteName:site.name,siteRevision:site.revision,...data},scope});
  const selected=refs.map(({table})=>runs.get(page)[table-1]);
  if(!runs.get(page).some(run=>run.long)){
   const missing=(page.monitor||page.scopeHash)&&page.monitor?.atEnd!==true?unconfirmed(page):'';
   if(missing)gaps.add(missing);
   artifact({tables:page.tables,citations:refs.map(({table,row})=>({table,row,...(page.monitor?.pageNo?{sourcePage:page.monitor.pageNo,sourceTable:table,sourceRow:row}:{})})),quotes:refs.map(r=>r.quote)},
    '仅本次页面可见的业务表格'+(stop||missing?'。'+(stop||'')+missing:page.scopeHash&&page.monitor?.atEnd?'。'+page.monitor.coverage:''));
   continue;
  }
  for(const run of new Set(selected)){
   if(included.has(run))continue;
   const expand=run.long&&run.report;
   if(expand)included.add(run);
   const parts=expand?run.parts:run.parts.filter(p=>p.page===page);
   const last=parts.at(-1).page;
   const data=merge(parts,used),table=data.tables[0];
   const limits=[];
   if(stop)limits.push(stop);
   const sample=last.marketSample;
   if(sample){
    const marketScope=marketSampleScope(sample);
    data.sync={marketScope};
    limits.push(marketScope);
   }else if(parts.some(p=>p.page.scroll?.truncated))limits.push('报表部分行或列被截断。');
   if(parts.every(p=>p.page.scroll?.up===true))limits.push('从表格中段开始读取，未核实上方是否还有数据行。');
   if(last.scroll?.more||nextPage(last))limits.push('页面仍提示有更多数据。');
   if(last.monitor?.atEnd!==true&&!limits.includes(unconfirmed(last)))limits.push(unconfirmed(last));
   const coverage=limits.length?'仅采集到部分可见数据。':last.monitor?.coverage||'已读至当前可见表尾。';
   const analysis=analysisClipped(table)?clipping:'';
   for(const limit of limits)gaps.add(limit);
   const numbered=new Set(data.batches.map(b=>b.sourcePage).filter(Boolean));
   const scope=(numbered.size?'已核对 '+numbered.size+' 个分页。':'')+'本次读取 '+parts.length+' 批，按整行去重后保存 '+(table.length-1)+' 行。'+coverage+limits.join('')+analysis;
   artifact(data,scope,table.map(row=>row.join('\t')).join('\n'));
  }
 }
 // A model excerpt cannot make a verified database capture incomplete.
 const readGap=[...gaps].join('');
 return {artifacts,readGap,gap:readGap+reportAnalysisGap(artifacts)};
}
