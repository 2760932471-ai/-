import {deliveryFiles} from './deliveries.js';
import {comparisonMinimums,supplierCount} from '../../public/sourcing.js';
import {completeReading,readSourceUrls} from './read-sources.js';

// A planner may propose ways to check its work. Only these observable checks
// run automatically. A judgement requiring a person remains a note for review.
const kinds=new Set(['artifact','sources','comparison','human_review']);

export function attachAcceptanceChecks(plan,proposal,contract){
 const available=new Set(plan.nodes.map(node=>node.capability));
 available.delete('result.compile');
 const checks=[];
 const add=check=>{
  if(!available.has(check.capability)||!kinds.has(check.kind))return;
  const existing=checks.find(x=>x.kind===check.kind&&x.capability===check.capability&&
   (check.kind!=='human_review'||x.label===check.label));
  if(existing){existing.minimum=Math.max(existing.minimum,check.minimum);return;}
  checks.push(check);
 };
 for(const req of contract.requirements||[]){
  if(req.capability==='evidence.collect'||req.fallback)continue;
  add({capability:req.capability,kind:'artifact',minimum:1,label:req.title});
 }
 for(const check of (Array.isArray(proposal?.checks)?proposal.checks:[]).slice(0,8)){
  if(!check||typeof check.label!=='string'||!check.label.trim())continue;
  const minimum=check.kind==='comparison'?2:1;
  add({kind:check.kind,capability:check.capability,label:check.label.trim().slice(0,120),
   minimum:check.kind==='sources'&&Number.isInteger(check.minimum)?Math.max(1,Math.min(6,check.minimum)):minimum});
 }
 return {...plan,checks};
}

function predecessors(nodes,targets){
 const byId=new Map(nodes.map(node=>[node.id,node]));
 const found=new Set(targets);
 const pending=[...targets];
 while(pending.length){
  for(const id of pending.pop().dependsOn||[]){
   const node=byId.get(id);
   if(node&&!found.has(node)){found.add(node);pending.push(node);}
  }
 }
 return [...found];
}

function sourceKeys(node){
 const hits=node.recall?.hits||[];
 const bySource=new Map(hits.filter(hit=>hit.documentId&&hit.source).map(hit=>[hit.source,hit.documentId]));
 const key=row=>{
  const source=row.url||row.source;
  if(typeof source==='string'&&/^https?:\/\//i.test(source)){
   try{const url=new URL(source);url.hash='';return url.href;}catch{}
  }
  return row.documentId||bySource.get(source)||source;
 };
 return [
  ...(node.readUrl&&node.status==='succeeded'?[node.investigation?.readUrl||node.readUrl]:[]),
  ...(node.investigation?.observations||[]).map(key),
  ...hits.map(key),
  ...(node.web?.results||[]).map(key),
  ...(node.offers||[]).map(key),
  ...(node.candidates||node.discovery?.candidates||[]).map(key),
  node.preparation?.candidate?.source,node.selection?.source
 ].filter(value=>typeof value==='string'&&value.trim());
}

function pricedPageSupplier(file){
 if(!file.reading||file.body?.length!==file.reading.characters)return [];
 // A page URL, headline, or domain never establishes an independent seller.
 // Accept an attributable quote card, not an arbitrary mention in prose.
 const body=file.body;
 const names=[...body.matchAll(/(?:^|[\n；;。])\s*(?:供应商(?:名称)?|供货商(?:名称)?|店铺名称)\s*[:：]\s*([^\n；;。，,：:]{1,160})(?=[\n；;。，,]|$)/g)];
 const priced=body.match(/(?:^|[\n；;。，,])\s*(?:采购价|单价|报价|供货价)\s*[:：]\s*(?:[¥￥]\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*元)/);
 return names.length===1&&Number(priced?.[1]||priced?.[2])>0?[{supplierName:names[0][1].trim()}]:[];
}

function checkMinimumComparisons(goal,plan,nodes){
 const text=goal.text||plan?.contract?.brief||'';
 const requested=comparisonMinimums(text);
 // A sourcing goal must use its own verified shortlist, not incidental SKUs
 // or suppliers named in a research note or an unrelated workflow branch.
 const pick=nodes.find(node=>node.capability==='sourcing.1688');
 const final=nodes.find(node=>node.capability==='result.compile');
 const relevant=(pick?[pick]:final?predecessors(nodes,[final]):nodes).filter(n=>!n.status||n.status==='succeeded');
 const rows=relevant.flatMap(n=>[...(n.offers||[]),...(n.candidates||n.discovery?.candidates||[])]);
 const failures=[];
 if(requested.suppliers){
  const quoted=rows.filter(row=>Number.isFinite(row.price)&&row.price>0&&(row.url||row.source));
  for(const reader of relevant.filter(n=>n.capability==='web.read')){
   quoted.push(...deliveryFiles(goal,reader).flatMap(pricedPageSupplier));
  }
  const count=supplierCount(quoted);
  if(count<requested.suppliers)failures.push('要求 '+requested.suppliers+' 家不同供应商的报价，已核实 '+count+' 家。请补充可识别供应商及其价格的资料。');
 }
 const needed=requested.products||requested.alternatives;
 if(needed){
  const candidates=new Set(rows.map(row=>row.sku||row.name).filter(Boolean));
  for(const n of relevant)for(const item of n.investigation?.observations||[])if(item.scope==='exact'&&item.sku)candidates.add(item.sku);
  if(candidates.size<needed)failures.push('要求比较 '+needed+' 个不同候选，已核实 '+candidates.size+' 个。仍需补充候选资料。');
 }
 return failures;
}

export function evaluatePlanChecks(goal,plan,nodes){
 const failures=checkMinimumComparisons(goal,plan,nodes),notes=[];
 const readFiles=[];
 for(const url of plan?.contract?.requiredReadUrls||[]){
  const reader=nodes.find(n=>n.capability==='web.read'&&n.readUrl===url);
  const urls=readSourceUrls(plan.contract,url);
  const complete=reader?.status==='succeeded'&&deliveryFiles(goal,reader).find(file=>completeReading(file,urls));
  if(!complete)failures.push('缺少这份指定来源的完整正文：'+url);
  else readFiles.push(complete);
 }
 if(plan?.contract?.synthesizeReadings){
  const current=nodes.filter(n=>n.capability==='analysis.reason'&&n.status==='succeeded')
   .flatMap(n=>deliveryFiles(goal,n)).some(file=>file.body?.trim()&&Array.isArray(file.readingSources)&&readFiles.every(page=>{
    const quote=file.readingQuotes?.[file.readingSources.indexOf(page.id)];
    return typeof quote==='string'&&quote.trim()&&page.body.includes(quote)&&file.body.includes(quote);
   }));
  if(!current)failures.push('综合判断与本轮指定正文的引文尚未核对通过。');
 }
 for(const check of plan?.checks||[]){
  const targets=nodes.filter(node=>node.capability===check.capability);
  if(!targets.length){failures.push('缺少验收步骤：'+check.label);continue;}
  if(check.kind==='artifact'){
   for(const node of targets){
    const present=deliveryFiles(goal,node).some(file=>node.capability.startsWith('image.')?
     Boolean(file.imageJobId):typeof file.body==='string'&&Boolean(file.body.trim()));
    if(!present)failures.push('「'+node.title+'」缺少有内容的本轮交付物。');
   }
  }else if(check.kind==='human_review'){
   notes.push('人工核对：'+check.label);
  }else{
   const branch=predecessors(nodes,targets);
   if(check.kind==='sources'){
    const count=new Set(branch.flatMap(sourceKeys)).size;
    if(count<check.minimum)notes.push('「'+check.label+'」目前可追溯到 '+count+' 个来源，仍需补证。');
   }else if(check.kind==='comparison'){
    const candidates=branch.flatMap(n=>[
     ...(n.offers||[]).map(row=>row.sku),
     ...(n.candidates||n.discovery?.candidates||[]).map(row=>row.sku||(row.source&&row.name)),
     ...(n.investigation?.observations||[]).filter(row=>row.scope==='exact').map(row=>row.sku)
    ]).filter(Boolean);
    if(new Set(candidates).size<2)notes.push('「'+check.label+'」尚缺两个可识别的备选，结论仅供初筛。');
   }
  }
 }
 return {failures:[...new Set(failures)],notes:[...new Set(notes)]};
}
