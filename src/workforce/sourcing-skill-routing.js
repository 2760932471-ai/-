import {requestParts, workspaceSourcesOnly, privateWebSubject} from '../../public/goal-language.js';

const lot = {id:'order-lot',terms:['minimum order quantity','minimum order quantities','MOQ','起订量','起批量'],guidance:'核对每款的起订量和计价单位，按该规格计算首单货款。'};
const price = {id:'purchase-price',terms:['purchase price','unit price','invoice value','cost of goods','采购单价','采购价','货款'],guidance:'分列展示报价和已能核算的首批货款。'};
const freight = {id:'inbound-freight',terms:['freight','inbound shipping','transportation costs','进口运费','入库运费','运费'],guidance:'核对同批次入库运费，分别列示可核算的货款和运输费用。'};
const duties = {id:'customs-duty',terms:['customs duties','customs duty','import duties','tariffs','关税','清关费用'],guidance:'核对目的地和该批货物的报关税费；缺项时保留为待核实。'};
const identity = {id:'supplier-identity',terms:['supplier identity','business registration','supplier verification','verify suppliers','供应商身份','企业注册'],guidance:'核对报价对应的供应商身份，列出缺少可识别供货方的候选。'};
const delivery = {id:'supplier-delivery',terms:['on-time delivery','lead time','delivery performance','履约率','交付周期','交期'],guidance:'分别列出供应商披露的发货时效及有口径的履约记录。'};

const profiles = [
  {name:'到岸成本核查',pattern:/到岸成本|落地成本|进口总成本|landed cost/i,
    terms:['landed cost','total landed cost','到岸成本','进口总成本'],facets:[price,freight,duties]},
  {name:'起订与阶梯报价核查',pattern:/MOQ.{0,16}(?:审核|核查|分析|模型|评分)|(?:起订|起批|阶梯价).{0,12}(?:审核方法|评估方法|分析法|评分卡|专业审核)|供应商阶梯报价核查/i,
    terms:['minimum order quantity','MOQ','起订量','阶梯报价'],facets:[lot,price]},
  {name:'供应商尽调',pattern:/供应商(?:资质(?:核查|审核)|准入|尽调|评估矩阵|评分卡|风险审查)|供应链尽调|supplier (?:due diligence|scorecard)/i,
    terms:['supplier due diligence','supplier qualification','supplier scorecard','供应商尽调','供应商准入'],facets:[identity,delivery,lot]},
];
const procurement = {name:'选品方法核查',terms:['product sourcing','supplier evaluation','procurement','选品','采购'],facets:[lot,price,identity,delivery]};
const explicitMethod=/(?:选品|采购|货源|供应商)(?:的|专项|专业|筛选|评估|选择|审核|尽调){0,3}\s*(?:skills?|技能|方法论|方法|框架|模型|矩阵)|(?:skills?|技能|模型|矩阵|方法)\s*(?:来|做|辅助|进行|用于)?(?:选品|筛选供应商|评估供应商)/i;

export async function sourcingMethods(brief, workspaceOnly, skillWeb){
  const {requested,excluded}=requestParts(brief);
  const matching=profiles.filter(profile=>profile.pattern.test(requested));
  if(!matching.length&&explicitMethod.test(requested))matching.push(procurement);
  if(!matching.length)return [];
  const allowWeb=!workspaceOnly&&!workspaceSourcesOnly(requested,excluded)&&!privateWebSubject(brief);
  return Promise.all(matching.map(async profile=>{
    const found=await skillWeb?.resolveMethod?.({category:'选品采购',query:profile.terms[0]+' procurement SKILL.md',
      subjectTerms:profile.terms,facets:profile.facets,allowWeb});
    if(!found)return {name:profile.name,source:'local',matchedFacetIds:[],reason:allowWeb?'未取得适配的专业方法，沿用报价初筛。':'当前资料范围内未收录适配方法，沿用报价初筛。'};
    return {id:found.id,name:found.name,source:found.fromLibrary?'library':'web',sourceUrl:found.sourceUrl,revision:found.revision,
      matchedFacetIds:found.matchedFacetIds.filter(id=>profile.facets.some(facet=>facet.id===id)),purpose:profile.name};
  }));
}

function quotedFreight(terms){
  const fees=String(terms||'').split(/[；;，,。\n]/).map(line=>line.trim().match(/^首批运费\s*[:：]?\s*[¥￥]?(\d+(?:\.\d{1,2})?)\s*元$/))
    .filter(Boolean).map(match=>Number(match[1]));
  return fees.length&&fees.every(n=>n===fees[0])?fees[0]:null;
}
function checksForOffer(row,ids){
  const checks=[];
  const lot=row.quoteNotes?.length?null:row.minimumOrder;
  if(ids.has('purchase-price'))checks.push(row.listedPrice??('页面展示价 ¥'+row.price));
  if(ids.has('order-lot'))checks.push(lot?'起订 '+lot.count+lot.unit:'起订量或规格待核实');
  if(ids.has('purchase-price')||ids.has('order-lot')){
    checks.push(row.firstBatchCost!=null?'首批货款 ¥'+row.firstBatchCost.toFixed(2):'首批货款待核实（需同规格起订量与报价）');
  }
  if(ids.has('inbound-freight')){
    const amount=row.quoteNotes?.length?null:quotedFreight(row.terms);
    checks.push(amount==null?'未取得该批入库运费':'报价注明首批运费 ¥'+amount.toFixed(2));
  }
  if(ids.has('customs-duty'))checks.push('关税及清关费用需按目的地、申报品目和正式费用凭据核实');
  if(ids.has('supplier-identity'))checks.push(row.supplierConflict?'供货方身份记录不一致':row.supplierName||row.supplierId?'报价供货方 '+(row.supplierName||row.supplierId)+'（登记资质待核）':'未取得供货方身份');
  if(ids.has('supplier-delivery')){
    checks.push(row.dispatchHours!=null?'报价注明 '+row.dispatchHours+' 小时内发货':'发货时效待确认');
    checks.push(row.fulfillment?row.fulfillment.label+' '+row.fulfillment.rate+'%':'未取得有口径的履约率');
  }
  return checks.join('；');
}

// Quotes provide product facts. The public document determines which checks to run.
export function sourcingMethodReport(methods, ranked, winner){
  if(!methods.length)return null;
  const used=methods.filter(method=>method.matchedFacetIds.length);
  const notes=methods.filter(method=>!method.matchedFacetIds.length).map(m=>m.name+'：'+m.reason);
  const ids=new Set(used.flatMap(method=>method.matchedFacetIds));
  const lines=used.map(m=>m.purpose+' · '+m.name+'（'+(m.source==='library'?'工作空间技能库':'本轮公开检索')+'） '+m.sourceUrl);
  if(used.length)for(const row of ranked)lines.push(row.title+'（'+row.sku+'） '+checksForOffer(row,ids));
  const summary=winner&&used.length?'候选「'+winner.title+'」的采购核查：'+checksForOffer(winner,ids)+'。':'';
  return {body:[...lines,...notes].join('\n'),summary:[summary,...notes].filter(Boolean).join('\n')};
}

function candidateForAudit(row) {
  const text=value=>typeof value==='string'?value.trim():'';
  const amount=typeof row.price==='number'?row.price:/^\d+(?:\.\d+)?$/.test(text(row.price))?Number(row.price):null;
  const currency=text(row.currency).toUpperCase();
  const minimum=row.minimumOrder;
  const minimumOrder=Number.isSafeInteger(minimum?.count)&&minimum.count>0&&/^(件|个|套|箱|只|袋|包)$/.test(minimum.unit)?minimum:null;
  return {title:text(row.name)||text(row.title)||'候选商品',sku:row.sku,
    listedPrice:Number.isFinite(amount)&&amount>=0?'资料列价 '+amount+(currency&&/^[A-Z]{3}$/.test(currency)?' '+currency:'（币种待核实）'):'资料未提供价格',
    minimumOrder,terms:text(row.terms),supplierName:text(row.supplierName),supplierId:text(row.supplierId),
    dispatchHours:Number.isFinite(row.dispatchHours)&&row.dispatchHours>=0?row.dispatchHours:null};
}

export async function applyCandidateSourcingMethod(result,input,skillWeb,workspaceOnly=false){
  if(result.status!=='succeeded'||!result.artifacts?.length||!Array.isArray(input.candidates)||!input.candidates.length)return result;
  const brief=[input.goal,input.question].filter(Boolean).join('；');
  if(!brief)return result;
  const methods=await sourcingMethods(brief,workspaceOnly||input.localMethodsOnly===true,skillWeb);
  if(!methods.length)return result;
  const report=sourcingMethodReport(methods,input.candidates.map(candidateForAudit));
  const [first,...other]=result.artifacts;
  return {...result,artifacts:[{...first,body:first.body+'\n\n'+report.body},...other],sourcingMethods:methods,
    trace:[...(result.trace||[]),...methods.map(m=>({phase:'sourcing_method',name:m.name,source:m.source,skillId:m.id,sourceUrl:m.sourceUrl,revision:m.revision}))]};
}
