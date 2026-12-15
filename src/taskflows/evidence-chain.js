import {evidenceMarkdown} from '../../public/evidence-chain.js';
import {safeEvidenceLink,safeEvidenceText} from '../../public/deliberation.js';

// Build the public record at the step boundary. Never expose the entire model
// response, browsing state, tool input or the list of *proposed* data sources.
const list=value=>Array.isArray(value)?value:[];
function clean(value,n){
 const text=safeEvidenceText(value);
 return text.length<=n?text:text.slice(0,n)+'…';
}
function citation(ref,index){
 if(!ref)return;
 const url=safeEvidenceLink(ref.url||ref.source);
 const title=clean(ref.title||ref.source,200)||(url?new URL(url).hostname:'');
 const quote=clean(ref.quote,1100);
 if(!title||!quote||quote==='（已省略）')return;
 const location=clean(ref.location,400);
 const date=typeof ref.observedAt==='string'?Date.parse(ref.observedAt):NaN;
 const id=clean(ref.id,90);
 return {id:/^[\w.-]+$/.test(id)?id:'ref-'+(index+1),title,quote,
  ...(url?{url}:{}),...(location?{location}:{}),
  ...(Number.isFinite(date)?{observedAt:new Date(date).toISOString()}:{})};
}
function finding(row){
 const conclusion=clean(row?.conclusion,3000);
 if(!conclusion)return;
 const sources=list(row.sources).slice(0,24).map(citation).filter(Boolean);
 const limitations=[...new Set(list(row.limitations).map(x=>clean(x,500)).filter(Boolean))].slice(0,12);
 return {conclusion,sources,limitations,...(!sources.length||row.status==='unverified'?{status:'unverified'}:{})};
}

function studyFinding(study){
 const decision=study.decision||study;
 const cited=new Set(list(decision.ids));
 const sources=list(study.rows).filter(r=>cited.has(r.id)).map(r=>({
  id:r.id,title:r.source,quote:r.text,url:r.url,observedAt:r.observedAt,
  location:r.table&&r.row?'取数表 '+r.table+' · 第 '+r.row+' 行':r.ref
 }));
 const label=decision.choice?.label||study.query&&'查找「'+study.query+'」';
 const reason=decision.reason||study.review?.note||study.method;
 const tentative=study.tentative||study.partial||decision.origin==='trial';
 return {conclusion:[label,reason].filter(Boolean).join('。')||study.summary,
  limitations:[...list(study.missing),decision.counter,tentative?'资料仅支持试验，不能据此推断市场表现。':''],
  ...(tentative?{status:'unverified'}:{}),sources};
}

function offerFinding(pick,step,file){
 const sku=file.sku||step.selection?.sku;
 const row=pick?.offers?.find(r=>r.sku===sku);
 if(!row)return;
 const selected=pick.offerReview?.sku===sku?pick.offerReview:null;
 const against=pick.offers.find(r=>r.sku===selected?.decision?.against);
 const sources=[row,against].filter(Boolean).map(r=>({
  id:'sku-'+r.sku,title:r.title,url:r.url,location:pick.offerSource,
  quote:['展示报价 ¥'+r.price,r.terms,Number.isFinite(r.repurchase)?'回购率 '+r.repurchase+'%':'',
   r.supplierName].filter(Boolean).join(' · '),observedAt:r.observedAt
 }));
 if(row.salesBasis){
  const {period,price,units,source}=row.salesBasis;
  sources.push({title:source,location:'同一 SKU 的销售记录',quote:period+' · '+units+' 件，成交均价 ¥'+price});
 }
 const cost=step.selection;
 const profit=step.capability!=='sourcing.1688';
 const limits=['批发展示价仅供初筛，规格、起订量和阶梯价需要向供应商核对。'];
 if(profit){
  limits.push('单件收益按售价减同规格采购成本及其他费用估算。');
  if(cost?.basis?.retail!=null)limits.push('目标售价 ¥'+cost.basis.retail+' 是试算假设。');
 }
 const conclusion=profit?file.body.split('\n')[0]:selected?.summary||'初选「'+row.title+'」，页面报价 ¥'+row.price+'。';
 return {conclusion,sources,limitations:limits};
}

function reportFinding(file){
 const observation=file.browserObservation;
 if(!observation?.snapshotOnly&&!observation?.supervised)return;
 const tables=list(observation.tables);
 const sources=observation.supervised?list(observation.citations).flatMap(({table,row,observedAt,sourceTable,sourceRow,sample})=>{
  const data=tables[table-1],cells=data?.[row];
  if(!cells||!Number.isInteger(row)||row<1)return [];
  return [{title:file.title,url:file.evidence,observedAt:observedAt||observation.observedAt,
   location:'取数表 '+table+' · 第 '+(row+1)+' 行（含表头）'+
    (sourceRow?' · 原快照表 '+sourceTable+' 第 '+(sourceRow+1)+' 行':'')+(sample?' · 首行示例':''),
   quote:cells.map((cell,j)=>cell?data[0][j]+' '+cell:'').filter(Boolean).join('，')}];
 }):tables.flatMap((table,i)=>{
  const [header,first]=table;
  if(!first||!header)return [];
  return [{title:file.title,url:file.evidence,observedAt:observation.observedAt,
   location:'取数表 '+(i+1)+' · 第 2 行示例',quote:first.map((cell,j)=>cell?header[j]+' '+cell:'').filter(Boolean).join('，')}];
 });
 if(!sources.length)return;
 return {conclusion:'已读取'+file.title+'，共 '+tables.reduce((sum,t)=>sum+t.length-1,0)+' 条数据。',
  sources,limitations:[observation.supervised?(file.scope||'仅限本轮网页可见数据。')+'引用行号按工作台收到的表格计算。':'仅为本次可见行的取数记录。此处列出各表首行，完整结果见该步交付物。']};
}

// Only successful, current producer runs are used. Replanning/invalidation
// supersedes files. Never join matching IDs across different steps or runs.
export function buildEvidenceChain(goal){
 const items=[],snapshots=[];
 if(goal.flow?.refreshNodes?.length)return;
 const files=new Map(goal.artifacts.filter(file=>file.version===goal.version&&file.status!=='superseded').map(file=>[file.id,file]));
 for(const step of goal.flow.nodes){
  if(step.status!=='succeeded'||!step.runId)continue;
  for(const id of list(step.artifactIds)){
   const file=files.get(id);
   if(!file||file.runId!==step.runId||file.taskId!==step.id||file.goalId!==goal.id)continue;
   for(const [i,item] of list(file.evidenceItems).entries()){
    const target=file.browserObservation?.snapshotOnly||file.browserObservation?.supervised?snapshots:items;
    target.push({...item,id:id+'-'+(i+1),step:clean(step.title||file.title,160)});
   }
  }
 }
 // A sampled first row is not a second independent finding for a cited report.
 const cited=new Set(items.flatMap(item=>item.sources.map(ref=>ref.url)).filter(Boolean));
 items.push(...snapshots.filter(item=>!item.sources.every(ref=>cited.has(ref.url))));
 if(items.length)return {version:goal.version,items};
}

export function recordFindings(goal,step,result){
 if(step.status!=='succeeded'||result?.continueAnalysis)return;
 const cap=step.capability;
 for(const file of list(result?.artifacts)){
  let records=[];
  if(cap==='result.compile'){
   // The standalone report must remain understandable outside the task UI.
   const chain=buildEvidenceChain(goal);
   if(chain){
    const appendix=evidenceMarkdown({id:goal.id,version:goal.version,flow:{evidenceChain:chain}});
    file.body+='\n\n'+appendix.replace(/^# 分析证据链/,'## 证据链');
   }
  }else if(cap==='evidence.collect'&&(result.marketBrief||result.decisionBrief)){
   records=[studyFinding(result.marketBrief||result.decisionBrief)];
  }else if(cap==='browser.investigate'){
   records=[reportFinding(file)];
  }else if(['sourcing.1688','sourcing.product_profit','sourcing.profit'].includes(cap)){
   const pick=cap==='sourcing.1688'?step:goal.flow.nodes.find(n=>n.capability==='sourcing.1688'&&n.status==='succeeded');
   records=[offerFinding(pick,step,file)];
  }else if(cap==='research.compare'&&result.investigation){
   const rows=list(result.investigation.observations);
   const selected=result.selection?.sku;
   const matched=selected?rows.filter(r=>r.scope==='exact'&&r.sku===selected):rows;
   const primary=matched.filter(r=>r.kind!=='web');
   records=[{conclusion:selected?result.summary:'本轮取得 '+primary.length+' 条文档记录和 '+(rows.length-primary.length)+' 条检索线索。',
    sources:matched.map(r=>({id:r.id,title:r.title||r.source,url:r.url,quote:r.text,observedAt:r.observedAt,
     location:[r.sku,r.kind==='web'?'搜索摘要，尚未核实原文':r.source].filter(Boolean).join(' · ')})),
    ...(!primary.length?{status:'unverified'}:{}),limitations:result.investigation.gaps}];
  }else if(calculations.has(cap)){
   records=list(file.evidenceItems);
  }else if(/^(analysis|planning)\./.test(cap)){
   records=list(file.evidenceItems);
   if(!records.length&&result.appliedDecision){
    const brief=goal.flow.nodes.find(n=>n.status==='succeeded'&&n.decisionBrief)?.decisionBrief;
    if(brief)records=[{...studyFinding(brief),conclusion:file.body}];
   }
   if(!records.length){
    const image=goal.attachments?.find(a=>a.kind==='image'&&a.name===file.evidence);
    records=[{conclusion:file.body,limitations:image?['据图片可见内容判断，文字和实物信息需核实。']:[],
     sources:image?[{title:image.name,quote:'本轮任务的图片附件，需对照原图核实。'}]:[],status:'unverified'}];
   }
  }
  const items=records.slice(0,20).map(finding).filter(Boolean);
  if(items.length)file.evidenceItems=items;
  else delete file.evidenceItems;
 }
}

// Rule-based analyses use the same evidence format as model findings. Keep
// only the operands the skill actually uses. Never serialize arbitrary CSV,
// customer fields, tool options or the rest of the task into the export.
const calculations=new Set(['table.profile','selection.score','product.compare','commerce.sku_profit',
 'traffic.funnel','price.break_even','finance.calculate','inventory.coverage','campaign.discount']);
const labels={netSales:'净销售额',goods:'采购成本',fees:'平台费用',fulfillment:'履约',ads:'广告',
 returns:'售后',other:'其他',feeRate:'平台费率(%)',impressions:'曝光',clicks:'点击',orders:'订单',revenue:'归因成交额',
 spend:'广告费',price:'售价',cost:'成本',stock:'库存',dailySales:'日销',leadDays:'到货天数',safetyDays:'安全天数',
 adsPerOrder:'单均广告费',returnCost:'售后成本',volume:'销量',fixedBudget:'固定预算',
 demand:'需求',competition:'竞争优势',profit:'利润',supply:'供货',risk:'风险可控性'};
const financials='netSales goods fees fulfillment ads returns other';
function operands(row,keys){
 return keys.split(' ').filter(k=>row?.[k]!=null&&Number.isFinite(Number(row[k])))
  .map(k=>labels[k]+' '+Number(row[k])).join('，');
}

export function attachCalculationEvidence(cap,input,result){
 if(!calculations.has(cap)||result?.status!=='succeeded')return result;
 for(const file of list(result.artifacts)){
  const sources=[],limitations=[];
  let conclusion=file.body;
  if(cap==='table.profile'){
   const table=file.tableMetrics;
   conclusion=file.body.split('\n')[0];
   if(table)sources.push({title:file.evidence,location:'统计范围为导入表，表头不计入行数',
    quote:'字段 '+list(table.columns).map(c=>c.name).join('、')+'，共 '+table.rowCount+' 条记录。'});
   limitations.push('逐列缺失值与数值分布见表格概览。');
  }else if(cap==='selection.score'||cap==='product.compare'){
   const score=cap==='selection.score'&&result.metrics?.method!=='observed_price';
   for(const row of list(input.candidates)){
    if(cap==='selection.score'&&!score&&!result.metrics?.ranked?.some(r=>r.sku===row.sku))continue;
    const quote=score?operands(row.scores,'demand competition profit supply risk'):
     [row.material&&'材质 '+row.material,row.connector&&'接口 '+row.connector,operands(row,'price')].filter(Boolean).join('，');
    sources.push({title:row.source,location:row.sku,quote});
   }
   if(score)limitations.push('需求、竞争优势、利润、供货、风险可控性的权重分别为 25%、15%、25%、20%、15%。评分来自输入。');
  }else if(cap==='commerce.sku_profit'){
   const rows=list(result.metrics?.skuProfit);
   conclusion=file.body.split('\n')[1];
   for(const row of rows)sources.push({title:input.commerce.source,location:input.commerce.period+' · '+row.sku,
    quote:operands(row,financials)+'，贡献利润 '+row.profit});
   limitations.push('按 SKU 合并后从净销售额扣除六项费用。未计入未录入的固定费用与税费。');
  }else{
   const [row,keys]={
    'traffic.funnel':[input.traffic,'impressions clicks orders revenue spend'],
    'price.break_even':[input.unitCosts,'goods fulfillment ads returns other feeRate'],
    'inventory.coverage':[input.inventory,'stock dailySales leadDays safetyDays'],
    'campaign.discount':[input.campaign,'price goods fulfillment adsPerOrder returnCost other feeRate volume fixedBudget'],
    'finance.calculate':input.financials?[input.financials,financials]:[{cost:input.facts?.cost,price:input.proposal?.price},'price cost']
   }[cap];
   if(cap==='finance.calculate')conclusion=result.summary;
   sources.push({title:file.evidence,location:row?.period||row?.window||'本次录入',quote:operands(row,keys)});
   limitations.push('仅按本次输入的口径和数值计算，未独立核验账单。');
  }
  if(sources.length>24)limitations.push('共 '+sources.length+' 项，列出前 24 项。其余请核对原始资料和完整交付物。');
  file.evidenceItems=[{conclusion,sources,limitations}];
 }
 return result;
}
